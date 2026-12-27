import {
  CONTEXT_WINDOW_FULL_CODE,
  isContextWindowFullCode,
  isSafetyStopErrorCode,
  SAFETY_DECLINED_ANSWER,
} from '@agiworkforce/types';
import { isAnswerDeleted } from '@agiworkforce/cloud-contracts';
import { translateUi, translateUiPlural } from '@agiworkforce/ui/translate';
import { FREE_QUOTA_EXHAUSTED_CODE } from '@/features/models/lib/free-quota-types';
import {
  hasStreamError,
  hasVisibleContent,
  isMessageContinuable,
  type ContinuableMessageLike,
} from './continue-generation';

/**
 * The fields these checks read, so a transcript row of either message shape
 * (the shared ChatMessage or the web bubble's own) can be judged.
 */
export interface TurnMessage extends ContinuableMessageLike {
  id?: string;
  role: string;
  content: string;
  createdAt?: string | Date;
}

/**
 * A safety refusal: the provider's safety layer stopped the response.
 * Reaches this surface as `metadata.finishReason` 'refusal' (the canonical
 * StreamChunkStop member, emitted on the legacy web wire as the literal
 * reason) or 'content_filter' (the OpenAI wire vocabulary on the
 * passthrough path). Distinct from streamError (transport/provider failure)
 * and from continuable truncation, it gets its own honest notice, never a
 * generic error and never a silent stop.
 */
export function isRefusalFinish(message: TurnMessage | undefined | null): boolean {
  const reason = (message?.metadata as { finishReason?: unknown } | undefined)?.finishReason;
  return reason === 'refusal' || reason === 'content_filter';
}

/**
 * A turn the provider's safety layer blocked before any content, saved before
 * the server ended such turns as a declined answer: an empty reply carrying a
 * structured block code (`isSafetyStopErrorCode`, the same rule the history a
 * later turn sends uses). It was never a failure, and resending it gets the
 * same answer.
 */
export function isSafetyDeclinedTurn(message: TurnMessage | undefined | null): boolean {
  if (message?.role !== 'assistant' || message.isStreaming) return false;
  if (hasVisibleContent(message.content)) return false;
  const metadata = message.metadata as
    { streamError?: { code?: unknown }; errorCode?: unknown } | undefined;
  return (
    isSafetyStopErrorCode(metadata?.streamError?.code) || isSafetyStopErrorCode(metadata?.errorCode)
  );
}

type SafetyDeclinedActivity =
  { status?: unknown; entries?: unknown; taskState?: unknown; stopReason?: unknown } | undefined;

function settledDeclinedActivity(activity: SafetyDeclinedActivity): SafetyDeclinedActivity {
  if (!activity || typeof activity !== 'object') return activity;
  const entries = Array.isArray(activity.entries)
    ? activity.entries.filter((entry) => (entry as { kind?: unknown } | null)?.kind !== 'error')
    : activity.entries;
  return {
    ...activity,
    entries,
    ...(activity.status === 'failed' ? { status: 'completed' } : {}),
    ...(activity.taskState === 'failed' ? { taskState: 'ready_for_review' } : {}),
    ...(activity.stopReason === 'refusal' ? { stopReason: 'end-turn' } : {}),
  };
}

/**
 * The same row as a server writes it now: the declined sentence in the
 * assistant's voice, finished like any answer, with no failure on it. Applied
 * where stored rows become transcript rows, so a chat saved before the change
 * reloads exactly as a new one shows, with no "failed" and no Retry.
 */
export function presentSafetyDeclinedTurn<T extends TurnMessage>(message: T): T {
  if (!isSafetyDeclinedTurn(message)) return message;
  const metadata = { ...(message.metadata as Record<string, unknown> | undefined) };
  delete metadata['streamError'];
  delete metadata['errorCode'];
  delete metadata['errorRequestId'];
  metadata['truncated'] = false;
  metadata['finishReason'] = 'stop';
  if (metadata['agentActivity']) {
    metadata['agentActivity'] = settledDeclinedActivity(
      metadata['agentActivity'] as SafetyDeclinedActivity,
    );
  }
  return {
    ...message,
    content: translateUi('errors', 'turn.safetyDeclined', SAFETY_DECLINED_ANSWER),
    metadata,
  } as T;
}

