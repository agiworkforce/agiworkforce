import type { RunningChatReference } from '@agiworkforce/cloud-contracts';
import { classifyManagedQuotaErrorCode, formatUsageResetIn } from '@agiworkforce/types';
import {
  freeUsageLimitMessage,
  statableRetryAfterSeconds,
  statedWait,
  withoutExternalPurchaseSteering,
} from '@/services/failureCopy';

interface StreamErrorLikeMetadata {
  streamError?: unknown;
  finishReason?: unknown;
  agentActivity?: unknown;
}

interface MessageStreamErrorLike {
  metadata?: StreamErrorLikeMetadata | Record<string, unknown>;
}

export interface StreamFailure {
  message: string;
  code?: string;
  retryable?: boolean;
  retryAfterSeconds?: number;
  requestId?: string;
  /** When a spent allowance comes back (`error.resets_at`); the notice words it when it renders. */
  resetsAt?: string;
  /** On a refusal because another answer runs: the chat to open and stop it in. */
  runningChat?: RunningChatReference;
  /** `error.context_window` of a `context_window_full` refusal, kept so the card survives a reload. */
  contextWindow?: { continue_with_summary: boolean; show_upgrade_cta: boolean };
}

/**
 * The gateway sends the wait it was given and the id it logged on the same
 * frame as the sentence. Dropping either leaves a reader with nothing to tell
 * support and no idea when the window reopens, so both are read here rather
 * than at each of the two call sites that ingest the frame.
 */
function readableTime(raw: unknown): string | undefined {
  return typeof raw === 'string' && Number.isFinite(Date.parse(raw)) ? raw : undefined;
}

export function parseStreamFailure(raw: unknown): StreamFailure | undefined {
  if (typeof raw === 'string') {
    return raw ? { message: withoutExternalPurchaseSteering(raw) } : undefined;
  }
  if (!raw || typeof raw !== 'object') return undefined;
  const frame = raw as Record<string, unknown>;
  const sent = frame['message'];
  if (typeof sent !== 'string' || !sent) return undefined;
  const code = frame['code'];
  const retryable = frame['retryable'];
  const retryAfterSeconds = statableRetryAfterSeconds(frame['retryAfterSeconds']);
  const message =
    freeUsageLimitMessage({ code: typeof code === 'string' ? code : null, retryAfterSeconds }) ??
    withoutExternalPurchaseSteering(sent);
  const requestId = frame['requestId'];
  const resetsAt = readableTime(frame['resetsAt'] ?? frame['resets_at']);
  return {
    message,
    ...(typeof code === 'string' ? { code } : {}),
    ...(typeof retryable === 'boolean' ? { retryable } : {}),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    ...(typeof requestId === 'string' && requestId ? { requestId } : {}),
    ...(resetsAt ? { resetsAt } : {}),
  };
}

/**
 * A provider that closes its stream cleanly with nothing in it produced no
 * answer, and this surface says so in the words the web app uses for the same
 * condition rather than naming the transport the reader never chose.
 */
export const EMPTY_RESPONSE_FAILURE: StreamFailure = {
  message: 'The model finished without returning a response. Try again.',
  code: 'empty_response',
  retryable: true,
};

/**
 * A sentence that already says when to come back ("Try again in about 11
 * hours."). It must name a time: the server's "Wait for the reset." says
 * nothing about when.
 */
const SAYS_WHEN = /\b(?:resets?|again in|in about|until)\b[^.]*\d/i;
const NO_FAILURE_NAMED = "This turn didn't complete. No response was received.";
const PARTIAL_PREFIX = 'Response may be incomplete';

function failedActivityMessage(meta: StreamErrorLikeMetadata | undefined): string | undefined {
  const activity = meta?.agentActivity;
  if (!activity || typeof activity !== 'object') return undefined;
  const { status, entries } = activity as { status?: unknown; entries?: unknown };
  if (status !== 'failed' || !Array.isArray(entries)) return undefined;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index] as { kind?: unknown; message?: unknown } | null;
    if (entry?.kind === 'error' && typeof entry.message === 'string' && entry.message.trim()) {
      return entry.message.trim();
    }
  }
  return undefined;
}

export function hasMessageStreamError(message: MessageStreamErrorLike | undefined | null): boolean {
  if (!message) return false;
  const meta = message.metadata as StreamErrorLikeMetadata | undefined;
  if (meta?.finishReason === 'error') return true;
  const streamError = meta?.streamError;
  if (typeof streamError === 'string' && streamError.length > 0) return true;
  if (streamError && typeof streamError === 'object') {
    const msg = (streamError as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.length > 0) return true;
  }
  return failedActivityMessage(meta) !== undefined;
}

export function getMessageStreamErrorMessage(
  message: MessageStreamErrorLike | undefined | null,
): string | undefined {
  if (!message) return undefined;
  const meta = message.metadata as StreamErrorLikeMetadata | undefined;
  const streamError = meta?.streamError;
  if (typeof streamError === 'string' && streamError.length > 0) return streamError;
  if (streamError && typeof streamError === 'object') {
    const msg = (streamError as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.length > 0) return msg;
  }
  return failedActivityMessage(meta);
}

