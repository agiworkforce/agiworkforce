import { spawn } from 'node:child_process';

export interface RunOptions {
  readonly cwd: string;
  /** The whole environment of the child. Nothing is inherited. */
  readonly env: Readonly<Record<string, string>>;
  readonly signal?: AbortSignal | undefined;
  readonly timeoutMs?: number | undefined;
  readonly input?: string | undefined;
}

export interface RunResult {
  /** -1 when the child was killed or never started. */
  readonly exitCode: number;
  readonly stdout: string;
  readonly stderr: string;
  /** Both streams in the order they arrived, the last part only. */
  readonly tail: string;
  readonly durationMs: number;
  readonly timedOut: boolean;
  readonly stopped: boolean;
}

export type Run = (
  file: string,
  args: readonly string[],
  options: RunOptions,
) => Promise<RunResult>;

const MAX_STREAM = 32 * 1024 * 1024;
const TAIL_LENGTH = 16_000;
const KILL_GRACE_MS = 3_000;

function signalGroup(pid: number | undefined, signal: NodeJS.Signals): void {
  if (pid === undefined) return;
  try {
    process.kill(-pid, signal);
  } catch {
    // The group is already gone.
  }
}

/**
 * Runs a program with an argument list, never through a shell, so no title or path can be
 * read as a command. The child leads its own process group: stopping it stops everything it
 * started, and what it leaves behind is killed when it exits.
 */
export const run: Run = (file, args, options) =>
  new Promise((resolve) => {
    const startedAt = Date.now();
    let stdout = '';
    let stderr = '';
    let tail = '';
    let timedOut = false;
    let settled = false;

    const child = spawn(file, [...args], {
      cwd: options.cwd,
      env: { ...options.env },
      detached: true,
      shell: false,
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let killTimer: NodeJS.Timeout | undefined;
    const kill = () => {
      signalGroup(child.pid, 'SIGTERM');
      killTimer ??= setTimeout(() => signalGroup(child.pid, 'SIGKILL'), KILL_GRACE_MS);
    };
    const timeout =
      options.timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            timedOut = true;
            kill();
          }, options.timeoutMs);

    const settle = (exitCode: number) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      clearTimeout(killTimer);
      options.signal?.removeEventListener('abort', kill);
      resolve({
        exitCode,
        stdout,
        stderr,
        tail,
        durationMs: Date.now() - startedAt,
        timedOut,
        stopped: options.signal?.aborted ?? false,
      });
    };

    const keep = (text: string) => {
      tail = (tail + text).slice(-TAIL_LENGTH);
    };
    child.stdout.setEncoding('utf8').on('data', (text: string) => {
      if (stdout.length < MAX_STREAM) stdout += text;
      keep(text);
    });
    child.stderr.setEncoding('utf8').on('data', (text: string) => {
      if (stderr.length < MAX_STREAM) stderr += text;
      keep(text);
    });
    child.on('error', (error) => {
      keep(error.message);
      stderr += error.message;
      settle(-1);
    });
    // A background process that still holds the pipes would keep `close` from ever coming.
    child.on('exit', () => signalGroup(child.pid, 'SIGKILL'));
    child.on('close', (code) => settle(code ?? -1));

    child.stdin.on('error', () => {
      // The child may exit before it has read everything; its exit code tells the story.
    });
    child.stdin.end(options.input ?? '');

    if (options.signal?.aborted) kill();
    else options.signal?.addEventListener('abort', kill, { once: true });
  });

/** How a command is written down so a person can repeat it. For reading only, never run. */
export function describeCommand(file: string, args: readonly string[]): string {
  const quoted = [file, ...args].map((part) =>
    /^[\w@%+=:,./-]+$/.test(part) ? part : `'${part.replaceAll("'", `'\\''`)}'`,
  );
  return quoted.join(' ');
}
