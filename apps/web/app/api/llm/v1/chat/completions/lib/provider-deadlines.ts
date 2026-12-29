import 'server-only';

import type { ChatRequest, ProviderAdapter, StreamChunk } from '@agiworkforce/types';
import {
  DURABLE_STREAM_SILENCE_DEADLINE_MS,
  FIRST_TOKEN_FAILOVER_RESERVE_MS,
  PROVIDER_FIRST_TOKEN_DEADLINE_MS,
  REASONING_FIRST_TOKEN_CEILING_MS,
  TURN_FIRST_TOKEN_BUDGET_MS,
  nestedDeadlineMs,
  reasoningFirstTokenExtensionMs,
} from '@/lib/deadline-policy';
import { startProviderStream } from './adapter-factory';
import { waitForSameRoute } from './same-route-retry';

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

/**
 * The first-token deadlines of a run nobody waits for, such as a schedule: the longest silence
 * any model is allowed, since ending a step that is still working loses the whole run. The wait
 * for a provider that shows no sign of life stays short.
 */
export const UNREAD_RUN_FIRST_TOKEN_DEADLINES: FirstTokenDeadlines = {
  providerMs: REASONING_FIRST_TOKEN_CEILING_MS,
  turnMs: REASONING_FIRST_TOKEN_CEILING_MS + FIRST_TOKEN_FAILOVER_RESERVE_MS,
};

/**
 * How long an answer that nobody reads may send nothing before it is ended and the plan's place is
 * free again: the silence this model is allowed before the first word of a turn, when somebody waits
 * for it. With tools, the longest gap a tool call may leave between two frames.
 */
export function unreadSilenceMs(turn: {
  model: string | null | undefined;
  effort: string | null | undefined;
  usesTools: boolean;
}): number {
  const { turnMs } = firstTokenDeadlinesFor(turn.model, turn.effort);
  return turn.usesTools ? Math.max(turnMs, DURABLE_STREAM_SILENCE_DEADLINE_MS) : turnMs;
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
  // Also with less time left than a first word may take: a provider that never answers must not hold
  // all of it.
  const connectBounded =
    bounds.connectMs !== undefined &&
    bounds.firstTokenMs !== undefined &&
    bounds.connectMs < Math.min(bounds.firstTokenMs, bounds.streamMs ?? Infinity);
  if (connectBounded) armFirstToken(bounds.connectMs as number);
  else if (firstTokenBounded) armFirstToken(bounds.firstTokenMs as number);
  const markAlive = (): void => {
    if (alive) return;
    alive = true;
    if (!connectBounded || firstTokenTimer === undefined) return;
    clearTimeout(firstTokenTimer);
    firstTokenTimer = undefined;
    if (firstTokenBounded) armFirstToken(bounds.firstTokenMs as number);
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
      if (armed.expiry() !== undefined) throw failure;
      const roomMs =
        grantedFirstTokenMs === undefined
          ? undefined
          : deadlines.turnMs -
            impliedTurnElapsedMs(grantedFirstTokenMs, Date.now() - startedAt, deadlines);
      if (!(await waitForSameRoute(failure, { attempt, roomMs }, signal))) throw failure;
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
