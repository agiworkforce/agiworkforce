import 'server-only';

import type { ChatRequest, ProviderAdapter, StreamChunk } from '@agiworkforce/types';
import {
  BASE_DELAY_MS,
  MAX_BACKOFF_MS,
  MAX_OVERLOAD_RETRIES,
  classifyError,
  computeDelay,
  retryAfterExceedsCeiling,
  sleep,
  type ErrorCategory,
} from '@agiworkforce/provider-runtime';
import {
  MIN_CHILD_DEADLINE_MS,
  PROVIDER_FIRST_TOKEN_DEADLINE_MS,
  TURN_FIRST_TOKEN_BUDGET_MS,
  nestedDeadlineMs,
  reasoningFirstTokenExtensionMs,
} from '@/lib/deadline-policy';
import { startProviderStream } from './adapter-factory';
import { toUpstreamError } from './adapter-errors';

/**
 * Attempts a same-route retry may spend on a retryable class that is not
 * `server_overload`, which gets `MAX_OVERLOAD_RETRIES` instead. Counts
 * attempts, not retries: 2 means one try and one retry.
 */
export const MAX_SAME_ROUTE_RETRY_ATTEMPTS = 2;

export class ProviderFirstTokenDeadlineError extends Error {
  readonly deadlineMs: number;
  readonly model: string | undefined;

  constructor(deadlineMs: number, model?: string) {
    super(
      model
        ? `${model} sent no first token within its ${deadlineMs}ms first-token timeout`
        : `The model sent no first token within its ${Math.round(deadlineMs / 1000)}s first-token timeout.`,
    );
    this.name = 'ProviderFirstTokenDeadlineError';
    this.deadlineMs = deadlineMs;
    this.model = model;
  }
}

export class ProviderStreamDeadlineError extends Error {
  readonly deadlineMs: number;

  constructor(deadlineMs: number) {
    super(
      `The model stream ran past this turn's remaining time budget ` +
        `(${Math.round(deadlineMs / 1000)}s) and was stopped.`,
    );
    this.name = 'ProviderStreamDeadlineError';
    this.deadlineMs = deadlineMs;
  }
}

export interface FirstTokenDeadlines {
  providerMs: number;
  turnMs: number;
}

/** The first-token deadlines for one request, longer for a model that reasons long before it speaks. */
export function firstTokenDeadlinesFor(
  model: string | null | undefined,
  effort: string | null | undefined,
): FirstTokenDeadlines {
  const extensionMs = reasoningFirstTokenExtensionMs(model, effort);
  return {
    providerMs: PROVIDER_FIRST_TOKEN_DEADLINE_MS + extensionMs,
    turnMs: TURN_FIRST_TOKEN_BUDGET_MS + extensionMs,
  };
}

export function firstTokenDeadlineMs(
  turnElapsedMs: number,
  deadlines: FirstTokenDeadlines = firstTokenDeadlinesFor(undefined, undefined),
): number {
  return nestedDeadlineMs(deadlines.providerMs, deadlines.turnMs, turnElapsedMs);
}

export function hasFirstTokenBudgetLeft(
  turnElapsedMs: number,
  deadlines: FirstTokenDeadlines = firstTokenDeadlinesFor(undefined, undefined),
): boolean {
  return turnElapsedMs < deadlines.turnMs;
}

export interface ProviderDeadlineBounds {
  firstTokenMs?: number | undefined;
  /**
   * How long the provider may take to show any sign of life, such as the
   * response being created, before `firstTokenMs` starts to count. A model that
   * thinks silently for minutes is alive, but a stream that never opened is not.
   * Absent or not shorter than `firstTokenMs`, the one deadline covers both.
   */
  connectMs?: number | undefined;
  /** The deadlines `firstTokenMs` was granted under; the defaults when absent. */
  firstTokenDeadlines?: FirstTokenDeadlines | undefined;
  streamMs?: number | undefined;
  model?: string | undefined;
}

