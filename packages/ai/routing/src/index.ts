/**
 * @agiworkforce/routing
 *
 * Shared heuristic classifier, Indic-script detector, and pricing helpers
 * for the AGI Workforce auto-routing system. Pure-TypeScript, zero side effects,
 * zero shared module state, safe to call from any surface (web, desktop,
 * mobile, extensions).
 *
 * Auto task requirements and slot assignments live in
 * `@agiworkforce/model-registry`; this package owns the pure classifier and
 * trust/capability-aware resolver. The legacy `three-tier-router` is retired.
 *
 * Public API:
 *   - `classifyTaskLocally(message, history, attachments?)`, heuristic taxonomy.
 *   - `applyConversationContext(local, ctx)`, 5-turn sticky pivot.
 *   - `estimateTokens(text, model?)`, provider-specific tokenizer estimates.
 *   - `detectIndicScript(text, threshold?)`, Pool C language gate.
 *   - `tokenizerDriftFactor(modelId)`, tokenizer-drift inflation for
 *     cost/latency re-baselining.
 *   - `classifyTaskFamily(signals)`, deterministic structural task-family fast
 *     path; returns `family: null` when it declines, and the caller must then
 *     run the existing Auto policy unchanged.
 *   - `resolveTaskFamilyOrdering(...)` / `orderPreferredSlotsForTaskFamily(...)`
 *, per-family quality floor plus cost ranking over the ALREADY-ADMITTED
 *     candidate set. The result is always a permutation of that set.
 *   - `taskFamilyRoutingStageEnabled()` / `TASK_FAMILY_STAGE_ENV`, the
 *     operator kill switch for the stage. ON unless the env names `0`,
 *     `false` or `off`.
 *
 * @packageDocumentation
 */

