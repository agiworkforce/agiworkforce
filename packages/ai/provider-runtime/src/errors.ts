/**
 * Error taxonomy + classifier for the multi-provider runtime.
 *
 * Centralises the 30+ branch error matcher described in
 * `tasks/research/deep/m8-services-api.md` §3 (Anthropic's
 * `getAssistantMessageFromError` 30-branch matcher) and
 * §3.3 (`classifyAPIError`).
 *
 * The classifier returns a `ClassifiedError` with three orthogonal axes:
 *   - **category**, coarse Datadog tag (`rate_limit`, `auth`, …)
 *   - **retryable**, should the retry generator try this attempt again?
 *   - **fallbackable**, should the caller swap models?
 *
 * Each branch carries a human-readable `code` (e.g. `'rate_limit_429'`,
 * `'context_overflow'`) and an optional `retryAfterSeconds` so callers
 * can honour `Retry-After` headers without re-parsing.
 *
 * Two error classes are exported for the retry/fallback state machine:
 *   - `CannotRetryError`, retries exhausted; surface to user.
 *   - `FallbackTriggeredError`, switch model now; do not exhaust retries.
 *
 * NOTE: this module never logs. The retry generator decides whether to
 * pass the error to a user-facing renderer.
 */

import {
  UNSUPPORTED_FILE_INPUT_ERROR_NAME,
  type StreamChunkErrorClassification,
} from '@agiworkforce/types';

import { parseRetryAfterFromError } from './retry-after-internal';

export type ErrorCategory =
  | 'aborted'
  | 'api_timeout'
  | 'rate_limit'
  | 'server_overload'
  | 'capacity_off_switch'
  | 'context_overflow'
  | 'max_output'
  | 'tool_validation'
  | 'invalid_model'
  | 'invalid_input'
  /**
   * The request is well formed, but THIS route has no channel that can carry
   * part of it, an attached PDF reaching a Chat-Completions-only vendor being
   * the case that named the category.
   *
   * Distinct from `invalid_input`, which says the request is wrong and would
   * be wrong everywhere. This one says the request is right and the route is
   * the wrong one, so it IS failover-eligible: Auto moves the turn to a route
   * with a real file channel rather than telling the user their file is
   * broken. Never retryable on the same route, which would just fail again.
   */
  | 'unsupported_input'
  | 'media_too_large'
  | 'auth'
  /**
   * The upstream account has no spend headroom left: a hard 402, or a provider
   * message that plainly says the balance/credit is exhausted.
   *
   * Deliberately NOT `auth`. A credential that is merely unfunded is still a
   * VALID credential, and conflating the two makes an economic failure look like
   * a security failure, which then rotates the request onto a different PAID
   * provider instead of surfacing that we have run out of money.
   */
  | 'billing_exhausted'
  /**
   * A 429 whose provider-native signal says the quota WINDOW is spent (e.g.
   * a spending cap), not that the caller is momentarily too fast. An account
   * that is out of money is `billing_exhausted`, not this: that one cannot be
   * solved by waiting or by another provider.
   *
   * Distinct from `rate_limit` because the correct response differs: a short
   * rate limit is worth waiting out on the same route; an exhausted quota pool
   * must be taken out of service until it resets.
   */
  | 'quota_exhausted'
  | 'safety' // refusal / content filter / Google safety reasons
  /**
   * A step's stream completed with `status: ok` and a terminal signal that
   * is a content-policy stop (refusal / content_filter / a Google safety
   * finish reason), but produced no assistant text, tool call, or artifact.
   * Distinct from `safety`: `safety` is derived from a THROWN error's text;
   * this is derived from a clean, non-throwing stream termination that the
   * tool loop must classify itself. Never failover-eligible, for the same
   * reason `safety` is not, see `NEVER_ROTATE_CATEGORIES` in
   * managed-failover.ts.
   */
  | 'content_blocked'
  /**
   * A step's stream completed with `status: ok` and a non-blocked terminal
   * signal (a clean stop, or output-length exhaustion), but produced no
   * assistant text, tool call, or artifact, the provider claims success
   * and delivered nothing. Failover-eligible for Auto: a different route
   * may simply answer where this one did not.
   */
  | 'empty_response'
  | 'connection'
  | 'pause_turn'
  | 'server_error'
  | 'client_error'
  | 'unknown';

export interface ClassifiedError {
  category: ErrorCategory;
  /**
   * Specific code: e.g. `'rate_limit_429'`, `'context_overflow'`,
   * `'safety_refusal'`. Stable strings, useful as map keys.
   */
  code: string;
  retryable: boolean;
  fallbackable: boolean;
  retryAfterSeconds?: number;
  status?: number;
  message: string;
  providerHint?: string;
  /** The request field a provider named when it refused the request over it. */
  requestField?: string;
  /**
   * Set when the client's own fetch already sent the request a second time, or
   * when the provider took it and never answered. The failure is still
   * temporary, so a person may retry and another route may serve it, but a
   * layer above must not send the same request to the same route again.
   */
  sameRouteSpent?: boolean;
}

/**
 * Typed as `Record<ErrorCategory, true>` so adding a category to the union
 * without adding it here fails the build rather than silently producing a
 * classification the boundary below refuses to carry.
 */
const ERROR_CATEGORY_MEMBERS: Readonly<Record<ErrorCategory, true>> = {
  aborted: true,
  api_timeout: true,
  rate_limit: true,
  server_overload: true,
  capacity_off_switch: true,
  context_overflow: true,
  max_output: true,
  tool_validation: true,
  invalid_model: true,
  invalid_input: true,
  unsupported_input: true,
  media_too_large: true,
  auth: true,
  billing_exhausted: true,
  quota_exhausted: true,
  safety: true,
  content_blocked: true,
  empty_response: true,
  connection: true,
  pause_turn: true,
  server_error: true,
  client_error: true,
  unknown: true,
};

export function isErrorCategory(value: unknown): value is ErrorCategory {
  return (
    typeof value === 'string' && Object.prototype.hasOwnProperty.call(ERROR_CATEGORY_MEMBERS, value)
  );
}

/**
 * Project a classification onto the shape an error `StreamChunk` carries.
 *
 * `message` is deliberately left behind: the chunk already carries it, and the
 * point of this payload is that no consumer has to read it to learn what the
 * failure was.
 */
