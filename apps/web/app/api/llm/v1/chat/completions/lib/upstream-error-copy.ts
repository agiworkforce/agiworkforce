import {
  classifyError,
  isErrorCategory,
  FREE_POOL_PROVIDER_HINT,
  FREE_TIER_ONLY_PROVIDER_HINT,
  SPENDING_CAP_PROVIDER_HINT,
  type ClassifiedError,
} from '@agiworkforce/provider-runtime';
import {
  getDefaultModelFor,
  getProviderDisplayLabel,
  isAutoModeModelId,
  normalizeModelId,
  type StreamChunk,
} from '@agiworkforce/types';
import { FREE_ALLOWANCE_EXHAUSTED_CODE } from '@agiworkforce/cloud-contracts';
import { markProviderDegraded } from '@/lib/services/provider-availability-service';
import { logger } from '@/lib/logger';
import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';
import { getRequestId, getTraceContext } from '@/lib/observability/trace-context';
import { isStructuredSafetyStop, REASONING_BUDGET_EXHAUSTED_CODE } from './turn-completeness';

export interface UpstreamErrorShape {
  status: number;
  type: string;
  code: string;
  message: string;
  /**
   * Seconds the upstream response itself asked us to wait, never a guess. A
   * reader told to wait a period nobody measured learns to ignore the number,
   * so the field is absent unless a provider supplied it.
   */
  retryAfterSeconds?: number;
  /**
   * The id this same failure carries in the server log line and in the
   * `REQUEST_ID_HEADER` of the response, so a reader quoting it gives support
   * the one string that finds the turn.
   */
  requestId?: string;
}

/**
 * The shape a mid-stream failure travels to the client in.
 *
 * Built here rather than at each emitter, so a field added to the frame reaches
 * the client from every code path that emits one.
 */
export interface StreamErrorFrame {
  message: string;
  code: string;
  retryable: boolean;
  retryAfterSeconds?: number;
  requestId?: string;
}

export function streamErrorFrame(shape: UpstreamErrorShape, retryable: boolean): StreamErrorFrame {
  return {
    message: shape.message,
    code: shape.code,
    retryable,
    ...(shape.retryAfterSeconds !== undefined
      ? { retryAfterSeconds: shape.retryAfterSeconds }
      : {}),
    ...(shape.requestId !== undefined ? { requestId: shape.requestId } : {}),
  };
}

/**
 * What the caller asked for, which decides what the reader is told to do next.
 *
 * A request already on Auto is the one that most often reaches these messages:
 * Auto is what rotates, so the copy lands only once the rotation is over, and
 * telling that user to "choose Auto" asks for a choice already made. The Auto
 * wording names the one move left instead, and claims nothing about how far
 * the rotation got, which this boundary cannot see. `requestedModel` is the pre-routing
 * selection, not the model that served, so it answers the question directly.
 */
export interface UpstreamErrorContext {
  requestedModel?: string | undefined;
  /** Part of the answer already reached the reader before this failure. */
  answerStarted?: boolean | undefined;
  /**
   * The call ran on a credential whose account carries nothing but the free
   * model promotion. Its account running out of money or quota says nothing
   * about the managed key, so it must not take the provider out of the ready
   * set for paying accounts.
   */
  isolatedCredential?: boolean | undefined;
}

/**
 * Failures that end a stream from the transport or provider side. Once text
 * has arrived, "could not be reached" is false: the model answered and stopped.
 */
const INTERRUPTING_CATEGORIES: ReadonlySet<string> = new Set([
  'connection',
  'api_timeout',
  'server_error',
  'unknown',
]);

export const STREAM_INTERRUPTED_CODE = 'stream_interrupted';
export const STREAM_INTERRUPTED_MESSAGE = 'The response was interrupted; what arrived is kept.';

const PICK_A_MODEL = 'pick a specific model from the model picker';

