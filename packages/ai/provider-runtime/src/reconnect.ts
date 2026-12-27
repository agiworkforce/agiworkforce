import { SpentTransportError, classifyError } from './errors';
import { computeDelay, sleep } from './retry';

const DROPPED_CONNECTION_RETRIES = 1;

// The provider took the request, so sending it again buys the same work twice.
const UNANSWERED_REQUEST_CODE = 'UND_ERR_HEADERS_TIMEOUT';

// Already spent seconds of the caller's budget, so the caller decides.
const SLOW_CONNECT_CODE = 'UND_ERR_CONNECT_TIMEOUT';

function failureCode(error: unknown): unknown {
  const cause = error instanceof Error ? error.cause : undefined;
  return typeof cause === 'object' && cause !== null
    ? (cause as { code?: unknown }).code
    : undefined;
}

function isDroppedConnection(error: unknown): boolean {
  return classifyError(error).category === 'connection' && failureCode(error) !== SLOW_CONNECT_CODE;
}

/**
 * The fetch a provider client sends through. A connection that failed before
 * the provider answered, such as a pooled socket the far side had closed, is
 * opened once more. An answer of any status is returned as it is: a refusal
 * belongs to the caller, which knows the turn's budget. What it throws once the
 * route is spent says so, and no layer above sends the same request again.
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
        if (failureCode(error) === UNANSWERED_REQUEST_CODE) {
          throw new SpentTransportError(error, true);
        }
        if (attempt > DROPPED_CONNECTION_RETRIES && isDroppedConnection(error)) {
          throw new SpentTransportError(error, false);
        }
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