export function toStreamErrorClassification(
  classified: ClassifiedError,
): StreamChunkErrorClassification {
  return {
    category: classified.category,
    code: classified.code,
    retryable: classified.retryable,
    fallbackable: classified.fallbackable,
    ...(classified.status !== undefined ? { status: classified.status } : {}),
    ...(classified.retryAfterSeconds !== undefined
      ? { retryAfterSeconds: classified.retryAfterSeconds }
      : {}),
    ...(classified.providerHint !== undefined ? { providerHint: classified.providerHint } : {}),
    ...(classified.sameRouteSpent ? { sameRouteSpent: true } : {}),
  };
}

/**
 * Read a classification an upstream layer already computed, if it attached one.
 *
 * An adapter classifies a failure while it still holds the thrown value, with
 * the error's own `name` and the provider's own codes in hand. That answer used
 * to be flattened into an error chunk's prose and re-derived here from the
 * prose alone, which handed the taxonomy to anyone who could get text into the
 * message: an attachment filename is concatenated into `UnsupportedFileInputError`,
 * so a file named `timeout.pdf` turned a permanent, failover-eligible refusal
 * into a retryable one, and `certificate.pdf` or `insufficient_quota.pdf` moved
 * it somewhere else again.
 *
 * Every field is validated before it is trusted: the category must be one this
 * module defines, and the flags must be real booleans. A payload that fails any
 * check is ignored entirely and the caller falls through to the text matcher,
 * which is also what happens for an adapter that attaches nothing.
 */
function readCarriedClassification(err: unknown): ClassifiedError | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const raw = (err as { classification?: unknown }).classification;
  if (!raw || typeof raw !== 'object') return undefined;
  const carried = raw as Record<string, unknown>;
  const category = carried['category'];
  const code = carried['code'];
  const retryable = carried['retryable'];
  const fallbackable = carried['fallbackable'];
  if (!isErrorCategory(category)) return undefined;
  if (typeof code !== 'string' || code.length === 0) return undefined;
  if (typeof retryable !== 'boolean' || typeof fallbackable !== 'boolean') return undefined;

  const e = asSDKError(err);
  const status = typeof carried['status'] === 'number' ? carried['status'] : extractStatus(e);
  const retryAfterSeconds =
    typeof carried['retryAfterSeconds'] === 'number' &&
    Number.isFinite(carried['retryAfterSeconds']) &&
    carried['retryAfterSeconds'] >= 0
      ? carried['retryAfterSeconds']
      : extractRetryAfterSeconds(e);
  const providerHint = carried['providerHint'];

  return {
    category,
    code,
    retryable,
    fallbackable,
    ...(status !== undefined ? { status } : {}),
    ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
    // The message stays whatever the error now says, so logging and the
    // context-overflow token parser see the same text they always did. Nothing
    // routing-relevant is read from it once a classification is carried.
    message: extractMessage(e),
    ...(typeof providerHint === 'string' && providerHint.length > 0 ? { providerHint } : {}),
    ...(carried['sameRouteSpent'] === true ? { sameRouteSpent: true } : {}),
  };
}

export class CannotRetryError extends Error {
  readonly originalError: unknown;
  readonly classified: ClassifiedError;

  constructor(originalError: unknown, classified: ClassifiedError) {
    super(classified.message);
    this.name = 'CannotRetryError';
    this.originalError = originalError;
    this.classified = classified;
    if (originalError instanceof Error && typeof originalError.stack === 'string') {
      this.stack = originalError.stack;
    }
  }
}

export class FallbackTriggeredError extends Error {
  readonly originalModel: string;
  readonly fallbackModel: string;
  readonly classified: ClassifiedError;
  readonly originalError: unknown;

  constructor(
    originalModel: string,
    fallbackModel: string,
    classified: ClassifiedError,
    originalError: unknown,
  ) {
    super(`Fallback ${originalModel} → ${fallbackModel}: ${classified.message}`);
    this.name = 'FallbackTriggeredError';
    this.originalModel = originalModel;
    this.fallbackModel = fallbackModel;
    this.classified = classified;
    this.originalError = originalError;
  }
}

const SPENT_TRANSPORT_ERROR_NAME = 'SpentTransportError';
const STREAM_IDLE_TIMEOUT_ERROR_NAME = 'StreamIdleTimeoutError';

/**
 * A transport failure `withReconnect` will not repeat. The SDKs drop the cause
 * of whatever they read as a timeout, so for one this carries neither a cause
 * nor the word, and the fact that the route is spent reaches the classifier.
 */
export class SpentTransportError extends Error {
  readonly timedOut: boolean;

  constructor(failure: unknown, timedOut: boolean) {
    super(
      timedOut || !(failure instanceof Error)
        ? 'The provider took the request and did not answer'
        : failure.message,
      timedOut ? undefined : { cause: failure },
    );
    this.name = SPENT_TRANSPORT_ERROR_NAME;
    this.timedOut = timedOut;
  }
}

const MAX_CAUSE_DEPTH = 4;

function spentTransportFailure(err: unknown): { timedOut: boolean } | null {
  let current = err;
  for (let depth = 0; depth < MAX_CAUSE_DEPTH && current instanceof Error; depth += 1) {
    if (current.name === SPENT_TRANSPORT_ERROR_NAME) {
      return { timedOut: (current as SpentTransportError).timedOut === true };
    }
    // The provider had the whole request and the time to answer it: sending it again buys it twice.
    if (current.name === STREAM_IDLE_TIMEOUT_ERROR_NAME) return { timedOut: true };
    current = current.cause;
  }
  return null;
}

export const ROUTE_BUDGET_EXHAUSTED_ERROR_NAME = 'RouteBudgetExhaustedError';

/**
 * The router's own per-route requests/tokens-per-minute ceiling, refused before
 * dispatch. Classified as `rate_limit` because the correct response is the one
 * a 429 gets, a wait or another route, and the code names which budget it was
 * so the log does not read as a provider rejection that never happened.
 */
export class RouteBudgetExhaustedError extends Error {
  readonly code: string;
  readonly routeId: string;
  readonly retryAfterSeconds: number;

  constructor(routeId: string, code: string, retryAfterMs: number) {
    super(`Route ${routeId} is over its dispatch budget (${code})`);
    this.name = ROUTE_BUDGET_EXHAUSTED_ERROR_NAME;
    this.code = code;
    this.routeId = routeId;
    this.retryAfterSeconds = Math.max(1, Math.ceil(retryAfterMs / 1000));
  }
}

