import { spawn, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { connect, createServer } from 'node:net';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const serviceRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');

export async function freePort(): Promise<number> {
  return new Promise((resolvePort, reject) => {
    const probe = createServer();
    probe.on('error', reject);
    probe.listen(0, '127.0.0.1', () => {
      const address = probe.address();
      if (typeof address === 'string' || address === null) {
        probe.close(() => reject(new Error('no port')));
        return;
      }
      const { port } = address;
      probe.close(() => resolvePort(port));
    });
  });
}

export interface RunningServer {
  port: number;
  exitCode: () => number | null;
  stop: () => void;
}

const STARTED = 'Signaling server started';
const PORT_TRIES = 3;

async function somebodyListensOn(port: number): Promise<boolean> {
  return new Promise((answer) => {
    const socket = connect(port, '127.0.0.1');
    socket.once('connect', () => {
      socket.destroy();
      answer(true);
    });
    socket.once('error', () => answer(false));
  });
}

/**
 * An override of `undefined` leaves that variable unset in the server's environment.
 *
 * Test files run side by side, so another server can take the free port first and answer on it.
 * Only the line that this server writes itself says that it is the one that listens.
 */
export async function startServer(
  overrides: Record<string, string | undefined>,
  firstPort?: number,
): Promise<RunningServer> {
  for (let attempt = 1; ; attempt += 1) {
    const port = attempt === 1 && firstPort !== undefined ? firstPort : await freePort();
    try {
      return await startServerOn(port, overrides);
    } catch (error) {
      if (attempt === PORT_TRIES || !(await somebodyListensOn(port))) throw error;
    }
  }
}

async function startServerOn(
  port: number,
  overrides: Record<string, string | undefined>,
): Promise<RunningServer> {
  const env: Record<string, string> = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (value !== undefined) env[key] = value;
  }
  delete env['ALLOWED_ORIGINS'];
  delete env['TRUST_PROXY'];
  delete env['ADMIN_API_KEY'];
  delete env['SIGNALING_INTERNAL_SECRET'];
  Object.assign(env, {
    NODE_ENV: 'production',
    LOG_LEVEL: 'info',
    PORT: String(port),
    SIGNALING_PORT: String(port),
    SIGNALING_HOST: '127.0.0.1',
    SIGNALING_WS_PATH: '/ws',
    NEON_DATABASE_URL: 'postgresql://test:test@127.0.0.1:54321/test',
    TRUST_PROXY: 'false',
    SIGNALING_INTERNAL_SECRET: 'harness-internal-secret-0123456789abcdef',
  });
  for (const [name, value] of Object.entries(overrides)) {
    if (value === undefined) delete env[name];
    else env[name] = value;
  }

  const child: ChildProcessWithoutNullStreams = spawn(
    resolve(serviceRoot, 'node_modules/.bin/tsx'),
    ['src/index.ts'],
    { cwd: serviceRoot, env, stdio: ['ignore', 'pipe', 'pipe'] },
  );

  let output = '';
  const read = (chunk: Buffer) => {
    output += chunk.toString();
  };
  child.stderr.on('data', read);
  child.stdout.on('data', read);

  const deadline = Date.now() + 20000;
  while (!output.includes(STARTED)) {
    if (child.exitCode !== null) {
      throw new Error(`signaling server exited early (${child.exitCode}): ${output}`);
    }
    if (Date.now() > deadline) {
      child.kill('SIGKILL');
      throw new Error(`signaling server never came up: ${output}`);
    }
    await new Promise((r) => setTimeout(r, 50));
  }

  return { port, exitCode: () => child.exitCode, stop: () => child.kill('SIGKILL') };
}
