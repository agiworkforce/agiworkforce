import type { ChildProcess, SpawnOptions } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { homedir } from 'node:os';
import type { Writable } from 'node:stream';
import type { AgiCodeFailure, AgiCodeStatus } from '@agiworkforce/local-runtime-contract';
import { createSecret, isReadinessProof, mintExchangeToken } from './exchangeToken';
import { otherServerOwns } from './otherServer';
import { LOOPBACK, pickPort, type PortMemory } from './serverPort';

export const START_TIMEOUT_MS = 60_000;
export const STOP_GRACE_MS = 8_000;
const READY_POLL_MS = 250;
const PROBE_TIMEOUT_MS = 3_000;
const REQUEST_TIMEOUT_MS = 10_000;
const TURN_COUNT_TIMEOUT_MS = 2_000;
const STOP_WORK_TIMEOUT_MS = 3_000;
const OUTPUT_TAIL_LENGTH = 32_000;
/** A server that stopped within this of being ready is not started again on its own. */
const STEADY_AFTER_MS = 60_000;
const BOOTSTRAP_FD = 3;

/**
 * The server refuses a client that does not name the protocol it speaks. The server ships with this shell, so the two move
 * together; a refusal reads as "may still be working", never as idle.
 */
const PROTOCOL_HEADERS = { 'x-t3-orchestration-protocol': '2' };

export interface AgiCodeProgram {
  command: string;
  args: readonly string[];
}

export interface AgiCodeServerDeps {
  program: () => AgiCodeProgram | null;
  /** The folder AGI Code keeps its threads and settings in. */
  home: () => string;
  environment: () => NodeJS.ProcessEnv;
  ports: PortMemory;
  spawn: (command: string, args: readonly string[], options: SpawnOptions) => ChildProcess;
  /** Requests made as the Code view, so the session the server hands out lands in its partition. */
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  onChange: (status: AgiCodeStatus) => void;
}

export interface AgiCodeServer {
  status: () => AgiCodeStatus;
  failure: () => AgiCodeFailure | null;
  /** Where the server listens while it is ready. For the shell only; nothing sends it to a page. */
  origin: () => string | null;
  /** Where the running server was told to listen, also before it has proved whose it is. */
  launchedOrigin: () => string | null;
  start: () => Promise<void>;
  signIn: () => Promise<void>;
  environmentId: () => Promise<string>;
  /** Null when the server did not say, which a caller treats as work in progress. */
  runningTurns: () => Promise<number | null>;
  stop: () => Promise<void>;
  /** Stops the server because the person stopped its work, and leaves the screen that says so. */
  halt: () => Promise<void>;
  killNow: () => void;
  details: () => string;
}

interface Launch {
  child: ChildProcess;
  origin: string;
  exchangeSecret: string;
  readinessSecret: string;
  readyAt: number | null;
  exited: boolean;
  exit: Promise<void>;
  stopping: boolean;
}

class StartFailed extends Error {
  constructor(readonly failure: AgiCodeFailure) {
    super(failure);
  }
}

const delay = (ms: number): Promise<void> =>
  new Promise((resolve) => {
    setTimeout(resolve, ms);
  });