/**
 * Synthetic error a tool loop constructs to route a clean-but-empty provider
 * step through the same `classifyError` / failover pipeline a thrown error
 * uses, so `empty_response` gets the one rotation Auto is entitled to
 * without a second, parallel dispatch path.
 */
export class EmptyProviderResponseError extends Error {
  constructor(finishReason: string | null) {
    super(`Provider step finished with no content (finish_reason=${finishReason ?? 'none'})`);
    this.name = 'EmptyProviderResponseError';
  }
}

interface SDKErrorLike {
  status?: number;
  statusCode?: number;
  /**
   * A already-extracted Retry-After, in seconds.
   *
   * Set by layers that reconstruct an `Error` from a provider stream chunk
   * (the raw HTTP headers are long gone by then). Read in preference to nothing
   * at all, see `extractRetryAfterSeconds`.
   */
  retryAfterSeconds?: number;
  message?: string;
  name?: string;
  code?: string;
  type?: string;
  error?: {
    type?: string;
    message?: string;
    code?: string | number;
    status?: string | number;
  };
  headers?: Headers | Record<string, string | string[] | undefined>;
  response?: {
    headers?: Headers | Record<string, string | string[] | undefined>;
    status?: number;
  };
  // Google API often nests an `error` object with `status` like 'RESOURCE_EXHAUSTED'.
  // Anthropic SDK v0.40 raises `APIError` with `status` numeric.
}

function asSDKError(err: unknown): SDKErrorLike {
  if (err && typeof err === 'object') return err as SDKErrorLike;
  if (typeof err === 'string') return { message: err };
  return { message: 'Unknown error' };
}

const MIN_HTTP_STATUS = 100;
const MAX_HTTP_STATUS = 599;

function httpStatusOrUndefined(value: string | number | undefined): number | undefined {
  if (typeof value !== 'number' || !Number.isInteger(value)) return undefined;
  return value >= MIN_HTTP_STATUS && value <= MAX_HTTP_STATUS ? value : undefined;
}

/**
 * An OpenAI-compatible stream can report its failure as an error object inside
 * a 200 body. The SDK raises that as an `APIError` with no status at all, so
 * the numeric code in the body is the only status there is, and without it a
 * mid-stream rate limit classified as `unknown` and reached the reader as
 * "the model failed to produce a response".
 */
function extractStatus(e: SDKErrorLike): number | undefined {
  if (typeof e.status === 'number') return e.status;
  if (typeof e.statusCode === 'number') return e.statusCode;
  if (typeof e.response?.status === 'number') return e.response.status;
  return httpStatusOrUndefined(e.error?.code) ?? httpStatusOrUndefined(e.error?.status);
}

function extractMessage(e: SDKErrorLike): string {
  if (typeof e.message === 'string') return e.message;
  if (typeof e.error?.message === 'string') return e.error.message;
  return 'Unknown error';
}

function extractRetryAfterSeconds(e: SDKErrorLike): number | undefined {
  // Prefer real headers when we still have them.
  const fromHeaders = parseRetryAfterFromError(e);
  if (fromHeaders !== undefined) return fromHeaders;
  // Otherwise accept a value an upstream layer already extracted. Without this,
  // any error that crossed a stream-chunk boundary lost its Retry-After even
  // though the provider sent one, and every downstream backoff decision was made
  // blind.
  const direct = e.retryAfterSeconds;
  return typeof direct === 'number' && Number.isFinite(direct) && direct >= 0 ? direct : undefined;
}

function extractAnthropicOverageHint(e: SDKErrorLike): string | undefined {
  const h = e.headers ?? e.response?.headers;
  if (!h) return undefined;
  let raw: string | null | undefined;
  if (typeof (h as Headers).get === 'function') {
    raw = (h as Headers).get('anthropic-ratelimit-unified-overage-disabled-reason');
  } else {
    const rec = h as Record<string, string | string[] | undefined>;
    const v =
      rec['anthropic-ratelimit-unified-overage-disabled-reason'] ??
      rec['Anthropic-Ratelimit-Unified-Overage-Disabled-Reason'];
    raw = Array.isArray(v) ? v[0] : v;
  }
  return typeof raw === 'string' && raw.length > 0 ? raw : undefined;
}

const CONTEXT_OVERFLOW_REGEX =
  /context (?:limit|window|length).{0,256}?(\d{1,64})[^\d]{1,64}(\d{1,64})[^\d]{1,64}(\d{1,64})/i;

const GOOGLE_TOKEN_OVERFLOW_PHRASE = 'exceeds the maximum number of tokens allowed';

function matchesContextOverflow(message: string): boolean {
  if (CONTEXT_OVERFLOW_REGEX.test(message)) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes('context_length_exceeded') ||
    lower.includes('model_context_window_exceeded') ||
    lower.includes('prompt is too long') ||
    lower.includes('maximum context length') ||
    lower.includes(GOOGLE_TOKEN_OVERFLOW_PHRASE)
  );
}

/**
 * Provider-native codes that mean "this quota window is spent", as opposed to
 * "you are going too fast right now".
 *
 * The distinction is not cosmetic. A short 429 should be waited out on the same
 * route; an exhausted window must take the whole quota pool out of service until
 * it resets, or every subsequent request burns a round-trip rediscovering the
 * same wall. The signal is already present on the error object, OpenAI puts
 * `insufficient_quota` in `error.type`/`error.code`, Google reports
 * `RESOURCE_EXHAUSTED` in `error.status`, and was simply never read.
 */
const QUOTA_EXHAUSTED_CODES: ReadonlySet<string> = new Set([
  'quota_exceeded',
  'resource_exhausted',
]);

/**
 * Codes that mean the account is out of money, not that a window is momentarily
 * spent. They read like quota and are not: waiting does not add funds and
 * neither does another provider, so they must never be fallbackable. OpenAI
 * sends `insufficient_quota` for "check your plan and billing details", and
 * `billing_hard_limit_reached` when a spend ceiling is hit.
 */
const BILLING_EXHAUSTED_CODES: ReadonlySet<string> = new Set([
  'insufficient_quota',
  'billing_hard_limit_reached',
]);

export const SPENDING_CAP_PROVIDER_HINT = 'spending_cap';

// The shared free pool's window is spent while the provider's paid routes stay
// healthy, so a consumer must not read this as the provider being down.
export const FREE_POOL_PROVIDER_HINT = 'free_pool_window';

