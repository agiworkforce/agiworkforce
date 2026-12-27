/**
 * @agiworkforce/provider-runtime
 *
 * Cross-provider LLM runtime infrastructure: retry generator with sticky
 * `RetryContext`, stream watchdog, latched session-stable headers,
 * 30+ branch error classifier, gateway fingerprinting and fallback chain
 * resolution.
 *
 * This package is consumed by:
 *   - `packages/ai/providers/*`, every adapter, for `classifyError`,
 *     `toStreamErrorClassification` and `withStreamIdleWatchdog`. No adapter
 *     calls `withRetry`: an adapter retrying its own `stream()` would compete
 *     with the turn's deadline and failover budget, which it cannot see. For
 *     the same reason every SDK client is built with `PROVIDER_SDK_MAX_RETRIES`.
 *     Its fetch is `withReconnect`, which reopens a connection that dropped
 *     before any answer and passes every refusal on.
 *   - `apps/web/app/api/llm/`, the Next.js LLM routes, which own retry for a
 *     turn. The backoff runs at the stream-start seam in
 *     `chat/completions/lib/provider-deadlines.ts`, the one point where an
 *     attempt is known to have emitted nothing, and rotation runs above it in
 *     `chat/completions/lib/managed-failover.ts`.
 *   - `apps/extension` and `apps/mobile`, for the error taxonomy.
 *
 * @packageDocumentation
 */

export {
  CannotRetryError,
  FallbackTriggeredError,
  EmptyProviderResponseError,
  RouteBudgetExhaustedError,
  ROUTE_BUDGET_EXHAUSTED_ERROR_NAME,
  classifyError,
  classifyModelStudioError,
  isErrorCategory,
  toStreamErrorClassification,
  parseContextOverflow,
  DATA_POLICY_NO_ENDPOINT_CODE,
  INVALID_REQUEST_FIELD_CODE,
  SPENDING_CAP_PROVIDER_HINT,
  FREE_POOL_PROVIDER_HINT,
  FREE_TIER_ONLY_PROVIDER_HINT,
  MODEL_STUDIO_ACCOUNT_BILLING_HINT,
  MODEL_STUDIO_MODEL_ACCESS_DENIED_HINT,
  MODEL_STUDIO_MODEL_NOT_FOUND_HINT,
  MODEL_STUDIO_MODEL_RETIRED_HINT,
  SAFETY_POLICY_REJECTION_CODE,
  type ClassifiedError,
  type ErrorCategory,
} from './errors';

export {
  withRetry,
  computeDelay,
  retryAfterExceedsCeiling,
  sleep,
  createRetryContext,
  DEFAULT_MAX_RETRIES,
  FLOOR_OUTPUT_TOKENS,
  MAX_OVERLOAD_RETRIES,
  BASE_DELAY_MS,
  MAX_BACKOFF_MS,
  PROVIDER_SDK_MAX_RETRIES,
  MAX_SAME_PROVIDER_RETRIES_FOR_GROUNDED_REQUEST,
  type RetryContext,
  type RetryOptions,
  type RetryEvent,
  type RetryOperation,
} from './retry';

export { withReconnect } from './reconnect';

export {
  withStreamIdleWatchdog,
  endableRequest,
  StreamIdleTimeoutError,
  EmptyStreamError,
  DEFAULT_STREAM_IDLE_TIMEOUT_MS,
  LONG_REASONING_STREAM_IDLE_TIMEOUT_MS,
  type EndableRequest,
  type WatchdogOptions,
  type WatchdogHooks,
} from './watchdog';

export {
  validateBaseUrl,
  resolveValidatedBaseUrl,
  ALLOWED_DECISION_TRANSPORT_HOSTS,
  ALLOWED_MANAGED_PROVIDER_HOSTS,
  type ValidateBaseUrlOptions,
  type ValidateBaseUrlResult,
} from './base-url';

export { toolInvocationIdempotencyKey } from './idempotency';

export {
  CredentialFailoverState,
  isCredentialFailureCategory,
  type CredentialFailoverStateOptions,
} from './failover';

export { parseRetryAfter, parseRetryAfterFromError } from './retry-after-internal';

export {
  TRACEPARENT_HEADER,
  installProviderTracer,
  getProviderTracer,
  withProviderSpan,
  traceHeaders,
  type ProviderCallDescriptor,
  type ProviderTracer,
} from './tracing';