export function createAgiCodeServer(deps: AgiCodeServerDeps): AgiCodeServer {
  let status: AgiCodeStatus = 'stopped';
  let failure: AgiCodeFailure | null = null;
  let launch: Launch | null = null;
  let starting: Promise<void> | null = null;
  let output = '';
  let lastPort: string | null = null;
  /** Counts what ended the server, so that a start which was on its way then ends itself. */
  let ends = 0;
  let ending = 0;

  const set = (next: AgiCodeStatus, reason: AgiCodeFailure | null = null): void => {
    if (status === next && failure === reason) return;
    status = next;
    failure = reason;
    deps.onChange(next);
  };

  /** What a person sends to support: no port, no secret and no name of theirs from a folder. */
  const withoutPrivateParts = (text: string): string => {
    return [
      [deps.home(), '<data folder>'],
      [homedir(), '~'],
      ...(lastPort ? [[lastPort, '<port>'] as const] : []),
    ].reduce((kept, [value, name]) => kept.replaceAll(value!, name!), text);
  };

  const record = (chunk: unknown): void => {
    output = `${output}${String(chunk)}`.slice(-OUTPUT_TAIL_LENGTH);
  };

  const signalGroup = (target: Launch, signal: NodeJS.Signals): void => {
    const { pid } = target.child;
    if (target.exited || pid === undefined) return;
    try {
      if (process.platform === 'win32') target.child.kill(signal);
      else process.kill(-pid, signal);
    } catch {
      // The process is already gone.
    }
  };

  const stopLaunch = async (target: Launch): Promise<void> => {
    target.stopping = true;
    if (!target.exited) {
      // The server ends its own turns and closes its database on either of these. Windows has no
      // signal a program can finish on, so there the closed pipe is the only request. The process
      // group is ended only when that took too long.
      target.child.stdin?.end();
      if (process.platform !== 'win32') target.child.kill('SIGTERM');
      await Promise.race([target.exit, delay(STOP_GRACE_MS)]);
      signalGroup(target, 'SIGKILL');
      await Promise.race([target.exit, delay(1_000)]);
    }
    if (launch === target) launch = null;
  };

  const onExit = (target: Launch): void => {
    if (target.stopping || launch !== target) return;
    launch = null;
    // A person stops it at this moment, so nothing starts it again.
    if (ending > 0) return;
    const steady = target.readyAt !== null && Date.now() - target.readyAt >= STEADY_AFTER_MS;
    if (target.readyAt === null) return;
    if (steady) void start();
    else set('failed', 'stopped');
  };

  const spawnServer = async (program: AgiCodeProgram): Promise<Launch> => {
    const port = await pickPort(deps.ports);
    lastPort = String(port);
    const exchangeSecret = createSecret();
    const readinessSecret = createSecret();
    let child: ChildProcess;
    try {
      child = deps.spawn(
        program.command,
        [...program.args, '--bootstrap-fd', String(BOOTSTRAP_FD)],
        {
          cwd: process.cwd(),
          env: deps.environment(),
          stdio: ['pipe', 'pipe', 'pipe', 'pipe'],
          detached: process.platform !== 'win32',
          windowsHide: true,
        },
      );
    } catch (error) {
      record(error);
      throw new StartFailed('start-failed');
    }
    let confirmExit!: () => void;
    const created: Launch = {
      child,
      origin: `http://${LOOPBACK}:${port}`,
      exchangeSecret,
      readinessSecret,
      readyAt: null,
      exited: false,
      exit: new Promise((resolve) => {
        confirmExit = resolve;
      }),
      stopping: false,
    };
    const ended = (): void => {
      if (created.exited) return;
      created.exited = true;
      confirmExit();
      onExit(created);
    };
    child.stdout?.on('data', record);
    child.stderr?.on('data', record);
    child.once('error', (error) => {
      record(`${error.message}\n`);
      if (child.pid === undefined) ended();
    });
    child.once('exit', ended);
    // Ending with the shell: the server watches this pipe, which the system closes with the shell.
    child.stdin?.on('error', () => undefined);
    const bootstrap = child.stdio[BOOTSTRAP_FD] as Writable | null | undefined;
    bootstrap?.on('error', () => undefined);
    bootstrap?.end(
      `${JSON.stringify({
        mode: 'desktop',
        noBrowser: true,
        host: LOOPBACK,
        port,
        t3Home: deps.home(),
        desktopBootstrapToken: '',
        desktopExchangeSecret: exchangeSecret,
        desktopReadinessSecret: readinessSecret,
        desktopLauncherStdin: true,
        tailscaleServeEnabled: false,
        tailscaleServePort: 443,
        desktopAppUpdate: false,
      })}\n`,
    );
    return created;
  };

  const proves = async (target: Launch): Promise<boolean> => {
    const challenge = randomBytes(16).toString('hex');
    try {
      const response = await deps.fetch(
        `${target.origin}/.well-known/t3/desktop-readiness?challenge=${challenge}`,
        // Whoever answers has not proved itself yet, so the session of an earlier start stays here.
        {
          credentials: 'omit',
          redirect: 'error',
          signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
        },
      );
      return (
        response.ok && isReadinessProof(target.readinessSecret, challenge, await response.text())
      );
    } catch {
      return false;
    }
  };

  const waitUntilReady = async (target: Launch): Promise<void> => {
    const deadline = Date.now() + START_TIMEOUT_MS;
    while (Date.now() < deadline) {
      if (target.exited) throw new StartFailed('start-failed');
      if (target.stopping) throw new StartFailed('stopped');
      if (await proves(target)) return;
      await Promise.race([target.exit, delay(READY_POLL_MS)]);
    }
    throw new StartFailed('start-timeout');
  };

  const launchOnce = async (): Promise<void> => {
    const program = deps.program();
    if (!program) {
      set('failed', 'missing');
      return;
    }
    if (otherServerOwns(deps.home(), null)) {
      set('open-elsewhere');
      return;
    }
    output = '';
    set('starting');
    const endsBefore = ends;
    let created: Launch | null = null;
    try {
      created = await spawnServer(program);
      launch = created;
      if (ends !== endsBefore) {
        await stopLaunch(created);
        return;
      }
      await waitUntilReady(created);
      created.readyAt = Date.now();
      set('ready');
    } catch (error) {
      if (created?.stopping) return;
      if (created) await stopLaunch(created);
      // The other server can have taken the folder between the check above and this one's start.
      if (otherServerOwns(deps.home(), created?.child.pid ?? null)) set('open-elsewhere');
      else set('failed', error instanceof StartFailed ? error.failure : 'start-failed');
    }
  };

  function start(): Promise<void> {
    if (status === 'ready' && launch) return Promise.resolve();
    starting ??= launchOnce().finally(() => {
      starting = null;
    });
    return starting;
  }

  const ready = (): Launch => {
    if (!launch || launch.readyAt === null) throw new Error('AGI Code is not running.');
    return launch;
  };

  const request = (path: string, timeoutMs: number, init?: RequestInit): Promise<Response> =>
    deps.fetch(`${ready().origin}${path}`, {
      ...init,
      redirect: 'error',
      signal: AbortSignal.timeout(timeoutMs),
    });

  const signIn = async (): Promise<void> => {
    const target = ready();
    const response = await request('/api/auth/browser-session', REQUEST_TIMEOUT_MS, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ credential: mintExchangeToken(target.exchangeSecret, Date.now()) }),
    });
    if (!response.ok) {
      record(`\nThe server refused this window (HTTP ${response.status}).\n`);
      throw new Error('AGI Code did not accept this window.');
    }
  };

  /** The session can have ended, or belong to an earlier port, while no view was open. */
  const requestSignedIn = async (
    path: string,
    timeoutMs: number,
    method: 'GET' | 'POST',
  ): Promise<Response> => {
    const send = () => request(path, timeoutMs, { method, headers: PROTOCOL_HEADERS });
    const response = await send();
    if (response.status !== 401) return response;
    await signIn();
    return send();
  };

  /**
   * The server takes work up again that its own end cut short. That is right after a crash, and
   * wrong once a person was told that it has to be asked again, so it hears of the stop first.
   */
  const stopWork = async (): Promise<void> => {
    if (!launch || launch.readyAt === null) return;
    try {
      const response = await requestSignedIn(
        '/api/orchestration/stop',
        STOP_WORK_TIMEOUT_MS,
        'POST',
      );
      if (!response.ok) record(`\nThe running work was not stopped (HTTP ${response.status}).\n`);
    } catch (error) {
      record(`\nThe running work was not stopped: ${String(error)}\n`);
    }
  };

  /** Ends the server on a person's word. False when there was none. */
  const end = async (): Promise<boolean> => {
    const was = launch !== null || starting !== null;
    ends += 1;
    ending += 1;
    try {
      await stopWork();
      if (launch) await stopLaunch(launch);
      await starting;
    } finally {
      ending -= 1;
    }
    return was;
  };

  return {
    status: () => status,
    failure: () => failure,
    origin: () => (launch && launch.readyAt !== null ? launch.origin : null),
    launchedOrigin: () => (launch && !launch.exited && !launch.stopping ? launch.origin : null),
    start,

    signIn,

    async environmentId() {
      const response = await request('/.well-known/t3/environment', REQUEST_TIMEOUT_MS);
      const value: unknown = response.ok ? await response.json() : null;
      const id =
        value && typeof value === 'object'
          ? (value as { environmentId?: unknown }).environmentId
          : null;
      if (typeof id !== 'string' || id === '') throw new Error('AGI Code did not name itself.');
      return id;
    },

    async runningTurns() {
      if (!launch || launch.readyAt === null) return 0;
      try {
        const response = await requestSignedIn(
          '/api/orchestration/work',
          TURN_COUNT_TIMEOUT_MS,
          'GET',
        );
        const value: unknown = response.ok ? await response.json() : null;
        const working =
          value && typeof value === 'object' ? (value as { working?: unknown }).working : null;
        return typeof working === 'number' ? working : null;
      } catch {
        return null;
      }
    },

    async stop() {
      await end();
      set('stopped');
    },

    async halt() {
      if (await end()) set('failed', 'stopped');
    },

    killNow() {
      const target = launch;
      if (!target) return;
      target.stopping = true;
      signalGroup(target, 'SIGKILL');
    },

    details: () => withoutPrivateParts(output.trim()),
  };
}
