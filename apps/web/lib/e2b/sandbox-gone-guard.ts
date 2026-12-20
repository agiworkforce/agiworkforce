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