export { applyConversationContext, classifyTaskLocally, estimateTokens } from './classify';
export {
  CALLER_PAGE_TOOL_NAMES,
  offersPageActions,
  requestsPageAction,
  routingTaskTypeForPageTurn,
} from './page-action-intent';
export {
  classifyResponseOutputIntent,
  classifyImageToolIntent,
  imageToolIntentAllows,
  requestsSeparateImageResources,
  isSelfContainedResponseRequest,
  requestsNonImageOutput,
} from './output-intent';
export type {
  ImageToolIntent,
  ImageToolIntentContext,
  ResponseOutputIntent,
} from './output-intent';
export {
  ANSWER_DEPTHS,
  ANSWER_FORMATS,
  RESPONSE_OUTPUT_TOKEN_CEILINGS,
  planResponseBudget,
} from './response-budget';
export type {
  AnswerDepth,
  AnswerFormat,
  ClarificationRequirement,
  ResponseBudgetInput,
  ResponseBudgetPlan,
  ResponseBudgetSource,
  SemanticResponseAssessment,
} from './response-budget';
export {
  canaryBucket,
  canaryRoutingEnabled,
  developerJurisdictionAllowed,
  explainRouteAdmission,
  routeAccessRefusalFor,
  routeRestrictionVocabulary,
  routeDimensionsOf,
  listProfileModelOrder,
  modelDeveloperJurisdiction,
  modelsPastDeprecationDate,
  observedHealthRankingEnabled,
  observedRouteHealthFromSnapshots,
  observedRoutePenalty,
  previewAutoRoute,
  resolveAutoRoute,
  routesAsFreePlan,
  routeCostsAboveCreditPrice,
  routePriceExceedsCreditPrice,
  resolveTierMaximumProfile,
  managedRuntimeProfileForSurfaceTask,
  runtimeProfileImplementsTask,
  shadowMirroringEnabled,
  unhonouredCapabilityPenalty,
  CANARY_ENV,
  OBSERVED_HEALTH_ENV,
  SHADOW_ENV,
} from './auto';
export { describeUnavailableAutoRoute } from './unavailable-route-message';
export { routingStageEnabled } from './routing-stages';
export {
  buildRoutingDecisionTrace,
  ROUTING_POLICY_VERSION,
  ROUTING_TRACE_SCHEMA_VERSION,
  type RoutingResponseAssessmentTrace,
} from './routing-trace';
export type { RoutingCohort, RoutingDecisionTrace, RoutingTraceRoute } from './routing-trace';
export type {
  AutoRoutePreview,
  RoutePreviewCandidate,
  RoutePreviewExcluded,
  RoutePreviewScoreFactors,
} from './auto';
export { getAutoCapabilityEnvelope, listAutoModelKeys } from './auto-capability-envelope';
export {
  resolveByokAvailability,
  resolveLocalAvailability,
  resolveManagedAvailability,
  resolveModelAvailability,
  type ModeAvailability,
  type ModelAvailabilityAnswer,
  type ModelAvailabilityInput,
  type ModelAvailabilityReason,
} from './model-availability';
export { resolveFreeAutoRoute } from './free-auto';
export type {
  FreeAutoCandidate,
  FreeAutoDecision,
  FreeAutoRejection,
  FreeAutoRejectionReason,
  FreeAutoRequest,
  FreeAutoSelection,
  FreeAutoUnavailable,
} from './free-auto';
export {
  effectiveRouteHealth,
  emptyRuntimeState,
  isFreeEligibilityValid,
  isSelfHealingReason,
} from './runtime-state';
export type {
  FreeEligibility,
  QuotaPool,
  RouteHealth,
  RouteHealthSnapshot,
  RouteOutcome,
  RouteOutcomeClass,
  RouteUnavailabilityReason,
  RoutingRuntimeState,
} from './runtime-state';
export {
  buildRouteHealthSnapshot,
  createRouteHealthStore,
  resolveRouteReliabilityConfig,
  routeFallbackReading,
  DEFAULT_ROUTE_RELIABILITY_CONFIG,
  ROUTE_RELIABILITY_FLOOR_ENV,
  ROUTE_RELIABILITY_MIN_SAMPLES_ENV,
  DEFAULT_ROUTE_HEALTH_CONFIG,
  encodeRouteOutcomeEvent,
  healthyRouteHealthSnapshot,
  isCredentialUnfunded,
  isRoutePolicyExcluded,
  isRouteBreakerOpen,
  isRouteHealthDegraded,
  parseRouteOutcomeEvents,
  resolveCredentialCooldownConfig,
  resolveModelLockoutConfig,
  resolveRouteHealthConfig,
  resolveRouteHealthConfigForScope,
  routeBreakerState,
  routeBreakerStateWithDegradeBand,
  routeHealthEventsKey,
  CREDENTIAL_COOLDOWN_BASE_ENV,
  CREDENTIAL_COOLDOWN_CONSECUTIVE_FAILURES_ENV,
  CREDENTIAL_COOLDOWN_FAILURE_RATE_ENV,
  CREDENTIAL_COOLDOWN_MAX_ENV,
  CREDENTIAL_COOLDOWN_MIN_SAMPLES_ENV,
  CREDENTIAL_COOLDOWN_TRIP_WINDOW_ENV,
  CREDENTIAL_COOLDOWN_WINDOW_ENV,
  MODEL_LOCKOUT_CONSECUTIVE_FAILURES_ENV,
  MODEL_LOCKOUT_COOLDOWN_ENV,
  MODEL_LOCKOUT_FAILURE_RATE_ENV,
  MODEL_LOCKOUT_MAX_COOLDOWN_ENV,
  MODEL_LOCKOUT_MIN_SAMPLES_ENV,
  MODEL_LOCKOUT_TRIP_WINDOW_ENV,
  MODEL_LOCKOUT_WINDOW_ENV,
  ROUTE_BREAKER_CONSECUTIVE_FAILURES_ENV,
  ROUTE_BREAKER_COOLDOWN_ENV,
  ROUTE_BREAKER_FAILURE_RATE_ENV,
  ROUTE_BREAKER_MAX_COOLDOWN_ENV,
  ROUTE_BREAKER_MIN_SAMPLES_ENV,
  ROUTE_HEALTH_TRIP_WINDOW_ENV,
  ROUTE_HEALTH_WINDOW_ENV,
} from './route-health-store';
export type {
  RouteBreakerState,
  RouteFallbackReading,
  RouteHealthKeyValueBatch,
  RouteHealthKeyValueStore,
  RouteHealthConfig,
  RouteHealthScope,
  RouteHealthStore,
  RouteHealthStoreFailure,
  RouteHealthStoreFailureEvent,
  RouteHealthStoreOptions,
  RouteOutcomeEvent,
  RouteReliabilityConfig,
  RouteReliabilityObservation,
} from './route-health-store';
export {
  createRouteRateLimiter,
  evaluateRouteRateBudget,
  parseRouteRateLimitPolicy,
  parseRouteRateEvents,
  resolveRouteRateLimit,
  routeRateLimitId,
  routeRateLimitKey,
  routeRateLimitPolicyProblems,
  ROUTE_RATE_LIMIT_POLICY,
  ROUTE_RPM_REFUSAL,
  ROUTE_TPM_REFUSAL,
} from './rate-limits';
export type {
  RouteRateBudget,
  RouteRateBudgetInput,
  RouteRateEvent,
  RouteRateKey,
  RouteRateLimit,
  RouteRateLimiter,
  RouteRateLimiterFailureEvent,
  RouteRateLimiterOptions,
  RouteRateLimitPolicy,
  RouteRateRefusal,
} from './rate-limits';
export {
  breakerProfileForCredentialClass,
  credentialClassForProvider,
  DEFAULT_BREAKER_PROFILES,
  providerBreakerState,
  providerRouteHealthConfig,
  resilienceScopeForCategory,
  resolveCredentialClass,
  routeHealthConfigFromBreakerProfile,
  routeOutcomeClassForCategory,
  trustModesForProvider,
} from './breaker-profiles';
export type { BreakerProfile, CredentialClass, ResilienceScope } from './breaker-profiles';
export {
  buildCapabilityHealthSnapshot,
  capabilityHealthEventsKey,
  createCapabilityHealthStore,
  DEFAULT_CAPABILITY_HEALTH_CONFIG,
  honouredCapabilitySnapshot,
  resolveCapabilityHealthConfig,
  unhonouredCapabilitiesByRoute,
  CAPABILITY_HEALTH_MISS_THRESHOLD_ENV,
  CAPABILITY_HEALTH_WINDOW_ENV,
} from './capability-health';
export type {
  CapabilityHealthByRoute,
  CapabilityHealthConfig,
  CapabilityHealthKey,
  CapabilityHealthSnapshot,
  CapabilityHealthStore,
  CapabilityHealthStoreFailureEvent,
  CapabilityHealthStoreOptions,
  CapabilityObservationEvent,
  ObservedCapability,
} from './capability-health';
export type {
  AutoCapabilityEnvelope,
  AutoCapabilityEnvelopeRequest,
} from './auto-capability-envelope';
export type {
  AutoRouteDecision,
  AutoFallbackRoute,
  AutoRoutingRequest,
  IntrinsicCapability,
  ObservedRouteHealth,
  RouteCacheClass,
  RouteCommercialStatus,
  RouteDataRetention,
  RoutingProfile,
  RoutingTrustMode,
  SelectedAutoRoute,
  ShadowMirror,
  SwitchedOffSubjects,
  RouteRestrictionVocabulary,
  UnavailableAutoRoute,
  AutoModelRefusal,
} from './auto';
export {
  DEFAULT_INDIC_RATIO_THRESHOLD,
  detectIndicScript,
  type IndicDetectionResult,
  type IndicScript,
} from './indic';
export { tokenizerDriftFactor } from './pricing';
export {
  canonicalProvider,
  evaluateModelAccess,
  evaluateRouteAccess,
  inferenceRestrictsAnything,
  MODEL_POLICY_UNAVAILABLE,
  policyRestrictsAnything,
  squashRegistryId,
} from './model-policy';
export type {
  InferenceRouteRestrictions,
  ModelAccessAsk,
  ModelAccessCode,
  ModelAccessDecision,
  ModelAccessPolicy,
  RouteAccessAsk,
  RouteAccessDimension,
  RouteAccessPolicy,
  RouteDimensions,
} from './model-policy';
export { assessModelSwitchCache, priorTurnsHoldCache } from './model-switch-cache';
export type { ModelSwitchCacheAssessment, ModelSwitchCacheInput } from './model-switch-cache';
export {
  classifyTaskFamily,
  isTaskFamily,
  LONG_CONTEXT_TOKEN_THRESHOLD,
  SIMPLE_CHAT_MAX_CHARS,
  TASK_FAMILIES,
  TASK_FAMILY_INTENDED_TASK_TYPES,
} from './task-family';
export type {
  TaskFamily,
  TaskFamilyClassification,
  TaskFamilyReasonCode,
  TaskFamilySignals,
} from './task-family';
export {
  effectiveQualityFloor,
  expectedMicroUsdFromCents,
  MICRO_USD_PER_CENT,
  orderPreferredSlotsForTaskFamily,
  recordTaskFamilySelection,
  resolveTaskFamilyOrdering,
  slotQualityBand,
  TASK_FAMILY_STAGE_ENV,
  taskFamilyPolicy,
  taskFamilyRoutingStageEnabled,
} from './task-family-routing';
export type {
  TaskFamilyCandidate,
  TaskFamilyFloorRejection,
  TaskFamilyOrdering,
  TaskFamilyOrderingInput,
  TaskFamilyPolicyEntry,
  TaskFamilyQualityFloor,
  TaskFamilySelectionRecord,
  TaskFamilySlotCost,
  TaskFamilyStageDecision,
  TaskFamilyStageReason,
} from './task-family-routing';
export {
  isRoutingProfileId,
  profileForTaskFamily,
  ROUTING_PROFILES,
  ROUTING_PROFILE_IDS,
  routingProfile,
  routingProfileByName,
  weightedScore,
} from './profiles';
export type {
  NamedRoutingProfile,
  RoutingCandidateMeasurements,
  RoutingProfileId,
  RoutingProfileWeights,
} from './profiles';
export { speedFirstSlots } from './speed-first-slots';
export { isPickOnlySlot } from './pick-only-slots';
export { automaticModelChoices, preferredSlotsForFamily } from './automatic-model-choices';
export type { AutomaticModelChoice } from './automatic-model-choices';
export { detectWorkTask } from './work-task';
export type { WorkTaskReason } from './work-task';
export type {
  ClassifierResult,
  ConversationContext,
  RoutingAttachment,
  RoutingMessage,
  RoutingTaskType,
} from './types';
