/**
 * @agiworkforce/utils
 *
 * Shared utility functions for the AGI Workforce platform.
 *
 * @packageDocumentation
 */

export * from './signaling';

export { diffLineBlocks, diffLines, diffStat } from './lineDiff';
export type { DiffBlock, DiffLine, DiffStat } from './lineDiff';
export { uuidv7, isUuidV7, uuidV7TimestampMs, setUuidV7RandomSource } from './uuidv7';
export type { RandomBytesSource } from './uuidv7';

export {
  createManagedChatIdempotencyKey,
  isManagedChatIdempotencyKey,
  managedChatIdempotencyPurpose,
} from './managedChatIdempotency';
export type {
  ManagedChatIdempotencyIdentity,
  ManagedChatPurpose,
  ManagedChatSurface,
} from './managedChatIdempotency';

export {
  createManagedMediaIdempotencyKey,
  isManagedMediaIdempotencyKey,
  parseManagedMediaIdempotencyKey,
} from './managedMediaIdempotency';
export type {
  ManagedMediaIdempotencyIdentity,
  ManagedMediaOperation,
  ManagedMediaSurface,
} from './managedMediaIdempotency';

export { logger, redactSecrets, redactSecretsWithReport, scanSecrets } from './logger';
export {
  REDACTION_POLICIES,
  SECRET_DETECTION_RULES,
  SECRET_PATTERN_RULES,
  globalRulePattern,
  redactWithPolicy,
  redactWithSteps,
} from './secretRedaction';
export type {
  RedactionPolicy,
  RedactionReplacement,
  RedactionStep,
  SecretPatternRule,
  SecretRuleId,
  SecretRuleSeverity,
} from './secretRedaction';
export type { LogLevel, SecretScanOptions, SecretScanResult } from './logger';

export {
  formatDate,
  formatDateTime,
  formatRelativeTime,
  daysAgo,
  formatDaysAgo,
  formatDaysAgoIn,
  formatDaysAgoLabel,
  formatUpdatedLabel,
  formatCurrency,
  formatNumber,
  formatBytes,
  formatDuration,
  formatPercent,
  truncate,
  formatFileName,
} from './format';

export { validateEmail, validateUrl, type ValidationResult } from './validation';

export { debounce, withTimeout, AbortError } from './async';

export {
  runWithRetryPolicy,
  classifyRetryError,
  computeRetryDelayMs,
  createRetryBudget,
  readRetryAfterMs,
  RetryStoppedError,
  RetryAbortedError,
  RETRY_POLICY_DEFAULTS,
  type RetryPolicy,
  type RetryBudget,
  type RetryClassification,
  type RetryDisposition,
  type RetryStopReason,
  type RetryTelemetryEvent,
} from './retryPolicy';

export {
  INTERACTION_DEBOUNCE_MS,
  SEARCH_INPUT_DEBOUNCE_MS,
  FILTER_INPUT_DEBOUNCE_MS,
  REGISTRY_DISCOVERY_DEBOUNCE_MS,
  AUTOSAVE_DEBOUNCE_MS,
  type InteractionDebounceKind,
} from './interactionTimings';

export {
  CircuitBreaker,
  CircuitOpenError,
  DependencyOverloadedError,
  DependencyTimeoutError,
  circuitBreakerSnapshots,
  getCircuitBreaker,
  isDependencyUnavailableError,
  resetCircuitBreakers,
} from './circuitBreaker';

export type {
  CircuitBreakerOptions,
  CircuitBreakerSnapshot,
  CircuitLease,
  CircuitState,
  CircuitStateChange,
  LeaseOptions as CircuitLeaseOptions,
  DependencyRejection,
  DependencyRejectionReason,
  ExecuteOptions as CircuitBreakerExecuteOptions,
} from './circuitBreaker';

export {
  AppError,
  createError,
  isAppError,
  isMissingPagePartError,
  toAppError,
  getFriendlyError,
  formatErrorForChat,
  getErrorMessage,
  ErrorCode,
} from './errors';

export type { ApiError, FriendlyError, ErrorCodeValue } from './errors';

export * from './voice';

export { sha256, timingSafeEqual } from './crypto';

export { buildLocalToByokHandoffDraft, type HandoffTarget } from './privacyHandoff';
export type {
  BuildLocalToByokHandoffDraftParams,
  HandoffPreviewContextItem,
  LocalToByokHandoffPreview,
  RedactedHandoffContextItem,
} from './privacyHandoff';

export {
  fenceUntrustedContent,
  fenceUntrustedMemoryContent,
  UNTRUSTED_MEMORY_CONTEXT_RULES,
} from './fence';

export {
  formatPastChatContext,
  pastChatQueryTerms,
  selectRelevantPastChatExcerpts,
  truncatePastChatText,
  PAST_CHAT_MAX_EXCERPT_CHARS,
  PAST_CHAT_MAX_EXCERPTS,
  PAST_CHAT_MAX_TOTAL_CHARS,
  PAST_CHAT_MIN_MATCH_TERMS,
  type PastChatExcerpt,
} from './pastChatContext';

export {
  DEFAULT_IMAGE_ORIENTATION,
  IMAGE_METADATA_FORMATS,
  detectImageFormat,
  readExifOrientation,
  stripImageMetadata,
} from './imageMetadata';
export type { ImageMetadataFormat, ImageMetadataResult } from './imageMetadata';

export { formatThinkingDuration, deriveReasoningPhrase } from './reasoning';

export {
  normalizeDisplayName,
  resolveAccountDisplayName,
  accountInitial,
  emailDisplayName,
} from './displayName';

// pathContainment stays off this barrel deliberately: it imports `node:path`,
// which Metro cannot resolve, so re-exporting it here makes the mobile bundle
// unbuildable. Node-only consumers import '@agiworkforce/utils/path-containment'.