export interface ArmedProviderDeadlines {
  readonly signal: AbortSignal;
  markFirstToken(): void;
  /** The provider sent something: end the connect wait and start the first-token wait. */
  markAlive(): void;
  expiry(): Error | undefined;
  abort(reason?: unknown): void;
  release(): void;
}

// Timers and parent-abort forwarding outlive the start promise, so a stream drained
// after it stays bound by both deadlines and by the client's disconnect.
export function armProviderDeadlines(
  bounds: ProviderDeadlineBounds,
  parentSignal?: AbortSignal,
  onExpire?: (error: Error) => void,
): ArmedProviderDeadlines {
  const controller = new AbortController();
  const expired: { error?: Error } = {};
  const forwardParentAbort = (): void => controller.abort(parentSignal?.reason);
  let streamTimer: ReturnType<typeof setTimeout> | undefined;
  let firstTokenTimer: ReturnType<typeof setTimeout> | undefined;
  let alive = false;
  const markFirstToken = (): void => {
    if (firstTokenTimer !== undefined) clearTimeout(firstTokenTimer);
    firstTokenTimer = undefined;
  };
  const release = (): void => {
    if (streamTimer !== undefined) clearTimeout(streamTimer);
    streamTimer = undefined;
    markFirstToken();
    parentSignal?.removeEventListener('abort', forwardParentAbort);
  };
  if (parentSignal?.aborted) forwardParentAbort();
  else parentSignal?.addEventListener('abort', forwardParentAbort, { once: true });

  const expire = (error: Error): void => {
    expired.error = error;
    controller.abort(error);
    release();
    onExpire?.(error);
  };
  if (bounds.streamMs !== undefined) {
    const streamMs = bounds.streamMs;
    streamTimer = setTimeout(() => expire(new ProviderStreamDeadlineError(streamMs)), streamMs);
  }
  const armFirstToken = (ms: number): void => {
    firstTokenTimer = setTimeout(
      () => expire(new ProviderFirstTokenDeadlineError(ms, bounds.model)),
      ms,
    );
  };
  const firstTokenBounded =
    bounds.firstTokenMs !== undefined &&
    (bounds.streamMs === undefined || bounds.firstTokenMs < bounds.streamMs);
  const connectBounded =
    firstTokenBounded &&
    bounds.connectMs !== undefined &&
    bounds.connectMs < (bounds.firstTokenMs as number);
  if (firstTokenBounded) {
    armFirstToken(connectBounded ? (bounds.connectMs as number) : (bounds.firstTokenMs as number));
  }
  const markAlive = (): void => {
    if (alive) return;
    alive = true;
    if (!connectBounded || firstTokenTimer === undefined) return;
    clearTimeout(firstTokenTimer);
    armFirstToken(bounds.firstTokenMs as number);
  };

  return {
    signal: controller.signal,
    markFirstToken,
    markAlive,
    expiry: () => expired.error,
    abort: (reason?: unknown) => controller.abort(reason),
    release,
  };
}

export function withProviderDeadlines<T>(
  run: (signal: AbortSignal, markFirstToken: () => void, markAlive: () => void) => Promise<T>,
  bounds: ProviderDeadlineBounds,
  parentSignal?: AbortSignal,
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const armed = armProviderDeadlines(bounds, parentSignal, reject);
    run(armed.signal, armed.markFirstToken, armed.markAlive).then(
      (value) => {
        armed.release();
        resolve(value);
      },
      (error: unknown) => {
        armed.abort(error);
        armed.release();
        reject(armed.expiry() ?? error);
      },
    );
  });
}

/**
 * The turn elapsed that the caller's own grant implies.
 *
 * `bounds.firstTokenMs` reaching this seam is already `firstTokenDeadlineMs`
 * of the turn's elapsed time, so it IS what is left of the turn's first-token
 * budget. Reading it back as an elapsed lets the two budget helpers below
 * answer for a retry exactly as they answer for a rotation, without this seam
 * having to be handed the turn's clock, and without a retry ever being granted
 * more than the single attempt the caller had already paid for.
 */