/**
 * A user-initiated Stop, not a model or transport failure. Distinct from
 * isIncompleteTurn/hasStreamError so it never borrows their failure wording
 * or styling, see abandonTurn/handleStreamError in useChatStream.ts, which
 * stamp `finishReason: 'stopped'` on abort.
 */
export function isStoppedTurn(message: TurnMessage | undefined | null): boolean {
  if (!message || message.role !== 'assistant' || message.isStreaming) return false;
  const reason = (message.metadata as { finishReason?: unknown } | undefined)?.finishReason;
  return reason === 'stopped';
}

/**
 * A turn that never produced a usable assistant reply: either the user's
 * message is trailing with no assistant row after it (a cloud turn
 * dropped before any row was persisted, not one whose answer was deleted), or the assistant row exists but is
 * marked truncated/error by the server marker or a web-composer error row.
 * Distinct from streamError (additive mid-stream failure with partial content)
 * and refusal, it gets an explicit "didn't complete" affordance with Retry.
 */
export const IMAGE_GENERATION_FAILED_CODE = 'image_generation_failed';

export function isImageGenerationFailure(message: TurnMessage | undefined | null): boolean {
  if (message?.role !== 'assistant' || message.isStreaming) return false;
  const errorCode = (message.metadata as { errorCode?: unknown } | undefined)?.errorCode;
  return errorCode === IMAGE_GENERATION_FAILED_CODE;
}

export function isIncompleteTurn(message: TurnMessage | undefined | null): boolean {
  if (!message) return false;
  if (message.role === 'user') return !isAnswerDeleted(message);
  if (message.role !== 'assistant') return false;
  if (message.error) return true;
  if (isImageGenerationFailure(message)) return true;
  return (message.metadata as { truncated?: unknown } | undefined)?.truncated === true;
}

export type IncompleteTurnCause =
  | 'rateLimit'
  | 'providerOutage'
  | 'timeout'
  | 'modelRestriction'
  | 'contextLength'
  | 'messageLength'
  | 'contextFull'
  | 'outputLimit'
  | 'attachment'
  | 'imageRefused'
  | 'toolCall'
  | 'contentFiltered'
  | 'planRestriction'
  | 'workspacePolicy'
  | 'twoFactorRequired'
  | 'sessionExpired'
  | 'accountLimit'
  | 'sharedFreeAllowance'
  | 'interrupted'
  | 'timeBudget'
  | 'emptyResponse';

const STREAM_INTERRUPTED_CODE = 'stream_interrupted';

/**
 * One row per failure a turn can end on, because a reader who cannot tell an
 * attachment this model cannot read from a conversation that outgrew its
 * context window has no way to pick the move that fixes it. The codes are the
 * ones the gateway emits (`upstream-error-copy.ts`) plus the account-side
 * codes that reach a turn when no paywall slot claimed them first.
 */