/**
 * Alibaba Model Studio answers an exhausted promotional allocation with
 * `AllocationQuota.FreeTierOnly` (HTTP 403 when "free quota only" is on). It is a
 * quota fact about one model's pool, never a credential fact: a 403 read as
 * `auth` would park every route on the provider over one spent allocation.
 */
const ALLOCATION_QUOTA_CODES: ReadonlySet<string> = new Set(['allocationquota.freetieronly']);
export const FREE_QUOTA_EXHAUSTED_CODE = 'free_quota_exhausted';
export const FREE_TIER_ONLY_PROVIDER_HINT = 'free_tier_only';
export const MODEL_STUDIO_ACCOUNT_BILLING_HINT = 'account_billing';
export const MODEL_STUDIO_MODEL_ACCESS_DENIED_HINT = 'model_access_denied';
export const MODEL_STUDIO_MODEL_NOT_FOUND_HINT = 'model_not_found';
export const MODEL_STUDIO_MODEL_RETIRED_HINT = 'model_retired';

// A spent free allocation on a model with no paid route shares its codes with
// an ordinary throttle, so the whole documented message decides it.
const MODEL_STUDIO_FREE_ALLOCATION_SPENT_CODES: ReadonlySet<string> = new Set([
  'throttling.allocationquota',
  'insufficient_quota',
]);
const MODEL_STUDIO_FREE_ALLOCATION_SPENT_MESSAGE = 'free allocated quota exceeded.';
const MODEL_STUDIO_THROTTLING_CODES: ReadonlySet<string> = new Set([
  'throttling',
  'throttling.ratequota',
  'throttling.burstrate',
  'throttling.allocationquota',
  'limit_requests',
  'limit_burst_rate',
  'insufficient_quota',
]);
const MODEL_STUDIO_ACCOUNT_BILLING_CODES: ReadonlySet<string> = new Set([
  'arrearage',
  'budgetlimitexceeded',
  'prepaidbilloverdue',
  'postpaidbilloverdue',
  'commoditynotpurchased',
]);
const MODEL_STUDIO_MODEL_NOT_FOUND_CODES: ReadonlySet<string> = new Set([
  'modelnotfound',
  'model_not_found',
  'model_not_supported',
]);
const MODEL_STUDIO_MODEL_NOT_FOUND_MESSAGE = 'model not exist.';
const MODEL_STUDIO_MODEL_ACCESS_DENIED_CODES: ReadonlySet<string> = new Set([
  'model.accessdenied',
  'workspace.accessdenied',
  'app.accessdenied',
  'accessdenied',
  'access_denied',
]);
const MODEL_STUDIO_MODEL_RETIRED_CODES: ReadonlySet<string> = new Set(['endpoint.accessdenied']);
const MODEL_STUDIO_CONTENT_INSPECTION_CODES: ReadonlySet<string> = new Set([
  'datainspectionfailed',
  'data_inspection_failed',
]);

/**
 * A safety stop read from the provider's own typed error code, as opposed to
 * `safety_refusal`, which is inferred from the words of a message. A caller that
 * ends a turn as declined acts only on a structured signal: this code, or a
 * `content_blocked` finish. Words in a message can come from anything,
 * including a server error that happens to mention a safety check.
 */
export const SAFETY_POLICY_REJECTION_CODE = 'safety_policy_rejection';

/**
 * A discounted-capacity marketplace refuses a request whose required discount
 * has no qualifying supply (Cheaper Inference: HTTP 503 `min_discount_unavailable`)
 * rather than serving it at a higher price. The route has no capacity at the
 * price we accept; the provider is not down, and the request moves on.
 */
const MIN_DISCOUNT_UNAVAILABLE_CODES: ReadonlySet<string> = new Set(['min_discount_unavailable']);
export const MIN_DISCOUNT_UNAVAILABLE_CODE = 'min_discount_unavailable';

/**
 * A routing marketplace refuses a model because none of the endpoints behind it
 * satisfy the data policy the ACCOUNT is configured to require, rather than
 * serving it from an endpoint that does not.
 *
 * Observed as an OpenRouter 404: "0 endpoints out of 1 requested are available
 * matching your guardrail restrictions and data policy ... ZDR violation
 * (account settings)". Read as a plain `client_error` it was neither retried
 * nor rotated, so a model in the picker failed every single time it was chosen
 * and the user was told the request had been rejected, which implicates the
 * request rather than the configuration.
 *
 * Same shape as `min_discount_unavailable` above and classified the same way:
 * the route has no supply on terms we accept, the provider is not down, and the
 * request moves on to a route that does. Never retryable on the same route,
 * which would fail identically for as long as the setting stands.
 */
export const DATA_POLICY_NO_ENDPOINT_CODE = 'data_policy_no_endpoint';

/** A provider refused one field of the request we built: our bug, not a missing model. */
export const INVALID_REQUEST_FIELD_CODE = 'invalid_request_field';

const PROVIDER_MESSAGE_FIELD = /"message"\s*:\s*"([a-z_][a-z0-9_]*(?:\.[a-z0-9_]+)*)\s*:/i;
const PROVIDER_PARAM_FIELD = /"param"\s*:\s*"([a-z_][a-z0-9_.]*)"/i;

function rejectedRequestField(message: string, status: number | undefined): string | null {
  if (status !== 400 || !message.toLowerCase().includes('invalid_request')) return null;
  const field =
    PROVIDER_PARAM_FIELD.exec(message)?.[1] ?? PROVIDER_MESSAGE_FIELD.exec(message)?.[1] ?? null;
  return field && field !== 'model' ? field : null;
}
const DATA_POLICY_MARKERS = ['data policy', 'guardrail restrictions', 'data-retention policy'];
const NO_ENDPOINT_PATTERN = /\b(?:no|0|zero)\s+endpoints\b|\bendpoints\s+out\s+of\b/;

function errorCodeFields(e: SDKErrorLike): string[] {
  return [e.name, e.code, e.type, e.error?.type, e.error?.code, e.error?.status]
    .filter((raw): raw is string => typeof raw === 'string')
    .map((raw) => raw.trim().toLowerCase());
}

// What may prove an allowance or a balance spent. A consumer that withdraws a
// model for every account on that proof must not take it from wording a
// provider can echo back from the request.
type ExhaustionEvidence = 'code_fields' | 'code_fields_or_message';