// The reader's OWN limit: it names their account and never reads as a
// provider's problem or a self serve upsell. Usage shows a free account no
// meters or reset times, so the reset is stated beside this message only when
// the response carries one.
export const FREE_USAGE_LIMIT_REACHED_MESSAGE = `You have reached the free usage limit on your account. Try again after it resets, or use your own provider key to keep going. ${PAID_UPGRADE_ACCESS_NOTE}`;

export { FREE_ALLOWANCE_EXHAUSTED_CODE };

// A promoted turn is held under a prompt size and a cost of its own. Reaching
// either is about this conversation's length, never the reader's Free usage.
export const FREE_MODEL_PROMOTION_LIMIT_MESSAGE =
  'This conversation has grown past what one free promotional message can carry. Start a new chat, or send a shorter message, to keep going.';

// Auto on the free plan resolves to this model, so offering Auto after it fails
// offers the same model again. A free turn on the plan's other model keeps the
// Auto wording, since Auto there reaches a different model.
function isFreePlanDefaultModel(requestedModel: string | undefined): boolean {
  if (!requestedModel) return false;
  return (
    (normalizeModelId(requestedModel) ?? requestedModel) === getDefaultModelFor('free', 'chat')
  );
}

/**
 * A day is the longest wait any message here can state and stay useful; past it
 * the figure is a provider's own clock skew or a header we misread, and a
 * sentence built on it would be worse than no sentence.
 */
const MAX_STATED_RETRY_AFTER_SECONDS = 86_400;

function statableRetryAfterSeconds(raw: number | undefined): number | undefined {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return undefined;
  const seconds = Math.round(raw);
  if (seconds < 1 || seconds > MAX_STATED_RETRY_AFTER_SECONDS) return undefined;
  return seconds;
}

function counted(value: number, unit: string): string {
  return `${value} ${unit}${value === 1 ? '' : 's'}`;
}

function statedWait(seconds: number): string {
  if (seconds < 90) return `about ${counted(seconds, 'second')}`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 90) return `about ${counted(minutes, 'minute')}`;
  return `about ${counted(Math.round(seconds / 3600), 'hour')}`;
}

/**
 * The clause that tells a reader when to come back. `vague` is what it says
 * when no provider stated a time, and it never mentions one.
 */
function retryClause(retryAfterSeconds: number | undefined, vague: string): string {
  return retryAfterSeconds === undefined ? vague : `Try again in ${statedWait(retryAfterSeconds)}`;
}

function correlationId(): string | undefined {
  return getRequestId() ?? getTraceContext()?.traceId ?? undefined;
}

export const TURN_TIME_BUDGET_CODE = 'agent_time_budget_reached';

export const TURN_TIME_BUDGET_MESSAGE =
  'This answer needed more time than one run allows and stopped before it was written. Retry to start it again.';

export function turnTimeBudgetStopError(): UpstreamErrorShape {
  const requestId = correlationId();
  return {
    status: 504,
    type: 'timeout_error',
    code: TURN_TIME_BUDGET_CODE,
    message: TURN_TIME_BUDGET_MESSAGE,
    ...(requestId !== undefined ? { requestId } : {}),
  };
}

/**
 * Copy that interpolates a value the reader supplied, flattened to the one
 * line a notice renders. A filename is the reader's own text: it carries
 * newlines, control characters and whatever a stack frame pasted into it
 * looks like, and none of that belongs in a sentence about their attachment.
 */
const MAX_INTERPOLATED_DETAIL_CHARS = 300;
const STACK_FRAME = /\s+at\s+\S+\s*\(?[^)]*\)?/g;
const FILESYSTEM_PATH = /(?:[A-Za-z]:\\|file:\/\/|\/)(?:[\w.-]+[/\\])+[\w.-]+/g;
const LAST_C0_CONTROL = 0x1f;
const FIRST_C1_CONTROL = 0x7f;
const LAST_C1_CONTROL = 0x9f;