export const INCOMPLETE_TURN_CAUSE_BY_ERROR_CODE: Readonly<Record<string, IncompleteTurnCause>> = {
  provider_rate_limited: 'rateLimit',
  provider_quota_exhausted: 'rateLimit',
  free_allowance_exhausted: 'sharedFreeAllowance',
  [STREAM_INTERRUPTED_CODE]: 'interrupted',
  agent_time_budget_reached: 'timeBudget',
  provider_overloaded: 'providerOutage',
  provider_unreachable: 'providerOutage',
  provider_error: 'providerOutage',
  provider_billing_exhausted: 'providerOutage',
  provider_credentials_rejected: 'providerOutage',
  provider_paused_turn: 'providerOutage',
  provider_timeout: 'timeout',
  model_not_found: 'modelRestriction',
  model_not_available: 'planRestriction',
  context_length_exceeded: 'contextLength',
  message_too_long: 'messageLength',
  [CONTEXT_WINDOW_FULL_CODE]: 'contextFull',
  max_output_tokens_exceeded: 'outputLimit',
  attachment_too_large: 'attachment',
  unsupported_attachment: 'attachment',
  provider_refused_image: 'imageRefused',
  tool_call_invalid: 'toolCall',
  content_filter: 'contentFiltered',
  content_blocked: 'contentFiltered',
  provider_rejected_request: 'modelRestriction',
  organization_policy: 'workspacePolicy',
  MFA_REQUIRED: 'twoFactorRequired',
  mfa_required: 'twoFactorRequired',
  session_expired: 'sessionExpired',
  insufficient_credits: 'accountLimit',
  usage_credits_spent: 'accountLimit',
  rolling_five_hour_limit_reached: 'accountLimit',
  rolling_weekly_limit_reached: 'accountLimit',
  flagship_weekly_limit_reached: 'accountLimit',
};

const INCOMPLETE_TURN_MESSAGE_BY_CAUSE: Readonly<Record<IncompleteTurnCause, string>> = {
  rateLimit:
    'This model is receiving too many requests right now. Wait a moment and retry, or switch to another model if your plan has one.',
  providerOutage:
    'The model provider is temporarily unreachable. Retry, or switch to another model if your plan has one.',
  timeout:
    'The model took too long to respond. Retry, or pick a faster model from the model picker.',
  modelRestriction:
    'The selected model could not complete this request. Retry, or choose a different model.',
  contextLength:
    'This conversation is too long for the selected model. Start a new chat, remove some attachments, or choose a model with a larger context window.',
  messageLength:
    'This message is too long for the selected model. Shorten it or send it in parts, or choose a model with a larger context window.',
  contextFull: 'This chat is full. Start a new chat to keep going.',
  outputLimit:
    "The answer reached this model's maximum length and stopped there. Ask for a shorter answer, or split the request.",
  attachment:
    'This model could not read one of the attachments. Remove it, or choose a model that accepts that kind of file.',
  imageRefused:
    'The model could not read an image in this chat. Send a new message to continue without it.',
  toolCall:
    'The model produced a tool call this request could not accept. Retry, or turn off the tools this turn does not need.',
  contentFiltered: "The provider's safety system declined this request.",
  planRestriction:
    'The selected model is not part of your plan. Choose a model your plan includes.',
  workspacePolicy:
    'Your workspace administrator has turned this off for your account. Ask an administrator if you need it.',
  twoFactorRequired:
    'Your workspace requires two-factor authentication. Turn it on in Settings, then retry.',
  sessionExpired: 'Your session ended before this turn finished. Sign in again, then retry.',
  accountLimit:
    'You have reached a usage limit on your account. Open Usage to see when it resets, then retry.',
  sharedFreeAllowance:
    "The free model has used up the allowance everyone on the Free plan shares, so this is not a limit on your account. It resets on the provider's schedule. Try again later, or use your own provider key.",
  interrupted: 'The response was interrupted; what arrived is kept.',
  timeBudget:
    'This answer needed more time than one run allows and stopped before it was written. Retry to start it again.',
  emptyResponse: 'The model returned no response for this turn. Retry, or rephrase your message.',
};

/**
 * A turn refused because the chat reached its plan's context cap. The card
 * above the composer owns its next move (New chat, Upgrade), so the failure
 * row keeps its reason and offers no Retry: a resend is refused the same way.
 */
export function isContextWindowFullTurn(message: TurnMessage | undefined | null): boolean {
  if (message?.role !== 'assistant' || message.isStreaming) return false;
  const errorCode = (message.metadata as { errorCode?: unknown } | undefined)?.errorCode;
  return typeof errorCode === 'string' && isContextWindowFullCode(errorCode);
}

