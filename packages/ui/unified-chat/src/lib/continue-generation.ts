/** The turn's time ran out after part of the answer was written; Continue picks it up. */
export const TIME_LIMIT_FINISH_REASON = 'time_limit';

/**
 * A plan limit stopped the turn between steps. The work so far is kept and
 * Continue picks it up once the limit allows, or after credits or an upgrade.
 */
export const USAGE_LIMIT_FINISH_REASON = 'usage_limit';

const LENGTH_FINISH_REASONS: ReadonlySet<string> = new Set(['length', 'max_tokens']);

/** The one line a reader sees above Continue when an answer reached its output limit. */
export const LENGTH_LIMIT_NOTICE = 'Length limit reached.';

const CONTINUABLE_FINISH_REASONS = new Set([
  ...LENGTH_FINISH_REASONS,
  'stopped',
  'pause_turn',
  TIME_LIMIT_FINISH_REASON,
  USAGE_LIMIT_FINISH_REASON,
]);

export function isContinuableFinishReason(reason: unknown): boolean {
  return typeof reason === 'string' && CONTINUABLE_FINISH_REASONS.has(reason);
}

/** The answer reached its output-token ceiling while the model still had more to write. */
export function isLengthFinishReason(reason: unknown): boolean {
  return typeof reason === 'string' && LENGTH_FINISH_REASONS.has(reason);
}

export interface ContinuableMessageLike {
  role?: string;
  content?: string;
  isStreaming?: boolean;
  error?: unknown;
  metadata?: { finishReason?: unknown } | Record<string, unknown>;
}

/**
 * A failed turn persists a single zero-width space as its content, and
 * String.trim does not remove U+200B - it is not Unicode White_Space. A bare
 * trim therefore reads an empty failed turn as having content.
 */
export function hasVisibleContent(content: string | undefined | null): boolean {
  return (
    typeof content === 'string' && content.replace(/[\u200B-\u200D\uFEFF]/g, '').trim().length > 0
  );
}

export function isMessageContinuable(message: ContinuableMessageLike | undefined | null): boolean {
  if (!message) return false;
  if (message.role !== 'assistant') return false;
  if (message.isStreaming) return false;
  if (message.error) return false;
  if (!hasVisibleContent(message.content)) return false;
  const finishReason = (message.metadata as { finishReason?: unknown } | undefined)?.finishReason;
  if (typeof finishReason === 'string' && finishReason.length > 0) {
    return isContinuableFinishReason(finishReason);
  }
  return looksTruncated(message.content);
}

export function isLengthLimitedMessage(
  message: ContinuableMessageLike | undefined | null,
): boolean {
  if (!isMessageContinuable(message)) return false;
  return isLengthFinishReason(
    (message?.metadata as { finishReason?: unknown } | undefined)?.finishReason,
  );
}

export interface StreamErrorInfo {
  message: string;
  code?: string;
  retryable?: boolean;
  // Both are the sender's own statement; a runtime that has neither sends neither.
  retryAfterSeconds?: number;
  requestId?: string;
}

export interface StreamErrorMessageLike {
  metadata?: { streamError?: unknown; finishReason?: unknown } | Record<string, unknown>;
}

export function hasStreamError(message: StreamErrorMessageLike | undefined | null): boolean {
  if (!message) return false;
  const meta = message.metadata as { streamError?: unknown; finishReason?: unknown } | undefined;
  if (meta?.finishReason === 'error') return true;
  const streamError = meta?.streamError;
  if (typeof streamError === 'string') return streamError.length > 0;
  if (streamError && typeof streamError === 'object') {
    const msg = (streamError as { message?: unknown }).message;
    return typeof msg === 'string' && msg.length > 0;
  }
  return false;
}

export function getStreamErrorMessage(
  message: StreamErrorMessageLike | undefined | null,
): string | undefined {
  if (!message) return undefined;
  const meta = message.metadata as { streamError?: unknown; finishReason?: unknown } | undefined;
  const streamError = meta?.streamError;
  if (typeof streamError === 'string' && streamError.length > 0) return streamError;
  if (streamError && typeof streamError === 'object') {
    const msg = (streamError as { message?: unknown }).message;
    if (typeof msg === 'string' && msg.length > 0) return msg;
  }
  if (meta?.finishReason === 'error') return undefined;
  return undefined;
}

// A reference is an opaque id; anything else is not shown as one.
const STREAM_ERROR_REFERENCE = /^[A-Za-z0-9._:-]{4,128}$/;

export function getStreamErrorReference(
  message: StreamErrorMessageLike | undefined | null,
): string | undefined {
  const meta = message?.metadata as { streamError?: unknown } | undefined;
  const streamError = meta?.streamError;
  if (!streamError || typeof streamError !== 'object') return undefined;
  const requestId = (streamError as { requestId?: unknown }).requestId;
  return typeof requestId === 'string' && STREAM_ERROR_REFERENCE.test(requestId)
    ? requestId
    : undefined;
}

/** The failure sentence a reader sees, with the reference support can look up. */
export function getStreamErrorNotice(
  message: StreamErrorMessageLike | undefined | null,
): string | undefined {
  const sentence = getStreamErrorMessage(message);
  if (sentence === undefined) return undefined;
  const reference = getStreamErrorReference(message);
  return reference ? `${sentence} Reference: ${reference}` : sentence;
}

export const CONTINUE_GENERATION_INSTRUCTION =
  'Continue your previous response from exactly where it left off. ' +
  'That response is your own unfinished answer, stopped only by a length limit, so treat it ' +
  'as correct and complete it rather than commenting on it, judging it, or starting over. ' +
  'Do not repeat any earlier content, do not restart the answer, and do not add any preamble ' +
  'or acknowledgement, output only the direct continuation. If the response was cut off ' +
  'mid-sentence, mid-word, or mid-code-block, resume at that exact point with no extra space. ' +
  'If it was cut off right before a new list item, heading, table row, code fence, or display ' +
  'equation, start the continuation with a blank line before that block, exactly as you would ' +
  'have written it without the interruption.';

const SENTENCE_ENDINGS = /[.!?:;)\]}"'\u2019\u201d*_|`>-]$/u;

const NON_PROSE_LINE = /^\s*(?:[-*+]\s|\d+[.)]\s|#{1,6}\s|>|\||```|~~~)/;

/**
 * Whether a finished answer reads as cut off. A provider can end a turn
 * mid-sentence and still report `stop`: the observed case ended on "ensures
 * continuous nighttime luminosity" with finish_reason stop and stopReason
 * end-turn, so nothing in the protocol said the answer was incomplete and the
 * reader was left with no way to ask for the rest.
 *
 * Only prose is judged. A list, a heading, a table row or a code line routinely
 * ends without punctuation and is not evidence of anything.
 */
export function looksTruncated(content: string | undefined | null): boolean {
  if (typeof content !== 'string') return false;
  const trimmed = content.trimEnd();
  if (!trimmed) return false;

  const fences = trimmed.match(/^\s{0,3}(?:```|~~~)/gm);
  if (fences && fences.length % 2 === 1) return true;

  const lastLine = trimmed.slice(trimmed.lastIndexOf('\n') + 1).trim();
  if (!lastLine || NON_PROSE_LINE.test(lastLine)) return false;
  const lastClause = lastLine.replace(/^.*[.!?]\s+/u, '');
  if (lastClause.split(/\s+/).length < 4) return false;

  return !SENTENCE_ENDINGS.test(lastLine);
}