export interface TurnOutputSignals {
  content: string;
  toolCallCount: number;
  generatedFileCount: number;
  interactiveCardCount: number;
  hasResearchRun: boolean;
  hasStreamError: boolean;
}

/**
 * A Deep Research turn paused for plan approval streams a plan and no prose, so
 * counting only text would report the paused plan as an empty response.
 */
export function turnProducedNothing(signals: TurnOutputSignals): boolean {
  return (
    !signals.content.trim() &&
    signals.toolCallCount === 0 &&
    signals.generatedFileCount === 0 &&
    signals.interactiveCardCount === 0 &&
    !signals.hasResearchRun &&
    !signals.hasStreamError
  );
}

export function getMessageStreamErrorCode(
  message: MessageStreamErrorLike | undefined | null,
): string | undefined {
  const streamError = (message?.metadata as StreamErrorLikeMetadata | undefined)?.streamError;
  if (streamError && typeof streamError === 'object') {
    const code = (streamError as { code?: unknown }).code;
    if (typeof code === 'string' && code.length > 0) return code;
  }
  return undefined;
}

export function getMessageStreamErrorRetryAfter(
  message: MessageStreamErrorLike | undefined | null,
): number | undefined {
  const streamError = (message?.metadata as StreamErrorLikeMetadata | undefined)?.streamError;
  if (!streamError || typeof streamError !== 'object') return undefined;
  return statableRetryAfterSeconds(
    (streamError as { retryAfterSeconds?: unknown }).retryAfterSeconds,
  );
}

export function getMessageStreamErrorResetsAt(
  message: MessageStreamErrorLike | undefined | null,
): string | undefined {
  const streamError = (message?.metadata as StreamErrorLikeMetadata | undefined)?.streamError;
  if (!streamError || typeof streamError !== 'object') return undefined;
  return readableTime((streamError as { resetsAt?: unknown }).resetsAt);
}

export function getMessageStreamErrorReference(
  message: MessageStreamErrorLike | undefined | null,
): string | undefined {
  const streamError = (message?.metadata as StreamErrorLikeMetadata | undefined)?.streamError;
  if (!streamError || typeof streamError !== 'object') return undefined;
  const requestId = (streamError as { requestId?: unknown }).requestId;
  return typeof requestId === 'string' && requestId ? requestId : undefined;
}

/**
 * The one sentence a failed turn ends on. The "Response may be incomplete"
 * prefix marks partial text only; a turn that produced nothing gets the
 * gateway's sentence alone.
 *
 * The wait is stated only when the sentence itself names no figure, because the
 * gateway already inlines one whenever a provider supplied it. Failing a wait,
 * a spent allowance's reset time is stated unless the sentence already says
 * when to come back; it is worded when the notice renders, so a reopened chat
 * says how long is left rather than how long was.
 * The id is appended only when the server logged one.
 */
export function streamFailureNoticeText(
  message: (MessageStreamErrorLike & { content?: string }) | undefined | null,
  now: number = Date.now(),
): string {
  const detail = getMessageStreamErrorMessage(message);
  const hasPartialText = Boolean(message?.content?.trim());
  const base = detail
    ? hasPartialText
      ? `${PARTIAL_PREFIX}: ${detail}`
      : detail
    : hasPartialText
      ? PARTIAL_PREFIX
      : NO_FAILURE_NAMED;
  const wait = statedWait(getMessageStreamErrorRetryAfter(message));
  const reset = wait ? null : formatUsageResetIn(getMessageStreamErrorResetsAt(message), now);
  const withWait =
    wait && !/\d/.test(base)
      ? `${base} Try again in ${wait}.`
      : reset && !SAYS_WHEN.test(base)
        ? `${base} ${reset}.`
        : base;
  const reference = getMessageStreamErrorReference(message);
  return reference ? `${withWait} Reference: ${reference}` : withWait;
}

/**
 * A failure that is a spent allowance with a reset time and no lighter model to
 * switch to. Retrying cannot help it, and the usage notice above the composer
 * already says when it ends, so the thread does not repeat it as a red failure
 * (mobile/VQ-2).
 */
export function isUsageLimitStreamFailure(
  message: MessageStreamErrorLike | undefined | null,
): boolean {
  const block = classifyManagedQuotaErrorCode(getMessageStreamErrorCode(message));
  return block !== null && block.showResetTime && !block.suggestStandardModel;
}

/** The chat a refusal named as the one that is running, for a way there. */
export function runningChatOf(
  message: MessageStreamErrorLike | undefined | null,
): RunningChatReference | undefined {
  const streamError = (message?.metadata as StreamErrorLikeMetadata | undefined)?.streamError;
  if (!streamError || typeof streamError !== 'object') return undefined;
  const conversationId = (streamError as Partial<StreamFailure>).runningChat?.conversationId;
  return typeof conversationId === 'string' && conversationId ? { conversationId } : undefined;
}