function withoutControlCharacters(raw: string): string {
  let out = '';
  for (const character of raw) {
    const code = character.codePointAt(0) ?? 0;
    const isControl =
      code <= LAST_C0_CONTROL || (code >= FIRST_C1_CONTROL && code <= LAST_C1_CONTROL);
    out += isControl ? ' ' : character;
  }
  return out;
}

function flattenInterpolatedDetail(raw: string): string {
  const flattened = withoutControlCharacters(raw)
    .replace(STACK_FRAME, ' ')
    .replace(FILESYSTEM_PATH, ' ')
    .replace(/\s+/gu, ' ')
    .trim();
  return flattened.length > MAX_INTERPOLATED_DETAIL_CHARS
    ? `${flattened.slice(0, MAX_INTERPOLATED_DETAIL_CHARS).trimEnd()}...`
    : flattened;
}

/**
 * The boundary a thrown tool failure crosses to become a visible tool-result
 * card. A tool's `execute()` throws whatever its SDK, driver or sandbox threw,
 * and that value carries stack frames, absolute paths and internal hostnames
 * that a secret-pattern scan does not match and a reader has no use for. The
 * condition survives, so the model can still adapt; the machine it happened on
 * does not.
 */
export function toolFailureMessage(toolName: string, error: unknown): string {
  const raw = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const detail = flattenInterpolatedDetail(raw);
  return detail
    ? `Tool ${toolName} failed: ${detail}`
    : `Tool ${toolName} failed. Try again, or turn that tool off for this turn.`;
}

/**
 * The boundary a thrown provider failure crosses to become text a reader sees.
 *
 * Every caller that reports a failure to the client goes through here, because
 * an upstream SDK's `message` is not copy: at least one provider formats it as
 * the HTTP status followed by the verbatim JSON error body, which must not
 * reach the transcript. A failure that is not an
 * upstream refusal classifies as `unknown` and still gets taxonomy copy rather
 * than an exception's internals.
 */
export function classifyStreamErrorChunk(
  chunk: Extract<StreamChunk, { type: 'error' }>,
): ClassifiedError {
  const classification = chunk.classification;
  return classification !== undefined && isErrorCategory(classification.category)
    ? { ...classification, category: classification.category, message: chunk.message }
    : classifyError(
        Object.assign(
          new Error(chunk.message),
          /^\d{3}$/.test(chunk.code ?? '') ? { status: Number(chunk.code) } : {},
        ),
      );
}

export function upstreamFailureCopy(
  error: unknown,
  provider: string,
  context?: UpstreamErrorContext,
): { message: string; code: string } {
  const mapped = mapClassifiedUpstreamError(classifyError(error), provider, context);
  return { message: mapped.message, code: mapped.code };
}

const REJECTION_CATEGORIES: ReadonlySet<ClassifiedError['category']> = new Set([
  'invalid_input',
  'client_error',
  'unsupported_input',
]);
const MAX_LOGGED_PROVIDER_MESSAGE_CHARS = 2_000;
const PRODUCTION_ENV = 'production';

/** A request field path as a provider names it, such as `messages.0.content.1.image`. */
const LOGGABLE_REQUEST_FIELD = /^[A-Za-z0-9_.[\]-]{1,120}$/;

/**
 * Why a rejection happened, in words this code chose rather than the
 * provider's, so production can tell an unreadable picture from a bad
 * parameter without logging the message, which can echo what the user sent.
 * The provider's own error type (Anthropic's `error.type`) is read during
 * classification and not carried on `ClassifiedError`, so it cannot be logged
 * here.
 */
function rejectionReasonClass(classified: ClassifiedError): string {
  if (rejectsUnreadableImage(classified)) return 'unreadable_image';
  if (classified.requestField) return 'request_field';
  return 'unclassified';
}