function matchesAllocationQuotaExhausted(
  e: SDKErrorLike,
  lowerMessage: string,
  evidence: ExhaustionEvidence,
): boolean {
  if (errorCodeFields(e).some((code) => ALLOCATION_QUOTA_CODES.has(code))) return true;
  return (
    evidence === 'code_fields_or_message' &&
    [...ALLOCATION_QUOTA_CODES].some((code) => lowerMessage.includes(code))
  );
}

function matchesMinimumDiscountUnavailable(e: SDKErrorLike, lowerMessage: string): boolean {
  if (errorCodeFields(e).some((code) => MIN_DISCOUNT_UNAVAILABLE_CODES.has(code))) return true;
  return [...MIN_DISCOUNT_UNAVAILABLE_CODES].some((code) => lowerMessage.includes(code));
}

function matchesDataPolicyExclusion(lowerMessage: string): boolean {
  // A vendor-specific phrase on its own, because it names the cause exactly and
  // appears without the endpoint count in some responses.
  if (lowerMessage.includes('zdr violation')) return true;
  if (!DATA_POLICY_MARKERS.some((marker) => lowerMessage.includes(marker))) return false;
  return NO_ENDPOINT_PATTERN.test(lowerMessage);
}

function matchesSpendingCapExhausted(lowerMessage: string): boolean {
  return lowerMessage.includes('spending cap');
}

/**
 * OpenRouter meters its free pools in two windows and names the one it spent in
 * the 429 it returns: `free-models-per-min` reopens within the minute, and
 * `free-models-per-day` does not reopen for hours. Both used to classify as
 * plain `rate_limit`, so every Free user whose daily pool was gone was told to
 * try again in a moment.
 *
 * The window is only ever named in this marker. The body's `metadata` and the
 * `X-RateLimit-*` headers carry the limit, what is left of it and when it
 * resets, but none of them says which window reset it describes, so the marker
 * is the structured signal, read from the body's own `message` first and from
 * the SDK's flattened prose second.
 *
 * Deliberately anchored on OpenRouter's own pool name rather than on a generic
 * "per day" phrase, which several other providers use for limits that are not
 * a free pool at all.
 */
const FREE_POOL_WINDOW_MARKER = 'free-models-per-';
const SHORT_RATE_LIMIT_WINDOWS: ReadonlySet<string> = new Set(['sec', 'second', 'min', 'minute']);

function freePoolWindow(e: SDKErrorLike, lowerMessage: string): string | undefined {
  const bodyMessage = typeof e.error?.message === 'string' ? e.error.message.toLowerCase() : '';
  for (const source of [bodyMessage, lowerMessage]) {
    const markerAt = source.indexOf(FREE_POOL_WINDOW_MARKER);
    if (markerAt === -1) continue;
    const window = /^[a-z]+/.exec(source.slice(markerAt + FREE_POOL_WINDOW_MARKER.length));
    if (window) return window[0];
  }
  return undefined;
}

function matchesFreePoolWindowExhausted(e: SDKErrorLike, lowerMessage: string): boolean {
  const window = freePoolWindow(e, lowerMessage);
  return window !== undefined && !SHORT_RATE_LIMIT_WINDOWS.has(window);
}

/**
 * A spending cap is a quota-window-exhausted signal in its own right, not
 * merely decoration on one of the other markers below. Gating it behind an
 * already-true `matchesQuotaExhausted` result meant a 429 that said ONLY
 * "spending cap" (no `insufficient_quota`, no matching code) fell through to
 * plain `rate_limit`, which is worth waiting out on the same route. A spent
 * spending cap is not: it needs the same pool-taken-out-of-service handling
 * as every other quota-exhausted signal, see `SPENDING_CAP_PROVIDER_HINT`.
 */
function matchesQuotaExhausted(e: SDKErrorLike, lowerMessage: string): boolean {
  const codes = [e.code, e.type, e.error?.type, e.error?.code, e.error?.status];
  for (const raw of codes) {
    if (typeof raw === 'string' && QUOTA_EXHAUSTED_CODES.has(raw.trim().toLowerCase())) {
      return true;
    }
  }
  return (
    lowerMessage.includes('quota exceeded') ||
    lowerMessage.includes('resource_exhausted') ||
    matchesSpendingCapExhausted(lowerMessage) ||
    matchesFreePoolWindowExhausted(e, lowerMessage)
  );
}

/**
 * The credential is valid and funded, but the account's plan or tier is not
 * entitled to the model that was asked for. Vercel AI Gateway returns a 403
 * carrying `no_providers_available` / `RestrictedModelsError` when a free-tier
 * key requests a premium model.
 *
 * Deliberately NOT `auth`, for the same reason `billing_exhausted` is not: the
 * key works. Classifying an entitlement refusal as a credential failure would
 * take the whole provider out of service over one model the tier cannot reach,
 * when the correct response is to route around that model and keep the route.
 */
const TIER_RESTRICTED_CODES: ReadonlySet<string> = new Set([
  'no_providers_available',
  'restrictedmodelserror',
]);

/**
 * The same refusal arrives without any of those codes. Vercel AI Gateway
 * answers a free-tier key asking for a premium model with a bare 403 whose
 * only signal is the sentence, and read as a credential failure it took the
 * whole gateway out of service and ended the turn on "the selected model is
 * not available" while the reader was on Auto.
 */
const TIER_RESTRICTED_MARKERS: readonly string[] = [
  'do not have access to this model',
  'does not have access to this model',
  'free tier users do not have access',
  'upgrade to paid credits',
  'not entitled to this model',
];

function matchesTierRestricted(
  e: SDKErrorLike,
  status: number | undefined,
  lowerMessage: string,
): boolean {
  if (status !== 403) return false;
  const codes = [e.name, e.code, e.type, e.error?.type, e.error?.code, e.error?.status];
  if (
    codes.some(
      (raw) => typeof raw === 'string' && TIER_RESTRICTED_CODES.has(raw.trim().toLowerCase()),
    )
  ) {
    return true;
  }
  return TIER_RESTRICTED_MARKERS.some((marker) => lowerMessage.includes(marker));
}

/**
 * The upstream account is out of money.
 *
 * A 402 is unambiguous. The wording checks cover providers that return a 400/429
 * with a balance message instead. This must never be classified `auth`: an
 * unfunded key is still a valid key, and treating it as a credential failure is
 * what previously caused an exhausted paid account to rotate the request onto a
 * DIFFERENT paid provider rather than surfacing the billing problem.
 */
