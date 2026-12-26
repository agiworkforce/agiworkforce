import { classifyError } from './errors';
import { computeDelay, sleep } from './retry';

const DROPPED_CONNECTION_RETRIES = 1;

// Failures that already spent seconds of the caller's budget. A headers timeout
// also means the provider took the request, so sending it again buys the same
// work twice.
const SLOW_FAILURE_CODES: ReadonlySet<unknown> = new Set([
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_CONNECT_TIMEOUT',
]);

function failureCode(error: unknown): unknown {
  const cause = error instanceof Error ? error.cause : undefined;
  return typeof cause === 'object' && cause !== null
    ? (cause as { code?: unknown }).code
    : undefined;
}

function isDroppedConnection(error: unknown): boolean {
  return (
    classifyError(error).category === 'connection' && !SLOW_FAILURE_CODES.has(failureCode(error))
  );
}

/**
 * The fetch a provider client sends through. A connection that failed before
 * the provider answered, such as a pooled socket the far side had closed, is
 * opened once more. An answer of any status is returned as it is: a refusal
 * belongs to the caller, which knows the turn's budget.
 */
export function withReconnect(fetchImpl?: typeof fetch): typeof fetch {
  return async (input, init) => {
    const send = fetchImpl ?? globalThis.fetch;
    const resendable = typeof input === 'string' || input instanceof URL;
    const wholeBody = init?.body === undefined || typeof init.body === 'string';
    const signal = init?.signal ?? undefined;
    for (let attempt = 1; ; attempt += 1) {
      try {
        return await send(input, init);
      } catch (error) {
        if (
          attempt > DROPPED_CONNECTION_RETRIES ||
          !resendable ||
          !wholeBody ||
          signal?.aborted ||
          !isDroppedConnection(error)
        ) {
          throw error;
        }
        try {
          await sleep(computeDelay(attempt, undefined), signal);
        } catch {
          throw error;
        }
      }
    }
  };
}
