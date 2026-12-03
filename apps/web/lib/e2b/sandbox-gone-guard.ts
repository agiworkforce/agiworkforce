export const SANDBOX_ENDED_MESSAGE =
  'The code sandbox for this chat ended and cannot run more steps. Tell the user the file could not be created this time and that sending the request again starts a fresh sandbox. Do not retry this tool.';

export class SandboxEndedError extends Error {
  override readonly name = 'SandboxEndedError';
  constructor() {
    super(SANDBOX_ENDED_MESSAGE);
  }
}

const GONE_MESSAGE = /sandbox was not found|killed or reached its timeout/i;

export function isSandboxGone(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return err.name === 'SandboxNotRunningError' || GONE_MESSAGE.test(err.message);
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