function matchesBillingExhausted(
  e: SDKErrorLike,
  status: number | undefined,
  lowerMessage: string,
  evidence: ExhaustionEvidence,
): boolean {
  if (status === 402) return true;
  if (errorCodeFields(e).some((code) => BILLING_EXHAUSTED_CODES.has(code))) return true;
  if (evidence === 'code_fields') return false;
  return (
    lowerMessage.includes('credit balance is too low') ||
    lowerMessage.includes('insufficient credit') ||
    lowerMessage.includes('insufficient funds') ||
    lowerMessage.includes('payment required') ||
    lowerMessage.includes('billing hard limit') ||
    // The code itself, for the case the repo already knows about: once an error
    // crosses a stream-chunk boundary the structured fields are gone and only
    // the reconstructed message survives.
    lowerMessage.includes('insufficient_quota') ||
    // OpenAI's own sentence for an unfunded account. "exceeded your current
    // quota" alone is deliberately NOT matched: several providers say that
    // about a per-minute window, which is `quota_exhausted`, not this.
    lowerMessage.includes('check your plan and billing details')
  );
}

function matchesAuthError(status: number | undefined, message: string): boolean {
  if (status === 401 || status === 403) return true;
  const lower = message.toLowerCase();
  return (
    lower.includes('invalid api key') ||
    lower.includes('not logged in') ||
    lower.includes('oauth token') ||
    lower.includes('authentication')
  );
}

function matchesToolValidation(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('tool_use ids were found without tool_result') ||
    lower.includes('unexpected tool_use_id') ||
    lower.includes('tool_use ids must be unique') ||
    (lower.includes('tool_calls') && lower.includes('mismatch'))
  );
}

function matchesMediaTooLarge(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('image exceeds') ||
    lower.includes('image dimensions exceed') ||
    lower.includes('many-image') ||
    lower.includes('maximum of') ||
    lower.includes('file size limit')
  );
}

function matchesSafetyReason(message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.includes('refusal') ||
    lower.includes('content_filter') ||
    lower.includes('content filter') ||
    lower.includes('safety') ||
    lower.includes('recitation') ||
    lower.includes('prohibited_content') ||
    lower.includes('blocklist')
  );
}

function matchesOverloaded(status: number | undefined, message: string): boolean {
  if (status === 529) return true;
  if (status === 503) return true;
  return /"type"\s*:\s*"overloaded_error"/i.test(message);
}

// What Node's fetch throws when the transport fails: before the headers
// (`fetch failed`) or with the body half read (`terminated`). Matched whole, so
// no provider text that merely contains the word can reach this branch.
const FETCH_TRANSPORT_FAILURE_MESSAGES = new Set(['fetch failed', 'terminated']);

// The OpenAI and Anthropic SDKs leave `name` as `Error` on what they throw when
// no answer arrived, so their own fixed sentences are the only mark there is.
// None of them carries a status, which a provider's own words nearly always do.
const SDK_CONNECTION_MESSAGE = 'connection error.';
const SDK_TIMEOUT_MESSAGE = 'request timed out.';
const SDK_ABORT_MESSAGE = 'Request was aborted.';

function isFetchTransportFailure(name: unknown, message: unknown): boolean {
  return (
    name === 'TypeError' &&
    typeof message === 'string' &&
    FETCH_TRANSPORT_FAILURE_MESSAGES.has(message.toLowerCase().trim())
  );
}

/** The Anthropic SDK rethrows a body that broke off as its own nameless error, with this as cause. */
function causedByFetchTransport(err: unknown): boolean {
  const cause = err instanceof Error ? err.cause : undefined;
  return cause instanceof Error && isFetchTransportFailure(cause.name, cause.message);
}

function matchesConnection(name: string | undefined, message: string): boolean {
  const lower = message.toLowerCase();
  return (
    lower.startsWith(SDK_CONNECTION_MESSAGE) ||
    isFetchTransportFailure(name, message) ||
    name === 'APIConnectionError' ||
    name === 'APIConnectionTimeoutError' ||
    name === 'EmptyStreamError' ||
    lower.includes('econnreset') ||
    lower.includes('epipe') ||
    lower.includes('socket hang up') ||
    lower.includes('network error') ||
    lower.includes('ssl') ||
    lower.includes('certificate')
  );
}

const REQUEST_TIMEOUT_STATUS = 408;
const TOO_MANY_REQUESTS_STATUS = 429;

/**
 * A 4xx other than 408 and 429 is the provider refusing the request itself. Its
 * message can name a `timeout` parameter, and retrying it can never succeed.
 */
function isRequestRejectedStatus(status: number | undefined): boolean {
  return (
    typeof status === 'number' &&
    status >= 400 &&
    status < 500 &&
    status !== REQUEST_TIMEOUT_STATUS &&
    status !== TOO_MANY_REQUESTS_STATUS
  );
}

/**
 * Classify a thrown error from any provider into the canonical taxonomy.
 *
 * The branch order is significant, first match wins. Order is chosen so
 * the most specific signals are checked before the generic 4xx/5xx
 * fallbacks.
 *
 * @param err, the SDK or fetch error caught by the adapter.
 * @returns ClassifiedError with retry/fallback hints.
 */
export const ROUTE_GONE_CODE = 'route_gone_410';

export function classifyError(err: unknown): ClassifiedError {
  return classifyWithExhaustionEvidence(err, 'code_fields_or_message');
}