function impliedTurnElapsedMs(
  grantedFirstTokenMs: number,
  sinceStartMs: number,
  deadlines: FirstTokenDeadlines,
): number {
  return deadlines.turnMs - grantedFirstTokenMs + sinceStartMs;
}

/**
 * Classes `classifyError` calls retryable that a SAME-ROUTE retry cannot fix.
 *
 * `retryable` answers a broader question than this seam asks. `withRetry` may
 * retry a 401 because the layer around it can refresh a credential, and a
 * `context_overflow` because it shrinks `maxTokensOverride` first. This seam
 * re-sends the identical request on the identical route with the identical
 * key, so both are a guaranteed second failure that spends the turn's
 * first-token budget and buys the user nothing.
 */
const NEVER_RETRY_SAME_ROUTE: ReadonlySet<ErrorCategory> = new Set<ErrorCategory>([
  'auth',
  'context_overflow',
]);

interface SameRouteRetryState {
  attempt: number;
  expired: boolean;
  aborted: boolean;
  grantedFirstTokenMs: number | undefined;
  elapsedMs: number;
  deadlines: FirstTokenDeadlines;
}

/** How long to wait before retrying the same route, or `null` to give up. */
function sameRouteRetryDelayMs(error: unknown, state: SameRouteRetryState): number | null {
  if (state.expired || state.aborted) return null;
  const classified = classifyError(error);
  if (!classified.retryable) return null;
  if (NEVER_RETRY_SAME_ROUTE.has(classified.category)) return null;
  const maxAttempts =
    classified.category === 'server_overload'
      ? MAX_OVERLOAD_RETRIES
      : MAX_SAME_ROUTE_RETRY_ATTEMPTS;
  if (state.attempt >= maxAttempts) return null;

  const requestedByProvider = classified.retryAfterSeconds !== undefined;
  if (retryAfterExceedsCeiling(classified.retryAfterSeconds)) return null;
  const computedMs = computeDelay(
    state.attempt,
    classified.retryAfterSeconds,
    BASE_DELAY_MS,
    MAX_BACKOFF_MS,
  );
  const delayMs = requestedByProvider ? computedMs : Math.min(computedMs, MAX_BACKOFF_MS);
  if (state.grantedFirstTokenMs === undefined) return delayMs;

  const turnElapsedMs = impliedTurnElapsedMs(
    state.grantedFirstTokenMs,
    state.elapsedMs,
    state.deadlines,
  );
  if (!hasFirstTokenBudgetLeft(turnElapsedMs, state.deadlines)) return null;
  // A wait that leaves less than a child deadline behind buys the user nothing
  // but a slower failure, so it is not a retry worth taking.
  const roomMs = state.deadlines.turnMs - turnElapsedMs - MIN_CHILD_DEADLINE_MS;
  if (roomMs <= 0) return null;
  if (requestedByProvider && delayMs > roomMs) return null;
  return Math.min(delayMs, roomMs);
}

/**
 * Start a provider stream, retrying the SAME route while nothing has reached
 * the client.
 *
 * `bounds.firstTokenMs` is a grant sized on `bounds.firstTokenDeadlines`,
 * which the caller takes from `firstTokenDeadlinesFor` for the attempt's model
 * and effort, so a retry here answers to the same turn budget as the grant.
 *
 * `startProviderStream` peeks the first chunk and throws when it is an error,
 * so the catch below is reached only on an attempt that emitted nothing. That
 * makes it the one place a transient 529 or 503 can be re-tried on the route
 * the user actually chose, instead of costing them a rotation onto a worse
 * model. Once the peek succeeds the attempt is committed: failures from there
 * on flow out of the iterator untouched.
 */