function logProviderRejection(classified: ClassifiedError, provider: string): void {
  if (!REJECTION_CATEGORIES.has(classified.category)) return;
  const requestField =
    classified.requestField && LOGGABLE_REQUEST_FIELD.test(classified.requestField)
      ? classified.requestField
      : undefined;
  logger.warn(
    {
      provider,
      category: classified.category,
      providerCode: classified.code,
      status: classified.status,
      reasonClass: rejectionReasonClass(classified),
      ...(requestField ? { requestField } : {}),
      requestId: correlationId(),
      ...(process.env['NODE_ENV'] === PRODUCTION_ENV
        ? {}
        : { providerMessage: classified.message.slice(0, MAX_LOGGED_PROVIDER_MESSAGE_CHARS) }),
    },
    '[upstream] provider rejected the request',
  );
}

export function mapClassifiedUpstreamError(
  classified: ClassifiedError,
  provider: string,
  context?: UpstreamErrorContext,
): UpstreamErrorShape {
  logProviderRejection(classified, provider);
  const retryAfterSeconds = statableRetryAfterSeconds(classified.retryAfterSeconds);
  const requestId = correlationId();
  const copy = upstreamCopy(classified, provider, context, retryAfterSeconds);
  const interrupted =
    context?.answerStarted === true && INTERRUPTING_CATEGORIES.has(classified.category);
  return {
    ...copy,
    ...(interrupted ? { code: STREAM_INTERRUPTED_CODE, message: STREAM_INTERRUPTED_MESSAGE } : {}),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    ...(requestId !== undefined ? { requestId } : {}),
  };
}

/**
 * A provider refused a picture that the server's own decode accepted. It has
 * its own code, apart from the server's `unreadable_attachment`, because the
 * two heal differently: the server names the file it refused and leaves only
 * that file out of later turns by itself, while a provider refusal names no
 * file and the picture would go out again with every later request, so the
 * chat history builders (web and mobile) leave the suspect pictures out of the
 * replay. This sentence reaches every caller, a developer API caller who owns
 * the messages array included, and no caller is named here, so it states the
 * one move true for all of them: the next message goes without that image. The
 * web transcript shows its own sentence for this code.
 */
export const PROVIDER_REFUSED_IMAGE_CODE = 'provider_refused_image';
export const PROVIDER_UNREADABLE_IMAGE_MESSAGE =
  'The model could not read an image in this conversation. Send a new message without that image.';

const IMAGE_REJECTION_WORDING =
  /\bimage\b[^.]*\b(?:could not be (?:processed|decoded|read)|cannot be (?:processed|decoded|read)|is not (?:a )?valid|invalid|corrupt\w*|unsupported)\b|\b(?:could not|cannot|unable to|failed to) (?:process|decode|read|parse)\b[^.]*\bimage\b|\b(?:invalid|unsupported|corrupt\w*) image\b|\bnot (?:appear to be )?a valid (?:png|jpe?g|gif|webp|image)\b/i;

/**
 * A provider that refuses one picture refuses the whole request, and the
 * generic "rejected this request" copy sends the reader to Retry, which sends
 * the same picture again. Only a refusal whose own wording names an image that
 * could not be read is told apart; a size refusal is `media_too_large` before
 * it gets here.
 */
function rejectsUnreadableImage(classified: ClassifiedError): boolean {
  if (classified.category !== 'client_error' && classified.category !== 'invalid_input') {
    return false;
  }
  // The pattern backtracks, so it reads a bounded prefix: a provider body can
  // be megabytes, and the wording that names the image comes first.
  return IMAGE_REJECTION_WORDING.test(
    classified.message.slice(0, MAX_LOGGED_PROVIDER_MESSAGE_CHARS),
  );
}