export function turnNeedsTwoFactor(message: TurnMessage | undefined | null): boolean {
  const errorCode = (message?.metadata as { errorCode?: unknown } | undefined)?.errorCode;
  return (
    typeof errorCode === 'string' &&
    INCOMPLETE_TURN_CAUSE_BY_ERROR_CODE[errorCode] === 'twoFactorRequired'
  );
}

export const INCOMPLETE_TURN_DEFAULT_MESSAGE =
  "This turn didn't complete. No response was received.";

/**
 * The id the server already put in its own log line for this failure. Shown
 * so a reader reporting a problem hands over the one string that finds the
 * turn, and only ever shown on a failure: a successful turn has nothing to
 * report.
 */
export function turnErrorReference(message: TurnMessage | undefined | null): string | null {
  const metadata = message?.metadata as
    { streamError?: { requestId?: unknown }; errorRequestId?: unknown } | undefined;
  const fromStream = metadata?.streamError?.requestId;
  if (typeof fromStream === 'string' && fromStream) return fromStream;
  const reported = metadata?.errorRequestId;
  return typeof reported === 'string' && reported ? reported : null;
}

export function withTurnErrorReference(
  text: string,
  message: TurnMessage | undefined | null,
): string {
  const reference = turnErrorReference(message);
  return reference
    ? translateUi('errors', 'turn.reference', '{{text}} Reference: {{reference}}', {
        text,
        reference,
      })
    : text;
}

/**
 * The wait the provider itself asked for, in the words a reader reads. Absent
 * unless a provider stated one: an invented "wait a few hours" is worse than
 * no sentence, because a reader who waits it out and fails again stops
 * believing the next one.
 */
const MAX_STATED_RETRY_AFTER_SECONDS = 86_400;

export function turnErrorRetryAfter(message: TurnMessage | undefined | null): string | null {
  const raw = (message?.metadata as { streamError?: { retryAfterSeconds?: unknown } } | undefined)
    ?.streamError?.retryAfterSeconds;
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const seconds = Math.round(raw);
  if (seconds < 1 || seconds > MAX_STATED_RETRY_AFTER_SECONDS) return null;
  if (seconds < 90) {
    return translateUiPlural('errors', 'turn.wait.seconds', seconds, {
      one: 'about {{count}} second',
      other: 'about {{count}} seconds',
    });
  }
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) {
    return translateUiPlural('errors', 'turn.wait.minutes', minutes, {
      one: 'about {{count}} minute',
      other: 'about {{count}} minutes',
    });
  }
  return translateUiPlural('errors', 'turn.wait.hours', Math.round(seconds / 3600), {
    one: 'about {{count}} hour',
    other: 'about {{count}} hours',
  });
}

export function incompleteTurnNoticeMessage(message: TurnMessage | undefined | null): string {
  return withTurnErrorReference(incompleteTurnCauseMessage(message), message);
}

function causeMessage(cause: IncompleteTurnCause): string {
  return translateUi('errors', `turn.cause.${cause}`, INCOMPLETE_TURN_MESSAGE_BY_CAUSE[cause]);
}

/**
 * A turn the server saved as cut short, read back after this client's own
 * connection dropped. Nobody here pressed Stop, so it is a failure with Retry,
 * never the Stop notice.
 */
export function interruptedTurnFailure(content: string): {
  message: string;
  code: string;
  retryable: true;
} {
  return {
    message: causeMessage(hasVisibleContent(content) ? 'interrupted' : 'emptyResponse'),
    code: STREAM_INTERRUPTED_CODE,
    retryable: true,
  };
}

const IMAGE_GENERATION_FAILED_MESSAGE =
  'Image generation did not finish. Check the status page for an outage, or retry.';

const CUT_OFF_TURN_MESSAGE = 'This answer was cut off.';

const UNANSWERED_MESSAGE = 'This message was not answered. Retry to send it again.';

