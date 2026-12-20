import type { E2BExecutor, SandboxFileEntry, SandboxReadOutcome } from './types';

export const SANDBOX_ENDED_MESSAGE =
  'The code sandbox for this chat ended and cannot run more steps. Tell the user the file could not be created this time and that sending the request again starts a fresh sandbox. Do not retry this tool.';

export class SandboxEndedError extends Error {
  override readonly name = 'SandboxEndedError';
  constructor() {
    super(SANDBOX_ENDED_MESSAGE);
  }
}

/**
 * The proxy's sentence for a sandbox that no longer exists, whichever error
 * class carries it. The client's SandboxUnreachableError also says a sandbox
 * "may have been killed or reached its timeout" when it only lost the
 * connection, so that wording confirms nothing: releasing on it kills a
 * sandbox that may still be running, with the work in it.
 */
const NOT_FOUND_MESSAGE = /\bsandbox(?:\s+["'`]?[\w.:-]+["'`]?)?\s+was not found/i;

const sandboxEndProbes = new WeakMap<object, () => boolean>();

/**
 * A read that finds nothing returns null whether the path is missing or the
 * sandbox is gone, so the tool router asks this instead of trusting the null.
 * Keyed on the executor object the router is handed, not on any copy of it.
 */
export function trackExecutorSandboxEnd(executor: object, hasEnded: () => boolean): void {
  sandboxEndProbes.set(executor, hasEnded);
}

export function executorSandboxHasEnded(executor: object): boolean {
  return sandboxEndProbes.get(executor)?.() ?? false;
}

/**
 * A read that tells a missing path from a sandbox that ended or could not be
 * reached. An executor without the outcome methods reports only a value or
 * null, so a null can only be read as missing there; the sandbox runtime
 * implements both. Null when the executor cannot read files at all.
 *
 * This module owns it because both the tool router and page-render read
 * through it, and the router imports page-render: page-render cannot import the
 * router without running the router's tool list before its own constants exist.
 */
export async function workspaceFileOutcome(
  executor: E2BExecutor,
  path: string,
): Promise<SandboxReadOutcome<Uint8Array> | null> {
  if (executor.readFileOutcome) return executor.readFileOutcome(path);
  if (!executor.readFileBytes) return null;
  const bytes = await executor.readFileBytes(path);
  return bytes ? { status: 'found', value: bytes } : { status: 'missing' };
}

/**
 * {@link workspaceFileOutcome} for a folder listing. A bare listing's null is a
 * missing folder and a failed call alike, so a caller that must tell them apart
 * checks `listFilesOutcome` itself.
 */
export async function workspaceFolderOutcome(
  executor: E2BExecutor,
  path: string,
): Promise<SandboxReadOutcome<SandboxFileEntry[]> | null> {
  if (executor.listFilesOutcome) return executor.listFilesOutcome(path);
  if (!executor.listFiles) return null;
  const entries = await executor.listFiles(path);
  return entries ? { status: 'found', value: entries } : { status: 'missing' };
}

/**
 * The code interpreter's TimeoutError 'The sandbox was killed while the request
 * was in progress' confirms nothing: it follows `Sandbox.isRunning()`, which
 * answers false for any 502 from the health endpoint, including the proxy's
 * 'port is not open' for a sandbox that is still running. The SDK's own probe
 * reads that answer as unreachable, so this guard keeps the sandbox; a file or
 * command call to a sandbox that really stopped then gets SandboxNotRunningError.
 *
 * The control plane's SandboxNotFoundError ('Sandbox <id> not found') is not
 * matched either: no call on a guarded sandbox raises it. The only control-plane
 * call made on one is `kill()`, which answers false on a 404 instead of
 * throwing; every other control-plane call is a static `Sandbox.*` call on an id.
 */
export function isSandboxGone(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  if (err.name === 'FileNotFoundError') return false;
  return err.name === 'SandboxNotRunningError' || NOT_FOUND_MESSAGE.test(err.message);
}

/**
 * The first call that finds the sandbox gone releases it once, so the next turn
 * provisions a fresh one; every later call fails at once with the same message
 * instead of asking a dead sandbox again.
 */
export function guardGoneSandbox<T extends object>(sandbox: T, release: () => Promise<void>): T {
  let ended = false;
  let releasing: Promise<void> | null = null;

  const markEnded = async (): Promise<void> => {
    ended = true;
    releasing ??= release().catch(() => undefined);
    await releasing;
  };

  const wrap = (target: object, path: readonly string[]): object =>
    new Proxy(target, {
      get(owner, property) {
        const value: unknown = Reflect.get(owner, property);
        if (typeof property === 'symbol') return value;
        if (typeof value === 'function') {
          return async (...args: unknown[]) => {
            if (ended) throw new SandboxEndedError();
            try {
              return await (value as (...inner: unknown[]) => unknown).apply(owner, args);
            } catch (err) {
              if (!isSandboxGone(err)) throw err;
              await markEnded();
              throw new SandboxEndedError();
            }
          };
        }
        if (value !== null && typeof value === 'object') return wrap(value, [...path, property]);
        return value;
      },
    });

  return wrap(sandbox, []) as T;
}