export async function startProviderStreamWithinTurnDeadlines(
  adapter: ProviderAdapter,
  chatRequest: ChatRequest,
  signal: AbortSignal,
  mapError: (chunk: Extract<StreamChunk, { type: 'error' }>) => Error,
  bounds: ProviderDeadlineBounds,
): Promise<AsyncIterable<StreamChunk>> {
  const startedAt = Date.now();
  const model = bounds.model ?? chatRequest.model;
  const deadlines = bounds.firstTokenDeadlines ?? firstTokenDeadlinesFor(undefined, undefined);
  const grantedFirstTokenMs = bounds.firstTokenMs;

  for (let attempt = 1; ; attempt++) {
    const sinceStartMs = Date.now() - startedAt;
    const armed = armProviderDeadlines(
      {
        ...bounds,
        model,
        ...(grantedFirstTokenMs !== undefined
          ? {
              firstTokenMs: Math.min(
                grantedFirstTokenMs,
                firstTokenDeadlineMs(
                  impliedTurnElapsedMs(grantedFirstTokenMs, sinceStartMs, deadlines),
                  deadlines,
                ),
              ),
            }
          : {}),
        ...(bounds.streamMs !== undefined
          ? {
              streamMs: Math.min(
                bounds.streamMs,
                nestedDeadlineMs(bounds.streamMs, bounds.streamMs, sinceStartMs),
              ),
            }
          : {}),
      },
      signal,
    );
    let chunks: AsyncIterable<StreamChunk>;
    try {
      chunks = await startProviderStream(adapter, chatRequest, armed.signal, mapError);
    } catch (error) {
      armed.abort(error);
      armed.release();
      const failure = armed.expiry() ?? error;
      const delayMs = sameRouteRetryDelayMs(failure, {
        attempt,
        expired: armed.expiry() !== undefined,
        aborted: signal.aborted,
        grantedFirstTokenMs,
        elapsedMs: Date.now() - startedAt,
        deadlines,
      });
      if (delayMs === null) throw failure;
      try {
        await sleep(delayMs, signal);
      } catch {
        throw failure;
      }
      continue;
    }
    armed.markFirstToken();
    return {
      async *[Symbol.asyncIterator](): AsyncIterator<StreamChunk> {
        try {
          for await (const chunk of chunks) yield chunk;
        } catch (error) {
          throw armed.expiry() ?? error;
        } finally {
          armed.release();
        }
      },
    };
  }
}

/**
 * The same rule for work that no turn above it can retry or move to another
 * route: a coding turn, a scheduled run, a review. A refusal it can wait out is
 * asked again before anything has been produced. Not for a person watching a
 * reply, who should read the refusal instead of waiting on it.
 */
export function withSameRouteRetry(adapter: ProviderAdapter): ProviderAdapter {
  return {
    ...adapter,
    stream: (request, signal) =>
      streamWithSameRouteRetry(
        adapter.stream(request, signal),
        () => adapter.stream(request, signal),
        signal,
      ),
  };
}

async function* streamWithSameRouteRetry(
  firstAttempt: AsyncIterable<StreamChunk>,
  askAgain: () => AsyncIterable<StreamChunk>,
  signal: AbortSignal,
): AsyncIterable<StreamChunk> {
  let source = firstAttempt;
  for (let attempt = 1; ; attempt += 1) {
    const chunks = source[Symbol.asyncIterator]();
    const first = await chunks.next();
    if (first.done) return;
    if (first.value.type === 'error') {
      const delayMs = sameRouteRetryDelayMs(toUpstreamError(first.value), {
        attempt,
        expired: false,
        aborted: signal.aborted,
        grantedFirstTokenMs: undefined,
        elapsedMs: 0,
        deadlines: firstTokenDeadlinesFor(undefined, undefined),
      });
      const waited =
        delayMs !== null &&
        (await sleep(delayMs, signal).then(
          () => true,
          () => false,
        ));
      if (waited) {
        await chunks.return?.();
        source = askAgain();
        continue;
      }
    }
    yield first.value;
    yield* { [Symbol.asyncIterator]: () => chunks };
    return;
  }
}

export async function* markFirstProviderChunk(
  chunks: AsyncIterable<StreamChunk>,
  markFirstToken: () => void,
): AsyncIterable<StreamChunk> {
  let marked = false;
  for await (const chunk of chunks) {
    if (!marked) {
      marked = true;
      markFirstToken();
    }
    yield chunk;
  }
}