function incompleteTurnCauseMessage(message: TurnMessage | undefined | null): string {
  if (message?.role === 'user') {
    return translateUi('errors', 'turn.unanswered', UNANSWERED_MESSAGE);
  }
  if (isImageGenerationFailure(message)) {
    return translateUi('errors', 'turn.imageGeneration', IMAGE_GENERATION_FAILED_MESSAGE);
  }

  const errorCode = (message?.metadata as { errorCode?: unknown } | undefined)?.errorCode;
  const cause =
    typeof errorCode === 'string' ? INCOMPLETE_TURN_CAUSE_BY_ERROR_CODE[errorCode] : undefined;
  if (cause === 'rateLimit') {
    const wait = turnErrorRetryAfter(message);
    return wait
      ? translateUi(
          'errors',
          'turn.rateLimitWait',
          'This model is receiving too many requests right now. Try again in {{wait}}, or switch to another model if your plan has one.',
          { wait },
        )
      : causeMessage('rateLimit');
  }
  if (cause) return causeMessage(cause);

  const truncated = (message?.metadata as { truncated?: unknown } | undefined)?.truncated === true;
  if (truncated) {
    return hasVisibleContent(message?.content)
      ? translateUi('errors', 'turn.cutOff', CUT_OFF_TURN_MESSAGE)
      : causeMessage('emptyResponse');
  }

  return translateUi('errors', 'turn.incomplete', INCOMPLETE_TURN_DEFAULT_MESSAGE);
}

const ASSISTANT_ERROR_LEAD = 'Error: ';
const ASSISTANT_ERROR_ADVICE = 'Try again, or start a new chat if this response is stuck.';
const PROVIDER_NOT_CONFIGURED_CODE = 'provider_not_configured';

/**
 * The text a failed turn stores as its reply. It stays in the stored reply so
 * the history a later turn sends is unchanged; the transcript shows the reason
 * once, on the turn's own failure row, and reads it back with
 * {@link splitAssistantErrorContent}.
 */
export function assistantErrorContent(message: string, code?: string): string {
  if (code === FREE_QUOTA_EXHAUSTED_CODE || code === PROVIDER_NOT_CONFIGURED_CODE) return message;
  const cause = code ? INCOMPLETE_TURN_CAUSE_BY_ERROR_CODE[code] : undefined;
  if (cause === 'messageLength' || cause === 'contextFull') {
    return `${ASSISTANT_ERROR_LEAD}${message}`;
  }
  return `${ASSISTANT_ERROR_LEAD}${message}\n\n${ASSISTANT_ERROR_ADVICE}`;
}

export interface AssistantErrorSplit {
  readonly answer: string;
  readonly reason: string | null;
}

/** The inverse of {@link assistantErrorContent}: what arrived before the failure, and its reason. */
export function splitAssistantErrorContent(content: string): AssistantErrorSplit {
  const withoutAdvice = content.endsWith(ASSISTANT_ERROR_ADVICE)
    ? content.slice(0, -ASSISTANT_ERROR_ADVICE.length).trimEnd()
    : content;
  const leadAt = withoutAdvice.lastIndexOf(ASSISTANT_ERROR_LEAD);
  if (leadAt === -1 || (leadAt > 0 && !withoutAdvice.slice(0, leadAt).endsWith('\n\n'))) {
    return { answer: content, reason: null };
  }
  const reason = withoutAdvice.slice(leadAt + ASSISTANT_ERROR_LEAD.length).trim();
  if (!reason || reason.includes('\n\n')) return { answer: content, reason: null };
  return { answer: withoutAdvice.slice(0, leadAt).trimEnd(), reason };
}

function metadataRecord(message: TurnMessage): Record<string, unknown> {
  const metadata = message.metadata as unknown;
  return metadata && typeof metadata === 'object' ? (metadata as Record<string, unknown>) : {};
}

function activityErrorMessage(metadata: Record<string, unknown>): string | null {
  const activity = metadata['agentActivity'];
  const entries =
    activity && typeof activity === 'object' ? (activity as { entries?: unknown }).entries : null;
  if (!Array.isArray(entries)) return null;
  for (let index = entries.length - 1; index >= 0; index -= 1) {
    const entry = entries[index] as { kind?: unknown; message?: unknown } | null;
    if (entry?.kind === 'error' && typeof entry.message === 'string' && entry.message.trim()) {
      return entry.message.trim();
    }
  }
  return null;
}

