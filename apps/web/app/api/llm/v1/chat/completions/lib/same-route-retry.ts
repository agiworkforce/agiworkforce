import 'server-only';

import type { ProviderAdapter, StreamChunk } from '@agiworkforce/types';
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
import { MIN_CHILD_DEADLINE_MS } from '@/lib/deadline-policy';
import { toUpstreamError } from './adapter-errors';

/**
 * Attempts a same-route retry may spend on a retryable class that is not
 * `server_overload`, which gets `MAX_OVERLOAD_RETRIES` instead. Counts
 * attempts, not retries: 2 means one try and one retry.
 */
export const MAX_SAME_ROUTE_RETRY_ATTEMPTS = 2;

/**
 * How long a short call may keep waiting for a busy provider when somebody or
 * something is waiting on it: a safety check, a title, a summary, an embedding.
 */
const SHORT_CALL_RETRY_WINDOW_MS = 10_000;

/**
 * What must be left for the answer after a long wait the provider named; after a
 * shorter one, as much as was waited. A request sent with a second to go is paid
 * for and then cut off.
 */
const ANSWER_ROOM_AFTER_NAMED_WAIT_MS = 5_000;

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

/**
 * How long to wait before asking the same route again, or `null` to give up.
 * `attempt` counts the tries already made and `roomMs` is what the caller can
 * still spend, a further attempt included; absent, only the shared ceiling on a
 * named wait applies.
 */
export function sameRouteRetryDelayMs(
  error: unknown,
  { attempt, roomMs }: { attempt: number; roomMs?: number | undefined },
): number | null {
  const classified = classifyError(error);
  if (!classified.retryable || classified.sameRouteSpent) return null;
  if (NEVER_RETRY_SAME_ROUTE.has(classified.category)) return null;
  const maxAttempts =
    classified.category === 'server_overload'
      ? MAX_OVERLOAD_RETRIES
      : MAX_SAME_ROUTE_RETRY_ATTEMPTS;
  if (attempt >= maxAttempts) return null;

  const requestedByProvider = classified.retryAfterSeconds !== undefined;
  if (retryAfterExceedsCeiling(classified.retryAfterSeconds)) return null;
  const computedMs = computeDelay(
    attempt,
    classified.retryAfterSeconds,
    BASE_DELAY_MS,
    MAX_BACKOFF_MS,
  );
  const delayMs = requestedByProvider ? computedMs : Math.min(computedMs, MAX_BACKOFF_MS);
  if (roomMs === undefined) return delayMs;

  // A wait that leaves less than a child deadline behind buys the user nothing
  // but a slower failure, so it is not a retry worth taking.
  const answerRoomMs = requestedByProvider
    ? Math.max(MIN_CHILD_DEADLINE_MS, Math.min(delayMs, ANSWER_ROOM_AFTER_NAMED_WAIT_MS))
    : MIN_CHILD_DEADLINE_MS;
  const waitRoomMs = roomMs - answerRoomMs;
  if (waitRoomMs <= 0) return null;
  if (requestedByProvider && delayMs > waitRoomMs) return null;
  return Math.min(delayMs, waitRoomMs);
}

/** Wait out a refusal the same route may still answer. False means report it now. */
export async function waitForSameRoute(
  error: unknown,
  state: { attempt: number; roomMs?: number | undefined },
  signal?: AbortSignal,
): Promise<boolean> {
  if (signal?.aborted) return false;
  const delayMs = sameRouteRetryDelayMs(error, state);
  if (delayMs === null) return false;
  return sleep(delayMs, signal).then(
    () => true,
    () => false,
  );
}

function roomLeft(withinMs: number | undefined, startedAt: number): number | undefined {
  return withinMs === undefined ? undefined : withinMs - (Date.now() - startedAt);
}

/**
 * The chat's rule for a call that no turn above it can retry or move to another
 * route: a coding turn, a scheduled run, a review, a safety check. A refusal it
 * can wait out is asked again before anything has been produced. `withinMs`
 * bounds the waiting for a call that is itself waited on; without it a named
 * wait of up to half a minute is taken.
 */
export function withSameRouteRetry<Adapter extends Pick<ProviderAdapter, 'stream'>>(
  adapter: Adapter,
  { withinMs }: { withinMs?: number } = {},
): Adapter {
  return {
    ...adapter,
    stream: (request, signal) =>
      streamWithSameRouteRetry(
        adapter.stream(request, signal),
        () => adapter.stream(request, signal),
        signal,
        withinMs,
      ),
  };
}

/** `withSameRouteRetry` for a call something is waiting on. */
export function withShortCallRetry(adapter: ProviderAdapter): ProviderAdapter {
  return withSameRouteRetry(adapter, { withinMs: SHORT_CALL_RETRY_WINDOW_MS });
}

async function* streamWithSameRouteRetry(
  firstAttempt: AsyncIterable<StreamChunk>,
  askAgain: () => AsyncIterable<StreamChunk>,
  signal: AbortSignal,
  withinMs: number | undefined,
): AsyncIterable<StreamChunk> {
  const startedAt = Date.now();
  let source = firstAttempt;
  for (let attempt = 1; ; attempt += 1) {
    const chunks = source[Symbol.asyncIterator]();
    const first = await chunks.next();
    if (first.done) return;
    if (
      first.value.type === 'error' &&
      (await waitForSameRoute(
        toUpstreamError(first.value),
        { attempt, roomMs: roomLeft(withinMs, startedAt) },
        signal,
      ))
    ) {
      await chunks.return?.();
      source = askAgain();
      continue;
    }
    yield first.value;
    yield* { [Symbol.asyncIterator]: () => chunks };
    return;
  }
}

/** The same rule for a call that answers all at once, such as an embedding. */
export async function callWithSameRouteRetry<T>(
  call: () => Promise<T>,
  withinMs: number = SHORT_CALL_RETRY_WINDOW_MS,
): Promise<T> {
  const startedAt = Date.now();
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await call();
    } catch (error) {
      const state = { attempt, roomMs: roomLeft(withinMs, startedAt) };
      if (!(await waitForSameRoute(error, state))) throw error;
    }
  }
}