function upstreamCopy(
  classified: ClassifiedError,
  provider: string,
  context: UpstreamErrorContext | undefined,
  retryAfterSeconds: number | undefined,
): { status: number; type: string; code: string; message: string } {
  if (rejectsUnreadableImage(classified)) {
    return {
      status: 400,
      type: 'invalid_request_error',
      code: PROVIDER_REFUSED_IMAGE_CODE,
      message: PROVIDER_UNREADABLE_IMAGE_MESSAGE,
    };
  }
  const onAuto = isAutoModeModelId(context?.requestedModel);
  const onFreePlanModel = isFreePlanDefaultModel(context?.requestedModel);
  const providerLabel = getProviderDisplayLabel(provider);
  switch (classified.category) {
    case 'aborted':
      return {
        status: 499,
        type: 'request_cancelled',
        code: 'request_cancelled',
        message: 'The request was cancelled before the model finished.',
      };

    case 'api_timeout':
      return {
        status: 504,
        type: 'timeout_error',
        code: 'provider_timeout',
        message:
          'The model took too long to respond. Try again, or pick a faster model from the model picker.',
      };

    case 'rate_limit': {
      const clause = retryClause(retryAfterSeconds, 'Try again shortly');
      return {
        status: 429,
        type: 'rate_limit_error',
        code: 'provider_rate_limited',
        message: onFreePlanModel
          ? `The model is busy right now. ${retryClause(retryAfterSeconds, 'Try again in a moment')}.`
          : onAuto
            ? `${providerLabel} is temporarily at capacity. ${clause}, or ${PICK_A_MODEL}.`
            : `${providerLabel} is temporarily at capacity. ${clause}, or choose Auto to use another available model.`,
      };
    }

    case 'server_overload':
    case 'capacity_off_switch': {
      markProviderDegraded(provider, classified.category);
      const clause = retryClause(retryAfterSeconds, 'Try again in a moment');
      return {
        status: 503,
        type: 'service_unavailable',
        code: 'provider_overloaded',
        message: onFreePlanModel
          ? `This model is overloaded right now. ${clause}.`
          : onAuto
            ? `This model is overloaded right now. ${clause}, or ${PICK_A_MODEL}.`
            : `This model is overloaded right now. ${clause}, or choose Auto to use another available model.`,
      };
    }

    case 'context_overflow':
      return {
        status: 400,
        type: 'invalid_request_error',
        code: 'context_length_exceeded',
        message:
          'This conversation is too long for the selected model. Start a new chat, remove some attachments, or choose a model with a larger context window.',
      };

    case 'max_output':
      if (classified.code === REASONING_BUDGET_EXHAUSTED_CODE) {
        return {
          status: 502,
          type: 'upstream_error',
          code: REASONING_BUDGET_EXHAUSTED_CODE,
          message: 'The model used its whole budget thinking before it answered. Try again.',
        };
      }
      return {
        status: 400,
        type: 'invalid_request_error',
        code: 'max_output_tokens_exceeded',
        message:
          'The response hit the maximum output length for this model. Ask for a shorter answer, or split the request.',
      };

    // A structured safety stop (a typed policy refusal) is a declined request:
    // chat ends that turn as a declined answer, and a developer API caller gets
    // this frame, so the sentence states the stop and offers no way around it.
    // It carries `content_blocked`, so a stored row reads as declined. A `safety`
    // reading inferred only from a message's words is not a structured stop:
    // chat does see it as this error frame, with Retry, under `content_filter`,
    // and no reader of stored history treats that code as declined.
    case 'safety':
      return {
        status: 400,
        type: 'content_filter',
        code: isStructuredSafetyStop(classified) ? 'content_blocked' : 'content_filter',
        message: "The provider's safety system declined this request.",
      };

    // Same content-policy stop as `safety`, observed through a clean,
    // non-throwing stream termination instead of a thrown error.
    case 'content_blocked':
      return {
        status: 400,
        type: 'content_filter',
        code: 'content_blocked',
        message:
          "The provider's safety system declined this request before any answer was written.",
      };

    case 'empty_response':
      return {
        status: 502,
        type: 'upstream_error',
        code: 'empty_response',
        message: onFreePlanModel
          ? 'The model finished without returning a response. Try again in a moment.'
          : onAuto
            ? `The model finished without returning a response. Try again, or ${PICK_A_MODEL}.`
            : 'The model finished without returning a response. Try again, or choose Auto to use another available model.',
      };

    case 'media_too_large':
      return {
        status: 400,
        type: 'invalid_request_error',
        code: 'attachment_too_large',
        message:
          'An attachment is too large for the selected model. Remove or shrink it, or choose a model with larger media limits.',
      };

    case 'tool_validation':
      return {
        status: 400,
        type: 'invalid_request_error',
        code: 'tool_call_invalid',
        message:
          'The model produced a tool call this request could not accept. Try again, or turn off the tools you do not need for this turn.',
      };

    case 'invalid_model':
      // The provider route refused this account the model (a gateway plan, an entitlement): the model
      // is current, so the copy never calls it retired.
      if (classified.code === 'model_tier_restricted')
        return {
          status: 404,
          type: 'not_found',
          code: 'model_not_found',
          message: onAuto
            ? `The model Auto selected can\u2019t be reached on its provider route right now. Try again, or ${PICK_A_MODEL}.`
            : 'The selected model can\u2019t be reached on its provider route right now. Try again, choose another model, or switch to Auto.',
        };
      return {
        status: 404,
        type: 'not_found',
        code: 'model_not_found',
        message: onFreePlanModel
          ? 'The model is not available right now. Try again in a moment.'
          : onAuto
            ? `The model Auto selected is not available. Try again, or ${PICK_A_MODEL}.`
            : 'The selected model is not available. It may have been retired. Choose another model, or switch to Auto.',
      };

    case 'invalid_input':
      return {
        status: 400,
        type: 'invalid_request_error',
        code: 'provider_rejected_request',
        message:
          'The provider rejected this request as malformed. Try again, and remove any unusual attachments or parameters.',
      };

    // Auto rotates this class, so reaching the user means every route in the
    // plan said the same thing. The message names the attachment rather than
    // blaming the request, because the request was fine.
    case 'unsupported_input': {
      const detail = flattenInterpolatedDetail(classified.message);
      return {
        status: 400,
        type: 'invalid_request_error',
        code: 'unsupported_attachment',
        message: detail
          ? detail
          : 'This model cannot read one of the attachments. Choose a model that accepts it, or attach the content as text.',
      };
    }

    case 'auth':
      return {
        status: 401,
        type: 'authentication_error',
        code: 'provider_credentials_rejected',
        message:
          'This model is temporarily unavailable because of a service configuration problem on our side, not with your request. Choose another model, or try again shortly.',
      };

    // Distinct from `auth` on purpose: the credential is valid, the account is
    // out of funds. Surfaced as 503 rather than 402 because it is OUR billing
    // problem, not the caller's, a user who has paid for their plan must not be
    // shown a payment-required error for an operator-side shortfall, and must
    // not be quietly served from a different paid provider instead.
    // Marked degraded for the same reason a spent quota is: every subsequent
    // request to this provider fails identically until a human tops the account
    // up, so the catalogue must stop presenting it as ready.
    case 'billing_exhausted':
      if (context?.isolatedCredential !== true) markProviderDegraded(provider, classified.category);
      return {
        status: 503,
        type: 'service_unavailable',
        code: 'provider_billing_exhausted',
        message:
          'This model is unavailable right now because of a problem on our side, not with your request. Choose another model, or try again shortly.',
      };

    // The quota WINDOW is spent, as opposed to a momentary rate limit. Same
    // user-facing shape as a rate limit, different routing consequence upstream
    // (the pool is taken out of service until it resets rather than retried).
    // A free pool is one every reader on the Free plan shares, so the copy says
    // whose limit it is rather than sending readers to check their own account.
    case 'quota_exhausted': {
      const clause = retryClause(retryAfterSeconds, 'Try again later');
      const message =
        classified.providerHint === SPENDING_CAP_PROVIDER_HINT
          ? `${providerLabel}'s spending cap for this project is exceeded, so this model is unavailable right now. Pick another model or try later.`
          : classified.providerHint === FREE_POOL_PROVIDER_HINT
            ? `The free model has used up the allowance everyone on the Free plan shares, so this is not a limit on your account. ${
                retryAfterSeconds === undefined
                  ? "It resets on the provider's schedule. Try again later."
                  : `${clause}.`
              }`
            : onFreePlanModel
              ? `${providerLabel} capacity for this model is exhausted for now. ${clause}.`
              : onAuto
                ? `${providerLabel} capacity for this model is exhausted for now. ${clause}, or ${PICK_A_MODEL}.`
                : `${providerLabel} capacity for this model is exhausted for now. Choose Auto to use another available model, or ${clause.toLowerCase()}.`;
      // A spent free pool says nothing about the provider's paid routes, so it
      // must not take the provider out of the ready set for everyone else.
      if (
        classified.providerHint !== FREE_POOL_PROVIDER_HINT &&
        classified.providerHint !== FREE_TIER_ONLY_PROVIDER_HINT &&
        context?.isolatedCredential !== true
      ) {
        markProviderDegraded(provider, classified.category);
      }
      // The shared free pool has its own code: the remedy is not another model
      // and not the reader's account, and a client cannot tell from prose.
      const sharedFreePool = classified.providerHint === FREE_POOL_PROVIDER_HINT;
      return {
        status: 429,
        type: 'rate_limit_error',
        code:
          classified.providerHint !== SPENDING_CAP_PROVIDER_HINT && sharedFreePool
            ? FREE_ALLOWANCE_EXHAUSTED_CODE
            : 'provider_quota_exhausted',
        message,
      };
    }

    case 'connection':
      return {
        status: 502,
        type: 'upstream_error',
        code: 'provider_unreachable',
        message: onFreePlanModel
          ? 'The model could not be reached. Try again in a moment.'
          : onAuto
            ? `The model could not be reached. Try again, or ${PICK_A_MODEL}.`
            : 'The model could not be reached. Try again, or choose Auto to use another available model.',
      };

    case 'pause_turn':
      return {
        status: 502,
        type: 'upstream_error',
        code: 'provider_paused_turn',
        message: 'The model paused mid-turn and could not continue. Try again.',
      };

    case 'client_error':
      return {
        status: 400,
        type: 'invalid_request_error',
        code: 'provider_rejected_request',
        message: 'The provider rejected this request. Try again, or choose another model.',
      };

    case 'server_error':
    case 'unknown':
      return {
        status: 502,
        type: 'upstream_error',
        code: 'provider_error',
        message: onFreePlanModel
          ? 'The model failed to produce a response. Try again in a moment.'
          : onAuto
            ? `The model failed to produce a response. Try again, or ${PICK_A_MODEL}.`
            : 'The model failed to produce a response. Try again, or choose Auto to use another available model.',
      };
  }
}