/**
 * The send failed: the live error flag, the error code the row saved, or,
 * after a reload of a failure that had no code, the failure text this client
 * wrote into the reply itself. A failed step inside a turn that still answered
 * is none of these.
 */
export function isFailedSend(message: {
  content: string;
  error?: unknown;
  metadata?: unknown;
}): boolean {
  if (message.error) return true;
  const metadata = message.metadata as { errorCode?: unknown } | undefined;
  if (typeof metadata?.errorCode === 'string' && metadata.errorCode.length > 0) return true;
  return (
    message.content.endsWith(ASSISTANT_ERROR_ADVICE) &&
    splitAssistantErrorContent(message.content).reason !== null
  );
}

/**
 * A reply that failed on a thrown error (an HTTP refusal, a dropped request)
 * rather than a mid-stream provider error. Its own failure row states it with
 * Retry, so the notice above the composer stays away. A turn whose next move is
 * not Retry keeps that notice: a paywall, an image failure, a provider to
 * configure, two-factor to turn on.
 */
export function turnRowOwnsFailure(message: TurnMessage | undefined | null): boolean {
  if (!message || message.role !== 'assistant' || message.isStreaming) return false;
  if (hasStreamError(message) || isImageGenerationFailure(message)) return false;
  const metadata = metadataRecord(message);
  if (metadata['paywall'] || metadata['research']) return false;
  if (metadata['errorCode'] === PROVIDER_NOT_CONFIGURED_CODE || turnNeedsTwoFactor(message)) {
    return false;
  }
  return isFailedSend(message);
}

/** The reason a turn's failure row shows, which survives a reload. */
export function turnFailureRowReason(message: TurnMessage): string {
  const stated =
    activityErrorMessage(metadataRecord(message)) ??
    splitAssistantErrorContent(message.content).reason;
  return stated ? withTurnErrorReference(stated, message) : incompleteTurnNoticeMessage(message);
}

export const INCOMPLETE_TURN_GRACE_MS = 45_000;

export function isWithinIncompleteTurnGracePeriod(
  message: TurnMessage | undefined | null,
  nowMs: number,
): boolean {
  if (!message || message.role !== 'user' || !message.createdAt) return false;
  const sentAtMs = new Date(message.createdAt).getTime();
  if (Number.isNaN(sentAtMs)) return false;
  return nowMs - sentAtMs < INCOMPLETE_TURN_GRACE_MS;
}

export interface TurnErrorNoticeInput {
  lastMessage: TurnMessage | undefined | null;
  isLoading: boolean;
  reportedTurnError: string | null;
  pastGracePeriod: boolean;
}

/**
 * The turn notices are mutually exclusive: Continue, a user Stop, a mid-stream
 * provider failure and a safety refusal each own the last message when they
 * apply, and this is the fallback that states an unusable turn. Resolving it
 * here rather than inside the transcript is what lets the notice render in the
 * composer column while the transcript keeps using the same answer to decide
 * whether the turn failed.
 */
export function resolveTurnErrorNotice({
  lastMessage,
  isLoading,
  reportedTurnError,
  pastGracePeriod,
}: TurnErrorNoticeInput): string | null {
  if (isLoading || lastMessage?.isStreaming) return null;
  if (isStoppedTurn(lastMessage)) return null;
  if (isMessageContinuable(lastMessage)) return null;
  if (hasStreamError(lastMessage)) return null;
  if (isRefusalFinish(lastMessage)) return null;
  if (turnRowOwnsFailure(lastMessage)) return null;
  if (reportedTurnError !== null) return withTurnErrorReference(reportedTurnError, lastMessage);
  if (!isIncompleteTurn(lastMessage)) return null;
  if (lastMessage?.role === 'user' && !pastGracePeriod) return null;
  return incompleteTurnNoticeMessage(lastMessage);
}