function classifyWithExhaustionEvidence(
  err: unknown,
  exhaustionEvidence: ExhaustionEvidence,
): ClassifiedError {
  // First, and before any text is looked at. A classification that survived the
  // stream-chunk boundary was computed from structure the adapter could see and
  // this layer cannot; re-deriving it from the message would only discard a
  // better answer in favour of one an attachment filename can steer.
  const carried = readCarriedClassification(err);
  if (carried) return carried;

  if (
    err instanceof Error &&
    (err.name === 'AbortError' ||
      err.name === 'APIUserAbortError' ||
      err.message === SDK_ABORT_MESSAGE)
  ) {
    return {
      category: 'aborted',
      code: 'aborted',
      retryable: false,
      fallbackable: false,
      message: err.message,
    };
  }

  if (err instanceof Error && err.name === UNSUPPORTED_FILE_INPUT_ERROR_NAME) {
    return {
      category: 'unsupported_input',
      code: 'unsupported_input',
      retryable: false,
      fallbackable: true,
      message: err.message,
    };
  }

  if (err instanceof RouteBudgetExhaustedError) {
    return {
      category: 'rate_limit',
      code: err.code,
      retryable: true,
      fallbackable: true,
      retryAfterSeconds: err.retryAfterSeconds,
      message: err.message,
    };
  }

  if (err instanceof Error && err.name === 'EmptyProviderResponseError') {
    return {
      category: 'empty_response',
      code: 'empty_response',
      retryable: false,
      fallbackable: true,
      message: err.message,
    };
  }

  const spent = spentTransportFailure(err);
  if (spent) {
    return {
      category: spent.timedOut ? 'api_timeout' : 'connection',
      code: spent.timedOut ? 'api_timeout' : 'connection_error',
      retryable: true,
      fallbackable: false,
      sameRouteSpent: true,
      message: extractMessage(asSDKError(err)),
    };
  }

  const e = asSDKError(err);
  const status = extractStatus(e);
  const message = extractMessage(e);
  const retryAfterSeconds = extractRetryAfterSeconds(e);
  const overageHint = extractAnthropicOverageHint(e);
  const lower = message.toLowerCase();

  const timedOut =
    (lower.includes('timeout') || lower === SDK_TIMEOUT_MESSAGE) &&
    !isRequestRejectedStatus(status);
  if (matchesConnection(e.name, message) || causedByFetchTransport(err) || timedOut) {
    return {
      category: timedOut ? 'api_timeout' : 'connection',
      code: timedOut ? 'api_timeout' : 'connection_error',
      retryable: true,
      fallbackable: false,
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  if (matchesAllocationQuotaExhausted(e, lower, exhaustionEvidence)) {
    return {
      category: 'quota_exhausted',
      code: FREE_QUOTA_EXHAUSTED_CODE,
      retryable: false,
      fallbackable: true,
      ...(typeof status === 'number' ? { status } : {}),
      message,
      providerHint: FREE_TIER_ONLY_PROVIDER_HINT,
    };
  }

  if (matchesMinimumDiscountUnavailable(e, lower)) {
    return {
      category: 'capacity_off_switch',
      code: MIN_DISCOUNT_UNAVAILABLE_CODE,
      retryable: false,
      fallbackable: true,
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  if (matchesDataPolicyExclusion(lower)) {
    return {
      category: 'capacity_off_switch',
      code: DATA_POLICY_NO_ENDPOINT_CODE,
      retryable: false,
      fallbackable: true,
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  if (matchesOverloaded(status, message)) {
    return {
      category: 'server_overload',
      code: status === 529 ? 'overloaded_529' : 'overloaded_503',
      retryable: true,
      fallbackable: true,
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      ...(typeof status === 'number' ? { status } : {}),
      message,
      ...(overageHint ? { providerHint: overageHint } : {}),
    };
  }

  if (status === 429) {
    // A 429 means three very different things depending on the provider-native
    // code riding alongside it, and this branch returns before the generic
    // matchers further down ever run, so all three are decided here.
    //
    // OpenAI answers an unfunded account with 429 + `insufficient_quota`
    // ("check your plan and billing details"), which is an operator problem:
    // no wait and no other provider fixes it, so it must reach the caller as
    // `billing_exhausted` rather than being retried or routed around.
    //
    // A spent quota WINDOW is a 429 too, and there retrying in a second cannot
    // help while a different pool is fine. A plain 429 is back-pressure and IS
    // worth waiting out. All three were previously collapsed into `rate_limit`,
    // and then the first two into `quota_exhausted`.
    if (matchesBillingExhausted(e, status, lower, exhaustionEvidence)) {
      return {
        category: 'billing_exhausted',
        code: 'credit_balance_low',
        retryable: false,
        fallbackable: false,
        status: 429,
        message,
      };
    }
    if (matchesQuotaExhausted(e, lower)) {
      return {
        category: 'quota_exhausted',
        code: 'insufficient_quota_429',
        // Retrying the SAME route is pointless until the window resets; a
        // different route with its own quota is fine, which is why this stays
        // fallbackable while `retryable` is false.
        retryable: false,
        fallbackable: true,
        ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
        status: 429,
        message,
        ...(overageHint
          ? { providerHint: overageHint }
          : matchesSpendingCapExhausted(lower)
            ? { providerHint: SPENDING_CAP_PROVIDER_HINT }
            : matchesFreePoolWindowExhausted(e, lower)
              ? { providerHint: FREE_POOL_PROVIDER_HINT }
              : {}),
      };
    }
    return {
      category: 'rate_limit',
      code: 'rate_limit_429',
      retryable: true,
      fallbackable: true,
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      status: 429,
      message,
      ...(overageHint ? { providerHint: overageHint } : {}),
    };
  }

  if (lower.includes('opus is experiencing high load')) {
    return {
      category: 'capacity_off_switch',
      code: 'capacity_off_switch',
      retryable: false,
      fallbackable: true,
      message,
    };
  }

  if (matchesContextOverflow(message)) {
    return {
      category: 'context_overflow',
      code: 'context_overflow',
      retryable: true, // retry generator resizes max_tokens
      fallbackable: true,
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  if (matchesToolValidation(message)) {
    return {
      category: 'tool_validation',
      code: 'tool_validation',
      retryable: false,
      fallbackable: false,
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  if (matchesMediaTooLarge(message)) {
    return {
      category: 'media_too_large',
      code: 'media_too_large',
      retryable: false,
      fallbackable: false,
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  if (status === 413) {
    return {
      category: 'media_too_large',
      code: 'request_too_large_413',
      retryable: false,
      fallbackable: false,
      status: 413,
      message,
    };
  }

  const requestField = rejectedRequestField(message, status);
  if (requestField) {
    return {
      category: 'invalid_input',
      code: INVALID_REQUEST_FIELD_CODE,
      retryable: false,
      fallbackable: false,
      status: 400,
      message,
      requestField,
    };
  }

  // 410 Gone: this host no longer serves the model. That is a fact about the
  // route, not the request, so another host of the same model may still
  // answer; classified with the other route-level refusals so failover moves
  // on instead of ending the turn, or worse, ending it with nothing.
  if (status === 410) {
    return {
      category: 'capacity_off_switch',
      code: ROUTE_GONE_CODE,
      retryable: false,
      fallbackable: true,
      status,
      message,
    };
  }

  if (lower.includes('model') && (lower.includes('not found') || lower.includes('invalid'))) {
    return {
      category: 'invalid_model',
      code: 'invalid_model',
      retryable: false,
      fallbackable: true, // try next in chain
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  if (matchesTierRestricted(e, status, lower)) {
    return {
      category: 'invalid_model',
      code: 'model_tier_restricted',
      retryable: false,
      fallbackable: true,
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  if (matchesBillingExhausted(e, status, lower, exhaustionEvidence)) {
    return {
      category: 'billing_exhausted',
      code: status === 402 ? 'payment_required_402' : 'credit_balance_low',
      // Waiting does not add funds, and neither does another provider: this is
      // an operator problem, not a routing problem.
      retryable: false,
      fallbackable: false,
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  if (matchesAuthError(status, message)) {
    const lowerOAuth = lower.includes('oauth token has been revoked');
    const orgDisabled = lower.includes('organization has been disabled');
    return {
      category: 'auth',
      code: lowerOAuth
        ? 'oauth_revoked'
        : orgDisabled
          ? 'org_disabled'
          : status === 401
            ? 'auth_401'
            : 'auth_403',
      retryable: status === 401,
      fallbackable: false,
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  // Branch 12, safety / refusal, inferred from the words alone. A 5xx is the
  // provider failing, never a policy decision, whatever its message mentions.
  if (matchesSafetyReason(message) && !(typeof status === 'number' && status >= 500)) {
    return {
      category: 'safety',
      code: 'safety_refusal',
      retryable: false,
      fallbackable: true, // try a different model
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  if (lower.includes('pause_turn') || e.error?.type === 'pause_turn') {
    return {
      category: 'pause_turn',
      code: 'pause_turn',
      retryable: false,
      fallbackable: false,
      ...(typeof status === 'number' ? { status } : {}),
      message,
    };
  }

  if (typeof status === 'number' && status >= 500) {
    return {
      category: 'server_error',
      code: `server_error_${status}`,
      retryable: true,
      fallbackable: status >= 502 && status <= 504,
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      status,
      message,
    };
  }

  if (typeof status === 'number' && status >= 400) {
    return {
      category: 'client_error',
      code: `client_error_${status}`,
      retryable: false,
      fallbackable: false,
      status,
      message,
    };
  }

  return {
    category: 'unknown',
    code: 'unknown',
    retryable: false,
    fallbackable: false,
    message,
  };
}

export function classifyModelStudioError(err: unknown): ClassifiedError {
  const carried = readCarriedClassification(err);
  if (carried) return carried;
  const e = asSDKError(err);
  const codes = errorCodeFields(e);
  const status = extractStatus(e);
  const message = extractMessage(e);
  const withStatus = typeof status === 'number' ? { status } : {};
  const named = (set: ReadonlySet<string>) => codes.some((code) => set.has(code));
  const statedMessage = (typeof e.error?.message === 'string' ? e.error.message : message)
    .trim()
    .toLowerCase();

  if (
    named(ALLOCATION_QUOTA_CODES) ||
    (named(MODEL_STUDIO_FREE_ALLOCATION_SPENT_CODES) &&
      statedMessage === MODEL_STUDIO_FREE_ALLOCATION_SPENT_MESSAGE)
  ) {
    return {
      category: 'quota_exhausted',
      code: FREE_QUOTA_EXHAUSTED_CODE,
      retryable: false,
      fallbackable: true,
      ...withStatus,
      message,
      providerHint: FREE_TIER_ONLY_PROVIDER_HINT,
    };
  }
  if (named(MODEL_STUDIO_ACCOUNT_BILLING_CODES)) {
    return {
      category: 'billing_exhausted',
      code: 'provider_account_billing',
      retryable: false,
      fallbackable: false,
      ...withStatus,
      message,
      providerHint: MODEL_STUDIO_ACCOUNT_BILLING_HINT,
    };
  }
  if (named(MODEL_STUDIO_THROTTLING_CODES)) {
    const retryAfterSeconds = extractRetryAfterSeconds(e);
    return {
      category: 'rate_limit',
      code: 'rate_limit_429',
      retryable: true,
      fallbackable: true,
      ...(retryAfterSeconds !== undefined ? { retryAfterSeconds } : {}),
      ...withStatus,
      message,
    };
  }
  if (named(MODEL_STUDIO_CONTENT_INSPECTION_CODES)) {
    return {
      category: 'safety',
      code: SAFETY_POLICY_REJECTION_CODE,
      retryable: false,
      fallbackable: true,
      ...withStatus,
      message,
    };
  }
  const modelRefusalHint = named(MODEL_STUDIO_MODEL_RETIRED_CODES)
    ? MODEL_STUDIO_MODEL_RETIRED_HINT
    : named(MODEL_STUDIO_MODEL_ACCESS_DENIED_CODES)
      ? MODEL_STUDIO_MODEL_ACCESS_DENIED_HINT
      : null;
  if (modelRefusalHint) {
    return {
      category: 'invalid_model',
      code: 'model_tier_restricted',
      retryable: false,
      fallbackable: true,
      ...withStatus,
      message,
      providerHint: modelRefusalHint,
    };
  }
  if (
    named(MODEL_STUDIO_MODEL_NOT_FOUND_CODES) ||
    statedMessage === MODEL_STUDIO_MODEL_NOT_FOUND_MESSAGE
  ) {
    return {
      category: 'invalid_model',
      code: 'invalid_model',
      retryable: false,
      fallbackable: true,
      ...withStatus,
      message,
      providerHint: MODEL_STUDIO_MODEL_NOT_FOUND_HINT,
    };
  }
  return classifyWithExhaustionEvidence(err, 'code_fields');
}

export function parseContextOverflow(
  message: string,
): { inputTokens: number; requestedMaxTokens: number; contextLimit: number } | null {
  const m = CONTEXT_OVERFLOW_REGEX.exec(message);
  if (!m || !m[1] || !m[2] || !m[3]) return null;
  const a = Number.parseInt(m[1], 10);
  const b = Number.parseInt(m[2], 10);
  const c = Number.parseInt(m[3], 10);
  if (!Number.isFinite(a) || !Number.isFinite(b) || !Number.isFinite(c)) return null;
  return { inputTokens: a, requestedMaxTokens: b, contextLimit: c };
}