/** A step of a run that ended without landing while the answer itself completed. */
export interface UnfinishedRunStep {
  kind: 'provider' | 'tool';
  /** `false` when the step reached an outside system and its outcome was never confirmed. */
  confirmed: boolean;
}

export const UNFINISHED_MODEL_STEP_MESSAGE =
  'Part of the answer could not be generated, so it may be incomplete.';
export const UNFINISHED_TOOL_STEP_MESSAGE =
  'A tool used for this answer did not finish, so the answer may be missing what it would have added.';
export const UNCONFIRMED_STEP_MESSAGE =
  'An action reached an outside service, but whether it took effect was never confirmed. Check there before you try it again.';

/**
 * The sentence a reader gets for one unfinished step. A step's recorded reason
 * is a provider's or a tool's own words (a gateway's endpoint filters, an HTTP
 * status, an account setting) and stays on the durable receipt for staff; it
 * never reaches the transcript. Pure: settling a run must not mark a provider
 * degraded or log a rejection a second time.
 */
export function unfinishedStepCopy(step: UnfinishedRunStep): string {
  if (!step.confirmed) return UNCONFIRMED_STEP_MESSAGE;
  return step.kind === 'provider' ? UNFINISHED_MODEL_STEP_MESSAGE : UNFINISHED_TOOL_STEP_MESSAGE;
}
