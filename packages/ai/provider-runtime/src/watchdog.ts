export const DEFAULT_STREAM_IDLE_TIMEOUT_MS = 90_000;

/**
 * The quiet a stream may keep when the model is reasoning at an effort above
 * its default and sends nothing until it has finished. It matches the longest
 * first-token wait the chat route grants (apps/web/lib/deadline-policy.ts) with
 * a margin, and the route's own stream deadline still bounds the whole call.
 */
export const LONG_REASONING_STREAM_IDLE_TIMEOUT_MS = 180_000;

export class StreamIdleTimeoutError extends Error {
  readonly idleMs: number;
  constructor(idleMs: number) {
    super(`Stream idle timeout after ${idleMs}ms`);
    this.name = 'StreamIdleTimeoutError';
    this.idleMs = idleMs;
  }
}

/** One request to a provider, which its caller or the idle watchdog can end. */
export interface EndableRequest {
  readonly signal: AbortSignal;
  end(reason: unknown): void;
}

export function endableRequest(callerSignal: AbortSignal): EndableRequest {
  const own = new AbortController();
  return {
    signal: AbortSignal.any([callerSignal, own.signal]),
    end: (reason) => own.abort(reason),
  };
}

export interface WatchdogHooks {
  onHalfTimeWarning?: (elapsedMs: number) => void;
  onChunk?: () => void;
}

export interface WatchdogOptions {
  idleMs?: number;
  warningMs?: number | null;
  onTimeout?: (idleMs: number) => never | Error;
  hooks?: WatchdogHooks;
  /**
   * Ended when the watchdog gives up. Closing the source alone only queues behind the read that
   * never settles, so the provider would go on working on, and billing, an answer nobody reads.
   */
  request?: Pick<EndableRequest, 'end'>;
}

export function withStreamIdleWatchdog<T>(
  source: AsyncIterable<T>,
  options: WatchdogOptions = {},
): AsyncIterable<T> {
  const idleMs = options.idleMs ?? DEFAULT_STREAM_IDLE_TIMEOUT_MS;
  const warningRaw = options.warningMs === undefined ? Math.floor(idleMs / 2) : options.warningMs;
  const warningMs = warningRaw === null ? null : warningRaw;
  const hooks = options.hooks;

  return {
    async *[Symbol.asyncIterator]() {
      const iterator = source[Symbol.asyncIterator]();
      try {
        while (true) {
          const start = Date.now();
          let warningTimer: ReturnType<typeof setTimeout> | null = null;
          let timeoutTimer: ReturnType<typeof setTimeout> | null = null;

          try {
            const next = await new Promise<IteratorResult<T>>((resolve, reject) => {
              if (warningMs !== null && hooks?.onHalfTimeWarning) {
                warningTimer = setTimeout(() => {
                  warningTimer = null;
                  try {
                    hooks.onHalfTimeWarning?.(Date.now() - start);
                  } catch {
                    return;
                  }
                }, warningMs);
              }
              timeoutTimer = setTimeout(() => {
                timeoutTimer = null;
                const giveUp = (reason: unknown) => {
                  reject(reason);
                  options.request?.end(reason);
                };
                if (options.onTimeout) {
                  try {
                    const result = options.onTimeout(idleMs);
                    if (result instanceof Error) giveUp(result);
                    else giveUp(new StreamIdleTimeoutError(idleMs));
                  } catch (e) {
                    giveUp(e);
                  }
                } else {
                  giveUp(new StreamIdleTimeoutError(idleMs));
                }
              }, idleMs);

              iterator.next().then(resolve, reject);
            });
            if (next.done) return;
            try {
              hooks?.onChunk?.();
            } catch {
              /* swallow */
            }
            yield next.value;
          } finally {
            if (warningTimer) clearTimeout(warningTimer);
            if (timeoutTimer) clearTimeout(timeoutTimer);
          }
        }
      } finally {
        if (typeof iterator.return === 'function') {
          try {
            void iterator.return().catch(() => undefined);
          } catch (err) {
            void err;
          }
        }
      }
    },
  };
}

export class EmptyStreamError extends Error {
  readonly variant: 'no_message_start' | 'started_but_no_completion';
  constructor(variant: 'no_message_start' | 'started_but_no_completion') {
    super(
      variant === 'no_message_start'
        ? 'Stream ended without receiving any events'
        : 'Stream ended without completing any messages',
    );
    this.name = 'EmptyStreamError';
    this.variant = variant;
  }
}
