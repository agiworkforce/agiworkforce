import 'server-only';
import {
  captureContextPolicySnapshot,
  contextPolicySnapshotsMatch,
  contextPolicySnapshotIsCurrent,
  CONTEXT_POLICY_RESTART_CODE,
  CONTEXT_POLICY_RESTART_MESSAGE,
  type ContextPolicySnapshot,
} from '@/lib/services/context-policy-snapshot';
import { withoutToolSchemaState, type ToolSchemaState } from './tool-schema-state';
import type { DeferredToolDefinition } from './deferred-tools';
import { autoNeedsProprietaryShare, describeAutoRefusal } from './auto-refusal';
import { hasUntrustedContext, type TurnTrustSnapshot } from './turn-trust-context';
import { conversationHoldsOutsideContent } from './stored-outside-content';
import { stripReservedCallerTools } from './caller-tool-reservation';
import {
  isManagedToolInventoryVersion,
  MANAGED_TOOL_INVENTORY_MESSAGE_NAME,
  type ManagedToolInventoryFields,
} from './managed-tool-inventory';
import { resolveUsageCreditsNotice } from '@/lib/server/usage-credits-notice';
import {
  admitDeepResearchContinuation,
  admitDeepResearchRun,
  type DeepResearchRunAdmission,
} from '@/lib/server/deep-research-count';
import { conversationInstructionBlock } from '@/lib/prompts/conversation-instructions';
import {
  agentAllowsImageGeneration,
  agentAllowsSkill,
  applyAgentTurnConfig,
  loadAgentTurnConfig,
  type AgentTurnConfig,
} from '@/lib/agents/agent-turn-config';

import { randomUUID } from 'node:crypto';
import { isAppError } from '@agiworkforce/utils';
import {
  assertAssistantContinuationSeed,
  readContinuedAssistantContent,
} from '@/lib/server/assistant-content-edits';
import { ASSISTANT_CONTENT_CHANGED_REASON } from '@agiworkforce/cloud-contracts';
import type { ConnectorOffer } from '@agiworkforce/cloud-contracts';
import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import {
  AGENT_EVENT_SCHEMA_VERSION,
  CallerToolStepBudgetSchema,
  DEFAULT_CALLER_TOOL_MAX_STEPS,
  MANAGED_CLOUD_CHAT_MAX_MESSAGE_PAGE_SIZE,
  MANAGED_OFFICE_FILE_TOOL_NAME,
  ManagedCloudMessageMetadataSchema,
  WEB_DOMAIN_RULE_MESSAGE,
  type ContextWindowFullDetails,
  type ContextWindowNotice,
} from '@agiworkforce/cloud-contracts';
import type {
  ChatContextBound,
  ManagedMemoryCitation,
  ResearchDeliverableSpec,
  ResearchStep,
  ResolvedWorkspaceControls,
  WorkspaceFeature,
} from '@agiworkforce/types';
import { managedChatIdempotencyPurpose } from '@agiworkforce/utils/managed-chat-idempotency';
import { developerProjectSpendRefusal } from '@/lib/developer-api/project-spend';
import { CONTINUE_GENERATION_INSTRUCTION } from '@agiworkforce/unified-chat/continue-generation';
import { readGlobalPrivacyControlHeader } from '@/lib/consent-signals';
import {
  BILLING_PERIOD_NOT_RENEWED_CODE,
  BILLING_PLAN_PRICING,
  CONTEXT_WINDOW_FULL_CODE,
  FREE_ACCOUNT_CAP_REFUSAL_REASON,
  chatContextUpgradeAvailable,
  planRoutingInputBudgets,
  EDIT_IMAGE_TOOL_NAME,
  GENERATE_IMAGE_TOOL_NAME,
  IMAGE_CARD_KIND,
  MODEL_EXCEEDS_REMAINING_USAGE_CODE,
  RESEARCH_GUIDANCE_MAX_CHARS,
  getPlanMaxAttachmentsPerMessage,
  getPlanMaxScheduledTasks,
  normalizeResearchDeliverable,
  requireBillingPlanTier,
} from '@agiworkforce/types';
import {
  AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS,
  DEFAULT_DATA_REGION,
  allowedDeveloperJurisdictions,
} from '@agiworkforce/compliance';
import { ToolCallResponseArraySchema } from '@/lib/validations/tool-calls';
import { modelSupportsResearch } from '@/features/chat/lib/research-capability-gate';
import { offersDeepResearch } from './research-offer-decision';
import { readActiveStudyInstruction } from '@/features/study/server/study-session-store';
import { AgiWorkGoalSchema, AgiWorkSuppliedPlanSchema } from './agiwork-plan';
import {
  autoWorkGoal,
  demoteAutoPromotedWork,
  resolveTurnWorkMode,
  type TurnWorkModeResolution,
} from './turn-work-mode';
import { FREE_USAGE_LIMIT_REACHED_MESSAGE } from './upstream-error-copy';
import {
  freeBudgetReply,
  freeModelPromotionLimitReply,
  turnRefusalResponse,
  usageRefusalReply,
} from './turn-refusal-reply';
import {
  admitFreeModelPromotionTurn,
  freeModelPromotionContextSizing,
  type FreeModelPromotionTurn,
} from './free-model-promotion-turn';
import {
  FREE_MODEL_PROMOTION_LIMIT_CODE,
  freeModelPromotionCoversPlan,
  namesFreeModelPromotionModel,
  type FreeModelPromotion,
} from '@/lib/server/free-model-promotion';
import { demoteLowConfidencePremiumSelection } from './route-selection';
import {
  agentToolApprovalContext,
  hostedToolRunsUnasked,
  loadToolApprovalPolicy,
  type ToolApprovalAttendance,
} from './tool-approval-policy';
import {
  loadConnectorToolPermissions,
  readLockdown,
  scopeConnectorPermissionsToTurn,
} from './connector-tool-permissions';
import {
  MAX_MESSAGE_LENGTH,
  MAX_STATELESS_TOTAL_LENGTH,
  ToolChoiceSchema,
  ToolDefinitionSchema,
} from '@/lib/validations/llm';
import { logger } from '@/lib/logger';
import { stagedAttachmentPaths, type TurnAttachment } from '@/lib/e2b/attachment-staging';
import { EXECUTE_CODE_TOOL, resolveTurnCodeExecutionTools } from '@/lib/e2b/execution-tools';
import { e2bProvisioningReady } from '@/lib/e2b/gate';
import { e2bChatTemplate, officeTurnsUseSandbox } from '@/lib/e2b/chat-template';
import { hostedCodeExecutionReserveMicrousd } from '@/lib/e2b/hosted-code-execution';
import {
  DEVICE_HOST_HEADER,
  declarationForHost,
  parseDesktopHostDeclaration,
  type DesktopHostDeclaration,
  type DeviceStepCapability,
} from '@agiworkforce/local-runtime-contract';
import { deviceStepToolDefs } from '@/lib/device-steps/device-tools';
import type { DeviceWithdrawal } from '@/lib/device-steps/device-withdrawal';
import { deviceSurfaceOf, type DeviceStepOrigin } from '@/lib/device-steps/device-step-origin';
import { requestComesFromDevice } from '@/lib/device-steps/requesting-device';
import {
  cloudHostStepToolDefs,
  resolveCloudHostForTurn,
  type CloudHostDeclaration,
} from '@/lib/device-steps/cloud-host';
import {
  computerUseWithheldNotice,
  turnQuotaFeature,
  withoutComputerUse,
  type QuotaFeature,
} from './turn-quota-feature';
import {
  URL_FETCH_MAX_CALLS_PER_AGI_WORK_TURN,
  URL_FETCH_MAX_CALLS_PER_TURN,
  URL_FETCH_TOOL,
  urlFetchToolDef,
} from '@/lib/url-fetch/url-fetch-tool';
import {
  WEB_SEARCH_MAX_CALLS_PER_AGI_WORK_TURN,
  WEB_SEARCH_MAX_CALLS_PER_TURN,
  WEB_SEARCH_MAX_RESULTS,
  WEB_SEARCH_TOOL,
  webSearchToolDef,
  webSearchBackendConfigured,
} from '@/lib/web-search/web-search-tool';
import { resolveUserRoutingPreferences } from '@/lib/services/user-routing-preferences';
import { peekGroundingPool } from '@/lib/web-search/grounding-pool';
import {
  REQUIRED_SEARCH_SYSTEM_NUDGE,
  classifyAttachedSearchTool,
  replaceNativeWebSearchTool,
  resolveRequiredSearchEnforcement,
  detectFreshnessIntent,
  resolveWebSearchRequirement,
  shouldOfferWebSearchForTurn,
  webSearchToolOfferPolicyFor,
  type RequiredSearchEnforcement,
  type WebSearchRequirement,
} from '@/lib/web-search/required-search';
import {
  asksToChangeEarlierOfficeFile,
  changesEarlierOfficeFile,
  currentTextOfEarlierOfficeFile,
  listEarlierOfficeFiles,
  namesAChange,
  type EarlierOfficeFile,
} from '@/lib/services/earlier-office-files';
import {
  hasCodeExecutionOfferIntent,
  hasExplicitCodeExecutionOptOut,
} from '@/lib/code-execution/explicit-execution-intent';
import {
  EXECUTION_PLAN_GATED_SYSTEM_NOTICE,
  REQUIRED_EXECUTION_SYSTEM_NUDGE,
  resolveCodeExecutionRequirement,
  resolveRequiredExecutionEnforcement,
  type CodeExecutionRequirement,
  type RequiredExecutionEnforcement,
} from '@/lib/code-execution/required-execution';
import { placesBackendConfigured, placesSearchToolDef } from '@/lib/places/places-tool';
import {
  ITINERARY_CARD_KIND,
  asksForItinerary,
  isItineraryTool,
  itineraryToolDefinition,
} from '@/lib/places/itinerary-tool';
import {
  ANSWER_UI_CARD_KIND,
  answerUiToolDefinition,
  isAnswerUiTool,
} from '@/lib/services/answer-ui-tool-service';
import {
  PRODUCT_COMPARISON_CARD_KIND,
  asksForProductComparison,
  productComparisonToolDefinition,
} from '@/lib/services/product-comparison-tool-service';
import {
  imageChatToolDefinitions,
  imageChatToolOffer,
  imageChatSourceAvailable,
  latestTurnImage,
} from '@/app/api/media/image/lib/image-chat-tools';
import { placesSearchMicrousdPerCall } from '@/lib/places/places-config';
import { imageSearchMicrousdPerCall } from '@/lib/web-search/image-search-cost';
import {
  imageSearchBackendConfigured,
  imageSearchToolDefinition,
  imageSearchToolOffered,
} from '@/lib/web-search/image-search-tool';
import {
  PLACES_UNAVAILABLE_SYSTEM_NOTICE,
  REQUIRED_PLACES_SYSTEM_NUDGE,
  resolvePlacesRequirement,
  resolveRequiredPlacesEnforcement,
  type PlacesRequirement,
  type RequiredPlacesEnforcement,
} from '@/lib/places/required-places';
import {
  hasExplicitWebFetchIntent,
  hasExplicitWebSearchIntent,
  hasExplicitWebSearchRequestOptOut as hasExplicitWebSearchOptOut,
  webSearchNeedsGenericTool,
} from '@agiworkforce/search';
import {
  MEMORY_COMMAND_KINDS,
  extractCandidateMemoryFacts,
  parseExplicitMemoryCommand,
} from '@agiworkforce/agent-core';
import {
  MEMORY_COMMAND_CLIENT_SURFACES,
  MEMORY_COMMAND_TURN_STATUSES,
  memoryCommandTurnNote,
  memoryLearningText,
} from '@/lib/services/memory-commands';
import { linkTemporaryChatFiles } from '@/lib/server/temporary-files';
import { isMemoryTool, memoryToolDefinitions } from '@/lib/server/tools/memory-tools';
import {
  OPEN_FILE_TOOL_NAME,
  fileSearchToolDefinitions,
  isFileSearchTool,
} from '@/lib/server/tools/file-search-tool';
import { buildWorkspaceFeatureGateResponse } from '@/lib/managed-compute-gate';
import {
  asksForSchedule,
  isScheduleTool,
  scheduleToolDefinition,
} from '@/lib/server/tools/schedule-tool';
import {
  asksForPluginDraft,
  isPluginDraftTool,
  PLUGIN_DRAFT_CARD_SURFACES,
  pluginDraftToolDefinition,
} from '@/lib/server/tools/plugin-draft-tool';
import { userSkillAuthoringEnabled } from '@/lib/services/user-skill-authoring';
import { readPromptCacheReuse } from '@/lib/services/prompt-cache-reuse';
import {
  supportsOpenAIReasoningEffort,
  SYSTEM_PROMPT_CACHE_BOUNDARY,
  SYSTEM_PROMPT_SHARED_PREFIX_BOUNDARY,
  splitSystemPromptCacheBoundary,
  prependSystemPromptAdditionAfterCacheBoundary,
  type CanonicalBlockOrderEntry,
} from '@agiworkforce/provider-protocol';
import { CreditService, ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { SubscriptionService } from '@/lib/services/subscription-service';
import { servesTestAccountWithoutMonthlyLedger } from '@/lib/services/entitlement-resolution';
import { FREE_TRIAL_MODEL } from '@/lib/free-trial-config';
import {
  FREE_BUDGET_REACHED_ERROR_CLASS,
  applyFreeTrialProviderBudget,
  beginFreeTrialRequest,
  estimateFreeTurnHoldMicrousd,
  fitsFreeTrialWindow,
  freeTrialResetAt,
  isEventPromotedRequest,
  isFreeTrialRequest,
  isFreePlanTier,
  settleFreeTrialRequest,
  type FreeTrialReservation,
} from '@/lib/services/free-trial-service';
import {
  freeUsageRefusalError,
  freeUsageRefusalResetAt,
  providersPausedForFree,
  type FreeUsageRefusalReason,
} from '@/lib/early-access/free-usage-program';
import { clientNetworkIdentifier } from '@/lib/rate-limit-network';
import { LLMCostCalculator } from '@/lib/services/llm-cost-calculator';
import { listAvailableManagedProviderIds } from '@/lib/services/provider-adapter-service';
import { readModelPolicy } from '@/lib/services/model-policy-service';
import { readRouteAccessPolicy } from '@/lib/services/route-access-policy-service';
import { connectableConnectorIdsForUser } from '@/lib/services/connector-policy-gate';
import { readWorkspaceWebDomainPolicy } from '@/lib/services/connector-policy-service';
import { modelPolicyRefusalInit } from '@/lib/services/model-policy-gate';
import { resolveZeroDataRetentionPolicy } from '@/lib/services/organization-policy-gate';
import { scheduleMemoryRelevanceShadow } from '@/lib/services/semantic-decisions/consumers/memory-relevance';
import { canonicalPrivacyMode } from '@/lib/services/semantic-decisions/eligibility';
import type { SemanticDecisionScope } from '@/lib/services/semantic-decisions/shadow';
import { scheduleTurnSignalsShadow } from '@/lib/services/semantic-decisions/turn-signals';
import { resolveZeroDataRetentionProviderOverrides } from '@/lib/services/zero-data-retention-provider-overrides';
import {
  evaluateModelAccess,
  type ModelAccessAsk,
  type ModelAccessDecision,
  type ModelAccessPolicy,
} from '@/lib/services/model-policy-evaluator';
import { canAccessModel } from '@/lib/model-tiers';
import {
  validateProviderBaseUrl,
  validateUserImageUrl,
  EgressPolicyError,
} from '@/lib/egress-policy';
import {
  CLARIFY_TOOL_NAME,
  createClarifyToolDefinition,
  turnWarrantsClarifyTool,
} from '@/lib/services/clarify-tool-service';
import {
  ANTHROPIC_THINKING_BUDGET,
  CLOUD_WORK_MODE_REQUESTS,
  type CloudWorkMode,
  describeRetiredModel,
  getModelMetadataById,
  isCurrentModel,
  isModelLive,
  resolveRetiredModelSuccessor,
  getModelRegistryFacts,
  listManagedRoutesForModel,
  getModelReasoning,
  thinkingOnByDefault,
  clampEffortToEntitlement,
  clampReasoningEffort,
  resolveTurnEffort,
  isAutoModeModelId,
  isEffort,
  WORKSPACE_FEATURE_LABELS,
  type Effort,
  type ModelMetadata,
  getSlotForModel,
  isFlagshipModel,
  billingPlanCapabilityPlanLabels,
  canUseBillingPlanCapability,
  isFreeBillingPlanTier,
  isFreeOfChargePlanTier,
  isValidIanaTimeZone,
  resolveMaxOutputTokens,
  resolveModelOutputTokenLimit,
  resolveTurnOutputTokens,
  type ReasoningOutputInput,
  resolvePromptCachePrivacyClass,
  getDefaultModelFor,
  getDefaultAutoRoutingProfile,
  autoAliasForRoutingProfile,
  ROUTING_PROFILE_CHOICES,
  billingPlanCapabilityWireTiers,
  wirePlanOf,
} from '@agiworkforce/types';
import type {
  ChatResponseFormat,
  ModelCapabilities,
  ProjectFileCitation,
  PromptCacheLifetimeDialect,
  PromptCacheScope,
  ReasoningReplayBlock,
  RoutingSlot,
  ToolApprovalPolicy,
} from '@agiworkforce/types';
import {
  applyConversationContext,
  assessModelSwitchCache,
  classifyTaskFamily,
  classifyTaskLocally,
  classifyImageToolIntent,
  imageToolIntentAllows,
  detectIndicScript,
  emptyRuntimeState,
  estimateTokens,
  isCredentialUnfunded,
  isRoutePolicyExcluded,
  MODEL_POLICY_UNAVAILABLE,
  planResponseBudget,
  buildRoutingDecisionTrace,
  developerJurisdictionAllowed,
  evaluateRouteAccess,
  managedRuntimeProfileForSurfaceTask,
  offersPageActions,
  resolveAutoRoute,
  resolveManagedAvailability,
  routeDimensionsOf,
  routingTaskTypeForPageTurn,
  runtimeProfileImplementsTask,
  speedFirstSlots,
  taskFamilyRoutingStageEnabled,
} from '@agiworkforce/routing';
import type {
  AutoRouteDecision,
  AutoRoutingRequest,
  RoutingAttachment,
  RoutingRuntimeState,
  RoutingTaskType,
  ResponseBudgetPlan,
  RouteAccessPolicy,
  SelectedAutoRoute,
  TaskFamily,
  TaskFamilySignals,
} from '@agiworkforce/routing';
import { buildFailoverRoutes, type FailoverRoute } from './failover-plan';
import {
  getRoutePricingForModel,
  modelRegistry,
  providerKeepsInputsOutOfTraining,
} from '@agiworkforce/model-registry';
import {
  getCredentialCooldownSnapshot,
  getRouteHealthSnapshot,
  getServedRouteAffinity,
  providerOfRouteId,
  type ServedRouteAffinity,
} from '@/lib/services/free-lane/runtime-state-service';
import { freeLaneObserves, resolveFreeLaneMode } from '@/lib/services/free-lane/mode';
import {
  resolveWebCloudRolloutInputs,
  resolveWithObservedCapabilities,
} from '@/lib/services/model-rollout/rollout-routing-inputs';
import {
  MANAGED_CLOUD_RUNTIME_PROFILE_ID,
  MANAGED_CLOUD_TRUST_MODE,
  buildWebCloudAutoRoutingRequest,
  resolveResidencyRegion,
  resolveWebCloudModelRoute,
} from '@/lib/server/managed-cloud-routing/routing-request';
import {
  admitManagedCloudRoute,
  type ManagedCloudPolicySnapshot,
} from '@/lib/server/managed-cloud-routing/admission';
import { assessSemanticResponseBudget } from '@/lib/services/model-rollout/semantic-response-assessment-service';
import { persistRoutingDecision } from '@/lib/services/model-rollout/routing-decision-trace-service';
import {
  persistConversationMessage,
  withdrawConversationQuestion,
} from '@/app/api/chat/conversations/[id]/messages/lib/persist-message';
import { researchPlanStartRefusal } from '@/app/api/chat/conversations/[id]/messages/lib/research-plan-decision';
import { conversationRunConflict, readChatBeforeQuestion } from './conversation-run-conflict';
import { fillEmptyAssistantTurns } from '@/features/chat/lib/assistant-history-turn';
import {
  productArtifactConnectors,
  productCapabilityFacts,
  productPlanLockedFeatures,
} from '@/lib/prompts/product-capability-facts';
import {
  promptStampsFor,
  resolvePromptText,
  type ResolvePromptOptions,
} from '@/lib/prompts/prompt-registry';
import { CHAT_SYSTEM_PROMPT_ID, chatSystemPromptSections } from '@/lib/prompts/chat-system-prompt';
import {
  fileFormatList,
  renderChatToolInventory,
  toolPlaceholderValues,
  type ChatSetup,
  type ChatTurnMemory,
} from '@/lib/prompts/chat-system-prompt-assembly';
import type { PromptId } from '@/lib/prompts/prompt-manifest';
import {
  orderInstructionBlocks,
  type InstructionBlock,
  type InstructionLayer,
} from '@/lib/prompts/instruction-precedence';
import { scheduleShadowDispatch } from '@/lib/services/model-rollout/shadow-dispatch-service';
import { ROUTE_LANES, type FreeLanePlan, type RouteLane } from '@/lib/services/free-lane/plan';
import {
  FREE_LANE_SELECTION,
  activateFreeLane,
  buildFreeCapacityUnavailableResponse,
  resolveFreeLaneOutcome,
} from '@/lib/services/free-lane/stage';
import { keptPrefixLength, type ContextTrimResult } from './context-window';
import { PAST_CHAT_LINKS_REQUEST_KEY } from '@/lib/chat-project-sources';
import { compactContextWindow, formatContinuationSummaryBlock } from './context-compaction';
import {
  conversationContinuationSchemaReady,
  type ContinuationSummary,
} from './conversation-continuation';
import { citationsSentAfterFit } from './reference-citations';
import { buildInterimRoutePlanId } from '@/lib/cpst-telemetry';
import {
  dispatchProviderForRoute,
  dispatchProviderForSelectedRoute,
} from '@/lib/services/aggregator-routing';
import type { AuthGateSuccess } from './auth-gate';
import type { ReplacingQuestion } from './replaced-turn';
import { requestCancelledResponse } from './request-cancelled';
import { resolveAuthenticatedSurface } from './request-surface';
import {
  CREDIT_MODEL_TIER,
  CREDIT_TURN_PLAN,
  creditsPayForTurn,
  type CreditTurnAsk,
} from './credit-turn';
import { withCreditsOffer, openPrepaidCreditPeriod } from '@/lib/services/prepaid-credit-service';
import { resolveChatWorkload } from '@/lib/billing/usage-attribution';
import { chosenSlotsForAuto, researchUsesPlatformSearch } from '@/lib/server/platform-services';
import { getUserScopedDb, type UserScopedDb } from '@/lib/server/rls-db';
import { managedCloudDataRegion, readOrganizationRegion } from '@/lib/server/data-region';
import {
  TOP_UP_HREF,
  usageCreditsSpentError,
  MANAGED_CHAT_CONTRACT_VERSION,
  ManagedUsageRequestError,
  createManagedUsageErrorBody,
  estimateMicrousdOf,
  finalizeManagedUsageRequest,
  fingerprintManagedUsageRequest,
  managedUsageAttemptKey,
  managedUsageFailure,
  parseManagedUsageIdempotencyKey,
  PROJECT_SPEND_HELD_CODE,
  isProprietaryShareSpent,
  readProprietaryShareResetAt,
  readUnchargedDayMicrousd,
  repeatedRequestRefusal,
  reserveManagedUsageRequest,
  modelExceedsRemainingUsageRefusal,
  accountRefusalSubject,
  managedUsageRefusalFor,
  periodUsageExhaustedRefusal,
  planUsageRecovery,
  planUsageRefusalSubject,
  resolveManagedQuotaRecovery,
  usageCreditsEnabled,
  type ManagedQuotaRecovery,
  type ManagedUsageLimitContext,
  type ManagedUsageRequestReservation,
  type PlanUsageRefusalSubject,
} from '@/lib/services/managed-usage-request-service';
import { admitSecondTry, endSecondTry } from '@/lib/services/uncharged-day';
import { keepCreditCallAlive } from '@/lib/services/credit-call-life';
import {
  REFUSAL_RESET_SHOWN_SURFACES,
  refusalResetShown,
} from '@/lib/services/account-usage-refusal';
import { toIsoTimestamp } from '@/lib/server/capability-limit-resets';
import { resolvePlanLimitAlternativeModel } from '@/lib/server/plan-limit-alternative';
import type { SubscriptionInfo } from '@/lib/services/subscription-service';
import {
  fitProjectContextBlocks,
  loadProjectContext,
  MAX_PROJECT_CONTEXT_CHARS,
  renderProjectContextBlocks,
  type LoadedProjectContext,
  type ProjectContextBlock,
} from '@/lib/services/project-context-service';
import { JSON_OBJECT_DIRECTIVE, wantsJsonObject } from './json-object-mode';
import {
  modelKeepsInputsOutOfTraining,
  MODEL_MAY_TRAIN_MESSAGE,
  noTrainingChatModelFor,
  readProviderTrainingOptOut,
} from '@/lib/server/provider-training-opt-out';
import { conversationHealthSpaceId } from '@/lib/services/health-space-service';
import {
  GOOGLE_USER_DATA_CONNECTED_MODEL_MAY_TRAIN_MESSAGE,
  GOOGLE_USER_DATA_MODEL_MAY_TRAIN_MESSAGE,
  GOOGLE_USER_DATA_NO_MODEL_MESSAGE,
  markConversationGoogleUserData,
  mcpContextConnectorIds,
  connectorIdsReadGoogleUserData,
  resolveGoogleUserDataTurn,
  type GoogleUserDataTurnReason,
} from '@/lib/connectors/google-user-data';
import {
  createResearchDomainPolicy,
  MAX_RESEARCH_CONNECTOR_SOURCES,
  MAX_RESEARCH_DOMAIN_RULES,
  narrowResearchDomainPolicy,
  normalizeResearchDomain,
  type ResearchDomainPolicy,
} from './research-sources';
import {
  IMAGE_DETAIL_VALUES,
  imageDetailRefusalMessage,
  unsupportedImageDetail,
} from './image-detail';
import {
  requestedParameters,
  unsupportedRequestParameter,
  type RequestedParameters,
} from './request-parameters';
import { countImageParts, maxImagesPerRequest } from './media-input';
import {
  JsonSchemaResponseFormatSchema,
  jsonSchemaDirective,
  jsonSchemaFormatProblem,
  requestedResponseFormat,
  wantsJsonSchema,
} from './json-schema-mode';
import {
  applyManagedMemoryContext,
  DISABLED_MANAGED_MEMORY_POLICY,
  loadManagedMemoryPolicy,
  readOrganizationMemoryPolicy,
  type ManagedMemoryContextItem,
  type ManagedMemoryPolicy,
} from '@/lib/services/managed-memory-context-service';
import {
  resolveInteractiveTurnContext,
  type InteractiveTurnContext,
} from '@/lib/services/turn-context-service';
import {
  surfacePublishesArtifactApps,
  surfaceRendersWritingCards,
} from '@/lib/chat-surface-rendering';
import type { PastChatCitation } from '@agiworkforce/types';
import {
  createSkillToolDefinition,
  formatAutoLoadedSkill,
  formatSkillsForToolPrompt,
  SKILL_TOOL_NAME,
  type Skill,
} from '@agiworkforce/skills';
import {
  modelNeedsPreloadedFormatSkill,
  officeFormatsForTurn,
  selectAutoLoadedFormatSkills,
  selectSkillIndex,
  skillIndexRidesOnTurn,
} from './skill-offer';
import {
  loadSelectableSkillCatalog,
  memoizeAsync,
  selectedSkillRequirementFailure,
  SkillCatalogUnavailableError,
  skillRequiredTools,
  type SkillInstallOverrides,
} from '@/lib/services/skill-catalog-service';
import { getSkillInstallOverrides } from '@/lib/services/skill-install-service';
import { listEnabledPluginIds } from '@/lib/services/plugin-installation-service';
import type { CloudChatSurface } from '@/lib/free-chat-surface-policy';
import { CHAT_OUTPUT_FORMATS, chatOutputFormatInstruction } from '@/lib/chat-output-format';
import {
  forcedFunctionToolChoice,
  hasGenericFunctionTool,
  modelAcceptsForcedToolChoice,
} from '@/lib/required-tool-call';
import {
  buildCapabilityPreamble,
  chatSystemPromptDescribesPlanLimits,
  chatSystemPromptDescribesProductCapabilities,
  chatSystemPromptCarriesProductFacts,
  chatSystemPromptDescribesSetup,
  extractToolNames,
  resolveChatSystemPrompt,
  servingModelFor,
  type ModelSelection,
} from './capability-preamble';
import { createManagedOfficeFileToolDefinition } from '@/lib/services/managed-office-file-service';
import {
  createTranslationToolDefinition,
  hasTranslationIntent,
  TRANSLATION_CARD_KIND,
  TRANSLATION_TOOL_NAME,
} from '@/lib/services/translation-tool-service';
import {
  createTimeToolDefinition,
  hasTimeIntent,
  TIME_TOOL_NAME,
} from '@/lib/services/time-tool-service';
import {
  createCurrencyToolDefinition,
  CURRENCY_TOOL_NAME,
  currencyToolEnabled,
  hasCurrencyIntent,
} from '@/lib/services/currency-tool-service';
import {
  createQuizToolDefinition,
  hasQuizIntent,
  QUIZ_CARD_KIND,
  QUIZ_TOOL_NAME,
} from '@/lib/services/quiz-tool-service';
import {
  createStockQuoteToolDefinition,
  hasStockQuoteIntent,
  resolveStockQuoteProvider,
  STOCK_QUOTE_CARD_KIND,
  STOCK_QUOTE_TOOL_NAME,
} from '@/lib/services/stock-quote/stock-quote-tool-service';
import {
  createWeatherToolDefinition,
  hasWeatherIntent,
  WEATHER_TOOL_NAME,
  weatherToolEnabled,
} from '@/lib/services/weather-tool-service';
import {
  createMapSearchToolDefinition,
  hasMapSearchIntent,
  MAP_SEARCH_TOOL_NAME,
} from '@/lib/services/map-search-tool-service';
import {
  ChatAttachmentHydrationError,
  hydrateChatAttachments,
  SANDBOX_INLINE_TEXT_BUDGET,
} from './chat-attachment-hydration';
import {
  applyAttachmentTurnStep,
  attachmentTurnTokenLimitForRoute,
  type AttachmentTurnLedgerState,
} from './attachment-turn-budget';
import {
  appendLargeFileText,
  attachedFilePassageSearch,
  attachmentAssetIdsOf,
  createPreparedAttachmentResolver,
} from './prepared-attachments';
import { officeDocumentKind } from '@/lib/server/office-document-text';
import { buildCustomInstructionsPreamble } from '@/lib/server/user-identity';
import {
  buildComputerUseSoftCapWarningHeader,
  buildQuotaWarningHeader,
  getPlanUsageBudgetCents,
  getPlanUsageBudgetMicrousd,
} from '@/lib/server/managed-usage-policy';
import { getAccountOverageMicrousd } from '@/lib/server/rolling-usage';
import {
  assertTierUnitAllowance,
  COMPUTER_USE_MONTHLY_LIMIT_CODE,
} from '@/lib/services/tier-unit-quota-service';
import {
  enforceManagedContentSafetyPreference,
  ManagedContentSafetyPolicyError,
} from '@/lib/services/managed-content-safety-service';
import {
  connectorsAllowedForTurn,
  planIncludesConnectors,
} from '@/lib/connectors/connector-capability';
import { loadSelectedMcpContext, McpContextError } from '@/lib/connectors/mcp-context-service';
import { offeredConnectorIds } from '@/lib/connectors/offered-connectors';
import { moderateManagedPrompt } from '@/lib/moderation';
import { timePhase } from '@/lib/observability/phase-timer';
import { assertCapabilityAvailable, readKillSwitchGate } from '@/lib/feature-flags/capability-gate';
import { COUNCIL_REQUEST_PREFIX, isCouncilRequestId } from '@/lib/council/run-id';
import { closedCouncilCapabilities } from '@/lib/feature-flags/council-gate';
import { upgradeOfferOpenFor } from '@/lib/server/billing-waitlist-access';
import { buildFlagSubject } from '@/lib/feature-flags/flag-evaluation-service';
import type { FlagSubject } from '@/lib/feature-flags/evaluate-flags';
import {
  KILL_SWITCHES_UNVERIFIABLE,
  readInferenceKillSwitches,
  type InferenceSwitchedOff,
} from '@/lib/feature-flags/inference-kill-switches';
import {
  FAST_MODE_CAPABILITY,
  WORK_CAPABILITY,
  platformCapabilitiesOf,
} from '@/lib/feature-flags/kill-switches';
import { resolveCloudCodeExecutionPolicy } from '@/lib/server/code-execution-policy';
import {
  userDisabledCapabilities,
  workspaceDisabledCapabilities,
  type CapabilityExclusions,
} from '@/lib/services/capability-handshake-service';
import { PAID_UPGRADE_ACCESS_NOTE } from '@/lib/billing/paid-upgrade-copy';
import { CHAT_TURN_PHASE } from './turn-phases';
import {
  applyTurnToolProhibition,
  mergeTurnToolProhibitions,
  resolveTurnToolProhibition,
  toolsDeclinedByCaller,
  type TurnToolProhibition,
} from './turn-tool-prohibition';
import { type TurnToolOffer, withheldToolNames, withheldToolsTurnNotice } from './turn-tool-offer';
import {
  clientOffersPlanUpgrade,
  planLockedImageRequestNotice,
} from '@/lib/prompts/plan-locked-request';
import { asksForSecondTry, secondTryNotMade } from './second-try';
import { offeredForConversation, stableTurnToolsEnabled } from './stable-turn-tools';

const ResearchDomainRulesSchema = z
  .array(
    z
      .string()
      .trim()
      .min(1)
      .max(253)
      .transform((value, context) => {
        const rule = normalizeResearchDomain(value);
        if (rule) return rule;
        context.addIssue({ code: 'custom', message: WEB_DOMAIN_RULE_MESSAGE });
        return z.NEVER;
      }),
  )
  .max(MAX_RESEARCH_DOMAIN_RULES)
  .transform((rules) => Array.from(new Set(rules)));

export const ChatCompletionRequestSchema = z
  .object({
    model: z.string().min(1),
    messages: z.array(
      z.object({
        role: z.enum(['system', 'user', 'assistant', 'tool', 'function']),
        content: z.union([
          z.string(),
          z.array(
            z.object({
              type: z.string(),
              text: z.string().optional(),
              image_url: z
                .object({
                  url: z.string().superRefine((value, ctx) => {
                    try {
                      validateUserImageUrl(value);
                    } catch (err) {
                      ctx.addIssue({
                        code: z.ZodIssueCode.custom,
                        message:
                          err instanceof EgressPolicyError
                            ? 'image_url blocked by egress policy'
                            : 'invalid image_url',
                      });
                    }
                  }),
                  detail: z.enum(IMAGE_DETAIL_VALUES).optional(),
                })
                .optional(),
              file: z
                .object({
                  asset_id: z.string().uuid(),
                })
                .optional(),
            }),
          ),
        ]),
        name: z.string().optional(),
        tool_calls: ToolCallResponseArraySchema.optional(),
        tool_call_id: z.string().max(256).optional(),
        // On an assistant message: the effort its turn ran at, from the reply's
        // stored X-AGI-Effort-Applied. Providers that change effort by message
        // rebuild their effort messages from it at the same places every turn.
        effort: z.custom<Effort>((value) => isEffort(value)).optional(),
      }),
    ),
    temperature: z.number().min(0).max(2).optional(),
    top_p: z.number().min(0).max(1).optional(),
    n: z.number().int().positive().optional(),
    stream: z.boolean().optional().default(false),
    stop: z.union([z.string(), z.array(z.string())]).optional(),
    max_tokens: z.number().int().positive().max(64000).optional(),
    max_completion_tokens: z.number().int().positive().max(64000).optional(),
    presence_penalty: z.number().min(-2).max(2).optional(),
    frequency_penalty: z.number().min(-2).max(2).optional(),
    logit_bias: z
      .record(
        z.string().regex(/^\d+$/, 'logit_bias keys must be token IDs (numeric strings)'),
        z.number().min(-100).max(100),
      )
      .optional(),
    user: z.string().optional(),
    tools: z.array(ToolDefinitionSchema).max(64).optional(),
    tool_choice: ToolChoiceSchema.optional(),
    x_interactive_cards: z
      .object({
        supported: z.array(z.string().min(1).max(64)).max(16),
        canRespond: z.boolean(),
      })
      .strict()
      .optional(),
    [PAST_CHAT_LINKS_REQUEST_KEY]: z.boolean().optional(),
    mcp_context: z
      .object({
        prompt: z
          .object({
            connectorId: z.string().min(1).max(200),
            name: z.string().min(1).max(128),
            arguments: z.record(z.string(), z.string().max(8_192)).optional(),
          })
          .strict()
          .optional(),
        resources: z
          .array(
            z
              .object({
                connectorId: z.string().min(1).max(200),
                uri: z.string().min(1).max(4_096),
              })
              .strict(),
          )
          .max(4)
          .optional(),
      })
      .strict()
      .optional(),
    response_format: z
      .object({
        type: z.enum(['text', 'json_object', 'json_schema']).optional(),
        json_schema: JsonSchemaResponseFormatSchema.optional(),
      })
      .superRefine((value, ctx) => {
        if (value.type !== 'json_schema') return;
        if (!value.json_schema) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['json_schema'],
            message: "response_format type 'json_schema' requires a json_schema object.",
          });
          return;
        }
        const problem = jsonSchemaFormatProblem(value.json_schema);
        if (problem) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ['json_schema', 'schema'],
            message: `This schema cannot be enforced: ${problem}.`,
          });
        }
      })
      .optional(),
    seed: z.number().int().optional(),
    web_search: z.boolean().optional(),
    search_requested: z.boolean().optional(),
    web_fetch: z.boolean().optional(),
    /** Per-chat Memory override. False skips memory injection and memory writes for this turn. */
    memory_enabled: z.boolean().optional(),
    personalization: z.boolean().optional(),
    /**
     * True for a turn another device asked this one to run, such as a task from
     * a paired phone. It only ever narrows: the turn is held to the device's
     * remote work switch. It stays in the checkpoint, so a resumed turn keeps it.
     */
    asked_remotely: z.boolean().optional(),
    routing_profile: z.enum(ROUTING_PROFILE_CHOICES).optional(),
    memory_command: z
      .object({
        kind: z.enum(MEMORY_COMMAND_KINDS),
        status: z.enum(MEMORY_COMMAND_TURN_STATUSES),
      })
      .optional(),
    research: z.boolean().optional(),
    /**
     * What a research run may read (§24). `files` opens the account's own
     * indexed documents as a source; `domains` restricts which sites the run
     * may cite, and is enforced at ingestion rather than by the prompt.
     */
    research_sources: z
      .object({
        files: z.boolean().optional(),
        allow_domains: ResearchDomainRulesSchema.optional(),
        deny_domains: ResearchDomainRulesSchema.optional(),
        connectors: z
          .array(z.string().trim().min(1).max(200))
          .max(MAX_RESEARCH_CONNECTOR_SOURCES)
          .optional(),
      })
      .optional(),
    research_resume: z
      .object({
        sources: z
          .array(
            z.object({
              url: z.string().trim().url().max(2000),
              title: z.string().max(500).optional(),
              snippet: z.string().max(2000).optional(),
              retrieved_at: z.string().datetime({ offset: true }).optional(),
            }),
          )
          .max(100)
          .optional(),
        steps: z
          .array(
            z.object({
              id: z.string().trim().min(1).max(100),
              type: z.enum(['search', 'read', 'analyze', 'synthesize', 'verify']),
              description: z.string().trim().min(1).max(500),
              status: z.enum(['pending', 'running', 'completed', 'failed']),
              query: z.string().trim().min(1).max(500).optional(),
            }),
          )
          .max(50)
          .optional(),
        approved_steps: z
          .array(
            z.object({
              id: z.string().trim().min(1).max(100),
              type: z.enum(['search', 'read', 'analyze', 'synthesize', 'verify']),
              description: z.string().trim().min(1).max(500),
              status: z.enum(['pending', 'running', 'completed', 'failed']),
              query: z.string().trim().min(1).max(500).optional(),
            }),
          )
          .max(50)
          .optional(),
        deliverable: z.unknown().optional(),
        guidance: z.string().trim().min(1).max(RESEARCH_GUIDANCE_MAX_CHARS).optional(),
        /** The id the run's last plan event carried; anything else is counted as a new run. */
        run_id: z.string().trim().max(64).optional(),
        /** The message that holds the plan this starts; the plan must still be there. */
        plan_message_id: z.uuid().optional(),
        /**
         * The person pressed Retry, or Start again on a cancelled plan. A plan's Start never says
         * so, because a countdown presses it too.
         */
        retries_run: z.literal(true).optional(),
      })
      .optional(),
    code_execution: z.boolean().optional(),
    caller_tool_handoff_version: z.literal(AGENT_EVENT_SCHEMA_VERSION).optional(),
    caller_tool_max_steps: CallerToolStepBudgetSchema.optional(),
    office_creation: z.boolean().optional(),
    office_format: z.enum(CHAT_OUTPUT_FORMATS).optional(),
    /**
     * Connector ids the client has switched off for THIS conversation. The
     * tool catalog builder drops any tool whose server id is in this set, so
     * a disabled connector is never advertised to the model for this turn.
     */
    disabled_connector_ids: z.array(z.string().min(1).max(200)).max(64).optional(),
    /**
     * A negative capability hint from a first-party surface that has finished
     * loading the account connector list. False may skip connector discovery;
     * omission preserves discovery for a signed-in app. An API key gets
     * connector tools only when this is true.
     */
    connector_tools_enabled: z.boolean().optional(),
    work_mode: z.enum(CLOUD_WORK_MODE_REQUESTS).optional(),
    agi_work_goal: AgiWorkGoalSchema.optional(),
    agi_work_plan: AgiWorkSuppliedPlanSchema.optional(),
    agi_work_plan_approval: z.boolean().optional(),
    thinking_mode: z.boolean().optional(),
    thinking: z
      .object({
        type: z.string(),
        budget_tokens: z.number().int().positive().max(32000).optional(),
      })
      .optional(),
    effort: z.string().optional(),
    speed: z.enum(['standard', 'fast']).optional(),
    use_prompt_cache: z.boolean().optional(),
    // The client resends each reply's applied effort on its assistant messages.
    replays_reply_effort: z.literal(true).optional(),
    client_timezone: z
      .string()
      .trim()
      .max(64)
      .refine(isValidIanaTimeZone, 'client_timezone must be a valid IANA time zone')
      .optional(),
    conversation_id: z.string().uuid().optional(),
    assistant_message_id: z.string().uuid().optional(),
    assistant_parent_id: z.string().uuid().optional(),
    user_message: z
      .object({
        id: z.string().uuid(),
        metadata: ManagedCloudMessageMetadataSchema.optional().default({}),
        parent_id: z.string().uuid().nullable().optional(),
        // `parent_id` is the last message the page shows, not the place of an edit.
        continues: z.literal(true).optional(),
        replaces_message_ids: z
          .array(z.string().uuid())
          .max(MANAGED_CLOUD_CHAT_MAX_MESSAGE_PAGE_SIZE)
          .optional(),
      })
      .optional(),
    skill_name: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .refine(
        (name) =>
          !name.includes('/') &&
          !name.includes('\\') &&
          Array.from(name).every((character) => {
            const codePoint = character.codePointAt(0) ?? 0;
            return codePoint > 31 && codePoint !== 127;
          }),
        'skill_name must be a catalog name',
      )
      .optional(),
  })
  .superRefine((value, ctx) => {
    if (value.caller_tool_handoff_version !== undefined && !value.stream) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['stream'],
        message: 'Caller-tool continuation requires stream: true.',
      });
    }
    if (
      value.caller_tool_max_steps !== undefined &&
      value.caller_tool_handoff_version === undefined
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['caller_tool_max_steps'],
        message: 'Caller step budgets require the caller-tool continuation protocol.',
      });
    }
    if (value.user_message && !value.conversation_id) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['user_message'],
        message: 'user_message requires conversation_id',
      });
    }
    if (
      (value.response_format?.type === 'json_object' ||
        value.response_format?.type === 'json_schema') &&
      value.stream
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['response_format', 'type'],
        message:
          `response_format type '${value.response_format.type}' requires stream: false. A streamed ` +
          'response is delivered before it can be validated as JSON, so the guarantee ' +
          'could not be kept.',
      });
    }
  });

export type ChatCompletionWireRequest = z.infer<typeof ChatCompletionRequestSchema>;

export type ChatCompletionRequest = Omit<ChatCompletionWireRequest, 'work_mode'> & {
  work_mode?: CloudWorkMode;
};

export function parseChatCompletionRequestBody(body: unknown) {
  return ChatCompletionRequestSchema.safeParse(
    body && typeof body === 'object' && !Array.isArray(body)
      ? withoutToolSchemaState(body as Record<string, unknown>)
      : body,
  );
}

/**
 * The tool fields as the caller sent them, before the server adds tools or
 * infers a tool flag from the wording, so a resumed turn starts from what the
 * caller asked for rather than from what this request derived.
 */
export type CallerToolFields = Pick<
  ChatCompletionRequest,
  'tools' | 'tool_choice' | 'code_execution'
>;

export type ManagedSkillSelectionResult =
  { ok: true } | { ok: false; code: 'skill_not_found'; message: string };

const RE_CODE_EXECUTION_ACTION = /\b(run|execute|execution|test|benchmark)\b/i;
const RE_CODE_EXECUTION_SUBJECT =
  /\b(code|script|program|python|javascript|typescript|sql|notebook|command)\b|```/i;

const RE_DATA_EXECUTION_ACTION = /\b(analyze|calculate|compute|process|plot|chart)\b/i;
const RE_DATA_EXECUTION_SUBJECT = /\b(data|dataset|csv|spreadsheet|table|statistics?)\b/i;

// Editing a file made earlier in the chat needs the same tool: without it the
// model answers that it cannot edit the workbook it just made.
const RE_OFFICE_CREATION_ACTION =
  /\b(create|generate|make|prepare|produce|export|build|update|edit|modify|change|revise|add|insert|append|remove|fix|correct|convert|reformat|put|save|write|give|turn|compile|organi[sz]e|draft|fill|format|send)\b/i;
const RE_OFFICE_CREATION_ARTIFACT =
  /\.(docx|pptx|xlsx|pdf|csv)\b|\b(docx|pptx|xlsx|word document|powerpoint|slide deck|presentation|office file|excel|spreadsheet|workbook|pdf|csv)\b/i;
// "Word" names the app only when capitalised before a document noun ("a one-page Word
// summary"); a lowercase "one-word summary" asks for no file.
const RE_OFFICE_CREATION_WORD_FILE =
  /\bWord (?:docs?|documents?|files?|summary|report|memo|letter|brief|handout|version|copy)\b|\b(?:MS|Microsoft) Word\b/;
// A file named as where the answer goes ("put them in a spreadsheet", "as a
// Word document") asks for the file whatever the verb. Without the tool the
// model can only say it cannot attach one.
const RE_OFFICE_CREATION_DELIVERY =
  /\b(?:in\s+(?:an?|the)\s+|(?:into|as|to)\s+(?:an?\s+|the\s+)?)(?:\.?(?:docx|pptx|xlsx|pdf|csv)|word doc(?:ument)?|powerpoint|slide deck|presentation|excel(?: file| sheet| workbook)?|spreadsheet|workbook|pdf|csv)\b/i;

const RE_TEXT_FILE_ARTIFACT =
  /\.(txt|md)\b|\b(?:text|txt|markdown|plain[- ]text|summary|notes?|downloadable)\s+file\b/i;

export type ImplicitManagedToolIntentContext = {
  prompt: string;
  taskType: RoutingTaskType;
  planTier: string | null | undefined;
  surface?: CloudChatSurface;
  /** A text file on this turn was too long to send whole and waits in the sandbox. */
  textFileLeftToSandbox?: boolean;
};

// These clients run their own file and shell tools on the developer's machine.
// A cloud sandbox offered on top of them repeats tool names such as read_file,
// which the provider rejects, and moves a local task to Managed Cloud.
const IMPLICIT_SANDBOX_EXCLUDED_SURFACES = new Set<CloudChatSurface>(['vscode', 'cli']);

export type TurnWebDomainPolicy =
  | { ok: true; policy: ResearchDomainPolicy | null }
  | {
      ok: false;
      code: 'sites_outside_workspace_policy' | 'sites_outside_agent_policy';
      message: string;
    };

export function resolveTurnWebDomainPolicy(input: {
  workspace: ResearchDomainPolicy | null;
  agent: { name: string; allow: readonly string[]; deny: readonly string[] } | null;
  request: { allow?: readonly string[]; deny?: readonly string[] } | undefined;
}): TurnWebDomainPolicy {
  const agentPolicy = input.agent
    ? createResearchDomainPolicy({ allow: input.agent.allow, deny: input.agent.deny })
    : null;
  const withAgent = narrowResearchDomainPolicy(input.workspace, agentPolicy);
  if (!withAgent.ok) {
    return {
      ok: false,
      code: 'sites_outside_workspace_policy',
      message: `Your workspace only allows ${withAgent.allowed.join(', ')}, and ${input.agent?.name ?? 'this agent'} can't read any of those sites.`,
    };
  }
  const withRequest = narrowResearchDomainPolicy(
    withAgent.policy,
    createResearchDomainPolicy({ allow: input.request?.allow, deny: input.request?.deny }),
  );
  if (!withRequest.ok) {
    return input.agent && agentPolicy && agentPolicy.allow.length > 0
      ? {
          ok: false,
          code: 'sites_outside_agent_policy',
          message: `${input.agent.name} only reads ${withRequest.allowed.join(', ')}, and none of the sites chosen for this chat are among them.`,
        }
      : {
          ok: false,
          code: 'sites_outside_workspace_policy',
          message: `Your workspace only allows ${withRequest.allowed.join(', ')}, and none of the sites chosen for this chat are among them.`,
        };
  }
  return { ok: true, policy: withRequest.policy };
}

export function applyImplicitManagedToolIntent(
  request: ChatCompletionRequest,
  context: ImplicitManagedToolIntentContext,
): void {
  if (
    request.web_search === undefined &&
    !hasExplicitWebSearchOptOut(context.prompt) &&
    (context.taskType === 'research' ||
      hasExplicitWebSearchIntent(context.prompt) ||
      detectFreshnessIntent(context.prompt))
  ) {
    request.web_search = true;
  }

  if (!request.stream) return;

  if (request.web_fetch === undefined && hasExplicitWebFetchIntent(context.prompt)) {
    request.web_fetch = true;
  }

  if (
    request.office_creation === undefined &&
    ((RE_OFFICE_CREATION_ACTION.test(context.prompt) &&
      (RE_OFFICE_CREATION_ARTIFACT.test(context.prompt) ||
        RE_TEXT_FILE_ARTIFACT.test(context.prompt) ||
        RE_OFFICE_CREATION_WORD_FILE.test(context.prompt))) ||
      RE_OFFICE_CREATION_DELIVERY.test(context.prompt))
  ) {
    request.office_creation = true;
  }

  const sandboxSurface =
    context.surface === undefined || !IMPLICIT_SANDBOX_EXCLUDED_SURFACES.has(context.surface);
  if (
    request.office_creation === true &&
    request.code_execution === undefined &&
    sandboxSurface &&
    !hasExplicitCodeExecutionOptOut(context.prompt) &&
    !isFreeOfChargePlanTier(requireBillingPlanTier(context.planTier)) &&
    officeTurnsUseSandbox() &&
    e2bProvisioningReady()
  ) {
    request.code_execution = true;
  }

  const hasExplicitCodeExecutionIntent =
    !hasExplicitCodeExecutionOptOut(context.prompt) &&
    (hasCodeExecutionOfferIntent(context.prompt) ||
      (RE_CODE_EXECUTION_ACTION.test(context.prompt) &&
        RE_CODE_EXECUTION_SUBJECT.test(context.prompt)) ||
      (RE_DATA_EXECUTION_ACTION.test(context.prompt) &&
        RE_DATA_EXECUTION_SUBJECT.test(context.prompt)));

  if (
    request.code_execution === undefined &&
    hasExplicitCodeExecutionIntent &&
    (context.surface === undefined || !IMPLICIT_SANDBOX_EXCLUDED_SURFACES.has(context.surface))
  ) {
    request.code_execution = true;
  }

  // A file too long to read whole is read by code, as the person would expect
  // from ChatGPT. Hydration bounded it only because codeCanReadLongTextFiles held.
  if (context.textFileLeftToSandbox === true && request.code_execution === undefined) {
    request.code_execution = true;
  }
}

/**
 * Whether this turn will offer the code sandbox to a text file too long to send
 * whole, decided before hydration so a file is only cut when code can read the
 * rest. The gates are the office turn's: a paid plan, a surface whose sandbox
 * is the cloud one, a sandbox that can start, and no opt-out from the person or
 * the caller. A workspace that switches cloud execution off is only known
 * later; such a turn reports the file as partly read.
 */
export function codeCanReadLongTextFiles(
  request: Pick<ChatCompletionRequest, 'stream' | 'code_execution'>,
  params: { surface: CloudChatSurface; planTier: string | null | undefined; prompt: string },
): boolean {
  return (
    request.stream === true &&
    request.code_execution !== false &&
    !IMPLICIT_SANDBOX_EXCLUDED_SURFACES.has(params.surface) &&
    !hasExplicitCodeExecutionOptOut(params.prompt) &&
    !isFreeOfChargePlanTier(requireBillingPlanTier(params.planTier)) &&
    e2bProvisioningReady()
  );
}

/**
 * The server never drives a browser or a desktop itself. A browser-control turn
 * reaches this runtime either from a client that executes the tools it declares,
 * which is tool-calling agentic work, or as plain text, which is ordinary chat.
 * Routing it as a task this runtime cannot serve answered every such prompt with
 * a model-availability error. A picture request is the same: a chat turn cannot
 * dispatch the media harness, so the chat model makes it with the image tools.
 */
function taskTypeServedByWebRuntime(
  taskType: RoutingTaskType,
  request: Pick<ChatCompletionRequest, 'tools'>,
  runtimeProfileId: string,
): RoutingTaskType {
  if (taskType === 'image_generation') return 'general';
  if (runtimeProfileImplementsTask(runtimeProfileId, taskType)) return taskType;
  return (request.tools?.length ?? 0) > 0 ? 'agentic' : 'general';
}

export function resolveToolAwareTaskType(
  classifiedTaskType: RoutingTaskType,
  request: Pick<
    ChatCompletionRequest,
    'research' | 'work_mode' | 'office_creation' | 'code_execution' | 'tools'
  >,
  runtimeProfileId: string = MANAGED_CLOUD_RUNTIME_PROFILE_ID,
): RoutingTaskType {
  if (request.research === true) return 'research';
  if (request.work_mode === 'agiwork' || request.office_creation === true) return 'agentic';
  if (request.code_execution === true) return 'coding';
  return taskTypeServedByWebRuntime(classifiedTaskType, request, runtimeProfileId);
}

/**
 * The task type and runtime profile a turn is routed on. A Chrome side-panel turn that can act in
 * the page and asks to is routed as the extension routes it (the shared `routingTaskTypeForPageTurn`)
 * on the browser-task profile the harness registry declares for Chrome, which implements computer
 * use; every other turn keeps the web chat profile. The request's own flags (research, a task, an
 * office file, code execution) are applied first, and the browser-task profile is kept only when the
 * turn is still computer use: it implements nothing else, so a page turn that became a task on it
 * would refuse every named model. The surface is the authenticated one, never a field the client
 * sends, so no client can claim Chrome to change its routing.
 */
export function routingRuntimeForTurn(
  classifiedTaskType: RoutingTaskType,
  input: {
    surface: CloudChatSurface;
    request: Pick<
      ChatCompletionRequest,
      'research' | 'work_mode' | 'office_creation' | 'code_execution' | 'tools'
    >;
    text: string;
  },
): { taskType: RoutingTaskType; runtimeProfileId: string } {
  const tools = input.request.tools ?? [];
  const pageTurn = input.surface === 'chrome' && offersPageActions(tools);
  const candidate = pageTurn
    ? routingTaskTypeForPageTurn(classifiedTaskType, { tools, text: input.text })
    : classifiedTaskType;
  const browserProfile =
    pageTurn && candidate === 'computer-use'
      ? managedRuntimeProfileForSurfaceTask('chrome', candidate)
      : null;
  const taskType = resolveToolAwareTaskType(
    candidate,
    input.request,
    browserProfile ?? MANAGED_CLOUD_RUNTIME_PROFILE_ID,
  );
  return {
    taskType,
    runtimeProfileId:
      browserProfile && taskType === 'computer-use'
        ? browserProfile
        : MANAGED_CLOUD_RUNTIME_PROFILE_ID,
  };
}

export { toManagedSkillFromUserSkill } from '@/lib/services/user-skill-service';

export function applyManagedSkillSelection(
  request: ChatCompletionRequest,
  catalog: readonly Skill[],
): ManagedSkillSelectionResult {
  if (!request.skill_name) return { ok: true };
  if (!catalog.some((skill) => skill.name === request.skill_name)) {
    return {
      ok: false,
      code: 'skill_not_found',
      message: 'The selected skill is not available.',
    };
  }

  const prompt = formatSkillsForToolPrompt(catalog, { selectedSkillName: request.skill_name });
  request.messages.unshift({ role: 'system', content: prompt });
  request.tools = [
    ...(request.tools ?? []).filter((tool) => tool.function.name !== 'skill'),
    createSkillToolDefinition(),
  ];
  if (modelAcceptsForcedToolChoice(request.model)) {
    request.tool_choice = forcedFunctionToolChoice(SKILL_TOOL_NAME);
  }
  return { ok: true };
}

const SKILL_OFFER_EXCLUDED_SURFACES = new Set<CloudChatSurface>(['vscode', 'cli', 'api']);

export type ImplicitManagedSkillOfferContext = {
  prompt: string;
  surface: CloudChatSurface;
  toolsCapable: boolean;
  preloadFormatSkill: boolean;
  loadCatalog: () => Promise<readonly Skill[]>;
};

export type ImplicitManagedSkillOffer = {
  indexed: string[];
  indexText: string;
  preloaded: string[];
  turnMessage: ChatCompletionRequest['messages'][number] | null;
  /** A skill the index can lead to declares create_office_file. */
  indexNeedsOfficeFileTool: boolean;
};

const NO_IMPLICIT_SKILL_OFFER: ImplicitManagedSkillOffer = {
  indexed: [],
  indexText: '',
  preloaded: [],
  turnMessage: null,
  indexNeedsOfficeFileTool: false,
};

/**
 * Picks the skill index and, for a model that does not chain tool calls, the
 * preloaded format skill body, which goes in now as a message the caller marks
 * as per-turn. The index waits for `attachSkillIndexToToolTurn`, once the
 * turn's own tools are known.
 */
export async function applyImplicitManagedSkillOffer(
  request: ChatCompletionRequest,
  context: ImplicitManagedSkillOfferContext,
): Promise<ImplicitManagedSkillOffer> {
  if (request.skill_name) return NO_IMPLICIT_SKILL_OFFER;
  if (!context.toolsCapable) return NO_IMPLICIT_SKILL_OFFER;
  if (SKILL_OFFER_EXCLUDED_SURFACES.has(context.surface)) return NO_IMPLICIT_SKILL_OFFER;
  if (request.tool_choice !== undefined) return NO_IMPLICIT_SKILL_OFFER;

  let catalog: readonly Skill[];
  try {
    catalog = await context.loadCatalog();
  } catch (error) {
    if (error instanceof SkillCatalogUnavailableError) return NO_IMPLICIT_SKILL_OFFER;
    throw error;
  }

  const index = selectSkillIndex(catalog);
  const preloaded =
    context.preloadFormatSkill && request.office_creation === true
      ? selectAutoLoadedFormatSkills(
          catalog,
          officeFormatsForTurn(context.prompt, request.office_format),
        )
      : [];
  if (index.listed.length === 0 && preloaded.length === 0) return NO_IMPLICIT_SKILL_OFFER;

  const turnMessage: ImplicitManagedSkillOffer['turnMessage'] =
    preloaded.length > 0
      ? {
          role: 'system',
          content: preloaded
            .map(({ skill, format }) =>
              formatAutoLoadedSkill(skill, `this turn creates a .${format} file`),
            )
            .join('\n\n'),
        }
      : null;
  if (turnMessage) request.messages.unshift(turnMessage);
  return {
    indexed: index.listed.map((skill) => skill.name),
    indexText: index.text,
    preloaded: preloaded.map((entry) => entry.skill.name),
    turnMessage,
    // The whole catalogue, not only the listed lines: a skill the index budget
    // left out can still be found with action=list and loaded.
    indexNeedsOfficeFileTool: catalog.some((skill) =>
      skillRequiredTools(skill).includes(MANAGED_OFFICE_FILE_TOOL_NAME),
    ),
  };
}

/**
 * Puts the skill index and the skill tool on a turn whose tools already run
 * the tool loop. The index is an unmarked system message at the front of the
 * static messages, so it sits in the cached prefix right after the preamble.
 */
export function attachSkillIndexToToolTurn(
  offer: Pick<ImplicitManagedSkillOffer, 'indexText'>,
  messages: ProcessedRequest['llmRequest']['messages'],
  tools: unknown[] | undefined,
): unknown[] | undefined {
  if (!offer.indexText || !skillIndexRidesOnTurn(tools)) return tools;
  messages.unshift({
    role: 'system',
    content: offer.indexText,
    multimodal_content: undefined,
    tool_calls: undefined,
    tool_call_id: undefined,
  });
  return [
    ...(tools ?? []).filter(
      (tool) => (tool as { function?: { name?: unknown } }).function?.name !== SKILL_TOOL_NAME,
    ),
    createSkillToolDefinition(),
  ];
}

const AMBIENT_TOOL_SURFACES: ReadonlySet<CloudChatSurface> = new Set<CloudChatSurface>([
  ...MEMORY_COMMAND_CLIENT_SURFACES,
  'chrome',
]);

const MEMORY_RECALL_OR_UPDATE_RE =
  /\b(?:(?:do|did)\s+you\s+remember|what\s+(?:do\s+)?you\s+remember|(?:can|could)\s+you\s+recall|(?:my|your|saved)\s+memor(?:y|ies))\b/i;

function asksForMemory(message: string): boolean {
  return parseExplicitMemoryCommand(message) !== null || MEMORY_RECALL_OR_UPDATE_RE.test(message);
}

export function applyMemoryToolCapability(
  request: ChatCompletionRequest,
  params: {
    surface: CloudChatSurface;
    toolsCapable: boolean;
    memoryEnabled: boolean;
    isTemporary: boolean;
    ambientToolsAllowed: boolean;
    userMessage: string;
    stableTools?: boolean;
  },
): void {
  if (
    !params.toolsCapable ||
    !params.ambientToolsAllowed ||
    !request.stream ||
    params.isTemporary ||
    !params.memoryEnabled ||
    request.memory_enabled === false ||
    request.personalization === false ||
    request.memory_command !== undefined ||
    !AMBIENT_TOOL_SURFACES.has(params.surface) ||
    !offeredForConversation(params.stableTools === true, () => asksForMemory(params.userMessage))
  ) {
    return;
  }
  request.tools = [
    ...(request.tools ?? []).filter((tool) => !isMemoryTool(tool.function.name)),
    ...memoryToolDefinitions(),
  ];
}

export function applyFileSearchToolCapability(
  request: ChatCompletionRequest,
  params: {
    surface: CloudChatSurface;
    toolsCapable: boolean;
    isTemporary: boolean;
    projectHasKnowledgeFiles: boolean;
    ambientToolsAllowed: boolean;
  },
): void {
  if (
    !params.toolsCapable ||
    !params.ambientToolsAllowed ||
    !params.projectHasKnowledgeFiles ||
    !request.stream ||
    params.isTemporary ||
    !AMBIENT_TOOL_SURFACES.has(params.surface)
  ) {
    return;
  }
  request.tools = [
    ...(request.tools ?? []).filter((tool) => !isFileSearchTool(tool.function.name)),
    ...fileSearchToolDefinitions(),
  ];
}

export function scheduleToolSurfaceEligible(
  request: ChatCompletionRequest,
  params: {
    surface: CloudChatSurface;
    toolsCapable: boolean;
    isTemporary: boolean;
    ambientToolsAllowed: boolean;
  },
): boolean {
  return (
    params.toolsCapable &&
    params.ambientToolsAllowed &&
    request.stream === true &&
    !params.isTemporary &&
    AMBIENT_TOOL_SURFACES.has(params.surface)
  );
}

/**
 * A prompt version that lists what the plan leaves out answers a schedule request
 * itself; older versions still rely on the tool's own plan refusal.
 */
export function planWithholdsScheduleTool(
  planTier: string | null | undefined,
  promptOptions: ResolvePromptOptions,
): boolean {
  return (
    chatSystemPromptDescribesPlanLimits(promptOptions) && getPlanMaxScheduledTasks(planTier) === 0
  );
}

export function applyScheduleToolCapability(
  request: ChatCompletionRequest,
  params: {
    surface: CloudChatSurface;
    toolsCapable: boolean;
    isTemporary: boolean;
    ambientToolsAllowed: boolean;
    schedulesAllowed: boolean;
    userMessage: string;
    stableTools?: boolean;
  },
): TurnToolOffer {
  if (!params.schedulesAllowed || !scheduleToolSurfaceEligible(request, params)) return null;
  if (
    !offeredForConversation(params.stableTools === true, () => asksForSchedule(params.userMessage))
  ) {
    return null;
  }
  const definition = scheduleToolDefinition();
  request.tools = [
    ...(request.tools ?? []).filter((tool) => !isScheduleTool(tool.function.name)),
    definition,
  ];
  return { name: definition.function.name, fitsTurn: true };
}

export function pluginDraftToolSurfaceEligible(
  request: ChatCompletionRequest,
  params: {
    surface: CloudChatSurface;
    toolsCapable: boolean;
    isTemporary: boolean;
    ambientToolsAllowed: boolean;
  },
): boolean {
  return (
    params.toolsCapable &&
    params.ambientToolsAllowed &&
    request.stream === true &&
    !params.isTemporary &&
    PLUGIN_DRAFT_CARD_SURFACES.has(params.surface)
  );
}

export function applyPluginDraftToolCapability(
  request: ChatCompletionRequest,
  params: {
    surface: CloudChatSurface;
    toolsCapable: boolean;
    isTemporary: boolean;
    ambientToolsAllowed: boolean;
    pluginDraftsAllowed: boolean;
    userMessage: string;
    stableTools?: boolean;
  },
): TurnToolOffer {
  if (!params.pluginDraftsAllowed || !pluginDraftToolSurfaceEligible(request, params)) return null;
  if (
    !offeredForConversation(params.stableTools === true, () =>
      asksForPluginDraft(params.userMessage),
    )
  ) {
    return null;
  }
  const definition = pluginDraftToolDefinition();
  request.tools = [
    ...(request.tools ?? []).filter((tool) => !isPluginDraftTool(tool.function.name)),
    definition,
  ];
  return { name: definition.function.name, fitsTurn: true };
}

export function applyManagedOfficeFileCreation(
  request: ChatCompletionRequest,
  attachments: readonly TurnAttachment[] = [],
  options: { earlierFiles?: readonly EarlierOfficeFile[]; continuingFileWork?: boolean } = {},
): void {
  if (!request.office_creation && !options.continuingFileWork) return;
  request.tools = [
    ...(request.tools ?? []).filter((tool) => tool.function.name !== MANAGED_OFFICE_FILE_TOOL_NAME),
    createManagedOfficeFileToolDefinition(request.office_format, attachments, options.earlierFiles),
  ];
}

const FOLLOW_UP_WINDOW_MESSAGES = 8;
const RE_NAMED_OFFICE_FILE = /\.(?:docx|pptx|xlsx|pdf|csv)\b/i;

/**
 * Whether the latest message asks to change a file this chat was just making:
 * "Add a July column and update the totals" names no file, yet without the
 * file tool the model can only answer with manual steps. True when the
 * message has an edit verb and the turns just before it called the file tool,
 * named an Office file, or asked for one. Unlike a request that names a file,
 * it only offers the tool: `office_creation` stays unset, so routing, the
 * sandbox and the model check do not change, and an explicit opt-out
 * (`office_creation: false`) still wins.
 */
export function continuesOfficeFileWork(
  messages: ChatCompletionRequest['messages'],
  lastUserIndex: number,
  prompt: string,
): boolean {
  if (lastUserIndex <= 0) return false;
  if (!RE_OFFICE_CREATION_ACTION.test(prompt) && !namesAChange(prompt)) return false;
  const recent = messages.slice(
    Math.max(0, lastUserIndex - FOLLOW_UP_WINDOW_MESSAGES),
    lastUserIndex,
  );
  return recent.some((message) => {
    // A resumed turn replays the server's own system text, which names file types.
    if (message.role === 'system') return false;
    const calls = (message as { tool_calls?: unknown }).tool_calls;
    if (
      Array.isArray(calls) &&
      calls.some(
        (call) =>
          (call as { function?: { name?: unknown } } | null)?.function?.name ===
          MANAGED_OFFICE_FILE_TOOL_NAME,
      )
    ) {
      return true;
    }
    const text = extractTextContent(message.content);
    if (RE_NAMED_OFFICE_FILE.test(text)) return true;
    return (
      message.role === 'user' &&
      ((RE_OFFICE_CREATION_ACTION.test(text) &&
        (RE_OFFICE_CREATION_ARTIFACT.test(text) || RE_OFFICE_CREATION_WORD_FILE.test(text))) ||
        RE_OFFICE_CREATION_DELIVERY.test(text))
    );
  });
}

/**
 * Puts create_office_file on a turn whose wording did not ask for a file but
 * whose skills can lead to one: "a pitch deck for Q3" names no format the
 * office intent reads, yet the model loads the presentation skill, and that
 * skill fails closed unless the tool is on the turn. The tool loop keeps the
 * tool out of the model's list until a skill that requires it loads
 * (`ProcessedRequest.officeFileToolDeferred`), so a turn that makes no file
 * pays nothing for it. Returns the tools, with the office tool when added.
 */
export function withDiscoverableOfficeFileTool(
  request: Pick<ChatCompletionRequest, 'office_creation' | 'stream'>,
  tools: readonly unknown[] | undefined,
  params: {
    /** A skill on this turn's index or the selected skill declares the tool. */
    skillNeedsOfficeFileTool: boolean;
    toolsCapable: boolean;
    attachments: readonly TurnAttachment[];
    earlierFiles?: readonly EarlierOfficeFile[];
  },
): { tools: unknown[] | undefined; added: boolean } {
  const current = tools ? [...tools] : undefined;
  if (
    request.office_creation !== undefined ||
    request.stream !== true ||
    !params.toolsCapable ||
    !params.skillNeedsOfficeFileTool ||
    !current?.some((tool) => functionToolNameOf(tool) === SKILL_TOOL_NAME) ||
    current.some((tool) => functionToolNameOf(tool) === MANAGED_OFFICE_FILE_TOOL_NAME)
  ) {
    return { tools: current, added: false };
  }
  return {
    tools: [
      ...current,
      createManagedOfficeFileToolDefinition(undefined, params.attachments, params.earlierFiles),
    ],
    added: true,
  };
}

function functionToolNameOf(tool: unknown): unknown {
  return (tool as { function?: { name?: unknown } } | null)?.function?.name;
}

export function offeredFileFormats(): string {
  const definition = createManagedOfficeFileToolDefinition();
  return fileFormatList(definition.function.parameters.properties.format.enum);
}

/**
 * Surfaces whose clients can draw interactive cards. The public Desktop shows the
 * hosted web app, so it is admitted wherever web is.
 */
const CARD_TOOL_SURFACES: ReadonlySet<CloudChatSurface> = new Set<CloudChatSurface>([
  'web',
  'desktop',
  'mobile',
  'chrome',
]);

/**
 * Whether the client declared it can draw this card kind. The one predicate for
 * "draw the card": the offers and the tool loop both ask it.
 */
export function clientDrawsCardKind(
  supported: readonly string[] | undefined,
  kind: string,
): boolean {
  return supported?.includes(kind) === true;
}

/**
 * The one gate for every card tool: a tool-capable turn that streams to a client
 * which declared it can draw the kind. The client's declared kinds are the
 * authority; the surface set only keeps API callers, which never draw cards, out.
 */
function cardToolOffered(
  request: ChatCompletionRequest,
  params: { surface: CloudChatSurface; toolsCapable: boolean },
  kind: string,
): boolean {
  return (
    CARD_TOOL_SURFACES.has(params.surface) &&
    params.toolsCapable &&
    request.stream === true &&
    clientDrawsCardKind(request.x_interactive_cards?.supported, kind)
  );
}

/**
 * Live-data tools (weather, stock quotes, currency, time) answer in text when the
 * client draws no card, so every client that talks to the assistant gets them,
 * the developer surfaces included. Only API callers, who bring their own tools,
 * are left out.
 */
const LIVE_DATA_TOOL_SURFACES: ReadonlySet<CloudChatSurface> = new Set<CloudChatSurface>([
  ...CARD_TOOL_SURFACES,
  'vscode',
  'cli',
]);

function liveDataToolOffered(
  request: ChatCompletionRequest,
  params: { surface: CloudChatSurface; toolsCapable: boolean },
): boolean {
  return (
    LIVE_DATA_TOOL_SURFACES.has(params.surface) && params.toolsCapable && request.stream === true
  );
}

export function applyClarifyCardCapability(
  request: ChatCompletionRequest,
  params: {
    surface: CloudChatSurface;
    toolsCapable: boolean;
    userMessage: string;
    hasAttachment: boolean;
    stableTools?: boolean;
  },
): TurnToolOffer {
  if (
    !cardToolOffered(request, params, 'clarify.v1') ||
    request.research === true ||
    !offeredForConversation(params.stableTools === true, () =>
      turnWarrantsClarifyTool({
        userMessage: params.userMessage,
        hasAttachment: params.hasAttachment,
        research: false,
        agiWork: request.work_mode === 'agiwork',
      }),
    )
  ) {
    return null;
  }
  request.tools = [
    ...(request.tools ?? []).filter((tool) => tool.function.name !== CLARIFY_TOOL_NAME),
    createClarifyToolDefinition(),
  ];
  return { name: CLARIFY_TOOL_NAME, fitsTurn: true };
}

export function applyAnswerUiCapability(
  request: ChatCompletionRequest,
  params: { toolsCapable: boolean },
): boolean {
  if (
    !params.toolsCapable ||
    request.stream !== true ||
    request.x_interactive_cards?.supported.includes(ANSWER_UI_CARD_KIND) !== true
  ) {
    return false;
  }
  request.tools = [
    ...(request.tools ?? []).filter((tool) => !isAnswerUiTool(tool.function.name)),
    answerUiToolDefinition(),
  ];
  return true;
}

export function applyMapSearchCardCapability(
  request: ChatCompletionRequest,
  params: {
    surface: CloudChatSurface;
    toolsCapable: boolean;
    userMessage: string;
    /**
     * A place question and a map request overlap in wording ("near Union
     * Square" reads as both) but not in what they need: one wants rated,
     * open-now place data, the other wants a picture of a location. When the
     * places tool takes the turn, the map card stands down rather than forcing
     * a second tool choice and ending the turn on a card with no answer.
     */
    placesSearchOffered: boolean;
    stableTools?: boolean;
  },
): TurnToolOffer {
  if (
    !cardToolOffered(request, params, 'map-search.v1') ||
    (params.stableTools !== true &&
      (params.placesSearchOffered || !hasMapSearchIntent(params.userMessage)))
  ) {
    return null;
  }
  request.tools = [
    ...(request.tools ?? []).filter((tool) => tool.function.name !== MAP_SEARCH_TOOL_NAME),
    createMapSearchToolDefinition(),
  ];
  return { name: MAP_SEARCH_TOOL_NAME, fitsTurn: !params.placesSearchOffered };
}

type CardToolOfferParams = {
  surface: CloudChatSurface;
  toolsCapable: boolean;
  userMessage: string;
  stableTools?: boolean;
};

/**
 * Live weather: offered, not forced, when the turn talks about the weather, so a
 * forecast or a weather-dependent plan uses real figures instead of a web search
 * or a guess. The result renders as an answer card.
 */
export function applyWeatherToolCapability(
  request: ChatCompletionRequest,
  params: CardToolOfferParams,
): TurnToolOffer {
  if (
    !liveDataToolOffered(request, params) ||
    !weatherToolEnabled() ||
    !offeredForConversation(params.stableTools === true, () => hasWeatherIntent(params.userMessage))
  ) {
    return null;
  }
  request.tools = [
    ...(request.tools ?? []).filter((tool) => tool.function.name !== WEATHER_TOOL_NAME),
    createWeatherToolDefinition(),
  ];
  return { name: WEATHER_TOOL_NAME, fitsTurn: true };
}

/**
 * Live stock quotes: offered when the turn asks about a stock and a market-data
 * provider is configured. The result renders as a stock card.
 */
/** A compact translation card (one copyable row per language, romanization) for a translate request. */
export function applyTranslationToolCapability(
  request: ChatCompletionRequest,
  params: CardToolOfferParams,
): TurnToolOffer {
  if (
    !cardToolOffered(request, params, TRANSLATION_CARD_KIND) ||
    !offeredForConversation(params.stableTools === true, () =>
      hasTranslationIntent(params.userMessage),
    )
  ) {
    return null;
  }
  request.tools = [
    ...(request.tools ?? []).filter((tool) => tool.function.name !== TRANSLATION_TOOL_NAME),
    createTranslationToolDefinition(),
  ];
  return { name: TRANSLATION_TOOL_NAME, fitsTurn: true };
}

/** A world-clock card for local-time and time-zone questions. */
export function applyTimeToolCapability(
  request: ChatCompletionRequest,
  params: CardToolOfferParams,
): TurnToolOffer {
  if (
    !liveDataToolOffered(request, params) ||
    !offeredForConversation(params.stableTools === true, () => hasTimeIntent(params.userMessage))
  ) {
    return null;
  }
  request.tools = [
    ...(request.tools ?? []).filter((tool) => tool.function.name !== TIME_TOOL_NAME),
    createTimeToolDefinition(),
  ];
  return { name: TIME_TOOL_NAME, fitsTurn: true };
}

/** A currency converter card, with live reference rates, for an exchange-rate question. */
export function applyCurrencyToolCapability(
  request: ChatCompletionRequest,
  params: CardToolOfferParams,
): TurnToolOffer {
  if (
    !liveDataToolOffered(request, params) ||
    !currencyToolEnabled() ||
    !offeredForConversation(params.stableTools === true, () =>
      hasCurrencyIntent(params.userMessage),
    )
  ) {
    return null;
  }
  request.tools = [
    ...(request.tools ?? []).filter((tool) => tool.function.name !== CURRENCY_TOOL_NAME),
    createCurrencyToolDefinition(),
  ];
  return { name: CURRENCY_TOOL_NAME, fitsTurn: true };
}

/** An interactive quiz card when the turn asks for a quiz, flashcards or to be tested. */
export function applyQuizToolCapability(
  request: ChatCompletionRequest,
  params: CardToolOfferParams,
): TurnToolOffer {
  if (
    !cardToolOffered(request, params, QUIZ_CARD_KIND) ||
    !offeredForConversation(params.stableTools === true, () => hasQuizIntent(params.userMessage))
  ) {
    return null;
  }
  request.tools = [
    ...(request.tools ?? []).filter((tool) => tool.function.name !== QUIZ_TOOL_NAME),
    createQuizToolDefinition(),
  ];
  return { name: QUIZ_TOOL_NAME, fitsTurn: true };
}

export function applyStockQuoteToolCapability(
  request: ChatCompletionRequest,
  params: CardToolOfferParams,
): TurnToolOffer {
  if (
    !liveDataToolOffered(request, params) ||
    !offeredForConversation(params.stableTools === true, () =>
      hasStockQuoteIntent(params.userMessage),
    ) ||
    resolveStockQuoteProvider() === null
  ) {
    return null;
  }
  request.tools = [
    ...(request.tools ?? []).filter((tool) => tool.function.name !== STOCK_QUOTE_TOOL_NAME),
    createStockQuoteToolDefinition(),
  ];
  return { name: STOCK_QUOTE_TOOL_NAME, fitsTurn: true };
}

export function applyItineraryToolCapability(
  request: ChatCompletionRequest,
  params: {
    surface: CloudChatSurface;
    toolsCapable: boolean;
    userMessage: string;
    stableTools?: boolean;
  },
): TurnToolOffer {
  if (
    !cardToolOffered(request, params, ITINERARY_CARD_KIND) ||
    !offeredForConversation(params.stableTools === true, () => asksForItinerary(params.userMessage))
  ) {
    return null;
  }
  const definition = itineraryToolDefinition();
  request.tools = [
    ...(request.tools ?? []).filter((tool) => !isItineraryTool(tool.function.name)),
    definition,
  ];
  return { name: definition.function.name, fitsTurn: true };
}

/**
 * The live cards and lookups this surface and account can show, for the capability
 * overview: the same gates as each tool's own offer, without the intent check, so
 * "what can you do" names one only when a request for it would get it. Weather,
 * stock quotes, currency and time are named as a card when the client draws the
 * kind, and as a `<id>_lookup` the assistant states in text when it does not.
 * Recipe and news cards are drawn by the web client from the reply itself.
 */
export function liveCardFacts(
  request: ChatCompletionRequest,
  params: { surface: CloudChatSurface; toolsCapable: boolean; placesAvailable: boolean },
): string[] {
  const supported = request.x_interactive_cards?.supported;
  const offered = (kind: string) => cardToolOffered(request, params, kind);
  const cards: string[] = [];
  if (liveDataToolOffered(request, params)) {
    const liveData = (id: string, kind: string) =>
      cards.push(clientDrawsCardKind(supported, kind) ? id : `${id}_lookup`);
    if (weatherToolEnabled()) liveData('weather', ANSWER_UI_CARD_KIND);
    if (resolveStockQuoteProvider() !== null) liveData('stocks', STOCK_QUOTE_CARD_KIND);
    if (currencyToolEnabled()) liveData('currency', ANSWER_UI_CARD_KIND);
    liveData('world_time', ANSWER_UI_CARD_KIND);
  }
  if (offered(TRANSLATION_CARD_KIND)) cards.push('translation');
  if (offered(QUIZ_CARD_KIND)) cards.push('quiz');
  if (params.placesAvailable && offered(ITINERARY_CARD_KIND)) cards.push('places');
  if (offered(PRODUCT_COMPARISON_CARD_KIND)) cards.push('product_comparison');
  if (CARD_TOOL_SURFACES.has(params.surface) && params.toolsCapable && request.stream === true) {
    if (params.surface === 'web' || params.surface === 'desktop') cards.push('recipe', 'news');
  }
  return cards;
}

export function placesToolOffer(params: {
  surface: CloudChatSurface;
  requirement: PlacesRequirement;
  toolsCapable: boolean;
  stream: boolean | undefined;
  backendConfigured: boolean;
  stableTools?: boolean;
}): TurnToolOffer {
  if (!params.toolsCapable || params.stream !== true || !params.backendConfigured) return null;
  const offeredToConversation =
    params.stableTools === true && CARD_TOOL_SURFACES.has(params.surface);
  if (!offeredToConversation && !params.requirement.offered) return null;
  return { name: placesSearchToolDef().function.name, fitsTurn: true };
}

export function productComparisonOffer(
  request: ChatCompletionRequest,
  params: {
    surface: CloudChatSurface;
    toolsCapable: boolean;
    userMessage: string;
    tools: readonly unknown[] | undefined;
    stableTools?: boolean;
  },
): TurnToolOffer {
  if (
    !cardToolOffered(request, params, PRODUCT_COMPARISON_CARD_KIND) ||
    classifyAttachedSearchTool(params.tools) === null ||
    !offeredForConversation(params.stableTools === true, () =>
      asksForProductComparison(params.userMessage),
    )
  ) {
    return null;
  }
  return { name: productComparisonToolDefinition().function.name, fitsTurn: true };
}

export function imageToolsForTurn(
  request: ChatCompletionRequest,
  params: {
    surface: CloudChatSurface;
    toolsCapable: boolean;
    toolsConfirmed?: boolean;
    planTier: string | null | undefined;
    userMessage: string;
    hasSourceImage?: boolean;
  },
): ReturnType<typeof imageChatToolDefinitions> {
  const intent =
    params.toolsConfirmed === true
      ? null
      : classifyImageToolIntent(params.userMessage, {
          conversationHasImage: params.hasSourceImage === true,
        });
  if (
    (params.toolsConfirmed !== true && intent === null) ||
    !params.toolsCapable ||
    request.stream !== true ||
    request.x_interactive_cards?.supported.includes(IMAGE_CARD_KIND) !== true
  ) {
    return [];
  }
  const offer = imageChatToolOffer(params.planTier, params.surface);
  if (!offer) return [];
  if (params.toolsConfirmed === true) return imageChatToolDefinitions(offer);
  return imageChatToolDefinitions(offer).filter(
    (tool) =>
      (tool.function.name === GENERATE_IMAGE_TOOL_NAME &&
        imageToolIntentAllows(intent, 'generate', params.hasSourceImage === true)) ||
      (tool.function.name === EDIT_IMAGE_TOOL_NAME &&
        imageToolIntentAllows(intent, 'edit', params.hasSourceImage === true)),
  );
}

export function validationRefusalMessage(error: z.ZodError): string {
  const issue = error.issues[0];
  if (issue === undefined) return 'The request did not match the chat completions schema.';
  const path = issue.path.join('.');
  return path === '' ? issue.message : `${path}: ${issue.message}`;
}

export function applyWorkMode(
  chatRequest: ChatCompletionRequest,
  options: { autoPromoted?: boolean } = {},
): void {
  if (chatRequest.work_mode !== 'agiwork') return;

  chatRequest.stream = true;
  // A turn the server promoted keeps the chat turn's tools and holds, so Work
  // can never be refused for usage the person did not ask to spend.
  if (!options.autoPromoted) {
    const excluded = new Set(chatRequest.agi_work_goal?.excludedTools ?? []);
    chatRequest.web_search = !excluded.has('web_search');
    chatRequest.web_fetch = !excluded.has('web_search');
    chatRequest.code_execution = !excluded.has('code_execution');
  }
  chatRequest.messages.unshift({
    role: 'system',
    content:
      'This turn runs as a multi-step task. Always call an appropriate available tool before ' +
      'responding. Complete requested actions and file creation with the tools; do not ' +
      'merely describe the work or claim that tools are unavailable.',
  });
}

export type WorkModeEntitlementError = {
  code: 'agi_work_plan_required';
  message: string;
  requiredTier: 'premium';
};

export function getWorkModeEntitlementError(
  workMode: ChatCompletionRequest['work_mode'],
  planTier: string | null | undefined,
): WorkModeEntitlementError | null {
  if (
    workMode !== 'agiwork' ||
    canUseBillingPlanCapability(requireBillingPlanTier(planTier), 'agi_work')
  ) {
    return null;
  }
  return {
    code: 'agi_work_plan_required',
    message: `Multi-step tasks require ${BILLING_PLAN_PRICING.premium.label} or higher.`,
    requiredTier: 'premium',
  };
}

export function getResearchPlanRefusal(
  research: ChatCompletionRequest['research'],
  planTier: string | null | undefined,
): ProcessFailure | null {
  const plan = requireBillingPlanTier(planTier);
  if (research !== true || canUseBillingPlanCapability(plan, 'deep_research')) return null;
  return {
    ok: false,
    response: NextResponse.json(
      {
        error: {
          message: `Deep Research is available on ${billingPlanCapabilityPlanLabels('deep_research')} plans. Upgrade to use it.`,
          type: 'invalid_request_error',
          code: 'plan_upgrade_required',
          current_plan: wirePlanOf(plan).tier,
          required_plans: billingPlanCapabilityWireTiers('deep_research'),
        },
      },
      { status: 403 },
    ),
  };
}

export function resolveManagedUsageLeaseSeconds(
  chatRequest: Pick<ChatCompletionRequest, 'work_mode' | 'tools' | 'web_search' | 'code_execution'>,
): number {
  const canEnterToolLoop =
    chatRequest.work_mode === 'agiwork' ||
    (Array.isArray(chatRequest.tools) && chatRequest.tools.length > 0) ||
    chatRequest.web_search === true ||
    chatRequest.code_execution === true;
  return canEnterToolLoop ? 86_400 : 900;
}

export type LargeFileTurn = AttachmentTurnLedgerState & {
  assetIds: string[];
  attachmentAssetIds: string[];
  /**
   * Set while the step processing built and charged is unsent: the file-tool
   * allowance of that step, which the tool loop's first step uses as is.
   */
  pendingStepAllowance?: number;
};

export type ProcessedRequest = {
  toolSchemaState?: ToolSchemaState;
  requestId: string;
  chatSurface: CloudChatSurface;
  /**
   * The desktop shell hosting this page, when one declared itself. Present only
   * on the desktop surface, and the only thing that puts a device tool in front
   * of the model.
   */
  deviceHost?: DesktopHostDeclaration;
  /** Where the turn was asked for, seen from `deviceHost`. A turn without it counts as remote. */
  deviceStepOrigin?: DeviceStepOrigin;
  /** The device a durable run had to leave out, and why. `deviceHost` is absent then. */
  deviceWithdrawal?: DeviceWithdrawal;
  /**
   * The agent's cloud computer, declared by the server for a turn in the thread
   * of an agent whose environment is `computer`. Never set from a header.
   */
  cloudHost?: CloudHostDeclaration;
  organizationId?: string | null;
  managedUsage?: ManagedUsageRequestReservation;
  chatRequest: ChatCompletionRequest;
  callerToolFields?: CallerToolFields;
  conversationId: string | undefined;
  conversationIsTemporary?: boolean;
  healthSpaceProjectId?: string | null;
  googleUserData?: boolean;
  /**
   * The project passages this turn was given, with the page or heading each
   * came from. Built once by the context load and carried so the response
   * header and the persisted row cite the same passages the prompt carried.
   */
  projectSources?: readonly ProjectFileCitation[];
  /** The earlier conversations this turn's recall quoted, shown beside the answer. */
  pastChatSources?: readonly PastChatCitation[];
  memoryCitations?: readonly ManagedMemoryCitation[];
  /** Account memory or recalled chats were put in the prompt, whether or not they were cited. */
  memoryInContext?: boolean;
  /** The request carried `Sec-GPC: 1`. */
  globalPrivacyControl?: boolean;
  assistantMessageId?: string | undefined;
  assistantContinuationSeed?: string;
  assistantContentEditRevision?: string;
  assistantParentId?: string | undefined;
  userMessageId?: string | undefined;
  autoMemoryFacts?: string[];
  autoMemoryFactsRequireToolFreeTurn?: boolean;
  /**
   * The user text this turn's candidates were read from, carried so the
   * post-turn recorder can re-read it with a model without re-deriving which
   * message was the source. Absent whenever the turn is not allowed to learn,
   * which is what keeps a temporary chat or an opted-out chat from reaching a
   * second extractor.
   */
  autoMemorySourceText?: string;
  /**
   * The text parts of the latest user message as the client sent it, before
   * any attachment, pasted document or prepared file text is expanded into it.
   */
  typedUserText?: string;
  autoMemoryIncludeSensitiveTopics?: boolean;
  promptVariants?: Readonly<Record<string, number>>;
  /**
   * Private data reached this turn by a path the message shape does not show.
   *
   * The lethal-trifecta gate infers a sensitive source from the conversation
   * itself: memory facts, more than one user turn, a non-text part. A scheduled
   * run has none of those, because it is built as exactly one system message
   * and one user message, and yet `loadProjectContext` may have folded the
   * project's private context into that system prompt. This flag carries that
   * fact to the gate, which matters most on an unattended run: nobody is there
   * to ask, so the gate's choice is allow or deny.
   */
  sensitiveContextPresent?: boolean;
  contextPolicySnapshot?: ContextPolicySnapshot;
  untrustedContextPresent?: boolean;
  /** The turn's trust state a resumed checkpoint restored; see `turn-trust-context.ts`. */
  turnTrust?: TurnTrustSnapshot;
  /**
   * Who the operator kill switches are read for when a switchable tool runs.
   * Required: a request that names nobody would read every switch as open.
   */
  killSwitchSubject: FlagSubject;
  /**
   * A trigger's event, written by an outside system, is in the prompt. The gate
   * counts it for outward calls only (`untrustedEventInContext`).
   */
  untrustedEventPresent?: boolean;
  toolApprovalPolicy?: ToolApprovalPolicy;
  toolLockdown?: boolean;
  connectorsAllowed?: boolean;
  /**
   * The apps this reply offers to connect, decided from the request before the
   * first frame and sent in `X-AGI-Connector-Offer`. Absent for no card.
   */
  connectorOffer?: ConnectorOffer | null;
  /** This reply offers to run Deep Research on its question. Absent for no offer. */
  researchOffer?: true;
  /** The custom agent this conversation runs as, already checked usable for this turn. */
  agentTurn?: AgentTurnConfig | null;
  toolExecutionObserved?: boolean;
  /** Present while the turn this one replaces still stands: see `replaced-turn.ts`. */
  replacingQuestion?: ReplacingQuestion;
  /** The provider step under way repairs a page at our cost, so nothing of it is charged. */
  pageRepairAbsorbed?: boolean;
  requestedModel: string;
  /** Persisted as the turn's requested model only; billing and routing keep `requestedModel`. */
  selectedModel?: string;
  /**
   * The person left the turn to Auto on Free. `requestedModel` names the plan's
   * own model, which billing and the Free lane read, so failover reads this to
   * know it may still move the turn to the plan's fallback family.
   */
  freeAuto?: true;
  provider: string;
  estimatedCostMicrousd?: number;
  estimatedCostCents: number;
  estimatedPromptTokens: number;
  maxTokens: number;
  responseBudget?: ResponseBudgetPlan;
  /** The prompt versions this turn served, as the routing decision recorded them. */
  promptIds?: readonly string[];
  /** `maxTokens` includes room for the reasoning the request asks for, not only the answer. */
  reasoningRoomInOutputCap?: boolean;
  /** The effort the person picked; `llmRequest.effort` is what this turn sends. */
  requestedEffort?: Effort;
  /** What this turn may read from the web; absent on requests built outside the processor. */
  webAllowance?: TurnWebAllowance;
  usedFallback: boolean;
  fallbackReason: string | undefined;
  originalModel: string;
  modelSelection?: ModelSelection;
  managedToolInventoryVersion?: number;
  /**
   * The model Auto left, and why, when this turn escalated off
   * the conversation's pinned model. Null on every turn that did not move.
   */
  movedFromModel?: string;
  movedReason?: string;
  fallbackModels?: string[];
  fallbackRoutes?: readonly FailoverRoute[];
  /**
   * The provider route the person pinned for this conversation. Failover never
   * leaves it: when it cannot serve, that failure is the turn's answer.
   */
  pinnedRouteId?: string;
  /** The route admission chose for the first attempt, which a same-route retry repeats. */
  admittedRouteId?: string;
  servingHarnessId?: string;
  /**
   * The workspace model policy snapshot this request was admitted against,
   * read ONCE by the processor and carried on the request so every later hop
   * answers to the same row. `null` means UNGOVERNED, matching the evaluator's
   * contract: personal scope or no policy row.
   */
  modelPolicy?: RouteAccessPolicy | null;
  zeroDataRetentionOnly?: boolean;
  noTrainingOnly?: boolean;
  /**
   * What an operator had switched off for this turn's subject when it was
   * admitted. Every failover hop is judged against it and against the global
   * switches the instance holds at that hop.
   */
  switchedOff?: InferenceSwitchedOff;
  /** Every per-account routing rule this turn read, for the calls that follow it. */
  routingPolicy?: ManagedCloudPolicySnapshot;
  /** Eligibility and subject facts for any semantic decision this turn schedules. */
  decisionScope?: SemanticDecisionScope;
  secretRedactionCount?: number;
  subscriptionTier?: string;
  /** The plan whose context room the turn has. Bought credits do not widen Free's. */
  contextPlanTier?: string;
  /**
   * Set only when the free lane actually dispatched this request.
   *
   * Carries the candidate set and the one runtime snapshot taken for this
   * request, so managed failover can re-enter the stage synchronously with the
   * failed routes excluded instead of rotating onto a paid candidate.
   */
  freeLane?: FreeLanePlan;
  routeLane?: RouteLane;
  workModeResolution?: TurnWorkModeResolution;
  routePlanId?: string;
  retries?: number;
  /**
   * A turn that offers no tools and still runs as an agent run, so that its answer outlives the
   * page. A failure of it is not charged, as on the direct stream.
   */
  answersWithoutTools?: true;
  resolvedTaskType: RoutingTaskType;
  /**
   * Whether this turn must produce a search, and how that was arranged. The
   * tool loop reads it to release the forced choice after the search step and
   * to decide whether a turn that answered from memory earns one retry.
   */
  searchRequirement?: WebSearchRequirement;
  searchEnforcement?: RequiredSearchEnforcement;
  /**
   * Whether this turn must run code, and how that was put to the model. Carried
   * so the tool loop can report adherence against the same decision the request
   * was built from rather than re-deriving one.
   */
  executionRequirement?: CodeExecutionRequirement;
  executionEnforcement?: RequiredExecutionEnforcement;
  turnToolProhibition?: TurnToolProhibition;
  turnWithheldTools?: readonly string[];
  /**
   * The files attached to the turn being sent, with their bytes. Carried so the
   * tool loop can put them in the execution sandbox the moment it acquires one,
   * instead of leaving the model to copy an attachment back in with write_file.
   */
  turnAttachments?: readonly TurnAttachment[];
  /** Office files made earlier in this conversation, offered to the office tool as edit sources. */
  earlierOfficeFiles?: readonly EarlierOfficeFile[];
  /** The turn asks for a change and carries the text of the file it concerns. */
  carriesEarlierOfficeFile?: boolean;
  truncatedAttachments?: readonly string[];
  /**
   * Present only in a turn where hydration resolved a file above the inline
   * limit: the large files' ids and the turn ledger, carried through every
   * checkpoint and continuation of the turn.
   */
  largeFileTurn?: LargeFileTurn;
  /**
   * create_office_file is on the turn only so a skill that requires it can
   * load (`withDiscoverableOfficeFileTool`): the tool loop leaves it out of
   * the model's tool list until such a skill loads.
   */
  officeFileToolDeferred?: boolean;
  /**
   * Whether this turn is a place question, and how the places tool was
   * arranged. The tool loop reads it to release the forced choice after the
   * places step so the model still writes the answer.
   */
  placesRequirement?: PlacesRequirement;
  placesEnforcement?: RequiredPlacesEnforcement;
  classifierConfidence: number;
  resolvedSlot: RoutingSlot | null;
  quotaFeature: QuotaFeature;
  quotaWarningHeader: string | null;
  isFlagshipRequest: boolean;
  researchMode?: boolean;
  /** The counted Deep Research run this turn belongs to; its plan events hand it to the client. */
  researchRunId?: string;
  researchResume?: {
    sources: Array<{ url: string; title?: string; snippet?: string; retrieved_at?: string }>;
    steps: ResearchStep[];
    /** The plan the user pressed Start on after the approval pause. */
    approvedSteps: ResearchStep[];
    /** What the reader asked the approved run to produce. */
    deliverable: ResearchDeliverableSpec;
    guidance?: string;
  };
  /** §24: the sources and site restriction this research run was given. */
  webSearchDomainPolicy?: ResearchDomainPolicy;
  /** The workspace's website rules, for the pages a paired device browser opens. */
  deviceWebDomainPolicy?: ResearchDomainPolicy;
  researchSources?: {
    files: boolean;
    allowDomains: string[];
    denyDomains: string[];
    connectors: string[];
  };
  indicResult: ReturnType<typeof detectIndicScript>;
  freeTrial?: FreeTrialReservation;
  /** Bought credits pay for this turn on Free; `subscriptionTier` is then the plan it runs under. */
  creditFunded?: true;
  contextTrim?: ContextTrimResult | null;
  /** The chat fits and has passed the share of its plan budget at which a new chat is offered. */
  contextWindowNotice?: ContextWindowNotice;
  /**
   * The route already warm for this conversation's cache, if any. Set once
   * per turn from the affinity store and read back by the dispatch layer to
   * decide whether to pin an OpenRouter upstream provider, never to steer
   * which route is selected, which `resolveWebCloudModelRoute` already owns.
   */
  routeAffinity?: ServedRouteAffinity;
  llmRequest: {
    model: string;
    messages: Array<
      ManagedToolInventoryFields & {
        role: 'system' | 'user' | 'assistant' | 'tool';
        content: string;
        multimodal_content?: unknown[];
        tool_calls?: unknown[];
        tool_call_id?: string;
        /** The effort an earlier reply ran at, on assistant messages the client replays. */
        effort?: Effort;
        __canonicalThinking?: ReasoningReplayBlock[];
        /** Where an earlier step's reasoning, text and calls sat; see the provider protocol. */
        __canonicalBlockOrder?: CanonicalBlockOrderEntry[];
        __retainedToolResultReference?: string;
        /** Connector tools whose schemas this question brings with it, loaded right after it. */
        __preloadedTools?: string[];
        /** Connector tools this directory result loaded. */
        __toolReferences?: string[];
      }
    >;
    temperature?: number;
    max_tokens: number;
    stream?: boolean;
    tools?: unknown[];
    /** Connector tools declared apart from `tools`, for a provider that loads them on demand. */
    deferredTools?: DeferredToolDefinition[];
    tool_choice?: unknown;
    thinking_mode?: boolean;
    thinking?: { type: string; budget_tokens?: number };
    effort?: string;
    /** Only ever set for a first-party Anthropic model with a fast tier. */
    speed?: 'fast';
    usePromptCache?: boolean;
    responseFormat?: ChatResponseFormat;
    requestParameters?: RequestedParameters;
    /**
     * Who this turn belongs to, for the prompt cache. Carried on the request
     * rather than re-derived per adapter so one turn cannot be scoped two ways,
     * and so a Temporary Chat or a zero-retention workspace is refused a cache
     * key at the one place that knows both facts.
     */
    promptCacheScope?: PromptCacheScope;
    /**
     * Facts true only for this turn (the current time), placed after the first
     * `afterMessages` messages so the system prompt and history stay
     * byte-identical from one turn to the next.
     */
    turnContext?: { text: string; afterMessages: number };
  };
};

type ProcessFailure = { ok: false; response: NextResponse };
export interface ReplacedTurnRefusal {
  response: NextResponse;
  errorClass: 'request_cancelled' | 'user_message_persistence_failed';
}
type ProcessSuccess = {
  ok: true;
  /**
   * Present when the question replaces an earlier turn. It saves the question
   * and deletes that turn for good, so the caller runs it once nothing can
   * refuse the turn any more. On a refusal the caller gives the hold back. A
   * reader that is gone refuses it. A turn with a run takes `questionToReplace`
   * along instead and saves it once its answer has begun.
   */
  commitReplacedTurn?: () => Promise<ReplacedTurnRefusal | null>;
  questionToReplace?: ReplacingQuestion;
  /**
   * Takes the question this request added out of the chat again, for a turn refused because
   * another one began meanwhile. Says whether it is gone.
   */
  withdrawQuestion?: () => Promise<boolean>;
} & ProcessedRequest;
export type ProcessResult = ProcessSuccess | ProcessFailure;

function projectContextLoadFailure(): ProcessFailure {
  return {
    ok: false,
    response: NextResponse.json(
      {
        error: {
          message:
            "Couldn't load the project's files, so no answer was written. Try again in a moment.",
          type: 'server_error',
          code: 'project_context_load_failed',
        },
      },
      { status: 503 },
    ),
  };
}

const EFFORT_VALUES: ReadonlySet<string> = new Set([
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
]);

function normalizeEffort(value: string | undefined): Effort | undefined {
  const normalized = value?.toLowerCase();
  return normalized && EFFORT_VALUES.has(normalized) ? (normalized as Effort) : undefined;
}

function modelSupportsEffort(provider: string, model: string): boolean {
  const metadata = getModelMetadataById(model);
  if (metadata) {
    const request = metadata.reasoning?.request;
    return Boolean(request?.effortPath || request?.responsesEffortPath);
  }
  return provider === 'anthropic' || provider === 'openai' || provider === 'google';
}

export function resolveRequestEffort(
  provider: string,
  model: string,
  effort: string | undefined,
  planTier: string | null | undefined,
): Effort | undefined {
  const normalized = normalizeEffort(effort);
  if (!normalized || !modelSupportsEffort(provider, model)) return undefined;
  const allowed = clampEffortToEntitlement(model, normalized, planTier);
  if (
    allowed &&
    provider === 'openai' &&
    !supportsOpenAIReasoningEffort({ provider: 'openai', id: model }, allowed)
  ) {
    return undefined;
  }
  return allowed;
}

export function anthropicUsesAdaptiveThinking(model: string): boolean {
  const metadata = getModelMetadataById(model);
  if (metadata?.provider !== 'anthropic' || !metadata.capabilities.thinking) return false;
  if (metadata.reasoning?.thinkingDefault === 'adaptive') return true;
  const control = metadata.reasoning?.control;
  if (control === 'thinking_budget') return false;
  return true;
}

const EFFORT_ORDER: readonly Effort[] = [
  'none',
  'minimal',
  'low',
  'medium',
  'high',
  'xhigh',
  'max',
];

function effortExceeds(effort: Effort | undefined, maximum: Effort | undefined): boolean {
  if (!effort || !maximum) return false;
  return EFFORT_ORDER.indexOf(effort) > EFFORT_ORDER.indexOf(maximum);
}

/** Fast mode is Anthropic's first-party tier; a gateway or cloud route does not offer it. */
export function fastTierFor(
  provider: string,
  model: string,
): NonNullable<ModelMetadata['fastTier']> | null {
  if (provider !== 'anthropic') return null;
  return getModelMetadataById(model)?.fastTier ?? null;
}

/**
 * Fast mode follows Claude's rules: a model that offers it, a paid plan (never a
 * free trial, the free lane or a promotion), and on a workspace only once an
 * administrator has turned it on. It is billed to usage credits.
 */
export function fastModeRefusal(input: {
  model: string;
  modelOffersFast: boolean;
  paidPlan: boolean;
  workspaceAllowsFast: boolean;
}): { message: string; status: 403 | 422 } | null {
  if (!input.modelOffersFast) {
    return {
      message: `Fast mode isn't available for ${input.model}. Turn it off or pick another model.`,
      status: 422,
    };
  }
  if (!input.paidPlan) {
    return {
      message: 'Fast mode needs a paid plan and uses credits.',
      status: 403,
    };
  }
  if (!input.workspaceAllowsFast) {
    return {
      message: 'Fast mode has been disabled by your organization.',
      status: 403,
    };
  }
  return null;
}

export function buildThinkingConfig({
  provider,
  model,
  explicitThinking,
  thinkingMode,
  effort,
}: {
  provider: string;
  model: string;
  explicitThinking: ChatCompletionRequest['thinking'];
  thinkingMode: boolean | undefined;
  effort: Effort | undefined;
}): { type: string; budget_tokens?: number } | undefined {
  if (provider !== 'anthropic') {
    // Only the explicit form counts: `thinking_mode: false` is what released apps send for a
    // switch nobody touched (see `thinkingRequestFields`).
    return explicitThinking?.type === 'disabled' && thinkingOnByDefault(model)
      ? { type: 'disabled' }
      : undefined;
  }

  const reasoning = getModelReasoning(model);
  const usesAdaptive = anthropicUsesAdaptiveThinking(model);
  const explicitlyDisabled =
    explicitThinking?.type === 'disabled' ||
    (explicitThinking === undefined && thinkingMode === false);

  if (explicitlyDisabled) {
    if (reasoning.canDisableThinking === false) {
      // The switch is a preference, and Auto or Compare can land it on a model that
      // always thinks: that model answers at its own setting. An explicit block is refused.
      if (explicitThinking === undefined) return undefined;
      throw new Error(`Thinking cannot be disabled for ${model}.`);
    }
    if (effortExceeds(effort, reasoning.maxEffortWhenThinkingDisabled)) {
      throw new Error(
        `Thinking is disabled for ${model}; effort must be ${reasoning.maxEffortWhenThinkingDisabled} or lower.`,
      );
    }
    return { type: 'disabled' };
  }

  if (explicitThinking) {
    if (
      usesAdaptive &&
      (reasoning.supportsManualThinking === false || explicitThinking.type !== 'adaptive')
    ) {
      return { type: 'adaptive' };
    }
    return explicitThinking;
  }

  if (thinkingMode !== true) return undefined;

  if (usesAdaptive) return { type: 'adaptive' };

  const budgetMax = getModelReasoning(model).thinkingBudget?.max;
  const budgetEffort = effort === 'none' || effort === 'minimal' ? 'medium' : (effort ?? 'medium');
  const preset = ANTHROPIC_THINKING_BUDGET[budgetEffort];
  return {
    type: 'enabled',
    budget_tokens: typeof budgetMax === 'number' ? Math.min(preset, budgetMax) : preset,
  };
}

/**
 * The reasoning a turn's output cap must make room for, or null when the cap
 * stays the answer ceiling: a Free, promotion or free-lane turn keeps the cap
 * its allowance was sized on, and a caller that sent its own cap owns it.
 */
export function reasoningOutputRoomFor(input: {
  callerSetOutputCap: boolean;
  freeTurn: boolean;
  effort: Effort | undefined;
  thinking: { type: string; budget_tokens?: number } | undefined;
}): ReasoningOutputInput | null {
  if (input.freeTurn || input.callerSetOutputCap) return null;
  return {
    effort: input.effort,
    thinkingType: input.thinking?.type,
    thinkingBudgetTokens: input.thinking?.budget_tokens,
  };
}

export function extractTextContent(
  content: string | Array<{ type: string; text?: string; image_url?: unknown }>,
): string {
  if (typeof content === 'string') return content;
  return content
    .filter((part) => part.type === 'text' && part.text)
    .map((part) => part.text!)
    .join('\n');
}

/**
 * Only the newest user message is held to a length here. Earlier messages of a
 * saved chat are fitted to the model's context window by compaction, which then
 * refuses a newest message that no fit can send.
 */
export function messageLengthRefusal(
  messages: ReadonlyArray<{ role: string; content: Parameters<typeof extractTextContent>[0] }>,
  conversationBound: boolean,
): string | null {
  let latestUserIndex = -1;
  messages.forEach((message, index) => {
    if (message.role === 'user') latestUserIndex = index;
  });
  let totalLength = 0;
  for (const [index, message] of messages.entries()) {
    const length = extractTextContent(message.content).length;
    if (index === latestUserIndex && length > MAX_MESSAGE_LENGTH) {
      return `Message content exceeds maximum length of ${MAX_MESSAGE_LENGTH} characters`;
    }
    totalLength += length;
  }
  if (!conversationBound && totalLength > MAX_STATELESS_TOTAL_LENGTH) {
    return `Total message content exceeds maximum length of ${MAX_STATELESS_TOTAL_LENGTH} characters`;
  }
  return null;
}

export function collectManagedPromptMaterials(request: {
  messages: ReadonlyArray<{ content: Parameters<typeof extractTextContent>[0] }>;
  tools?: readonly unknown[];
}): string[] {
  const materials = request.messages.map((message) => extractTextContent(message.content));
  if (request.tools?.length) materials.push(JSON.stringify(request.tools));
  return materials;
}

const MAX_ESTIMATED_PROMPT_TOKENS = 1_000_000;

/**
 * The prompt a turn reserves usage for. Compaction fits the messages to the
 * selected model's context window before anything is sent, so a long saved chat
 * reserves no more than that window.
 */
export function estimateManagedPromptTokens(request: {
  model: string;
  messages: ReadonlyArray<{ content: Parameters<typeof extractTextContent>[0] }>;
  tools?: readonly unknown[];
}): number {
  return managedPromptTokensFor(rawManagedPromptTokens(request), request.model);
}

function rawManagedPromptTokens(request: {
  messages: ReadonlyArray<{ content: Parameters<typeof extractTextContent>[0] }>;
  tools?: readonly unknown[];
}): number {
  return collectManagedPromptMaterials(request).reduce(
    (sum, material) => sum + Math.ceil(material.length / 3.5) + 4,
    0,
  );
}

function managedPromptTokensFor(rawTokens: number, model: string): number {
  const contextWindow = getModelMetadataById(model)?.contextWindow;
  return Math.min(
    rawTokens,
    MAX_ESTIMATED_PROMPT_TOKENS,
    contextWindow && contextWindow > 0 ? contextWindow : MAX_ESTIMATED_PROMPT_TOKENS,
  );
}

/**
 * Takes the current time out of the capability preamble. It changes every
 * minute, so it travels as turn context after the conversation; left in the
 * system prompt it would make every provider re-read the whole history.
 */
export function separateTurnTime(timedCapabilityPreamble: string | null): {
  capabilityPreamble: string | null;
  turnTime: string;
} {
  const split = timedCapabilityPreamble
    ? splitSystemPromptCacheBoundary(timedCapabilityPreamble)
    : undefined;
  if (!split) return { capabilityPreamble: timedCapabilityPreamble, turnTime: '' };
  return {
    capabilityPreamble: `${split.stablePrefix}${SYSTEM_PROMPT_CACHE_BOUNDARY}`,
    turnTime: split.dynamicSuffix,
  };
}

/**
 * Instructions that hold for this turn only go behind every leading system
 * message and after the cache boundary, so the cached system prefix is the same
 * bytes on the turns that carry them and on the turns that do not. Each stays a
 * message of its own: context fitting may shorten a message that starts at the
 * boundary, and a policy notice must reach the model whole.
 */
export function placeTurnSystemNotices(
  messages: ProcessedRequest['llmRequest']['messages'],
  notices: readonly string[],
): void {
  if (notices.length === 0) return;
  const firstNonSystemIndex = messages.findIndex((message) => message.role !== 'system');
  const insertIndex = firstNonSystemIndex === -1 ? messages.length : firstNonSystemIndex;
  const boundaryPlaced = messages
    .slice(0, insertIndex)
    .some((message) => message.content.startsWith(SYSTEM_PROMPT_CACHE_BOUNDARY));
  const texts = boundaryPlaced ? notices : [SYSTEM_PROMPT_CACHE_BOUNDARY, ...notices];
  messages.splice(
    insertIndex,
    0,
    ...texts.map((content) => ({
      role: 'system' as const,
      content,
      multimodal_content: undefined,
      tool_calls: undefined,
      tool_call_id: undefined,
    })),
  );
}

/**
 * Assembles the leading system message so the cacheable prefix (static
 * capability preamble + custom instructions) stays byte-identical across
 * turns of one conversation, with everything that varies per turn
 * (matched skills, recalled memories) folded in after
 * `SYSTEM_PROMPT_CACHE_BOUNDARY`. `capabilityPreamble` already carries that
 * boundary ahead of any dynamic context of its own; `dynamicSystemAddition`
 * (skill/memory content) is inserted right after it, and
 * `customInstructionsPreamble` (static, per-user config) joins the stable
 * side. `projectInstruction` joins it too: the workspace sets it once, so it
 * is stable for the conversation, and it outranks the account's own
 * preference, so it is ordered by layer rather than by arrival.
 */
export function composeManagedSystemPreamble(input: {
  capabilityPreamble: string | null;
  customInstructionsPreamble: string | null | undefined;
  projectInstruction?: string | null;
  studyInstruction?: string | null;
  conversationInstruction?: string | null;
  dynamicSystemAddition: string;
}): string {
  const withDynamicAddition = prependSystemPromptAdditionAfterCacheBoundary({
    systemPrompt: input.capabilityPreamble ?? '',
    systemPromptAddition: input.dynamicSystemAddition,
  });
  const split = splitSystemPromptCacheBoundary(withDynamicAddition);
  const ordered = orderInstructionBlocks([
    { layer: 'system', text: split ? split.stablePrefix : withDynamicAddition },
    { layer: 'developer', text: input.studyInstruction ?? '' },
    { layer: 'project', text: input.projectInstruction ?? '' },
    { layer: 'personalized', text: input.customInstructionsPreamble ?? '' },
    { layer: 'personalized', text: input.conversationInstruction ?? '' },
  ]).filter((block) => block.text.length > 0);
  // The system layer is the same text for every user; what follows it is one
  // user's or one conversation's own. The marker between them reads as the
  // same paragraph break to every provider except one whose cache is shared
  // across the account, which caches the shared part once for every user.
  const shared = ordered[0]?.layer === 'system' ? ordered[0].text : '';
  const personal = (shared ? ordered.slice(1) : ordered).map((block) => block.text).join('\n\n');
  const stableBlock =
    shared && personal
      ? `${shared}${SYSTEM_PROMPT_SHARED_PREFIX_BOUNDARY}${personal}`
      : shared || personal;
  const dynamicBlock = split ? split.dynamicSuffix : '';
  return dynamicBlock
    ? `${stableBlock}${SYSTEM_PROMPT_CACHE_BOUNDARY}${dynamicBlock}`
    : stableBlock;
}

interface InventorySourceMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string;
  name?: string;
  __managedToolInventoryVersion?: unknown;
}

export interface ManagedToolInventoryMessage extends ManagedToolInventoryFields {
  role: 'system';
  content: string;
  name: typeof MANAGED_TOOL_INVENTORY_MESSAGE_NAME;
  __managedToolInventoryVersion: number;
}

function inventoryForVersion(
  version: number,
  tools: unknown[] | undefined,
  bareToolNames?: ReadonlySet<string>,
): string {
  if (!isManagedToolInventoryVersion(version))
    throw new Error('Invalid managed tool inventory prompt version');
  return renderChatToolInventory(
    chatSystemPromptSections(version),
    extractToolNames(tools),
    bareToolNames,
    toolPlaceholderValues(tools),
  );
}

export function createManagedToolInventoryMessage(
  tools: unknown[] | undefined,
  promptSelection?: ResolvePromptOptions,
  bareToolNames?: ReadonlySet<string>,
): ManagedToolInventoryMessage {
  const { version } = resolveChatSystemPrompt(promptSelection);
  return {
    role: 'system',
    name: MANAGED_TOOL_INVENTORY_MESSAGE_NAME,
    __managedToolInventoryVersion: version,
    content: inventoryForVersion(version, tools, bareToolNames),
  };
}

export function managedToolInventoryProviderView<T extends InventorySourceMessage>(
  messages: T[],
  tools: unknown[] | undefined,
  managedVersion: number | undefined,
  bareToolNames?: ReadonlySet<string>,
): Array<T | ManagedToolInventoryMessage> {
  if (managedVersion === undefined) return messages;
  if (!isManagedToolInventoryVersion(managedVersion))
    throw new Error('Invalid managed tool inventory prompt version');
  const slots = messages
    .map((message, index) => ({ message, index }))
    .filter(
      ({ message }) =>
        message.role === 'system' && message.name === MANAGED_TOOL_INVENTORY_MESSAGE_NAME,
    );
  if (slots.length > 1) throw new Error('Duplicate managed tool inventory messages');
  const slot = slots[0];
  if (slot) {
    const version = slot.message.__managedToolInventoryVersion;
    if (typeof version !== 'number')
      throw new Error('Missing managed tool inventory prompt version');
    const content = inventoryForVersion(version, tools, bareToolNames);
    return messages.map((message, index) =>
      index === slot.index
        ? {
            ...message,
            content: message.content.startsWith(SYSTEM_PROMPT_CACHE_BOUNDARY)
              ? `${SYSTEM_PROMPT_CACHE_BOUNDARY}${content}`
              : content,
          }
        : message,
    );
  }

  const firstNonSystem = messages.findIndex((message) => message.role !== 'system');
  const insertAt = firstNonSystem === -1 ? messages.length : firstNonSystem;
  const hasCacheBoundary = messages
    .slice(0, insertAt)
    .some((message) => message.content.includes(SYSTEM_PROMPT_CACHE_BOUNDARY));
  const content = inventoryForVersion(managedVersion, tools, bareToolNames);
  const inventory: ManagedToolInventoryMessage = {
    role: 'system',
    name: MANAGED_TOOL_INVENTORY_MESSAGE_NAME,
    __managedToolInventoryVersion: managedVersion,
    content: hasCacheBoundary ? content : `${SYSTEM_PROMPT_CACHE_BOUNDARY}${content}`,
  };
  return [...messages.slice(0, insertAt), inventory, ...messages.slice(insertAt)];
}

export interface ManagedMemoryPolicyRead {
  readonly readable: boolean;
  readonly closedByWorkspace: boolean;
  readonly policy: ManagedMemoryPolicy;
}

const UNREADABLE_MEMORY_POLICY: ManagedMemoryPolicyRead = {
  readable: false,
  closedByWorkspace: false,
  policy: DISABLED_MANAGED_MEMORY_POLICY,
};

type CustomInstructionsRead =
  { readonly readable: true; readonly text: string | null } | { readonly readable: false };

function chatMemorySetup(input: {
  read: ManagedMemoryPolicyRead;
  memoryOnForChat: boolean;
  contextAssembled: boolean;
}): ChatSetup['memory'] {
  if (!input.read.readable) return input.memoryOnForChat ? 'unavailable' : 'off_for_chat';
  if (!input.read.policy.enabled) return input.read.closedByWorkspace ? 'off_by_workspace' : 'off';
  if (!input.memoryOnForChat) return 'off_for_chat';
  return input.contextAssembled ? 'on' : 'unavailable';
}

/**
 * The memory state for prompt versions that state memory in one line, from the
 * same decision the setup block makes. A memory that could not be read is kept
 * apart from off: called off, it had the model tell the user to switch on a
 * setting that may already be on.
 */
export function chatTurnMemoryFor(input: {
  read: ManagedMemoryPolicyRead;
  memoryOnForChat: boolean;
  contextAssembled: boolean;
}): ChatTurnMemory {
  const memory = chatMemorySetup(input);
  return memory === 'on' || memory === 'unavailable' ? memory : 'off';
}

function chatConnectorsSetup(input: {
  switchedOffForChat: boolean;
  lockdown: boolean | null;
  allowedForTurn: boolean | undefined;
}): ChatSetup['connectors'] {
  if (input.switchedOffForChat) return 'off';
  if (input.lockdown === true) return 'locked_down';
  return input.lockdown === null || input.allowedForTurn === false ? 'unavailable' : 'on';
}

/**
 * What an operator, the account and its workspace switched off, read as
 * `/api/me` reads it, so the product overview offers nothing the app shows as
 * off. A switch or setting that could not be read is listed as shipped, as
 * `/api/me` lists it; the turn's own tool gates still decide what can run.
 */
async function productCapabilityExclusions(input: {
  request: NextRequest;
  userId: string;
  planTier: string | null;
  surface: CloudChatSurface;
  scoped: UserScopedDb;
  workspaceControls: ResolvedWorkspaceControls | null;
}): Promise<CapabilityExclusions> {
  const flagSubject = buildFlagSubject(input.request, {
    userId: input.userId,
    workspaceId: input.scoped.organizationId,
    role: null,
    plan: input.planTier,
    surface: input.surface,
  });
  const [gate, councilClosed, codeExecution] = await Promise.all([
    readKillSwitchGate(flagSubject).catch((error: unknown) => {
      logger.warn(
        { error, userId: input.userId },
        'Kill-switch gate unreadable; the product overview lists capabilities as shipped',
      );
      return null;
    }),
    closedCouncilCapabilities(flagSubject),
    resolveCloudCodeExecutionPolicy(input.scoped.db, input.userId),
  ]);
  return {
    closedCapabilities: [
      ...platformCapabilitiesOf(gate?.closedCapabilities ?? []),
      ...councilClosed,
    ],
    userDisabledCapabilities: userDisabledCapabilities(codeExecution),
    workspaceDisabledCapabilities: workspaceDisabledCapabilities(
      input.workspaceControls?.featureAccess,
    ),
  };
}

function chatSetupFor(input: {
  chatRequest: Pick<
    ChatCompletionRequest,
    'conversation_id' | 'memory_enabled' | 'personalization' | 'connector_tools_enabled'
  >;
  surface: CloudChatSurface;
  temporaryChat: boolean;
  memoryRead: ManagedMemoryPolicyRead;
  contextAssembled: boolean;
  projectId: string | null;
  projectHasKnowledgeFiles: boolean;
  projectChats: boolean;
  customInstructions: CustomInstructionsRead;
  toolsSupported: boolean;
  connectorLockdown: boolean | null;
  connectorsAllowed: boolean | undefined;
  skillsAllowed: boolean;
}): ChatSetup {
  const { chatRequest, memoryRead } = input;
  const memoryOnForChat = chatRequest.memory_enabled !== false;
  return {
    savedChat: Boolean(chatRequest.conversation_id) && !input.temporaryChat,
    temporaryChat: input.temporaryChat,
    memory: chatMemorySetup({
      read: memoryRead,
      memoryOnForChat,
      contextAssembled: input.contextAssembled,
    }),
    pastChats: memoryRead.readable && memoryRead.policy.searchPastChats && memoryOnForChat,
    project:
      input.projectId === null
        ? 'none'
        : input.projectHasKnowledgeFiles
          ? 'with_files'
          : 'without_files',
    projectChats: input.projectChats,
    personalization:
      chatRequest.personalization === false
        ? 'off'
        : !input.customInstructions.readable
          ? 'unavailable'
          : input.customInstructions.text
            ? 'applied'
            : 'none',
    toolsSupported: input.toolsSupported,
    connectors: chatConnectorsSetup({
      switchedOffForChat: chatRequest.connector_tools_enabled === false,
      lockdown: input.connectorLockdown,
      allowedForTurn: input.connectorsAllowed,
    }),
    skills: SKILL_OFFER_EXCLUDED_SURFACES.has(input.surface)
      ? 'none'
      : input.skillsAllowed
        ? 'on'
        : 'off',
  };
}

function lastUserMessageText(request: ChatCompletionRequest): string {
  for (let index = request.messages.length - 1; index >= 0; index -= 1) {
    const message = request.messages[index];
    if (message?.role === 'user') return extractTextContent(message.content).trim();
  }
  return '';
}

/**
 * Whether this turn may teach memory anything at all. Split out from
 * `prepareManagedAutoMemoryFacts` so the post-turn recorder can tell "the
 * patterns found nothing here" apart from "this turn was never allowed to
 * learn", which is the difference between a turn a second extractor may re-read
 * and one it must not touch.
 */
export function managedAutoMemoryLearningAllowed(params: {
  isTemporary: boolean;
  surface: CloudChatSurface;
  policy: ManagedMemoryPolicy;
  /** Per-chat Memory override; false skips learning new facts for this turn. */
  memoryEnabled?: boolean;
}): boolean {
  return (
    params.policy.enabled &&
    params.policy.generateFromHistory &&
    !params.isTemporary &&
    params.memoryEnabled !== false &&
    params.surface !== 'api'
  );
}

export function prepareManagedAutoMemoryFacts(params: {
  message: string;
  isTemporary: boolean;
  surface: CloudChatSurface;
  policy: ManagedMemoryPolicy;
  /** Per-chat Memory override; false skips learning new facts for this turn. */
  memoryEnabled?: boolean;
}): string[] {
  if (!managedAutoMemoryLearningAllowed(params)) return [];
  return extractCandidateMemoryFacts(params.message).slice(0, 5);
}

// Research and AGI Work turns settle without the tool loop's observation; every other flag reaches runToolLoop.
export function isUnreportedToolAssistedTurn(request: ChatCompletionRequest): boolean {
  return Boolean(request.research || request.work_mode === 'agiwork');
}

export const RESEARCH_SYSTEM_PROMPT_ID = 'research.system';

// Exported so it can be unit-tested without importing the full processRequest stack.
export const RESEARCH_SYSTEM_PROMPT = resolvePromptText(RESEARCH_SYSTEM_PROMPT_ID);

/** Membership only, so a caller may track the layer of each ref as well. */
type DynamicSystemMessageRefs = { has(value: object): boolean };

const NO_DYNAMIC_SYSTEM_MESSAGE_REFS: DynamicSystemMessageRefs = new Set<object>();

/**
 * The first static (non-memory, non-skill) system message, so a directive
 * lands ahead of `SYSTEM_PROMPT_CACHE_BOUNDARY` rather than glued onto a
 * message that varies every turn. Falls back to `messages[0]` semantics
 * (index -1) when every leading system message is dynamic-tracked.
 */
function firstStaticSystemMessageIndex(
  messages: ChatCompletionRequest['messages'],
  dynamicSystemMessageRefs: DynamicSystemMessageRefs,
): number {
  return messages.findIndex(
    (message) => message.role === 'system' && !dynamicSystemMessageRefs.has(message as object),
  );
}

function applyStaticSystemDirective(
  chatRequest: ChatCompletionRequest,
  dynamicSystemMessageRefs: DynamicSystemMessageRefs,
  directive: string,
  join: (existing: string, directive: string) => string,
): void {
  const index = firstStaticSystemMessageIndex(chatRequest.messages, dynamicSystemMessageRefs);
  const target = index === -1 ? undefined : chatRequest.messages[index];
  if (target && typeof target.content === 'string') {
    target.content = join(target.content, directive);
    return;
  }
  chatRequest.messages.unshift({ role: 'system', content: directive });
}

export function applyJsonObjectMode(
  chatRequest: ChatCompletionRequest,
  dynamicSystemMessageRefs: DynamicSystemMessageRefs = NO_DYNAMIC_SYSTEM_MESSAGE_REFS,
): void {
  applyStaticSystemDirective(
    chatRequest,
    dynamicSystemMessageRefs,
    JSON_OBJECT_DIRECTIVE,
    (existing, directive) => `${existing}\n\n${directive}`,
  );
}

export function researchModeAllowed(
  chatRequest: Pick<ChatCompletionRequest, 'research'>,
  caps: Partial<ModelCapabilities> | undefined,
  contextWindow: number | undefined = undefined,
): boolean {
  return chatRequest.research === true && modelSupportsResearch(caps, contextWindow);
}

/**
 * The manifest prompts this turn will send, stamped so a cost or rollout
 * question can separate a prompt change from a model change.
 */
export function turnPromptStamps(
  chatRequest: ChatCompletionRequest,
  promptVariants: Readonly<Record<string, number>>,
  surface: CloudChatSurface,
): string[] {
  const promptIds: PromptId[] = [];
  if (surface !== 'api') promptIds.push(CHAT_SYSTEM_PROMPT_ID);
  if (chatRequest.research === true) promptIds.push(RESEARCH_SYSTEM_PROMPT_ID);
  return promptStampsFor(promptIds, { variants: promptVariants });
}

export function applyResearchMode(
  chatRequest: ChatCompletionRequest,
  dynamicSystemMessageRefs: DynamicSystemMessageRefs = NO_DYNAMIC_SYSTEM_MESSAGE_REFS,
  promptVariants: Readonly<Record<string, number>> = {},
): void {
  chatRequest.web_search = true;
  chatRequest.web_fetch = true;
  applyStaticSystemDirective(
    chatRequest,
    dynamicSystemMessageRefs,
    resolvePromptText(RESEARCH_SYSTEM_PROMPT_ID, { variants: promptVariants }),
    (existing, directive) => `${directive}\n\n${existing}`,
  );
}

/**
 * Append the provider-native web-search server tool to `tools` when the caller has
 * requested web search and the resolved model supports search. Pure and exported so
 * the injection is unit-testable across every provider. This handles ONLY the native
 * path (anthropic/google/openai). Providers without a native branch (xai/qwen/zhipu/
 * deepseek/mistral/…) are NOT gated out of web search, when the model is tools-capable
 * and the generic backend is configured (`PERPLEXITY_API_KEY`, surfaced as the
 * `generic_web_search` feature flag), the composer offers web search via
 * `isWebSearchAvailable`, and the request routes through the generic fallback tool
 * (`shouldOfferGenericWebSearchTool` → `webSearchToolDef`, executed in the tool loop)
 * rather than this native injection, so a lit toggle always yields a search tool.
 *
 * Providers WITH a branch (kept in sync with `WEB_SEARCH_INJECTION_PROVIDERS` in
 * `@agiworkforce/search`):
 *   - anthropic: `web_search_20260209` with `allowed_callers:['direct']` (verified
 *     against platform.claude.com, the current dynamic-filtering tool version;
 *     `allowed_callers:['direct']` is required to call it without code execution).
 *   - google:    `{ google_search: {} }`.
 *   - openai:    stable Responses `{ type: 'web_search' }`, with complete
 *     source metadata requested by the provider adapter.
 * `caps.search ?? true` keeps unknown/missing catalog entries permissive (a missing
 * entry never silently drops the tool for a provider that does support it).
 *
 * OpenAI uses the Responses API for catalog-known native OpenAI models. The
 * provider adapter passes this server tool through verbatim and translates
 * its activity/citations into AGI's canonical stream.
 */
const NATIVE_SEARCH_MAX_USES_DEFAULT = 3;
const NATIVE_SEARCH_MAX_USES_RESEARCH = 20;

function envInt(name: string, fallback: number, min: number, max: number): number {
  const raw = Number(process.env[name]);
  if (!Number.isFinite(raw)) return fallback;
  return Math.min(max, Math.max(min, Math.floor(raw)));
}

/**
 * How many grounded native-search responses one turn may spend before the
 * native search tool is withdrawn for the rest of it. One constant, one env
 * override, for every provider-native search shape (Anthropic's `max_uses`
 * included), so an operator override applies uniformly rather than per
 * provider.
 */
export function resolveNativeSearchMaxUses(researchMode: boolean): number {
  const fallback = researchMode ? NATIVE_SEARCH_MAX_USES_RESEARCH : NATIVE_SEARCH_MAX_USES_DEFAULT;
  return envInt('AGI_NATIVE_SEARCH_MAX_USES', fallback, 1, 50);
}

const DEEP_WEB_EFFORTS: ReadonlySet<string> = new Set(['high', 'xhigh', 'max']);
const DEEP_WEB_SEARCHES = 8;
const DEEP_WEB_PAGE_FETCHES = 12;
const FOCUSED_SEARCH_RESULTS = 2;

/**
 * Which search a turn that earned the research allowance uses: the function
 * tool (every chat turn's default), provider-hosted search for every turn, or
 * hosted search only for research-allowance turns. `AGI_CHAT_SEARCH_PATH`
 * sets it so the same prompt can be measured both ways.
 */
const CHAT_SEARCH_PATH_SETTINGS = ['function', 'hosted', 'hosted_for_research'] as const;
type ChatSearchPathSetting = (typeof CHAT_SEARCH_PATH_SETTINGS)[number];

function chatSearchPathSetting(): ChatSearchPathSetting {
  const raw = process.env['AGI_CHAT_SEARCH_PATH'];
  return CHAT_SEARCH_PATH_SETTINGS.find((setting) => setting === raw) ?? 'function';
}

/** How much of the web one turn may read: searches of either kind, and pages opened. */
export interface TurnWebAllowance {
  nativeSearches: number;
  functionSearches: number;
  pageFetches: number;
  /** How much page text a provider-hosted search hands the model per call. */
  hostedSearchContext: 'low' | 'medium' | 'high';
  /** The search a chat turn is offered; deep research follows `researchUsesPlatformSearch`. */
  searchPath: 'function' | 'hosted';
  /**
   * Results one function search returns. A chat turn gets a focused few and
   * reaches breadth by searching again within its allowance; deep research
   * and AGI Work keep the full page per call.
   */
  resultsPerSearch: number;
}

/**
 * A paid turn that asks for research, or for high reasoning or more, reads
 * about as many sources as the leaders do for the same ask (9 and 11 pages on
 * the 2026-11-26 comparison prompt). Every other turn, Free and promotion
 * included, keeps the allowance it had. Function searches are reserved per
 * call before they run and opened pages are input tokens each step's hold
 * covers; provider-hosted searches are settled after the turn, as before.
 */
export function resolveTurnWebAllowance(input: {
  researchMode: boolean;
  agiWork: boolean;
  freeTurn: boolean;
  effort: string | undefined;
  researchTask: boolean;
}): TurnWebAllowance {
  const deep =
    !input.freeTurn &&
    (input.researchTask || (input.effort !== undefined && DEEP_WEB_EFFORTS.has(input.effort)));
  const setting = chatSearchPathSetting();
  const base: TurnWebAllowance = {
    nativeSearches: resolveNativeSearchMaxUses(input.researchMode),
    functionSearches: input.agiWork
      ? WEB_SEARCH_MAX_CALLS_PER_AGI_WORK_TURN
      : WEB_SEARCH_MAX_CALLS_PER_TURN,
    pageFetches: input.agiWork
      ? URL_FETCH_MAX_CALLS_PER_AGI_WORK_TURN
      : URL_FETCH_MAX_CALLS_PER_TURN,
    hostedSearchContext: input.researchMode ? 'high' : 'low',
    searchPath:
      setting === 'hosted' || (setting === 'hosted_for_research' && deep) ? 'hosted' : 'function',
    resultsPerSearch:
      input.researchMode || input.agiWork ? WEB_SEARCH_MAX_RESULTS : FOCUSED_SEARCH_RESULTS,
  };
  if (!deep) return base;
  const searches = envInt('AGI_DEEP_WEB_SEARCH_MAX_USES', DEEP_WEB_SEARCHES, 1, 50);
  return {
    nativeSearches: Math.max(base.nativeSearches, searches),
    functionSearches: Math.max(base.functionSearches, searches),
    pageFetches: Math.max(
      base.pageFetches,
      envInt('AGI_DEEP_WEB_PAGE_FETCH_MAX_CALLS', DEEP_WEB_PAGE_FETCHES, 1, 50),
    ),
    hostedSearchContext: input.researchMode ? 'high' : 'medium',
    searchPath: base.searchPath,
    resultsPerSearch: base.resultsPerSearch,
  };
}

export function appendWebSearchTool(
  providerLower: string,
  tools: unknown[] | undefined,
  caps: { search?: boolean } | undefined,
  options: {
    researchMode?: boolean;
    googleGroundingPoolAvailable?: boolean;
    nativeSearches?: number;
    hostedSearchContext?: TurnWebAllowance['hostedSearchContext'];
  } = {},
): unknown[] | undefined {
  if (!(caps?.search ?? true)) return tools;
  if (providerLower === 'anthropic') {
    return [
      ...(tools ?? []),
      {
        type: 'web_search_20260209',
        name: 'web_search',
        allowed_callers: ['direct'],
        max_uses:
          options.nativeSearches ?? resolveNativeSearchMaxUses(options.researchMode ?? false),
      },
    ];
  }
  if (providerLower === 'google') {
    if (options.googleGroundingPoolAvailable === false && webSearchBackendConfigured()) {
      return [...(tools ?? []), webSearchToolDef()];
    }
    return [...(tools ?? []), { google_search: {} }];
  }
  if (providerLower === 'openai') {
    return [
      ...(tools ?? []),
      {
        type: 'web_search',
        ...(options.hostedSearchContext
          ? { search_context_size: options.hostedSearchContext }
          : {}),
      },
    ];
  }
  return tools;
}

function modelHasNativeAnthropicWebFetch(model: string): boolean {
  const metadata = getModelMetadataById(model);
  return (
    metadata?.provider === 'anthropic' && metadata.providerCompatibility?.nativeWebFetch !== false
  );
}

export function resolveWebFetchTools({
  providerLower,
  model,
  tools,
  toolsCapable,
  stream,
  nativeFetchPermitted = true,
  pageFetches,
}: {
  providerLower: string;
  model: string;
  tools: unknown[] | undefined;
  toolsCapable: boolean;
  stream: boolean | undefined;
  nativeFetchPermitted?: boolean;
  pageFetches?: number;
}): unknown[] | undefined {
  if (!toolsCapable) return tools;

  if (
    nativeFetchPermitted &&
    providerLower === 'anthropic' &&
    modelHasNativeAnthropicWebFetch(model)
  ) {
    return [
      ...(tools ?? []),
      {
        type: 'web_fetch_20260209',
        name: 'web_fetch',
        allowed_callers: ['direct'],
        ...(pageFetches !== undefined ? { max_uses: pageFetches } : {}),
      },
    ];
  }

  return stream ? [...(tools ?? []), urlFetchToolDef()] : tools;
}

/**
 * Should the generic platform-executed `web_search` function tool be offered
 * for this request? Pure and exported (same reason as `appendWebSearchTool`: unit
 * testable without invoking the rest of `processRequest`).
 *
 * True when: the provider has no working native search path on this route
 * (`webSearchNeedsGenericTool` reports that fallback requirement), the
 * resolved model is tools-capable (unknown models default to allowed), the
 * request is streaming (offer ⊆ run, only that path enters the tool loop in
 * route.ts, mirrors url_fetch/E2B below), and a search backend is actually
 * configured (`backendConfigured`, which is `webSearchBackendConfigured()` in
 * production, so the tool is never offered as a promise the server can't back
 * up).
 */
/**
 * A chat turn searches through the configured backend's function tool rather
 * than the provider-hosted search. Hosted search runs one query at a time inside
 * the model's reasoning (two searches took about 8.5 s before the first word,
 * measured 2026-11-26), while the function tool lets one step issue several
 * queries at once and each returns in about a second. Deep research follows the
 * founder's console (`researchUsesPlatformSearch`): the function tool, or the
 * hosted search at the model company's own price. AGI_WEB_SEARCH_PREFER_NATIVE=1
 * restores hosted search for every turn.
 */
export function preferFunctionWebSearch(input: {
  researchMode: boolean;
  stream: boolean | undefined;
  backendConfigured: boolean;
  searchPath?: TurnWebAllowance['searchPath'];
  /** Research runs on the function tool too; absent keeps its hosted search. */
  researchUsesFunction?: boolean;
}): boolean {
  if (process.env['AGI_WEB_SEARCH_PREFER_NATIVE'] === '1') return false;
  if (input.searchPath === 'hosted') return false;
  if (input.researchMode && input.researchUsesFunction !== true) return false;
  return input.stream === true && input.backendConfigured;
}

export function shouldOfferGenericWebSearchTool({
  providerLower,
  toolsCapable,
  stream,
  freeTrial: _freeTrial,
  backendConfigured,
}: {
  providerLower: string;
  toolsCapable: boolean;
  stream: boolean | undefined;
  freeTrial: boolean;
  backendConfigured: boolean;
}): boolean {
  return (
    webSearchNeedsGenericTool(providerLower) && toolsCapable && Boolean(stream) && backendConfigured
  );
}

export function isFreeTierBlockedAddOn(
  request: Pick<
    ChatCompletionRequest,
    'research' | 'tools' | 'tool_choice' | 'n' | 'web_search' | 'work_mode'
  >,
): boolean {
  return (
    request.work_mode === 'agiwork' ||
    request.research === true ||
    (request.tools?.length ?? 0) > 0 ||
    (request.tool_choice !== undefined && request.tool_choice !== 'none') ||
    (request.n ?? 1) > 1
  );
}

export function buildTaskFamilySignals(
  request: Pick<
    ChatCompletionRequest,
    | 'work_mode'
    | 'research'
    | 'web_search'
    | 'web_fetch'
    | 'code_execution'
    | 'office_creation'
    | 'tools'
    | 'tool_choice'
    | 'thinking_mode'
  >,
  context: {
    attachments?: readonly RoutingAttachment[] | undefined;
    estimatedInputTokens: number;
    messageCharCount: number;
    priorTurnCount: number;
    runtimeProfileId?: string;
  },
): TaskFamilySignals {
  return {
    ...(request.work_mode !== undefined ? { workMode: request.work_mode } : {}),
    ...(request.research !== undefined ? { researchMode: request.research } : {}),
    ...(request.web_search !== undefined ? { webSearch: request.web_search } : {}),
    ...(request.web_fetch !== undefined ? { webFetch: request.web_fetch } : {}),
    ...(request.code_execution !== undefined ? { codeExecution: request.code_execution } : {}),
    ...(request.office_creation !== undefined ? { officeCreation: request.office_creation } : {}),
    ...(request.tools !== undefined ? { declaredToolCount: request.tools.length } : {}),
    ...(request.tool_choice !== undefined
      ? { toolChoiceForced: request.tool_choice !== 'none' }
      : {}),
    ...(request.thinking_mode !== undefined ? { thinkingMode: request.thinking_mode } : {}),
    ...(context.attachments !== undefined ? { attachments: context.attachments } : {}),
    estimatedInputTokens: context.estimatedInputTokens,
    messageCharCount: context.messageCharCount,
    priorTurnCount: context.priorTurnCount,
    runtimeProfileId: context.runtimeProfileId ?? MANAGED_CLOUD_RUNTIME_PROFILE_ID,
  };
}

/**
 * Every route id reachable from a selection, for a routeHealthSnapshots
 * fetch, never for admission, which stays `resolveAutoRoute`'s alone.
 *
 * An exact model selection scopes to that model's own routes
 * (`getRoutePricingForModel`). An alias (`auto`, `auto-economy`, ...) cannot
 * be resolved to one model without duplicating the policy's slot/profile/task
 * logic, so it gets the full set of routes any Auto slot could ever reach: a
 * safe superset, because a ranker only ever reads it by exact route id.
 */
const AUTO_POLICY_ROUTE_IDS: readonly string[] = [
  ...new Set(
    Object.values(modelRegistry.policies.auto.slots).flatMap((slot) =>
      getRoutePricingForModel(slot.modelKey).map((route) => route.routeId),
    ),
  ),
];

function candidateRouteIdsForSelection(selection: string): readonly string[] {
  if (selection in modelRegistry.models) {
    return getRoutePricingForModel(selection).map((route) => route.routeId);
  }
  return AUTO_POLICY_ROUTE_IDS;
}

/**
 * Live route health for whichever routes a selection could resolve to, so
 * `rankRoutes` can deprioritize a route in cooldown instead of treating an
 * absent `routeHealthSnapshots` entry as the only signal it has.
 */
type WorkspaceModelPolicyRead =
  { readable: true; policy: RouteAccessPolicy | null } | { readable: false };

/**
 * The model policy that binds this turn: the active workspace's, or in personal
 * scope the policy of the organization whose seat pays for it. A member whose
 * usage an organization funds cannot step outside its model and provider rules
 * by selecting personal scope (policy verification W5). A member on their own
 * paid plan has no seat source and stays ungoverned in personal scope.
 */
async function readWorkspaceModelPolicy(
  scoped: { db: Parameters<typeof readModelPolicy>[0]; organizationId: string | null },
  requestId: string,
  fundingOrganizationId: string | null,
  userId: string,
): Promise<WorkspaceModelPolicyRead> {
  const organizationId = scoped.organizationId ?? fundingOrganizationId;
  if (!organizationId) return { readable: true, policy: null };
  try {
    return {
      readable: true,
      policy: await readRouteAccessPolicy(scoped.db, organizationId, userId),
    };
  } catch (error) {
    logger.error(
      { error, requestId, organizationId },
      '[model-policy] policy read failed; request refused',
    );
    return { readable: false };
  }
}

export interface RouteHealthResolution {
  runtimeState: RoutingRuntimeState;
  /**
   * Candidate routes whose provider credential is out of funds, read from the
   * credential scope rather than the route scope because every route on a
   * provider answers to the same key.
   */
  unfundedRouteIds: ReadonlySet<string>;
  /** Routes the provider has already refused under our own data policy. */
  policyExcludedRouteIds: ReadonlySet<string>;
}

export async function resolveRouteHealthRuntimeState(
  selection: string,
  nowMs: number,
): Promise<RouteHealthResolution> {
  const routeIds = candidateRouteIdsForSelection(selection);
  const [routeHealthSnapshots, credentialSnapshots] = await Promise.all([
    getRouteHealthSnapshot(routeIds, nowMs),
    getCredentialCooldownSnapshot([...new Set(routeIds.map(providerOfRouteId))], nowMs),
  ]);
  return {
    runtimeState: { ...emptyRuntimeState(nowMs), routeHealthSnapshots },
    unfundedRouteIds: new Set(
      routeIds.filter((routeId) =>
        isCredentialUnfunded(credentialSnapshots[providerOfRouteId(routeId)]),
      ),
    ),
    // Read off the ROUTE snapshot, not the credential one: the refusal names an
    // endpoint, and the same credential serves other routes normally.
    policyExcludedRouteIds: new Set(
      routeIds.filter((routeId) => isRoutePolicyExcluded(routeHealthSnapshots[routeId])),
    ),
  };
}

const AUTO_ROUTE_UNAVAILABLE_MESSAGE = `Auto found no model for this on your plan. Pick one yourself. ${PAID_UPGRADE_ACCESS_NOTE}`;
const EXPLICIT_ROUTE_UNAVAILABLE_MESSAGE = "This model can't do this task here.";
const EXPLICIT_MODEL_PAUSED_MESSAGE =
  'This model is paused because of a problem on our side. Try again later, or choose Auto or another model.';
const AUTO_PAUSED_MESSAGE =
  "Auto can't answer right now because of a problem on our side. Try again later.";
const MODEL_NOT_ON_MANAGED_CLOUD_MESSAGE =
  "This model isn't on AGI Cloud. Use your own provider key or pick another model.";
const MODEL_NOT_AVAILABLE_IN_REGION_MESSAGE =
  "This model isn't available in your region. Choose Auto or another model.";

/**
 * Whether this turn may be prompt-cached, and under whose name.
 *
 * A first-party surface is cached unless it sends `use_prompt_cache: false`:
 * those clients resend the whole conversation on every call, and a client
 * that never learned the flag would otherwise pay full input price for every
 * repeated prefix. A developer API key still opts in, since a cache write is
 * billed above the plain input price. The privacy class decides last. A
 * zero-retention workspace promises the provider keeps nothing, so it leaves
 * no cache_control prefix however the caller set the flag; an adapter whose
 * provider documents its cache as eligible under zero retention decides that
 * itself through the plan. A Temporary Chat binds only our own history and
 * caches like any other chat. The scope travels with the
 * turn so every adapter derives one key for it rather than one each.
 */
/** Whose cache lifetimes the turn's model is written with, where we choose between two. */
function promptCacheLifetimeDialect(model: string): PromptCacheLifetimeDialect | undefined {
  const provider = getModelMetadataById(model)?.provider;
  return provider === 'anthropic' || provider === 'openai' ? provider : undefined;
}

export function resolveTurnPromptCache(input: {
  requested: boolean | undefined;
  surface: CloudChatSurface;
  temporaryChat: boolean;
  zeroDataRetentionOnly: boolean;
  organizationId: string | null;
  userId: string;
}): { usePromptCache: boolean; promptCacheScope: PromptCacheScope } {
  const privacyClass = resolvePromptCachePrivacyClass({
    temporaryChat: input.temporaryChat,
    zeroDataRetentionOnly: input.zeroDataRetentionOnly,
  });
  const requested = input.requested ?? input.surface !== 'api';
  return {
    usePromptCache: requested && privacyClass !== 'zero_retention',
    promptCacheScope: {
      organizationId: input.organizationId,
      userId: input.userId,
      privacyClass,
    },
  };
}

/**
 * Whether a second copy of this turn's messages may be sent to a shadow route.
 *
 * The mirror is a duplicate of the user's prompt sent to a model the user did
 * not ask for, purely to measure a candidate. A Temporary Chat promises nothing
 * outlives the turn and a zero-retention workspace promises the provider keeps
 * nothing; a mirror breaks both, so the same privacy class that refuses a
 * cached prefix refuses a mirror.
 */
export function turnMayBeShadowMirrored(input: {
  temporaryChat: boolean;
  zeroDataRetentionOnly: boolean;
}): boolean {
  return resolvePromptCachePrivacyClass(input) === 'standard';
}

/**
 * Checked against the model this turn resolved to, so an image attached before
 * a switch to a text-only model is refused rather than dropped.
 */
export function turnCarriesImagesTheModelCannotRead(
  messages: ChatCompletionRequest['messages'],
  caps: Partial<ModelCapabilities> | undefined,
): boolean {
  if (!caps || caps.vision) return false;
  return messages.some((message) =>
    Array.isArray(message.content)
      ? message.content.some((part) => part.type === 'image_url' && Boolean(part.image_url))
      : false,
  );
}

/**
 * Whether Auto moved this conversation to another model. Only the model is
 * compared: a new route for the same model is not a model change to the reader.
 */
export function autoModelMove(
  requestedModel: string,
  routeAffinity: Pick<ServedRouteAffinity, 'modelKey'> | null | undefined,
  routeDecision: Pick<SelectedAutoRoute, 'modelKey' | 'reason'>,
): { movedFromModel: string | null; movedReason: string | null } {
  const priorModelKey = routeAffinity?.modelKey;
  if (!isAutoModeModelId(requestedModel) || !priorModelKey) {
    return { movedFromModel: null, movedReason: null };
  }
  if (priorModelKey === routeDecision.modelKey) return { movedFromModel: null, movedReason: null };
  return { movedFromModel: priorModelKey, movedReason: routeDecision.reason ?? null };
}

function modelNotAvailableInRegionResponse(): NextResponse {
  return NextResponse.json(
    {
      error: {
        message: MODEL_NOT_AVAILABLE_IN_REGION_MESSAGE,
        type: 'invalid_request_error',
        code: 'model_not_available_in_region',
      },
    },
    { status: 403 },
  );
}

/**
 * A model the caller named that only a higher plan includes. The plan is named
 * only when the shared availability resolver, asked the same routing request at
 * the model's plan floor, would serve it there, which is the same answer the
 * picker shows. A model no plan serves is said to be that instead, and one that
 * runs only outside the region says so: naming a plan there sent an Ultra
 * account to upgrade to Premium.
 */
function modelNotOnPlanResponse(model: string, routingRequest: AutoRoutingRequest): NextResponse {
  const { selection, ...managedRequest } = routingRequest;
  const managed = resolveManagedAvailability({
    modelKey: selection && !isAutoModeModelId(selection) ? selection : model,
    managedRequest,
  });
  if (managed.reason === 'region') return modelNotAvailableInRegionResponse();
  const floor = managed.reason === 'plan' ? managed.minimumPlan : null;
  if (floor === null) {
    return NextResponse.json(
      {
        error: {
          message: MODEL_NOT_ON_MANAGED_CLOUD_MESSAGE,
          type: 'invalid_request_error',
          code: 'model_route_unavailable',
        },
      },
      { status: 422 },
    );
  }
  const requiredTierKey = floor;
  const requiredPlan = BILLING_PLAN_PRICING[requiredTierKey].label;
  return NextResponse.json(
    {
      error: {
        message: `${model} is on the ${requiredPlan} plan. Choose a model your plan includes. ${PAID_UPGRADE_ACCESS_NOTE}`,
        type: 'invalid_request_error',
        code: 'model_not_available',
        requiredTier: requiredTierKey,
      },
    },
    { status: 403 },
  );
}

function creditsSpentResponse(): NextResponse {
  const error = usageCreditsSpentError('before_start');
  return NextResponse.json(
    createManagedUsageErrorBody(error, 'insufficient_quota', {
      action: 'top_up',
      href: TOP_UP_HREF,
    }),
    { status: error.status },
  );
}

function checkModelTierAccess(model: string, subscriptionTier: string): boolean {
  const allowed = canAccessModel(model, subscriptionTier);
  if (!allowed && !isFreeBillingPlanTier(subscriptionTier.toLowerCase())) {
    logger.warn(
      { model: model.toLowerCase(), tier: subscriptionTier.toLowerCase() },
      'Model access denied - not in economy or tier requirements map',
    );
  }
  return allowed;
}

/**
 * Names both provider identities of a model for the policy evaluator.
 *
 * The VENDOR is who built the model; the TRANSPORT is who carries the request,
 * which for a gateway route (OpenRouter, the Vercel gateway) is not the vendor.
 * A policy written about vendors cannot be answered with the transport alone,
 * and a block on a gateway cannot be answered with the vendor alone. The two
 * strings name different things, so normalization cannot reconcile them.
 *
 * So the ask carries both, sourced from the two places that actually know:
 * the VENDOR from the canonical catalog (`getModelMetadataById(...).provider`,
 * the same field a policy row is written against), the TRANSPORT from the
 * dispatch layer. The evaluator's documented rule decides what each one may
 * do: a block matches either, an allowlist is about the vendor.
 *
 * A model the catalog cannot resolve is asked about with a null vendor rather
 * than skipped: a model rule still decides, and an allowlisted-provider policy
 * denies the unknown id instead of waving it through.
 */
function resolveProviderIdentities(
  model: string,
  routeId?: string,
): {
  vendor: string | null;
  transport: string | null;
} {
  const transportRouteId = routeId ?? listManagedRoutesForModel(model)[0]?.routeId;
  const transport = transportRouteId ? (dispatchProviderForRoute(transportRouteId) ?? null) : null;
  const vendor = getModelMetadataById(model)?.provider ?? null;
  return { vendor: vendor ?? transport, transport };
}

function modelAccessAskFor(model: string): ModelAccessAsk {
  const { vendor, transport } = resolveProviderIdentities(model);
  return { provider: vendor, modelId: model, transportProvider: transport };
}

/**
 * Asks the workspace model policy about a model this request might rotate onto.
 *
 * Same pure evaluator the primary gate uses, against a policy snapshot read
 * once per request, never a second policy read and never a second copy of the
 * precedence rules.
 */
function evaluateCandidateModelAccess(
  policy: ModelAccessPolicy | null,
  model: string,
): ModelAccessDecision {
  return evaluateModelAccess(policy, modelAccessAskFor(model));
}

/**
 * Whether the workspace policy is what left a named model with no route, and
 * the decision that says so. Judged on the route the turn would otherwise have
 * taken, so a block on the transport that carries the model is named as such
 * rather than reported as a model with no route.
 */
function workspacePolicyRefusalFor(
  request: AutoRoutingRequest,
  policy: ModelAccessPolicy | null,
  model: string,
): ModelAccessDecision | null {
  if (!policy) return null;
  const ungoverned = resolveAutoRoute({ ...request, organizationPolicy: null });
  if (ungoverned.status !== 'selected') return evaluateCandidateModelAccess(policy, model);
  return evaluateRouteAccess(policy, {
    provider: getModelMetadataById(ungoverned.modelKey)?.provider ?? null,
    transportProvider: ungoverned.provider,
    modelId: ungoverned.modelKey,
    route: routeDimensionsOf(ungoverned.routeId),
  });
}

/**
 * Whether only an operator's switch stands between this turn and an answer: the
 * same request, judged without the switches, has a route. The model and the
 * plan are fine then, so the refusal must not blame either.
 */
function stoppedByOperatorSwitch(routingRequest: AutoRoutingRequest): boolean {
  if (!routingRequest.switchedOff) return false;
  const { switchedOff: _switchedOff, ...withoutSwitches } = routingRequest;
  return resolveAutoRoute(withoutSwitches).status === 'selected';
}

function modelRoutePausedResponse(requestedModel: string): NextResponse {
  return NextResponse.json(
    {
      error: {
        message: isAutoModeModelId(requestedModel)
          ? AUTO_PAUSED_MESSAGE
          : EXPLICIT_MODEL_PAUSED_MESSAGE,
        type: 'invalid_request_error',
        code: 'model_route_unavailable',
      },
    },
    { status: 422 },
  );
}

function modelRouteUnavailableResponse(
  providerPinned: boolean,
  requestedModel: string,
  autoReason: string | null,
): NextResponse {
  return NextResponse.json(
    {
      error: {
        message: providerPinned
          ? "Your API provider isn't available for this model. Choose another provider or remove the provider choice."
          : isAutoModeModelId(requestedModel)
            ? (autoReason ?? AUTO_ROUTE_UNAVAILABLE_MESSAGE)
            : EXPLICIT_ROUTE_UNAVAILABLE_MESSAGE,
        type: 'invalid_request_error',
        code: 'model_route_unavailable',
      },
    },
    { status: 422 },
  );
}

/** An app or tab built before a model was retired still names it, so the answer says what happened. */
function retiredModelResponse(text: string): NextResponse {
  return NextResponse.json(
    {
      error: {
        message: `${text} Choose another model to continue.`,
        type: 'invalid_request_error',
        code: 'model_route_unavailable',
      },
    },
    { status: 422 },
  );
}

function modelPolicyDenialResponse(decision: ModelAccessDecision): NextResponse {
  return NextResponse.json(
    {
      error: {
        message: decision.reason,
        type: 'invalid_request_error',
        code: decision.code,
      },
    },
    modelPolicyRefusalInit(decision),
  );
}

const ECONOMY_AUTO_ALIAS = Object.entries(modelRegistry.policies.auto.aliases).find(
  ([, alias]) => alias.profile === 'economy',
)?.[0];

/**
 * The Auto credit downgrade: the cheapest route the economy profile ADMITS for
 * this turn, re-resolved from the turn's own routing request, so the cheaper
 * turn clears every rule the turn was admitted under (workspace policy on
 * developer and transport, ZDR, legal exclusion, region, qualification, cost
 * guard, training, kill switches) instead of a list price on a default route.
 * Only a different model that costs this request less than `currentCostMicrousd`
 * qualifies; its plan is the economy decision's remaining routes.
 */
function cheaperEconomyRoute(
  request: AutoRoutingRequest,
  currentModel: string,
  currentCostMicrousd: number,
  costMicrousdOf: (route: SelectedAutoRoute) => number,
): SelectedAutoRoute | null {
  if (!ECONOMY_AUTO_ALIAS) return null;
  const decision = resolveAutoRoute({
    ...request,
    selection: ECONOMY_AUTO_ALIAS,
    currentModelKey: null,
    previousTaskType: null,
    preferredRouteId: null,
    requiredRouteId: null,
    preferSlots: undefined,
  });
  if (decision.status !== 'selected') return null;
  const candidates: SelectedAutoRoute[] = [
    decision,
    ...decision.fallbacks.map((fallback) => ({
      ...decision,
      modelKey: fallback.modelKey,
      provider: fallback.provider,
      providerModelId: fallback.providerModelId,
      routeId: fallback.routeId,
      harnessId: fallback.harnessId,
    })),
  ];
  const chosen = candidates.find(
    (candidate) =>
      candidate.modelKey !== currentModel && costMicrousdOf(candidate) < currentCostMicrousd,
  );
  if (!chosen) return null;
  return {
    ...chosen,
    fallbacks: decision.fallbacks.filter(
      (fallback) => fallback.routeId !== chosen.routeId && fallback.modelKey !== currentModel,
    ),
  };
}

/** The code the reservation ledger refuses a spent billing period with (`managed-usage-request-service.ts`). */

function quotaRecoveryFor(
  code: string,
  subscription: SubscriptionInfo | undefined,
): ManagedQuotaRecovery | null {
  return resolveManagedQuotaRecovery({
    code,
    planTier: subscription?.plan_tier,
    billedByStripe: Boolean(subscription?.stripe_subscription_id),
  });
}

async function planLimitContext(input: {
  planTier: string;
  model: string;
  resetsAt: string | null;
}): Promise<ManagedUsageLimitContext> {
  try {
    return {
      resetsAt: input.resetsAt,
      alternativeModel: await resolvePlanLimitAlternativeModel({
        planTier: input.planTier,
        refusedModelId: input.model,
        kind: 'free_pool',
      }),
    };
  } catch (error) {
    logger.warn(
      { error, model: input.model },
      'Plan limit alternative could not be read; the refusal is sent without it',
    );
    return { resetsAt: input.resetsAt, alternativeModel: null };
  }
}

export { BILLING_PERIOD_NOT_RENEWED_CODE };

/** True when the plan's paid period has ended and no credit account covers now. */
export function billingPeriodLapsed(
  subscription: { current_period_end?: string | Date | null } | undefined,
  balance: { account_id?: string | null } | null | undefined,
  now: Date = new Date(),
): boolean {
  if (balance?.account_id) return false;
  const end = subscription?.current_period_end;
  if (!end) return false;
  const endMs = new Date(end).getTime();
  return Number.isFinite(endMs) && endMs <= now.getTime();
}

export function handleBillingPeriodLapsed(subscription?: SubscriptionInfo): NextResponse {
  // A seat's bill is the organization's: the words name whoever manages it, and the
  // Billing recovery (which names them too) keeps the composer open for the resend.
  const subject = planUsageRefusalSubject({ subscription, upgradesOpen: false });
  const ended = subscription?.current_period_end
    ? new Date(subscription.current_period_end).toLocaleDateString('en-US', {
        dateStyle: 'medium',
        timeZone: 'UTC',
      })
    : null;
  const error = new ManagedUsageRequestError(
    `Your plan's billing period ended${ended ? ` on ${ended}` : ''} and has not renewed yet, so there is no plan usage available. If you just renewed, try again in a few minutes. ${subject.seatHolder ? 'Ask whoever manages your plan.' : 'Check Billing.'}`,
    402,
    BILLING_PERIOD_NOT_RENEWED_CODE,
  );
  return NextResponse.json(
    createManagedUsageErrorBody(
      error,
      'insufficient_quota',
      planUsageRecovery(error.code, subject),
    ),
    { status: error.status },
  );
}

export function handleCreditError(
  _deductResult: {
    code?: string;
    daily_remaining?: number;
    daily_limit?: number;
    daily_used?: number;
  },
  subscription?: SubscriptionInfo,
  limitContext: ManagedUsageLimitContext | null = null,
  options: { upgradesOpen: boolean; resetShown: boolean } = {
    upgradesOpen: false,
    resetShown: false,
  },
): NextResponse {
  const refusal = periodUsageExhaustedRefusal(
    'monthly_limit_exceeded',
    planUsageRefusalSubject({ subscription, upgradesOpen: options.upgradesOpen }),
    { resetShown: options.resetShown && Boolean(limitContext?.resetsAt) },
  );
  const error = new ManagedUsageRequestError(refusal.message, 402, 'monthly_limit_exceeded');
  error.limitContext = limitContext;
  return NextResponse.json(
    createManagedUsageErrorBody(error, 'insufficient_quota', refusal.recovery),
    { status: error.status },
  );
}

/** A named model, as opposed to Auto or a router alias that is allowed to choose for the person. */
function userPickedModel(requestedModel: string): boolean {
  return (
    !isAutoModeModelId(requestedModel) && getModelRegistryFacts(requestedModel)?.isRouter !== true
  );
}

function modelLabel(modelId: string): string {
  return getModelMetadataById(modelId)?.name ?? modelId;
}

export function unaffordablePickResponse(
  subscription: SubscriptionInfo | undefined,
  input: {
    model: string;
    alternativeModel: string;
    resetsAt: string | null;
    upgradesOpen: boolean;
  },
): NextResponse {
  const refusal = modelExceedsRemainingUsageRefusal({
    planTier: subscription?.plan_tier,
    billedByStripe: Boolean(subscription?.stripe_subscription_id),
    seatHolder: Boolean(subscription?.seat_source),
    upgradesOpen: input.upgradesOpen,
    modelLabel: modelLabel(input.model),
    alternativeLabel: modelLabel(input.alternativeModel),
  });
  const error = new ManagedUsageRequestError(
    refusal.message,
    402,
    MODEL_EXCEEDS_REMAINING_USAGE_CODE,
  );
  error.limitContext = { resetsAt: input.resetsAt, alternativeModel: input.alternativeModel };
  return NextResponse.json(
    createManagedUsageErrorBody(error, 'insufficient_quota', refusal.recovery),
    {
      status: error.status,
    },
  );
}

/**
 * The surfaces whose chat shows the refusal's reset time beside it (the web
 * composer, which the public Desktop also shows). Elsewhere the sentence keeps
 * the wait, since nothing else says when it ends.
 */

/** Where a refusal reads the upgrade gate checkout applies. */
interface UpgradeGate {
  db: UserScopedDb['db'];
  userId: string;
}

/** The refusal subject for this account; with no gate, the refusal offers no upgrade. */
async function refusalSubject(
  code: string,
  subscription: SubscriptionInfo | undefined,
  gate: UpgradeGate | null,
): Promise<PlanUsageRefusalSubject> {
  return gate
    ? accountRefusalSubject(code, { ...gate, subscription })
    : planUsageRefusalSubject({ subscription, upgradesOpen: false });
}

/** Whether paid upgrades are open to this account, read through the gate checkout applies. */
async function upgradesOpenFor(gate: UpgradeGate): Promise<boolean> {
  return upgradeOfferOpenFor(gate.db, gate.userId);
}

/**
 * A refusal from the usage ledger, worded and recovered for this account by
 * `managedUsageRefusalFor`: a seat member or contract customer is never offered
 * a purchase, and an upgrade is offered only where upgrades are open. On a
 * surface that shows the reset time beside the refusal, the sentence leaves the
 * wait out so the notice fits one line.
 */
export async function managedUsageErrorResponse(
  error: ManagedUsageRequestError,
  subscription: SubscriptionInfo | undefined,
  gate: UpgradeGate | null,
  surface: string | null = null,
): Promise<NextResponse> {
  const refusal = managedUsageRefusalFor(
    error,
    await refusalSubject(error.code, subscription, gate),
    {
      resetShown: refusalResetShown(surface, error),
      // Store rules: the phone is never offered a purchase, credits included.
      purchaseOffered: surface !== 'mobile',
    },
  );
  return turnRefusalResponse(usageRefusalReply(refusal.error, refusal.recovery), {
    'X-AGI-Chat-Contract-Version': MANAGED_CHAT_CONTRACT_VERSION,
  });
}

async function freeTrialBudgetReachedResponse(
  subscription: SubscriptionInfo,
  input: {
    model: string;
    resetsAt: string | null;
    refusal?: ManagedUsageRequestError;
    reason: FreeUsageRefusalReason | typeof FREE_ACCOUNT_CAP_REFUSAL_REASON;
  },
): Promise<ProcessFailure> {
  const error =
    input.refusal ??
    new ManagedUsageRequestError(
      FREE_USAGE_LIMIT_REACHED_MESSAGE,
      429,
      'free_trial_token_budget_reached',
    );
  error.limitContext = await planLimitContext({
    planTier: subscription.plan_tier,
    model: input.model,
    resetsAt: input.resetsAt,
  });
  const recovery = quotaRecoveryFor(error.code, subscription);
  return {
    ok: false,
    response: turnRefusalResponse(freeBudgetReply(error, recovery, input.reason)),
  };
}

const MAX_BODY_BYTES = 2_000_000;

function contextPolicyRestartResponse(): ProcessFailure {
  return {
    ok: false,
    response: NextResponse.json(
      { error: { message: CONTEXT_POLICY_RESTART_MESSAGE, code: CONTEXT_POLICY_RESTART_CODE } },
      { status: 409 },
    ),
  };
}

export interface ProcessRequestOptions {
  contextPolicySnapshot?: ContextPolicySnapshot;
  workspaceControls?: ResolvedWorkspaceControls | null;
  scopedDbPromise?: Promise<UserScopedDb>;
  turnToolProhibition?: TurnToolProhibition | null;
  resumedCheckpoint?: { guidance?: string };
  /**
   * Whether a person is in the chat. Every caller today is attended; an
   * unattended caller says so, and an agent with no level of its own then asks
   * before changes whatever the account allows.
   */
  attendance?: ToolApprovalAttendance;
}

/**
 * A resumed turn replays a server-saved transcript whose system messages are
 * the server's own prompts, including the safety limits that name what is
 * prohibited; classifying them as caller text refuses every resume. The
 * caller's system messages in that transcript passed this floor when the
 * paused turn started. Guidance is the one new caller text a resume carries.
 */
function platformModerationSegments(
  messages: ChatCompletionRequest['messages'],
  resumedCheckpoint: ProcessRequestOptions['resumedCheckpoint'],
): string[] {
  const segments = messages
    .filter((message) => resumedCheckpoint === undefined || message.role !== 'system')
    .map((message) => extractTextContent(message.content))
    .filter((text) => text.length > 0);
  const guidance = resumedCheckpoint?.guidance?.trim();
  return guidance ? [...segments, guidance] : segments;
}

export function workspaceFeaturesForChatRequest(
  chatRequest: Pick<ChatCompletionRequest, 'work_mode' | 'research' | 'tools' | 'skill_name'>,
  chatSurface: string,
): WorkspaceFeature[] {
  const features: WorkspaceFeature[] = [];
  if (chatRequest.work_mode === 'agiwork') features.push('work');
  if (chatRequest.research === true) features.push('research');
  if (chatRequest.skill_name) features.push('skills');
  if (chatSurface === 'chrome' && (chatRequest.tools?.length ?? 0) > 0) features.push('browser');
  return features;
}

/**
 * Puts the workspace's default model in place of Auto when the turn can run on it. A stored id
 * outlives the model and the policy: a retired one answers on its successor, and one that is not
 * live or that the policy refuses leaves the turn on Auto, or every member's Auto turn is refused.
 * So does one from a provider each person must turn on by name: an admin's choice is not theirs.
 */
export async function applyWorkspaceDefaultModel(
  chatRequest: Pick<ChatCompletionRequest, 'model'>,
  controls: ResolvedWorkspaceControls | null,
  readPolicy: () => Promise<WorkspaceModelPolicyRead>,
): Promise<void> {
  const defaultModelId = controls?.defaultModelId;
  if (!defaultModelId || isAutoModeModelId(defaultModelId)) return;
  if (!isAutoModeModelId(chatRequest.model)) return;
  const read = await readPolicy();
  if (!read.readable) return;
  const model = [defaultModelId, resolveRetiredModelSuccessor(defaultModelId)].find((id) => {
    const metadata = getModelMetadataById(id);
    if (!metadata || !isCurrentModel(metadata) || !isModelLive(metadata)) return false;
    if (AUTOMATIC_ROUTING_EXCLUDED_PROVIDERS.has(metadata.provider)) return false;
    return (
      !read.policy ||
      listManagedRoutesForModel(metadata.id).some(
        ({ routeId, provider }) =>
          evaluateRouteAccess(read.policy, {
            provider: metadata.provider,
            transportProvider: provider,
            modelId: metadata.id,
            route: routeDimensionsOf(routeId),
          }).allowed,
      )
    );
  });
  if (model) chatRequest.model = model;
}

function unsupportedParameterResponse(param: string, message: string): ProcessFailure {
  return {
    ok: false,
    response: NextResponse.json(
      {
        error: {
          message,
          type: 'invalid_request_error',
          code: 'unsupported_parameter',
          param,
        },
      },
      { status: 400 },
    ),
  };
}

function noTrainingModelUnavailable(
  googleUserData: GoogleUserDataTurnReason = null,
): ProcessFailure {
  return {
    ok: false,
    response: NextResponse.json(
      {
        error: {
          message: googleUserData
            ? GOOGLE_USER_DATA_NO_MODEL_MESSAGE
            : 'No model on your plan keeps your chats out of training right now.',
          type: 'invalid_request_error',
          code: 'no_training_model_available',
        },
      },
      { status: 403 },
    ),
  };
}

async function modelMayTrainMessage(
  healthSpace: Promise<string | null>,
  googleUserData: Promise<GoogleUserDataTurnReason>,
): Promise<string> {
  if ((await healthSpace) !== null) {
    return "This model's provider may train on what you send, and Health only uses models that keep your chats out of training. Choose another model.";
  }
  const google = await googleUserData;
  if (google === 'conversation') return GOOGLE_USER_DATA_MODEL_MAY_TRAIN_MESSAGE;
  if (google === 'connectors') return GOOGLE_USER_DATA_CONNECTED_MODEL_MAY_TRAIN_MESSAGE;
  return MODEL_MAY_TRAIN_MESSAGE;
}

async function modelMayTrainRefusal(
  healthSpace: Promise<string | null>,
  googleUserData: Promise<GoogleUserDataTurnReason>,
): Promise<ProcessFailure> {
  return {
    ok: false,
    response: NextResponse.json(
      {
        error: {
          message: await modelMayTrainMessage(healthSpace, googleUserData),
          type: 'invalid_request_error',
          code: 'model_may_train',
        },
      },
      { status: 403 },
    ),
  };
}

// The free plan has no Auto. A client that still sends it is served the plan's
// own model rather than refused, and the resolver never sees a priced route.
/**
 * Whether a Free Auto turn has to leave the free model, because this region's
 * developer rule refuses it. The turn then stays on Auto so the resolver can use
 * the one slot the policy grants Free for exactly this case, metered against
 * Free's own budget. While the region checks nothing this is always false.
 */
export function freeModelRefusedInRegion(
  chatRequest: Pick<ChatCompletionRequest, 'model'>,
  planTier: string | null | undefined,
  region: string | null = managedCloudDataRegion(),
): boolean {
  if (!isFreePlanTier(planTier) || !isAutoModeModelId(chatRequest.model)) return false;
  return !developerJurisdictionAllowed(
    getDefaultModelFor(planTier, 'chat'),
    allowedDeveloperJurisdictions(region ?? DEFAULT_DATA_REGION),
  );
}

/**
 * The promoted model at its cheapest reasoning setting. Thinking is switched
 * off where the model allows it and effort drops to the lowest level it
 * accepts, because the promotion's credit pays for every reasoning token.
 */
export function applyFreeModelPromotion(
  chatRequest: Pick<ChatCompletionRequest, 'model' | 'thinking' | 'thinking_mode' | 'effort'>,
  promotion: Pick<FreeModelPromotion, 'modelId'>,
): void {
  chatRequest.model = promotion.modelId;
  const reasoning = getModelReasoning(promotion.modelId);
  if (reasoning.canDisableThinking === false) {
    chatRequest.thinking = undefined;
    chatRequest.thinking_mode = undefined;
  } else {
    chatRequest.thinking = { type: 'disabled' };
    chatRequest.thinking_mode = false;
  }
  const [cheapest] = [...(reasoning.supportedEfforts ?? [])]
    .map((effort) => normalizeEffort(effort))
    .filter((effort): effort is Effort => effort !== undefined)
    .sort((left, right) => EFFORT_ORDER.indexOf(left) - EFFORT_ORDER.indexOf(right));
  chatRequest.effort = cheapest;
}

export const MESSAGE_TOO_LONG_CODE = 'message_too_long';

function messageTooLongResponse(limitedBy?: ChatContextBound): ProcessFailure {
  return {
    ok: false,
    response: NextResponse.json(
      {
        error: {
          // When the plan, not the model, is the bound, a larger model would not help.
          message:
            limitedBy === 'plan' || limitedBy === 'price-threshold'
              ? MESSAGE_TOO_LONG_FOR_PLAN_MESSAGE
              : 'This message is too long for this model. Shorten it, split it or pick a model with more context.',
          type: 'invalid_request_error',
          code: MESSAGE_TOO_LONG_CODE,
        },
      },
      { status: 400 },
    ),
  };
}

export const MESSAGE_TOO_LONG_FOR_PLAN_MESSAGE =
  'This message is too long. Shorten it or send it in parts.';
export const CONTEXT_WINDOW_FULL_MESSAGE = 'This chat is full. Start a new chat to keep going.';

/**
 * A full chat on a plan that refuses rather than compacts. Built before the
 * Free hold, the compaction call or any provider call, so a full chat costs
 * nothing. `error.message` is what a client that predates the card shows.
 */
export function contextWindowFullResponse(input: {
  planTier: string | null | undefined;
  isTemporary: boolean;
}): ProcessFailure {
  const details: ContextWindowFullDetails = {
    continue_with_summary: !input.isTemporary,
    show_upgrade_cta: chatContextUpgradeAvailable(input.planTier),
  };
  return {
    ok: false,
    response: NextResponse.json(
      {
        error: {
          message: CONTEXT_WINDOW_FULL_MESSAGE,
          type: 'invalid_request_error',
          code: CONTEXT_WINDOW_FULL_CODE,
          context_window: details,
        },
      },
      { status: 400 },
    ),
  };
}

function freeModelPromotionLimitResponse(): ProcessFailure {
  return { ok: false, response: turnRefusalResponse(freeModelPromotionLimitReply()) };
}

export function applyFreePlanDefaultModel(
  chatRequest: Pick<ChatCompletionRequest, 'model'>,
  planTier: string | null | undefined,
): void {
  if (!isFreePlanTier(planTier) || !isAutoModeModelId(chatRequest.model)) return;
  chatRequest.model = getDefaultModelFor(planTier, 'chat');
}

export function declaredDeviceHost(
  header: string | null,
  surface: CloudChatSurface,
): DesktopHostDeclaration | null {
  const kind = surface === 'desktop' ? 'desktop' : surface === 'mobile' ? 'phone' : null;
  const declaration = kind ? parseDesktopHostDeclaration(header) : null;
  if (!kind || !declaration) return null;
  const scoped = declarationForHost(declaration, kind);
  return scoped.capabilities.length > 0 ? scoped : null;
}

export function withoutWorkspaceDisabledDeviceCapabilities(
  deviceHost: DesktopHostDeclaration | null,
  controls: ResolvedWorkspaceControls | null,
): DesktopHostDeclaration | null {
  if (!deviceHost || !controls) return deviceHost;
  const withheld = new Set<DeviceStepCapability>([
    ...(controls.featureAccess.computer_use ? [] : ['computer.use' as const]),
    ...(controls.featureAccess.browser ? [] : ['browser.site' as const, 'browser.cdp' as const]),
    ...(controls.featureAccess.filesystem
      ? []
      : ['filesystem.read' as const, 'filesystem.write' as const, 'shell.execute' as const]),
  ]);
  if (withheld.size === 0) return deviceHost;
  const capabilities = deviceHost.capabilities.filter((capability) => !withheld.has(capability));
  return capabilities.length > 0 ? { ...deviceHost, capabilities } : null;
}

/**
 * A free model promotion holds spend from the moment it admits the turn. Any
 * exit before the Free reservation takes that hold over returns it here, so a
 * refused or failed turn never keeps promotion headroom it will not spend.
 */
export async function processRequest(
  request: NextRequest,
  auth: AuthGateSuccess,
  options: ProcessRequestOptions = {},
): Promise<ProcessResult> {
  const promotion: { turn: FreeModelPromotionTurn | null } = { turn: null };
  const held: HeldReservation = { reservation: null, secondTry: null };
  let settlesLater = false;
  try {
    const result = await processAdmittedRequest(request, auth, options, promotion, held);
    if (!result.ok) await promotion.turn?.hold.releaseUnlessHandedOver();
    else settlesLater = Boolean(result.managedUsage ?? result.freeTrial);
    return result;
  } catch (error) {
    await promotion.turn?.hold.releaseUnlessHandedOver();
    await releaseUnownedReservation(held.reservation, auth.userId);
    throw error;
  } finally {
    if (held.secondTry !== null && !settlesLater) {
      await endSecondTry({ userId: auth.userId, requestId: held.secondTry });
    }
  }
}

interface HeldReservation {
  reservation: ManagedUsageRequestReservation | null;
  /** The key of a second try that was given its place, which its settlement gives back. */
  secondTry: string | null;
}

/**
 * Every model the proprietary share does not bind: open-weight models, the
 * everyday models Auto uses, and models no plan names (media, voice).
 */
const SHARE_EXEMPT_MODEL_KEYS: ReadonlySet<string> = new Set(
  Object.keys(modelRegistry.models).filter((modelKey) => !isFlagshipModel(modelKey)),
);

/**
 * Owner rule of 2026-12-01: once the proprietary share is spent, Auto places
 * the turn only on a model the share does not bind, so an Auto turn never runs
 * on usage credits for a model nobody picked. A model named explicitly is not
 * narrowed here: past the share it runs on usage credits or is refused.
 */
export function withProprietaryShareSpent(
  shareSpent: boolean,
  request: AutoRoutingRequest,
): AutoRoutingRequest {
  return shareSpent && isAutoModeModelId(request.selection ?? 'auto')
    ? { ...request, admittedModelKeys: SHARE_EXEMPT_MODEL_KEYS }
    : request;
}

/**
 * A turn that throws before it hands its reservation to a stream or a
 * response has no other owner, so the hold is released here rather than
 * blocking the balance until its lease expires.
 */
async function releaseUnownedReservation(
  reservation: ManagedUsageRequestReservation | null,
  userId: string,
): Promise<void> {
  if (!reservation) return;
  await finalizeManagedUsageRequest({
    ...reservation,
    outcome: 'failed',
    attempt: { outcome: 'failed', errorClass: 'request_processing_failed' },
    actualCostCents: 0,
  }).catch((error: unknown) => {
    logger.error(
      { error, userId, idempotencyKey: reservation.idempotencyKey },
      'Managed chat reservation could not be released after the turn failed; the lease recovery sweep releases it',
    );
  });
}

async function processAdmittedRequest(
  request: NextRequest,
  auth: AuthGateSuccess,
  options: ProcessRequestOptions,
  promotion: { turn: FreeModelPromotionTurn | null },
  held: HeldReservation,
): Promise<ProcessResult> {
  const { userId, subscription } = auth;
  const workspaceControls = options.workspaceControls ?? null;

  let requestId: string;
  try {
    const idempotencyHeader = request.headers.get('idempotency-key');
    requestId =
      idempotencyHeader === null && resolveAuthenticatedSurface(request, auth) === 'api'
        ? `agi.chat.api.${randomUUID()}`
        : parseManagedUsageIdempotencyKey(idempotencyHeader);
    // A run named so is read as a council's, which another answer may run beside.
    if (isCouncilRequestId(requestId)) {
      throw new ManagedUsageRequestError(
        `Idempotency-Key must not begin with "${COUNCIL_REQUEST_PREFIX}".`,
        400,
        'invalid_idempotency_key',
      );
    }
  } catch (error) {
    if (error instanceof ManagedUsageRequestError) {
      return { ok: false, response: await managedUsageErrorResponse(error, subscription, null) };
    }
    throw error;
  }

  const contentLength = parseInt(request.headers.get('content-length') ?? '0', 10);
  if (contentLength > MAX_BODY_BYTES) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: `Request body too large (Content-Length: ${contentLength} bytes). Maximum is ${MAX_BODY_BYTES} bytes.`,
            type: 'invalid_request_error',
            code: 'payload_too_large',
          },
        },
        { status: 413 },
      ),
    };
  }

  let body: unknown;
  try {
    const rawBody = await timePhase(CHAT_TURN_PHASE.bodyParse, () => request.arrayBuffer());
    if (rawBody.byteLength > MAX_BODY_BYTES) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message: `Request body too large (${rawBody.byteLength} bytes). Maximum is ${MAX_BODY_BYTES} bytes.`,
              type: 'invalid_request_error',
              code: 'payload_too_large',
            },
          },
          { status: 413 },
        ),
      };
    }
    body = JSON.parse(new TextDecoder().decode(rawBody));
  } catch {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: 'Invalid JSON in request body',
            type: 'invalid_request_error',
          },
        },
        { status: 400 },
      ),
    };
  }

  // OpenAI clients send an assistant message that only carries tool_calls
  // with no content at all; the loop's own continuation shape is an empty
  // string, so it is normalised to that before the schema sees it.
  if (
    body &&
    typeof body === 'object' &&
    Array.isArray((body as { messages?: unknown }).messages)
  ) {
    for (const message of (body as { messages: unknown[] }).messages) {
      if (!message || typeof message !== 'object') continue;
      const record = message as Record<string, unknown>;
      if (
        record['role'] === 'assistant' &&
        Array.isArray(record['tool_calls']) &&
        (record['content'] === undefined || record['content'] === null)
      ) {
        record['content'] = '';
      }
    }
  }
  const validationResult = parseChatCompletionRequestBody(body);
  if (!validationResult.success) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: validationRefusalMessage(validationResult.error),
            type: 'invalid_request_error',
            param: validationResult.error.issues[0]?.path.join('.'),
          },
        },
        { status: 400 },
      ),
    };
  }

  const managedRequestHash = fingerprintManagedUsageRequest(validationResult.data);

  const { work_mode: requestedWorkMode, ...wireRequest } = validationResult.data;
  const requestedUserMessage = wireRequest.messages
    .filter((message) => message.role === 'user')
    .at(-1);
  const requestedUserText = requestedUserMessage
    ? extractTextContent(requestedUserMessage.content)
    : '';
  let workModeResolution = resolveTurnWorkMode({
    requested: requestedWorkMode,
    lastUserText: requestedUserText,
    planTier: subscription.plan_tier,
    workspaceAllowsWork: workspaceControls?.featureAccess.work !== false,
    research: wireRequest.research === true,
  });
  const chatRequest: ChatCompletionRequest = {
    ...wireRequest,
    ...(workModeResolution.resolved ? { work_mode: workModeResolution.resolved } : {}),
  };
  if (workModeResolution.autoPromoted) {
    const goal = autoWorkGoal(requestedUserText);
    if (goal) chatRequest.agi_work_goal = goal;
  }
  const demoteAutoWork = (): void => {
    if (!workModeResolution.autoPromoted) return;
    workModeResolution = demoteAutoPromotedWork(workModeResolution);
    chatRequest.work_mode = 'chat';
    delete chatRequest.agi_work_goal;
  };
  if (
    chatRequest.caller_tool_handoff_version !== undefined &&
    chatRequest.caller_tool_max_steps === undefined
  ) {
    chatRequest.caller_tool_max_steps = DEFAULT_CALLER_TOOL_MAX_STEPS;
  }
  const pickedModel = chatRequest.model;
  if (chatRequest.personalization === false) chatRequest.memory_enabled = false;
  const callerSurface = resolveAuthenticatedSurface(request, auth);
  // An API key answers whoever its app serves, so the owner's connected apps
  // stay closed to it until the request opens them.
  if (callerSurface === 'api') {
    chatRequest.connector_tools_enabled = chatRequest.connector_tools_enabled === true;
  }
  stripReservedCallerTools(chatRequest, callerSurface);
  const callerToolFields: CallerToolFields = {
    ...(chatRequest.tools !== undefined ? { tools: chatRequest.tools } : {}),
    ...(chatRequest.tool_choice !== undefined ? { tool_choice: chatRequest.tool_choice } : {}),
    ...(chatRequest.code_execution !== undefined
      ? { code_execution: chatRequest.code_execution }
      : {}),
  };
  const creditsMayPay = (ask: CreditTurnAsk): Promise<boolean> =>
    creditsPayForTurn({
      db: async () =>
        (
          await (options.scopedDbPromise ??
            getUserScopedDb(request, { apiKeyScope: 'inference:write' }))
        ).db,
      userId,
      planTier: subscription.plan_tier,
      surface: resolveAuthenticatedSurface(request, auth),
      ask,
    });
  // On Free, bought credits pay for a turn that asks for what Free lacks. The
  // features are asked here; a named model is asked once a free promotion has
  // had its chance to serve it.
  let creditFunded = await creditsMayPay({
    workMode: chatRequest.work_mode,
    research: chatRequest.research === true,
    imageAsked:
      chatRequest.x_interactive_cards?.supported.includes(IMAGE_CARD_KIND) === true &&
      classifyImageToolIntent(requestedUserText, { conversationHasImage: false }) !== null,
  });
  const workModeEntitlementError = creditFunded
    ? null
    : getWorkModeEntitlementError(chatRequest.work_mode, subscription.plan_tier);
  if (workModeEntitlementError) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            ...workModeEntitlementError,
            message: await withCreditsOffer(
              workModeEntitlementError.message,
              subscription.plan_tier,
              resolveAuthenticatedSurface(request, auth),
            ),
            type: 'invalid_request_error',
          },
        },
        { status: 403 },
      ),
    };
  }

  // round trips, scoped-db handshake, ownership lookup, safety preference,
  const scopedDbPromise =
    options.scopedDbPromise ?? getUserScopedDb(request, { apiKeyScope: 'inference:write' });
  scopedDbPromise.catch(() => {});

  const contextPolicyScope = await scopedDbPromise;
  // Before anything is held or asked: a second try an app makes by itself has to stay free.
  if (chatRequest.stream && callerSurface !== 'api' && asksForSecondTry(request)) {
    const admitted = await admitSecondTry({
      userId,
      requestId,
      allowanceMicrousd: await readUnchargedDayMicrousd(
        contextPolicyScope.db,
        userId,
        subscription.plan_tier,
      ),
      leaseSeconds: resolveManagedUsageLeaseSeconds(chatRequest),
    });
    if (!admitted) return { ok: false, response: secondTryNotMade(request, pickedModel) };
    held.secondTry = requestId;
  }
  if (auth.apiKeyId && request.headers.has('idempotency-key')) {
    try {
      requestId = await managedUsageAttemptKey(userId, requestId, managedRequestHash);
    } catch (error) {
      return {
        ok: false,
        response: await managedUsageErrorResponse(
          managedUsageFailure(error, { phase: 'usage_reservation', userId }),
          subscription,
          null,
        ),
      };
    }
  }
  const currentContextPolicySnapshot = await captureContextPolicySnapshot(
    contextPolicyScope.db,
    userId,
    contextPolicyScope.organizationId,
  );
  if (
    !currentContextPolicySnapshot ||
    (options.contextPolicySnapshot !== undefined &&
      !contextPolicySnapshotsMatch(options.contextPolicySnapshot, currentContextPolicySnapshot))
  ) {
    return contextPolicyRestartResponse();
  }

  const contextPolicySnapshot = options.contextPolicySnapshot ?? currentContextPolicySnapshot;

  let modelPolicyRead: Promise<WorkspaceModelPolicyRead> | null = null;
  const readTurnModelPolicy = () =>
    (modelPolicyRead ??= readWorkspaceModelPolicy(
      contextPolicyScope,
      requestId,
      subscription.seat_source?.organizationId ?? null,
      userId,
    ));
  await applyWorkspaceDefaultModel(chatRequest, workspaceControls, readTurnModelPolicy);
  const modelSelection: ModelSelection = {
    kind: 'picked',
    modelId: pickedModel,
    ...(chatRequest.routing_profile ? { routingProfile: chatRequest.routing_profile } : {}),
    ...(chatRequest.model !== pickedModel ? { workspaceDefaultModelId: chatRequest.model } : {}),
  };

  const conversationIdForHealthSpace = chatRequest.conversation_id;
  const healthSpacePromise: Promise<string | null> = conversationIdForHealthSpace
    ? scopedDbPromise.then((scoped) =>
        conversationHealthSpaceId(scoped.db, userId, conversationIdForHealthSpace),
      )
    : Promise.resolve(null);
  healthSpacePromise.catch(() => {});

  const explicitModelCallsTools =
    isAutoModeModelId(chatRequest.model) ||
    getModelMetadataById(chatRequest.model)?.capabilities?.tools !== false;
  const googleUserDataPromise: Promise<GoogleUserDataTurnReason> = scopedDbPromise
    .then((scoped) =>
      resolveGoogleUserDataTurn(scoped.db, userId, {
        conversationId: chatRequest.conversation_id,
        organizationId: scoped.organizationId,
        messages: chatRequest.messages,
        connectorToolsEnabled:
          chatRequest.connector_tools_enabled !== false &&
          explicitModelCallsTools &&
          planIncludesConnectors(subscription.plan_tier),
        disabledConnectorIds: chatRequest.disabled_connector_ids,
        researchConnectorIds: chatRequest.research_sources?.connectors,
        contextConnectorIds: chatRequest.mcp_context
          ? mcpContextConnectorIds(chatRequest.mcp_context)
          : undefined,
      }),
    )
    .catch((error: unknown): GoogleUserDataTurnReason => {
      logger.warn(
        { error, userId },
        'Google user data state unreadable; routing only to models that keep inputs out of training',
      );
      return 'conversation';
    });
  googleUserDataPromise.catch(() => {});

  const trainingOptOutPromise = Promise.all([
    scopedDbPromise
      .then((scoped) => readProviderTrainingOptOut(scoped.db, userId))
      .catch((error: unknown) => {
        logger.warn(
          { error, userId },
          'Provider training opt-out unreadable; routing only to models that keep inputs out of training',
        );
        return true;
      }),
    healthSpacePromise,
    googleUserDataPromise,
  ]).then(
    ([optedOut, healthSpaceProjectId, googleUserData]) =>
      optedOut || healthSpaceProjectId !== null || googleUserData !== null,
  );
  trainingOptOutPromise.catch(() => {});

  const routingProfileAlias =
    chatRequest.model === getDefaultAutoRoutingProfile().id
      ? autoAliasForRoutingProfile(chatRequest.routing_profile)
      : null;
  if (routingProfileAlias) chatRequest.model = routingProfileAlias;
  promotion.turn = await timePhase(CHAT_TURN_PHASE.routeSelection, async () =>
    creditFunded
      ? null
      : admitFreeModelPromotionTurn({
          userId,
          planTier: subscription.plan_tier,
          surface: resolveAuthenticatedSurface(request, auth),
          selection: chatRequest.model,
          messages: chatRequest.messages,
          trainingOptOut: () => trainingOptOutPromise,
        }),
  );
  const promotionTurn = promotion.turn;
  let selectedModel: string | undefined;
  if (promotionTurn) {
    applyFreeModelPromotion(chatRequest, promotionTurn.promotion);
  } else if (
    freeModelPromotionCoversPlan(subscription.plan_tier) &&
    namesFreeModelPromotionModel(chatRequest.model) &&
    !isFreeTrialRequest({ requestedModel: chatRequest.model, planTier: subscription.plan_tier })
  ) {
    selectedModel = chatRequest.model;
    chatRequest.model = FREE_TRIAL_MODEL;
  }
  if (!promotionTurn && !creditFunded) {
    creditFunded = await creditsMayPay({ model: chatRequest.model });
  }
  // The plan whose tools and counts this turn runs under. Everything that is
  // the account's own (context, chats at once, storage) stays the plan's.
  const turnPlan = creditFunded ? CREDIT_TURN_PLAN : subscription.plan_tier;
  const modelPlan = creditFunded ? CREDIT_MODEL_TIER : subscription.plan_tier;
  const freeAutoSelection =
    isFreePlanTier(subscription.plan_tier) && isAutoModeModelId(chatRequest.model);
  const freeRegionFallback = freeModelRefusedInRegion(chatRequest, subscription.plan_tier);
  if (!freeRegionFallback) applyFreePlanDefaultModel(chatRequest, subscription.plan_tier);
  if (
    freeAutoSelection &&
    !freeRegionFallback &&
    !modelKeepsInputsOutOfTraining(chatRequest.model) &&
    (await trainingOptOutPromise)
  ) {
    const noTrainingModel = noTrainingChatModelFor(subscription.plan_tier);
    if (!noTrainingModel) return noTrainingModelUnavailable(await googleUserDataPromise);
    chatRequest.model = noTrainingModel;
  }
  const requestedModel = chatRequest.model;
  const adaptiveResponseBudgetEnabled =
    managedChatIdempotencyPurpose(requestId) !== 'continue' &&
    (promotionTurn !== null ||
      isAutoModeModelId(requestedModel) ||
      getModelRegistryFacts(requestedModel)?.isRouter === true);
  const freeTrialEnabled =
    !creditFunded &&
    (freeRegionFallback ||
      promotionTurn !== null ||
      isFreeTrialRequest({
        requestedModel,
        planTier: subscription.plan_tier,
      }));

  let creditBalancePromise: ReturnType<typeof CreditService.getBalance> | null =
    freeTrialEnabled || (isFreePlanTier(subscription.plan_tier) && !creditFunded)
      ? null
      : scopedDbPromise.then(async (scoped) => {
          // A turn credits pay for needs an open period to be charged to, and a
          // person with no plan has one only from a purchase in the last month.
          if (creditFunded) await openPrepaidCreditPeriod(scoped.db, userId);
          return CreditService.getBalance(scoped.db, userId);
        });
  creditBalancePromise?.catch(() => {});

  const chatSurface = resolveAuthenticatedSurface(request, auth);
  if (workModeResolution.autoPromoted) {
    const { organizationId: autoWorkWorkspaceId } = await scopedDbPromise;
    const autoWorkGate = await readKillSwitchGate(
      buildFlagSubject(request, {
        userId,
        workspaceId: autoWorkWorkspaceId,
        role: null,
        plan: subscription.plan_tier,
        surface: chatSurface,
      }),
    ).catch(() => null);
    if (
      !autoWorkGate ||
      autoWorkGate.tenantLockedDown ||
      !autoWorkGate.capabilityAllowed(WORK_CAPABILITY)
    ) {
      demoteAutoWork();
    }
  }
  if (chatRequest.speed === 'fast') {
    const { organizationId: fastWorkspaceId } = await scopedDbPromise;
    const fastSubject = buildFlagSubject(request, {
      userId,
      workspaceId: fastWorkspaceId,
      role: null,
      plan: subscription.plan_tier,
      surface: chatSurface,
    });
    await assertCapabilityAvailable(fastSubject, FAST_MODE_CAPABILITY, 'Fast mode', undefined, {
      failClosed: true,
    });
  }
  // A declaration is a claim about the caller's own device, never an
  // authorization: it decides which device tools are offered, and the device
  // refuses or prompts for every step it produces. Only the desktop and mobile
  // surfaces are believed, each for its own steps, so a browser tab cannot
  // obtain the tools by sending the header and a phone cannot claim a desktop's.
  let deviceHost = withoutWorkspaceDisabledDeviceCapabilities(
    declaredDeviceHost(request.headers.get(DEVICE_HOST_HEADER), chatSurface),
    workspaceControls,
  );
  // The cloud computer is the server's own claim, read from the database: the
  // conversation must be this person's thread with an active `computer` agent,
  // and the flag and plan must admit the account (a BYOK, Local or Free plan
  // never does). A device declaration from the same client is dropped on that
  // turn, so its steps go to one host only.
  const cloudHost = await resolveCloudHostForTurn({
    db: (await scopedDbPromise).db,
    userId,
    conversationId: chatRequest.conversation_id,
    planTier: subscription.plan_tier,
  });
  if (cloudHost) deviceHost = null;
  const deviceStepOrigin: DeviceStepOrigin | Promise<DeviceStepOrigin> =
    !deviceHost || chatRequest.asked_remotely === true
      ? 'remote'
      : requestComesFromDevice((await scopedDbPromise).db, request, {
          userId,
          surface: deviceSurfaceOf(chatSurface),
          installId: deviceHost.deviceId,
        }).then(
          (confirmed) => (confirmed ? 'this_device' : 'unconfirmed'),
          (error: unknown) => {
            logger.warn({ error, requestId }, '[request-processor] declared device not confirmed');
            return 'unconfirmed';
          },
        );
  const disabledFeature = workspaceControls
    ? workspaceFeaturesForChatRequest(chatRequest, chatSurface).find(
        (feature) => !workspaceControls.featureAccess[feature],
      )
    : undefined;
  if (disabledFeature) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: `Your workspace administrator has turned off ${WORKSPACE_FEATURE_LABELS[disabledFeature]} for your account.`,
            type: 'organization_policy',
            code: 'feature_disabled',
            feature: disabledFeature,
          },
        },
        { status: 403 },
      ),
    };
  }
  const skillInstallOverridesPromise: Promise<SkillInstallOverrides> = scopedDbPromise
    .then((scoped) => getSkillInstallOverrides(scoped.db, userId))
    .catch((error: unknown) => {
      logger.warn({ error, userId }, 'Skill install overrides read failed; withholding skills');
      return null;
    });
  skillInstallOverridesPromise.catch(() => {});
  const pluginsAllowed = !workspaceControls || workspaceControls.featureAccess.plugins;
  const loadEnabledPluginIds = memoizeAsync(async () =>
    pluginsAllowed ? listEnabledPluginIds((await scopedDbPromise).db, userId) : new Set<string>(),
  );

  // safety legs so both keep seeing the caller's own words.
  const latestUserPrompt = extractTextContent(
    [...chatRequest.messages].reverse().find((message) => message.role === 'user')?.content ?? '',
  );

  // Every message the request will dispatch, not a role subset, so prohibited
  // text placed in an assistant or tool message is examined too; a resume
  // leaves out only the server's saved system messages.
  const clientAuthoredPromptSegments = platformModerationSegments(
    chatRequest.messages,
    options.resumedCheckpoint,
  );

  const ownershipLeg: Promise<
    | {
        ok: true;
        isTemporary: boolean;
        selectedRouteId: string | null;
        projectId: string | null;
        projectContext: LoadedProjectContext | null;
        projectBlocks: readonly ProjectContextBlock[];
        projectSources?: ProjectFileCitation[];
        projectHasKnowledgeFiles: boolean;
        studyInstruction: string | null;
        conversationInstruction: string | null;
        agentTurn: AgentTurnConfig | null;
        assistantContinuationSeed?: string;
        assistantContentEditRevision?: string;
        /** The summary a continued chat started from, fenced into every turn's prompt. */
        continuationSummary?: ContinuationSummary;
        /** A saved reply in this chat records web or other outside content (`conversationHoldsOutsideContent`). */
        storedOutsideContent?: boolean;
      }
    | ProcessFailure
  > = chatRequest.conversation_id
    ? (async (conversationId: string) => {
        let projectSources: ProjectFileCitation[] = [];
        let projectBlocks: readonly ProjectContextBlock[] = [];
        let loadedProjectContext: LoadedProjectContext | null = null;
        let projectHasKnowledgeFiles = false;
        try {
          const scoped = await scopedDbPromise;
          if (scoped.userId !== userId) {
            return {
              ok: false,
              response: NextResponse.json(
                {
                  error: {
                    message: 'Conversation not found',
                    type: 'invalid_request_error',
                    code: 'conversation_not_found',
                  },
                },
                { status: 404 },
              ),
            };
          }

          // A database without 0464 is asked the statement it always was.
          const continuationColumns = (await conversationContinuationSchemaReady(scoped.db, {
            cached: true,
          }).catch((error: unknown) => {
            logger.warn({ error, userId }, 'Conversation continuation schema probe failed');
            return false;
          }))
            ? ', c.continuation_summary, c.continuation_summary_untrusted'
            : '';
          const [ownedRows, studyInstruction, storedOutsideContent] = await Promise.all([
            scoped.db.query<{
              id: string;
              project_id: string | null;
              is_temporary: boolean;
              selected_route_id: string | null;
              instructions: string | null;
              agent_id: string | null;
              continuation_summary?: string | null;
              continuation_summary_untrusted?: boolean | null;
            }>(
              `select c.id, c.project_id, c.is_temporary, c.selected_route_id, c.instructions, c.agent_id${continuationColumns}
                   from web_conversations c
                  where c.id = $1
                    and c.user_id = $2
                    and c.organization_id is not distinct from $3
                    and c.deleted_at is null
                  limit 1`,
              [chatRequest.conversation_id, userId, scoped.organizationId],
            ),
            readActiveStudyInstruction(scoped.db, userId, conversationId),
            // Unreadable counts as present: the gate then asks rather than trusting.
            conversationHoldsOutsideContent(scoped.db, conversationId).catch((error: unknown) => {
              logger.warn(
                { error, userId, conversationId },
                'Stored outside-content read failed; the turn is treated as holding it',
              );
              return true;
            }),
          ]);
          if (!ownedRows[0]) {
            return {
              ok: false,
              response: NextResponse.json(
                {
                  error: {
                    message: 'Conversation not found',
                    type: 'invalid_request_error',
                    code: 'conversation_not_found',
                  },
                },
                { status: 404 },
              ),
            };
          }

          const lastAssistant = [...chatRequest.messages]
            .reverse()
            .find((message) => message.role === 'assistant');
          const assistantContinuation =
            chatRequest.assistant_message_id && !ownedRows[0].is_temporary
              ? await assertAssistantContinuationSeed({
                  db: scoped.db,
                  userId,
                  organizationId: scoped.organizationId ?? null,
                  conversationId,
                  messageId: chatRequest.assistant_message_id,
                  seed: lastAssistant ? extractTextContent(lastAssistant.content) : null,
                })
              : null;
          // A resume reads its seed from the checkpoint: the saved text already
          // holds what this run wrote before it parked.
          const continuedContent =
            assistantContinuation === null &&
            chatRequest.assistant_message_id &&
            !ownedRows[0].is_temporary &&
            options.resumedCheckpoint === undefined &&
            (managedChatIdempotencyPurpose(requestId) === 'continue' ||
              latestUserPrompt.trim() === CONTINUE_GENERATION_INSTRUCTION)
              ? await readContinuedAssistantContent({
                  db: scoped.db,
                  userId,
                  organizationId: scoped.organizationId ?? null,
                  conversationId,
                  messageId: chatRequest.assistant_message_id,
                })
              : null;

          if (ownedRows[0].project_id) {
            try {
              const projectContext = await loadProjectContext(scoped.db, {
                projectId: ownedRows[0].project_id,
                userId,
                organizationId: scoped.organizationId ?? null,
                currentConversationId: ownedRows[0].id,
                currentUserQuery: latestUserPrompt,
              });
              if (!projectContext) {
                return {
                  ok: false,
                  response: NextResponse.json(
                    {
                      error: {
                        message:
                          'This project is archived, deleted or unavailable. Restore it or move this chat out of it.',
                        type: 'invalid_request_error',
                        code: 'project_context_unavailable',
                      },
                    },
                    { status: 409 },
                  ),
                };
              }
              loadedProjectContext = projectContext;
              projectHasKnowledgeFiles = projectContext.knowledgeFiles.length > 0;
              const rendered = renderProjectContextBlocks(projectContext);
              projectBlocks = fitProjectContextBlocks(rendered.blocks, MAX_PROJECT_CONTEXT_CHARS);
              projectSources = rendered.citations;
            } catch (error) {
              logger.error(
                {
                  error,
                  userId,
                  conversationId: chatRequest.conversation_id,
                  projectId: ownedRows[0].project_id,
                },
                'Project context load failed',
              );
              return projectContextLoadFailure();
            }
          }

          let agentTurn: AgentTurnConfig | null = null;
          if (ownedRows[0].agent_id) {
            const agentLoad = await loadAgentTurnConfig(scoped.db, userId, ownedRows[0].agent_id);
            if (!agentLoad.ok) {
              return {
                ok: false,
                response: NextResponse.json(
                  {
                    error: {
                      message: agentLoad.message,
                      type: 'invalid_request_error',
                      code: agentLoad.code,
                    },
                  },
                  { status: agentLoad.code === 'agent_turn_limit' ? 429 : 409 },
                ),
              };
            }
            agentTurn = agentLoad.turn;
          }

          return {
            ok: true,
            isTemporary: ownedRows[0].is_temporary,
            selectedRouteId: ownedRows[0].selected_route_id,
            projectId: ownedRows[0].project_id,
            projectContext: loadedProjectContext,
            projectBlocks,
            ...(projectSources.length > 0 ? { projectSources } : {}),
            projectHasKnowledgeFiles,
            studyInstruction,
            conversationInstruction: conversationInstructionBlock(ownedRows[0].instructions),
            agentTurn,
            ...(storedOutsideContent ? { storedOutsideContent: true } : {}),
            ...(ownedRows[0].continuation_summary && !ownedRows[0].is_temporary
              ? {
                  continuationSummary: {
                    summary: ownedRows[0].continuation_summary,
                    untrusted: ownedRows[0].continuation_summary_untrusted === true,
                  },
                }
              : {}),
            ...(assistantContinuation !== null
              ? {
                  assistantContinuationSeed: assistantContinuation.content,
                  assistantContentEditRevision: assistantContinuation.editRevision,
                }
              : continuedContent !== null
                ? { assistantContinuationSeed: continuedContent }
                : {}),
          };
        } catch (error) {
          const details = isAppError(error) ? error.details : null;
          if (
            isAppError(error) &&
            typeof details === 'object' &&
            details !== null &&
            'reason' in details &&
            details.reason === ASSISTANT_CONTENT_CHANGED_REASON
          ) {
            return {
              ok: false,
              response: NextResponse.json(
                {
                  error: {
                    message: error.message,
                    type: 'invalid_request_error',
                    code: ASSISTANT_CONTENT_CHANGED_REASON,
                    details: { reason: ASSISTANT_CONTENT_CHANGED_REASON },
                  },
                },
                { status: 409 },
              ),
            };
          }
          logger.error(
            { error, userId, conversationId: chatRequest.conversation_id },
            'Managed conversation ownership lookup failed',
          );
          return {
            ok: false,
            response: NextResponse.json(
              {
                error: {
                  message: 'Conversation ownership could not be verified',
                  type: 'server_error',
                  code: 'conversation_lookup_unavailable',
                },
              },
              { status: 503 },
            ),
          };
        }
      })(chatRequest.conversation_id)
    : Promise.resolve({
        ok: true,
        isTemporary: false,
        selectedRouteId: null,
        projectId: null,
        projectContext: null,
        projectBlocks: [],
        projectHasKnowledgeFiles: false,
        studyInstruction: null,
        conversationInstruction: null,
        agentTurn: null,
      });

  const customInstructionsPromise: Promise<CustomInstructionsRead> | null =
    chatSurface === 'api' || chatRequest.personalization === false
      ? null
      : Promise.all([scopedDbPromise, ownershipLeg])
          .then(([scoped, owned]) =>
            buildCustomInstructionsPreamble(scoped.db, userId, {
              projectId: owned.ok ? owned.projectId : null,
            }),
          )
          .then(
            (text): CustomInstructionsRead => ({ readable: true, text }),
            (error: unknown): CustomInstructionsRead => {
              logger.warn({ error, userId }, 'Custom instructions read failed; sending none');
              return { readable: false };
            },
          );

  const safetyLeg: Promise<{ ok: true } | ProcessFailure> = (async () => {
    const platform = moderateManagedPrompt({
      userId,
      segments: clientAuthoredPromptSegments,
    });
    if (!platform.allowed) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message: platform.refusal,
              type: 'invalid_request_error',
              code: 'content_policy_violation',
            },
          },
          { status: 422 },
        ),
      };
    }

    try {
      const scoped = await scopedDbPromise;
      if (scoped.userId !== userId) {
        throw new ManagedContentSafetyPolicyError('Managed content safety owner mismatch');
      }
      const contentSafety = await enforceManagedContentSafetyPreference(scoped.db, {
        userId,
        prompt: latestUserPrompt,
      });
      if (!contentSafety.allowed) {
        return {
          ok: false,
          response: NextResponse.json(
            {
              error: {
                message: contentSafety.refusal,
                type: 'invalid_request_error',
                code: 'reduce_sensitive_content',
              },
            },
            { status: 422 },
          ),
        };
      }
      return { ok: true };
    } catch (error) {
      logger.error({ error, userId }, 'Managed content safety preference could not be enforced');
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message: "Couldn't check your content safety setting, so nothing was sent.",
              type: 'server_error',
              code: 'content_safety_preference_unavailable',
            },
          },
          { status: 503 },
        ),
      };
    }
  })();

  const [ownership, safety] = await timePhase(CHAT_TURN_PHASE.ownershipAndSafety, () =>
    Promise.all([ownershipLeg, safetyLeg]),
  );
  if (!ownership.ok) return ownership;
  if (!safety.ok) return safety;
  if (ownership.agentTurn) {
    applyAgentTurnConfig(chatRequest, ownership.agentTurn, subscription.plan_tier);
  }
  // `requestedModel` was read before an agent's model could replace Auto, so the
  // named-model checks below read this instead.
  const selectionIsNamed = !isAutoModeModelId(chatRequest.model);
  const retired = getModelMetadataById(chatRequest.model)
    ? null
    : describeRetiredModel(chatRequest.model, (successor) =>
        checkModelTierAccess(successor, modelPlan),
      );
  if (retired) return { ok: false, response: retiredModelResponse(retired.text) };

  const conversationIsTemporary = ownership.isTemporary;
  const conversationProjectId = ownership.projectId;
  let questionInserted = false;
  const savedQuestion =
    chatRequest.user_message && !conversationIsTemporary && chatRequest.conversation_id
      ? {
          id: chatRequest.user_message.id,
          content: latestUserPrompt,
          metadata: chatRequest.user_message.metadata,
          ...(chatRequest.user_message.parent_id !== undefined
            ? { parentId: chatRequest.user_message.parent_id }
            : {}),
          ...(chatRequest.user_message.continues ? { continues: true as const } : {}),
        }
      : null;
  const replacesMessageIds = chatRequest.user_message?.replaces_message_ids ?? [];
  const saveQuestion = async (): Promise<ProcessFailure | null> => {
    if (!savedQuestion || !chatRequest.conversation_id) return null;
    try {
      const scoped = await scopedDbPromise;
      const saved = await persistConversationMessage({
        db: scoped.db,
        scope: {
          conversationId: chatRequest.conversation_id,
          userId,
          organizationId: scoped.organizationId,
        },
        message: {
          role: 'user',
          ...savedQuestion,
          ...(replacesMessageIds.length > 0 ? { replacesMessageIds } : {}),
        },
      });
      questionInserted = saved?.inserted === true;
      return null;
    } catch (error) {
      logger.error(
        { error, userId, conversationId: chatRequest.conversation_id },
        'User message could not be persisted before provider dispatch',
      );
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message: 'Your message could not be saved. No model request was sent.',
              type: 'server_error',
              code: 'user_message_persistence_failed',
            },
          },
          { status: 503 },
        ),
      };
    }
  };
  if (chatRequest.research_resume && chatRequest.conversation_id && !conversationIsTemporary) {
    const { db, organizationId } = await scopedDbPromise;
    const refusal = await researchPlanStartRefusal(db, {
      userId,
      organizationId,
      conversationId: chatRequest.conversation_id,
      planMessageId: chatRequest.research_resume.plan_message_id,
      runId: chatRequest.research_resume.run_id,
      replacesMessageIds,
      retriesRun: chatRequest.research_resume.retries_run === true,
    });
    if (refusal) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: { ...refusal, type: 'invalid_request_error' } },
          { status: 409 },
        ),
      };
    }
  }
  const replacesEarlierTurn = replacesMessageIds.length > 0;
  let withdrawQuestion: (() => Promise<boolean>) | undefined;
  const questionId = chatRequest.user_message?.id;
  if (questionId && chatRequest.conversation_id && !conversationIsTemporary) {
    const conversationId = chatRequest.conversation_id;
    const { db, organizationId } = await scopedDbPromise;
    const refused = await readChatBeforeQuestion(db, {
      userId,
      conversationId,
      requestId,
      questionId,
    });
    if (refused) {
      return { ok: false, response: conversationRunConflict(refused.activeRun, refused.question) };
    }
    if (!replacesEarlierTurn) {
      const unsaved = await saveQuestion();
      if (unsaved) return unsaved;
      if (questionInserted) {
        withdrawQuestion = () =>
          withdrawConversationQuestion({
            db,
            scope: { conversationId, userId, organizationId },
            messageId: questionId,
          });
      }
    }
  }
  const projectInstructionBlock =
    ownership.projectBlocks.find((block) => block.layer === 'project')?.text ?? null;

  const memoryPolicyLeg: Promise<ManagedMemoryPolicyRead> = conversationIsTemporary
    ? Promise.resolve({
        readable: true,
        closedByWorkspace: false,
        policy: DISABLED_MANAGED_MEMORY_POLICY,
      })
    : (async (): Promise<ManagedMemoryPolicyRead> => {
        const scoped = await scopedDbPromise;
        if (scoped.userId !== userId) {
          logger.error(
            { userId, scopedUserId: scoped.userId },
            'Managed memory owner mismatch; continuing without account memory',
          );
          return UNREADABLE_MEMORY_POLICY;
        }
        const workspace = await readOrganizationMemoryPolicy(
          scoped.db,
          scoped.organizationId,
          userId,
        );
        if (!workspace.readable) return UNREADABLE_MEMORY_POLICY;
        return {
          readable: true,
          closedByWorkspace: !workspace.policy.allowMemory,
          policy: await loadManagedMemoryPolicy(scoped.db, {
            userId,
            organizationId: scoped.organizationId,
            organizationPolicy: workspace.policy,
          }),
        };
      })().catch((error: unknown): ManagedMemoryPolicyRead => {
        logger.error(
          { error, userId, conversationId: chatRequest.conversation_id },
          'Managed memory load failed; continuing without account memory',
        );
        return UNREADABLE_MEMORY_POLICY;
      });

  const truncatedAttachments: string[] = [];
  const textFilesLeftToSandbox: string[] = [];
  const attachmentAssetIds = attachmentAssetIdsOf(chatRequest.messages);
  if (conversationIsTemporary && chatRequest.conversation_id) {
    await linkTemporaryChatFiles(contextPolicyScope.db, {
      conversationId: chatRequest.conversation_id,
      userId,
      organizationId: contextPolicyScope.organizationId,
      assetIds: attachmentAssetIds,
    });
  }
  const preparedAttachments = createPreparedAttachmentResolver({
    db: contextPolicyScope.db,
    userId,
    temporaryChat: conversationIsTemporary,
    query: lastUserMessageText(chatRequest),
    onTruncated: (filename) => truncatedAttachments.push(filename),
    searchPassages: attachedFilePassageSearch({
      db: contextPolicyScope.db,
      userId,
      organizationId: contextPolicyScope.organizationId,
    }),
  });
  const [hydration, managedMemoryPolicyRead] = await timePhase(
    CHAT_TURN_PHASE.attachmentsAndMemoryPolicy,
    () =>
      Promise.all([
        hydrateChatAttachments(
          chatRequest.messages,
          userId,
          (filename) => truncatedAttachments.push(filename),
          getPlanMaxAttachmentsPerMessage(subscription.plan_tier),
          contextPolicyScope.organizationId,
          {
            resolveOversizeAttachment: preparedAttachments.resolve,
            ...(codeCanReadLongTextFiles(chatRequest, {
              surface: chatSurface,
              planTier: subscription.plan_tier,
              prompt: lastUserMessageText(chatRequest),
            })
              ? {
                  inlineTextBudget: SANDBOX_INLINE_TEXT_BUDGET,
                  onTextLeftToSandbox: (filename: string) => textFilesLeftToSandbox.push(filename),
                }
              : {}),
          },
        ).then(
          (attachments) => ({ ok: true as const, attachments: attachments ?? [] }),
          (error: unknown) => ({ ok: false as const, error }),
        ),
        memoryPolicyLeg,
      ]),
  );
  const managedMemoryPolicy = managedMemoryPolicyRead.policy;

  const turnAttachments = hydration.ok ? hydration.attachments : [];

  if (!hydration.ok) {
    const { error } = hydration;
    if (error instanceof ChatAttachmentHydrationError) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message: error.message,
              type: 'invalid_request_error',
              code: error.code,
            },
          },
          { status: error.status },
        ),
      };
    }
    logger.error({ error, userId }, 'Chat attachment hydration failed');
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: 'Attached files could not be loaded.',
            type: 'server_error',
            code: 'attachment_load_unavailable',
          },
        },
        { status: 503 },
      ),
    };
  }
  const largeFiles = preparedAttachments.largeFiles();
  appendLargeFileText(chatRequest.messages, preparedAttachments.textSections());

  const dynamicSystemMessageRefs = new Map<object, InstructionLayer>();

  let turnContext: InteractiveTurnContext | null = null;
  try {
    const scoped = await scopedDbPromise;
    turnContext = await timePhase(CHAT_TURN_PHASE.memoryEnrichment, () =>
      resolveInteractiveTurnContext(scoped.db, {
        turnId: requestId,
        userId,
        organizationId: scoped.organizationId,
        projectId: conversationProjectId,
        conversationId: chatRequest.conversation_id ?? null,
        temporaryChat: conversationIsTemporary,
        surface: chatSurface,
        memoryEnabled: chatRequest.memory_enabled,
        policy: managedMemoryPolicy,
        organizationContextPolicy: contextPolicySnapshot.policy,
        query: lastUserMessageText(chatRequest),
        projectContext: ownership.projectContext,
        pastChatLinksShown: chatRequest[PAST_CHAT_LINKS_REQUEST_KEY] === true,
      }),
    );
  } catch (error) {
    if (ownership.projectContext) {
      logger.error(
        { error, userId, conversationId: chatRequest.conversation_id },
        'Project context could not be admitted to the turn; no model request was sent',
      );
      return projectContextLoadFailure();
    }
    logger.error(
      { error, userId, conversationId: chatRequest.conversation_id },
      'Turn context could not be assembled; continuing without account memory or past chats',
    );
  }

  // The project instruction is stable for the conversation and joins the cached
  // preamble below. What the project merely supplies to read varies with the
  // question, so each remaining block is carried at its own layer instead.
  const turnProjectBlocks = turnContext?.projectBlocks ?? [];
  for (const block of turnProjectBlocks) {
    if (block.layer === 'project') continue;
    chatRequest.messages.unshift({ role: 'system', content: block.text });
    dynamicSystemMessageRefs.set(chatRequest.messages[0] as object, block.layer);
  }

  if (chatRequest.mcp_context) {
    try {
      const scoped = await scopedDbPromise;
      if (chatRequest.conversation_id) {
        if (
          await connectorIdsReadGoogleUserData(
            scoped.db,
            userId,
            scoped.organizationId,
            mcpContextConnectorIds(chatRequest.mcp_context),
          )
        ) {
          await markConversationGoogleUserData(scoped.db, userId, chatRequest.conversation_id);
        }
      }
      const mcpContextPermissions = scopeConnectorPermissionsToTurn(
        await loadConnectorToolPermissions(scoped.db, userId, scoped.organizationId ?? null),
        {
          temporary: conversationIsTemporary,
          disabledConnectorIds: chatRequest.disabled_connector_ids,
        },
      );
      const context = await loadSelectedMcpContext(
        userId,
        chatRequest.mcp_context,
        mcpContextPermissions,
        {
          organizationId: scoped.organizationId,
          request,
          allowSelective: !ownership.agentTurn,
        },
      );
      if (context) {
        chatRequest.messages.unshift({ role: 'system', content: context });
        dynamicSystemMessageRefs.set(chatRequest.messages[0] as object, 'untrusted_context');
      }
    } catch (error) {
      if (error instanceof McpContextError) {
        return {
          ok: false,
          response: NextResponse.json(
            {
              error: {
                message: error.message,
                type: 'invalid_request_error',
                code: 'mcp_context_unavailable',
                param: 'mcp_context',
              },
            },
            { status: 422 },
          ),
        };
      }
      logger.error({ error, userId }, 'Selected MCP context could not be loaded');
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message: 'Selected connector context could not be loaded.',
              type: 'server_error',
              code: 'mcp_context_unavailable',
            },
          },
          { status: 503 },
        ),
      };
    }
  }

  const pastChatSources: readonly PastChatCitation[] = turnContext?.pastChatSources ?? [];
  // Recalled chats keep the memory layer for prompt order, but an earlier reply
  // can carry text from a page, an email or a connector result, so the turn's
  // injection checks count them as outside content.
  const recalledChatsInContext =
    Boolean(turnContext?.pastChatPrompt) ||
    turnProjectBlocks.some((block) => block.sourceClass === 'project_sibling_chat');
  if (turnContext?.pastChatPrompt) {
    chatRequest.messages.unshift({ role: 'system', content: turnContext.pastChatPrompt });
    dynamicSystemMessageRefs.set(chatRequest.messages[0] as object, 'memory');
  }

  const loadedManagedMemories: readonly ManagedMemoryContextItem[] = turnContext?.memories ?? [];
  const memoryCitations = turnContext?.memoryCitations ?? [];
  // A fact the model saved while outside content was in its turn is read back
  // as that content, so a planted instruction cannot launder itself through memory.
  const memoryFromOutsideContent =
    Boolean(turnContext?.memoryPrompt) &&
    loadedManagedMemories.some((memory) => memory.fromOutsideContent === true);
  if (turnContext?.memoryPrompt) {
    applyManagedMemoryContext(chatRequest, turnContext.memoryPrompt);
    dynamicSystemMessageRefs.set(chatRequest.messages[0] as object, 'memory');
  }
  const memoryInContext = Boolean(turnContext?.memoryPrompt || turnContext?.pastChatPrompt);

  if (isFreePlanTier(subscription.plan_tier) && !freeTrialEnabled && !creditFunded) {
    const recovery = quotaRecoveryFor('free_trial_model_only', subscription);
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: await withCreditsOffer(
              `The Free plan includes the everyday models. Select one in the model picker, or use your own provider key. ${PAID_UPGRADE_ACCESS_NOTE}`,
              subscription.plan_tier,
              chatSurface,
            ),
            type: 'invalid_request_error',
            code: 'free_trial_model_only',
            ...(recovery ? { recovery } : {}),
          },
        },
        { status: 403 },
      ),
    };
  }

  if (freeTrialEnabled) {
    const trialCaps = getModelMetadataById(requestedModel)?.capabilities;
    const trialProviderLower =
      getModelMetadataById(requestedModel)?.provider?.toLowerCase() ?? null;
    const hasGenericWebSearchFallback =
      webSearchNeedsGenericTool(trialProviderLower) && trialCaps?.tools === true;
    const hasImagePart = chatRequest.messages.some((msg) =>
      Array.isArray(msg.content)
        ? msg.content.some((part) => part.type === 'image_url' && part.image_url)
        : false,
    );

    const unsupportedFeature =
      ((chatRequest.web_search || chatRequest.web_fetch) &&
        !trialCaps?.search &&
        !hasGenericWebSearchFallback &&
        'web search') ||
      (chatRequest.code_execution && !trialCaps?.codeExecution && 'code execution') ||
      ((chatRequest.thinking_mode || chatRequest.thinking || chatRequest.effort) &&
        !trialCaps?.thinking &&
        'extended thinking') ||
      (hasImagePart && !trialCaps?.vision && 'image input');

    if (unsupportedFeature) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message: `This model doesn't support ${unsupportedFeature}. Pick one that does, or turn that off.`,
              type: 'invalid_request_error',
              code: 'free_trial_model_capability',
            },
          },
          { status: 400 },
        ),
      };
    }

    demoteAutoWork();
    if (isFreeTierBlockedAddOn(chatRequest)) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message:
                'Multi-step tasks, Deep Research, custom API tools and multiple completions need a paid plan.',
              type: 'invalid_request_error',
              code: 'free_trial_feature_unavailable',
            },
          },
          { status: 403 },
        ),
      };
    }
  }

  applyWorkMode(chatRequest, { autoPromoted: workModeResolution.autoPromoted });

  for (let mi = 0; mi < chatRequest.messages.length; mi++) {
    const msg = chatRequest.messages[mi]!;
    if (!Array.isArray(msg.content)) continue;
    for (let pi = 0; pi < msg.content.length; pi++) {
      const part = msg.content[pi]!;
      if (part.type !== 'image_url') continue;
      const imageUrl = part.image_url?.url;
      if (typeof imageUrl !== 'string') continue;
      try {
        validateUserImageUrl(imageUrl);
      } catch (err) {
        if (err instanceof EgressPolicyError) {
          logger.warn(
            { userId: userId, messageIndex: mi, partIndex: pi },
            'Blocked user-supplied image URL (egress policy)',
          );
          return {
            ok: false,
            response: NextResponse.json(
              {
                error: {
                  message:
                    'Image URL not permitted: must be https with a non-internal hostname, or a data: URL',
                  type: 'invalid_request_error',
                  code: 'image_url_blocked',
                  param: `messages.${mi}.content.${pi}.image_url.url`,
                },
              },
              { status: 400 },
            ),
          };
        }
        throw err;
      }
    }
  }

  let lastUserIndex = -1;
  for (let index = chatRequest.messages.length - 1; index >= 0; index -= 1) {
    if (chatRequest.messages[index]?.role === 'user') {
      lastUserIndex = index;
      break;
    }
  }
  const lastUserMsg = lastUserIndex >= 0 ? chatRequest.messages[lastUserIndex] : undefined;
  const lastUserText = lastUserMsg ? extractTextContent(lastUserMsg.content) : '';
  const passiveUserText = memoryLearningText(lastUserText, chatSurface, chatRequest.memory_command);
  const autoMemoryEligibility = {
    isTemporary: conversationIsTemporary,
    surface: chatSurface,
    policy: managedMemoryPolicy,
    memoryEnabled: chatRequest.memory_enabled,
  };
  let autoMemoryFacts = prepareManagedAutoMemoryFacts({
    message: passiveUserText,
    ...autoMemoryEligibility,
  });
  let autoMemorySourceText = managedAutoMemoryLearningAllowed(autoMemoryEligibility)
    ? passiveUserText
    : '';

  const routingHistory = chatRequest.messages
    .slice(0, Math.max(lastUserIndex, 0))
    .filter(
      (
        m,
      ): m is (typeof chatRequest.messages)[number] & {
        role: 'user' | 'assistant' | 'system' | 'tool';
      } => ['user', 'assistant', 'system', 'tool'].includes(m.role),
    )
    .map((m) => ({
      role: m.role as 'user' | 'assistant' | 'system' | 'tool',
      content: extractTextContent(m.content),
    }));

  const routingAttachments = Array.isArray(lastUserMsg?.content)
    ? lastUserMsg.content
        .filter((part) => part.type === 'image_url' && typeof part.image_url?.url === 'string')
        .map((part) => {
          const dataMime = /^data:([^;,]+)/i.exec(part.image_url!.url)?.[1];
          return {
            mime: dataMime?.startsWith('image/') ? dataMime : 'image/*',
            type: 'image' as const,
          };
        })
    : undefined;

  const currentTurnTaskType = classifyTaskLocally(lastUserText, [], routingAttachments).type;
  let classifierResult = classifyTaskLocally(lastUserText, routingHistory, routingAttachments);

  if (routingHistory.length > 0) {
    const cumulativeTokens = routingHistory.reduce(
      (sum, m) => sum + estimateTokens(m.content),
      estimateTokens(lastUserText),
    );
    const recentTaskTypes = routingHistory
      .filter((m) => m.role === 'user')
      .map((m) => classifyTaskLocally(m.content, []).type);
    classifierResult = applyConversationContext(classifierResult, {
      cumulativeTokens,
      recentTaskTypes,
    });
  }

  let resolvedTaskType: RoutingTaskType = classifierResult.type;

  const webSearchRequestedByCaller =
    chatRequest.web_search === true || chatRequest.research === true;
  const codeExecutionRequestedByCaller = chatRequest.code_execution === true;
  applyImplicitManagedToolIntent(chatRequest, {
    prompt: lastUserText,
    taskType: resolvedTaskType,
    planTier: turnPlan,
    surface: chatSurface,
    textFileLeftToSandbox: textFilesLeftToSandbox.length > 0,
  });
  const turnToolProhibition = mergeTurnToolProhibitions(
    mergeTurnToolProhibitions(
      resolveTurnToolProhibition(lastUserText, {
        surface: chatSurface,
        searchRequested: chatRequest.search_requested === true,
      }),
      toolsDeclinedByCaller(chatRequest),
    ),
    options.turnToolProhibition,
  );
  applyTurnToolProhibition(chatRequest, turnToolProhibition);
  const turnRuntimeInput = { surface: chatSurface, request: chatRequest, text: lastUserText };
  const turnRuntime = routingRuntimeForTurn(resolvedTaskType, turnRuntimeInput);
  resolvedTaskType = turnRuntime.taskType;
  // The type above can come from the earlier questions of the chat; an offer is about this one.
  const questionTaskType = routingRuntimeForTurn(currentTurnTaskType, turnRuntimeInput).taskType;
  const requestedMaxOutputTokens = chatRequest.max_tokens ?? chatRequest.max_completion_tokens;
  const initialResponseBudget =
    chatSurface === 'api' || !adaptiveResponseBudgetEnabled
      ? null
      : planResponseBudget({
          message: lastUserText,
          taskType: resolvedTaskType,
          apiResponseFormat:
            wantsJsonObject(chatRequest.response_format) ||
            wantsJsonSchema(chatRequest.response_format)
              ? 'json_object'
              : null,
          requestedMaxOutputTokens,
          modelMinimumOutputTokens: getModelMetadataById(chatRequest.model)
            ?.responseBudgetFloorTokens,
        });
  const routeSelection =
    resolvedTaskType === classifierResult.type
      ? demoteLowConfidencePremiumSelection(
          chatRequest.model,
          resolvedTaskType,
          classifierResult.confidence,
        )
      : chatRequest.model;
  if (routeSelection !== chatRequest.model) {
    logger.info(
      {
        userId,
        requestId,
        requestedModel,
        routeSelection,
        taskType: resolvedTaskType,
        taskConfidence: classifierResult.confidence,
      },
      'Auto selection demoted below the premium profile on a weak classification',
    );
  }

  const indicResult = detectIndicScript(lastUserText);
  if (indicResult.isIndic && indicResult.dominantScript) {
    logger.info(
      {
        userId: userId,
        requestId,
        indicRatio: indicResult.indicRatio,
        dominantScript: indicResult.dominantScript,
      },
      '[indic-detect] non-Latin Indic script detected · Pool C candidate',
    );
  }

  let routeBudgetRemainingCents: number | undefined;
  if (!freeTrialEnabled) {
    try {
      const budgetBalance = await (creditBalancePromise ??
        CreditService.getBalance((await scopedDbPromise).db, userId));
      if ((budgetBalance?.credits_allocated_cents ?? 0) > 0) {
        routeBudgetRemainingCents = budgetBalance?.credits_remaining_cents;
      }
    } catch (error) {
      creditBalancePromise = null;
      logger.warn(
        { error, userId, requestId },
        'Usage-aware routing: balance read failed; routing without the affordability bias',
      );
    }
  }
  const routeEstimatedInputTokens = routingHistory.reduce(
    (sum, message) => sum + estimateTokens(message.content),
    estimateTokens(lastUserText),
  );

  const routeTaskFamily: TaskFamily | null = taskFamilyRoutingStageEnabled()
    ? classifyTaskFamily(
        buildTaskFamilySignals(chatRequest, {
          attachments: routingAttachments,
          estimatedInputTokens: routeEstimatedInputTokens,
          messageCharCount: lastUserText.length,
          priorTurnCount: routingHistory.length,
          runtimeProfileId: turnRuntime.runtimeProfileId,
        }),
      ).family
    : null;

  const routeInputBudgets = planRoutingInputBudgets(subscription.plan_tier);
  const baseRouteUsage = {
    ...(routeBudgetRemainingCents !== undefined
      ? { budgetRemainingCents: routeBudgetRemainingCents }
      : {}),
    estimatedInputTokens: routeEstimatedInputTokens,
    // On a plan that refuses a full chat each model holds a different amount,
    // so Auto must not move a long chat to one that would refuse it as full.
    ...(routeInputBudgets ? { inputBudgetTokensByModel: routeInputBudgets } : {}),
    ...(initialResponseBudget
      ? { estimatedOutputTokens: initialResponseBudget.outputTokenBudget }
      : {}),
    taskFamily: routeTaskFamily,
  };

  // Free's Auto runs as the plan's own model, whose plan alone would leave it no
  // way past an OpenAI outage. A model the person named, a pinned route and a
  // turn moved for its region or its training setting are not Auto's to move.
  const freeAuto =
    freeAutoSelection &&
    freeTrialEnabled &&
    !freeRegionFallback &&
    !ownership.selectedRouteId &&
    requestedModel === FREE_TRIAL_MODEL;

  const routeResolutionNowMs = Date.now();
  // The workspace policy is read BEFORE routing so the resolver can refuse a
  // candidate the workspace may not run. One read serves the resolver, the
  // primary gate and every downgrade below.
  const [
    baseRouteHealthState,
    routeAffinity,
    zeroDataRetentionPolicy,
    workspaceModelPolicyRead,
    userRoutingPreferences,
    rolloutInputs,
    workspaceRegion,
    killSwitches,
    proprietaryShareSpent,
  ] = await timePhase(CHAT_TURN_PHASE.routeSelection, () =>
    Promise.all([
      resolveRouteHealthRuntimeState(
        freeAuto ? getDefaultAutoRoutingProfile().id : routeSelection,
        routeResolutionNowMs,
      ),
      chatRequest.conversation_id
        ? getServedRouteAffinity(chatRequest.conversation_id)
        : Promise.resolve(null),
      scopedDbPromise.then((scoped) => resolveZeroDataRetentionPolicy(scoped.db, userId)),
      readTurnModelPolicy(),
      // Joins the block rather than adding a round trip of its own: it is
      // needed at exactly the same moment as the three beside it.
      scopedDbPromise.then((scoped) => resolveUserRoutingPreferences(scoped.db, userId)),
      scopedDbPromise.then((scoped) =>
        resolveWebCloudRolloutInputs({
          request,
          subject: {
            userId,
            workspaceId: scoped.organizationId,
            role: null,
            plan: subscription.plan_tier,
            surface: chatSurface,
          },
          requestId,
          conversationId: chatRequest.conversation_id ?? null,
          signals: chatRequest,
          nowMs: routeResolutionNowMs,
        }),
      ),
      // Deliberately not caught: a residency promise that falls back to "route
      // it anywhere" when the read fails is not a promise, so a failed read
      // fails the turn rather than the pin.
      scopedDbPromise.then((scoped) =>
        scoped.organizationId ? readOrganizationRegion(scoped.db, scoped.organizationId) : null,
      ),
      scopedDbPromise.then((scoped) =>
        readInferenceKillSwitches(
          buildFlagSubject(request, {
            userId,
            workspaceId: scoped.organizationId,
            role: null,
            plan: subscription.plan_tier,
            surface: chatSurface,
          }),
          routeResolutionNowMs,
        ),
      ),
      // Read only for a paid Auto turn: once the proprietary share is spent,
      // Auto may place the turn only on an open or everyday model.
      isAutoModeModelId(routeSelection) &&
      !freeTrialEnabled &&
      !isFreePlanTier(subscription.plan_tier)
        ? scopedDbPromise.then((scoped) =>
            isProprietaryShareSpent({
              db: scoped.db,
              userId,
              planTier: subscription.plan_tier,
            }),
          )
        : Promise.resolve(false),
    ]),
  );
  if (!workspaceModelPolicyRead.readable) {
    return { ok: false, response: modelPolicyDenialResponse(MODEL_POLICY_UNAVAILABLE) };
  }
  if (killSwitches.status === 'unverifiable') {
    return { ok: false, response: modelPolicyDenialResponse(KILL_SWITCHES_UNVERIFIABLE) };
  }
  const switchedOff: InferenceSwitchedOff = killSwitches.switchedOff;
  const workspaceModelPolicy = workspaceModelPolicyRead.policy;
  const trainingOptOut = await trainingOptOutPromise;
  const managedProviderIds = listAvailableManagedProviderIds();
  const availableProviderIds = trainingOptOut
    ? new Set([...managedProviderIds].filter(providerKeepsInputsOutOfTraining))
    : managedProviderIds;
  if (trainingOptOut && availableProviderIds.size === 0) {
    return noTrainingModelUnavailable(await googleUserDataPromise);
  }
  const { required: zeroDataRetentionOnly } = zeroDataRetentionPolicy;
  const zeroDataRetentionProviders = resolveZeroDataRetentionProviderOverrides();
  // Only a workspace pinned AWAY from the region this deployment processes in
  // carries a residency requirement into routing. One sitting in the home
  // region is already served from it, and `EXCLUDED_ROUTE_HOSTS` is that
  // region's own answer about which transports may carry its traffic.
  const residencyRegion = resolveResidencyRegion(workspaceRegion?.effective, rolloutInputs.region);
  const routingPolicy: ManagedCloudPolicySnapshot = {
    noTrainingOnly: trainingOptOut,
    zeroDataRetentionOnly,
    organizationPolicy: workspaceModelPolicy,
    residencyRegion,
    usOnly: userRoutingPreferences.usOnly,
  };
  const scopedForAssessment = await scopedDbPromise;
  const semanticResponseAssessment = await timePhase(CHAT_TURN_PHASE.responseAssessment, () =>
    assessSemanticResponseBudget({
      requestId,
      requestedModel,
      surface: chatSurface,
      isFreePlan: isFreePlanTier(subscription.plan_tier),
      hasMedia: (routingAttachments?.length ?? 0) > 0,
      initialBudget: initialResponseBudget,
      zeroDataRetentionOnly,
      noTrainingOnly: trainingOptOut,
      residencyRegion,
      workspaceModelPolicy,
      switchedOff,
      enableResponseAssessment: rolloutInputs.enableResponseAssessment,
      applyResponseAssessment: rolloutInputs.applyResponseAssessment,
      message: lastUserText,
      taskType: resolvedTaskType,
      userId,
      organizationId: scopedForAssessment.organizationId,
      promptVariants: rolloutInputs.promptVariants,
      signal: request.signal,
    }),
  );
  const routingResponseBudget =
    chatSurface === 'api' || !adaptiveResponseBudgetEnabled
      ? null
      : planResponseBudget({
          message: lastUserText,
          taskType: resolvedTaskType,
          apiResponseFormat:
            wantsJsonObject(chatRequest.response_format) ||
            wantsJsonSchema(chatRequest.response_format)
              ? 'json_object'
              : null,
          requestedMaxOutputTokens,
          modelMinimumOutputTokens: getModelMetadataById(chatRequest.model)
            ?.responseBudgetFloorTokens,
          semanticAssessment: semanticResponseAssessment.assessment,
        });
  const routeUsage = {
    ...baseRouteUsage,
    ...(routingResponseBudget
      ? { estimatedOutputTokens: routingResponseBudget.outputTokenBudget }
      : {}),
  };

  const { decision: selectionRouteDecision, routingRequest: selectionRoutingRequest } =
    await resolveWithObservedCapabilities(
      withProprietaryShareSpent(proprietaryShareSpent, {
        ...buildWebCloudAutoRoutingRequest(
          routeSelection,
          modelPlan,
          resolvedTaskType,
          routeUsage,
          chatRequest.routing_profile === 'speed'
            ? speedFirstSlots()
            : await chosenSlotsForAuto(routeSelection, resolvedTaskType, modelPlan),
          {
            ...baseRouteHealthState,
            ...(routeAffinity ? { preferredRouteId: routeAffinity.routeId } : {}),
            ...(routeAffinity?.modelKey && !routingProfileAlias
              ? { currentModelKey: routeAffinity.modelKey }
              : {}),
            ...(routeAffinity?.taskType && !routingProfileAlias
              ? { previousTaskType: routeAffinity.taskType }
              : {}),
          },
          availableProviderIds,
          zeroDataRetentionOnly,
          zeroDataRetentionProviders,
          workspaceModelPolicy,
          userRoutingPreferences,
          rolloutInputs,
          residencyRegion,
          ownership.selectedRouteId,
          trainingOptOut,
          switchedOff,
        ),
        runtimeProfileId: turnRuntime.runtimeProfileId,
      }),
      routeResolutionNowMs,
    );
  // Resolved a second time as Auto, under the same admission, so the plan's own
  // model still leads and its fallback family follows it, or answers at once when
  // every route of that model is already known to be down. The conversation's
  // last model is left out: Free returns to the plan's own model when it is back.
  // So is a speed profile's slot preference, which would put the fallback first.
  // With no Auto route either, the selection's own refusal stands.
  const freeAutoRoutingRequest: AutoRoutingRequest | null = freeAuto
    ? {
        ...selectionRoutingRequest,
        selection: getDefaultAutoRoutingProfile().id,
        currentModelKey: null,
        preferSlots: undefined,
      }
    : null;
  const freeAutoDecision = freeAutoRoutingRequest ? resolveAutoRoute(freeAutoRoutingRequest) : null;
  const [baseRouteDecision, baseRoutingRequest] =
    freeAutoRoutingRequest && freeAutoDecision?.status === 'selected'
      ? [freeAutoDecision, freeAutoRoutingRequest]
      : [selectionRouteDecision, selectionRoutingRequest];

  // The free lane is a stage OVER this resolver's output, so it re-runs the same
  // admission for the economy alias and ranks what that admits. Paid tiers never
  // enter it: `tierAllowedSlots` is what keeps free capacity off paid traffic and
  // paid traffic off free pools, and it is applied per tier inside the resolver.
  const freePoolRefusedInRegion =
    baseRouteDecision.status === 'selected' && baseRouteDecision.reason === 'jurisdiction_fallback';
  const freeLane = activateFreeLane({
    configuredMode:
      ownership.selectedRouteId || freePoolRefusedInRegion || promotionTurn
        ? 'off'
        : resolveFreeLaneMode(),
    isFreePlan: isFreePlanTier(subscription.plan_tier) && !creditFunded,
    requestedModel: chatRequest.model,
  });
  const freeLaneMode = freeLane.mode;
  // The slot preference rides this branch and no other, so it reaches the
  // resolver only for an exact-`free` plan with the lane switched on. The base
  // decision above never receives it, which is what keeps every other tier,
  // including the ones `normalizeTier` folds into `free`, byte-identical.
  const freeLaneRouteDecision = freeLaneObserves(freeLaneMode)
    ? resolveWebCloudModelRoute(
        FREE_LANE_SELECTION,
        subscription.plan_tier,
        resolvedTaskType,
        routeUsage,
        freeLane.preferSlots,
        await resolveRouteHealthRuntimeState(FREE_LANE_SELECTION, routeResolutionNowMs),
        availableProviderIds,
        zeroDataRetentionOnly,
        zeroDataRetentionProviders,
        workspaceModelPolicy,
        userRoutingPreferences,
        rolloutInputs,
        residencyRegion,
        trainingOptOut,
        switchedOff,
      )
    : null;
  const freeLaneNowMs = Date.now();
  const freeLaneOutcome = await timePhase(CHAT_TURN_PHASE.routeSelection, () =>
    resolveFreeLaneOutcome({
      mode: freeLaneMode,
      requestId,
      nowMs: freeLaneNowMs,
      freeRouteDecision:
        freeLaneRouteDecision?.status === 'selected' ? freeLaneRouteDecision : null,
      dispatchedRouteId: baseRouteDecision.status === 'selected' ? baseRouteDecision.routeId : null,
    }),
  );

  if (freeLaneOutcome.kind === 'stranded') {
    return {
      ok: false,
      response: buildFreeCapacityUnavailableResponse(freeLaneOutcome.decision, freeLaneNowMs),
    };
  }

  const freeLanePlan = freeLaneOutcome.kind === 'dispatch' ? freeLaneOutcome.plan : null;
  const routeDecision: AutoRouteDecision =
    freeLaneOutcome.kind === 'dispatch' ? freeLaneOutcome.routeDecision : baseRouteDecision;
  const routingTrace = buildRoutingDecisionTrace(
    baseRoutingRequest,
    routeDecision,
    semanticResponseAssessment.trace,
  );
  const routingPromptIds = [
    ...turnPromptStamps(chatRequest, rolloutInputs.promptVariants, chatSurface),
    ...(semanticResponseAssessment.trace.promptStamp
      ? [semanticResponseAssessment.trace.promptStamp]
      : []),
  ];
  const tracedWorkspaceId = (await scopedDbPromise).organizationId;
  persistRoutingDecision({
    trace: routingTrace,
    requestId,
    userId,
    organizationId: tracedWorkspaceId,
    surface: chatSurface,
    kind: 'served',
    flagVariants: rolloutInputs.flagVariants,
    promptIds: routingPromptIds,
  });

  // Read once where every fact is known, then handed to whichever shadow runs
  // later. Local and BYOK never reach this route; eligibility rechecks it.
  const decisionScope: SemanticDecisionScope = {
    request,
    requestId,
    userId,
    plan: subscription.plan_tier ?? null,
    surface: chatSurface,
    privacyMode: canonicalPrivacyMode(MANAGED_CLOUD_TRUST_MODE),
    workspaceId: tracedWorkspaceId,
    zeroDataRetentionOnly,
    workspaceModelPolicy,
    residencyRegion,
  };

  // Shadow only: the family above is already decided and already used, and the
  // work is deferred past the response inside the schedule call. Both closures
  // capture references; nothing inside them runs unless the kind is switched on.
  scheduleTurnSignalsShadow({
    scope: decisionScope,
    derive: () => ({
      modelSelection: routeSelection,
      latestUserMessage: lastUserText,
      previousUserMessage:
        routingHistory.filter((message) => message.role === 'user').at(-1)?.content ?? null,
      hasAttachments: (routingAttachments?.length ?? 0) > 0,
      baselineTaskFamily: routeTaskFamily,
    }),
  });

  // The rows the turn already loaded, judged after the response. Nothing is
  // dropped from this turn's prompt and nothing is touched in storage.
  if (loadedManagedMemories.length > 0) {
    scheduleMemoryRelevanceShadow({
      scope: decisionScope,
      derive: () => ({ latestUserMessage: lastUserText, memories: loadedManagedMemories }),
    });
  }

  if (routeDecision.status === 'unavailable') {
    const explicitRefusal = selectionIsNamed
      ? workspacePolicyRefusalFor(baseRoutingRequest, workspaceModelPolicy, routeSelection)
      : null;
    if (explicitRefusal && !explicitRefusal.allowed) {
      logger.info(
        {
          requestId,
          model: routeSelection,
          code: explicitRefusal.code,
          routeCode: routeDecision.code,
        },
        '[model-policy] explicitly requested model refused by workspace policy',
      );
      return { ok: false, response: modelPolicyDenialResponse(explicitRefusal) };
    }
    if (
      trainingOptOut &&
      resolveAutoRoute({ ...baseRoutingRequest, noTrainingOnly: false }).status === 'selected'
    ) {
      return selectionIsNamed
        ? modelMayTrainRefusal(healthSpacePromise, googleUserDataPromise)
        : noTrainingModelUnavailable(await googleUserDataPromise);
    }
    if (routeDecision.code === 'model_not_available_in_region') {
      return { ok: false, response: modelNotAvailableInRegionResponse() };
    }
    // Routing refuses a named model the plan does not include before the plan
    // check below runs, so name the plan here rather than a generic refusal.
    if (
      routeDecision.code === 'explicit_model_ineligible' &&
      !ownership.selectedRouteId &&
      !freeTrialEnabled &&
      selectionIsNamed &&
      !checkModelTierAccess(chatRequest.model, modelPlan)
    ) {
      return {
        ok: false,
        response: modelNotOnPlanResponse(chatRequest.model, baseRoutingRequest),
      };
    }
    logger.warn(
      {
        userId,
        requestId,
        requestedModel,
        taskType: resolvedTaskType,
        routeCode: routeDecision.code,
        reasons: routeDecision.reasons,
      },
      'Managed Web model route unavailable',
    );
    if (!ownership.selectedRouteId && stoppedByOperatorSwitch(baseRoutingRequest)) {
      return { ok: false, response: modelRoutePausedResponse(chatRequest.model) };
    }
    const autoReason =
      selectionIsNamed || ownership.selectedRouteId
        ? null
        : describeAutoRefusal(
            baseRoutingRequest,
            autoNeedsProprietaryShare(baseRoutingRequest)
              ? await readProprietaryShareResetAt({
                  db: (await scopedDbPromise).db,
                  userId,
                  planTier: subscription.plan_tier,
                })
              : null,
          );
    return {
      ok: false,
      response: modelRouteUnavailableResponse(
        Boolean(ownership.selectedRouteId),
        chatRequest.model,
        autoReason,
      ),
    };
  }

  const { movedFromModel, movedReason } = autoModelMove(
    requestedModel,
    routeAffinity,
    routeDecision,
  );

  if (isAutoModeModelId(requestedModel) && routeAffinity?.modelKey) {
    const switchedModel = movedFromModel !== null;
    logger.info(
      {
        userId,
        requestId,
        conversationId: chatRequest.conversation_id,
        routeReason: routeDecision.reason,
        priorModelKey: routeAffinity.modelKey,
        resolvedModelKey: routeDecision.modelKey,
        switchedModel,
        ...(switchedModel
          ? {
              cacheAssessment: assessModelSwitchCache({
                priorModelId: routeAffinity.modelKey,
                nextModelId: routeDecision.modelKey,
                priorTurnCount: routingHistory.length,
              }),
            }
          : {}),
      },
      'Auto route decision for a continuing conversation',
    );
  }

  if (routeDecision.harnessId.endsWith('/media')) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: 'This request requires the managed media-generation endpoint.',
            type: 'invalid_request_error',
            code: 'model_route_requires_media_dispatch',
          },
        },
        { status: 422 },
      ),
    };
  }

  chatRequest.model = routeDecision.modelKey;
  // The route this turn dispatches on: the admitted decision, or the economy
  // route the credit downgrade below admits in its place.
  let servedRoute: SelectedAutoRoute = routeDecision;
  // Free Auto was answered away from the plan's own model before any provider was
  // called. Failover's disclosure carries it, so the answer names its model.
  const freeAutoMoved = freeAuto && !freeLanePlan && chatRequest.model !== requestedModel;
  const freeAutoFallbacks =
    freeAuto && !freeLanePlan ? buildFailoverRoutes(servedRoute.fallbacks) : [];
  // Read here and awaited at the plan below, so it adds no wait of its own.
  const providersPausedForFreePromise =
    freeAutoFallbacks.length > 0
      ? scopedDbPromise.then((scoped) =>
          providersPausedForFree(scoped.db, {
            userId,
            providers: [...new Set(freeAutoFallbacks.map(dispatchProviderForSelectedRoute))],
          }),
        )
      : Promise.resolve<ReadonlySet<string>>(new Set());
  providersPausedForFreePromise.catch(() => {});

  // The workspace administrator's model policy, checked AFTER auto-routing has
  // resolved. Checking the requested model instead would let a blocked model be
  // reached by asking for `auto` and having the router pick it, a bypass that
  // no amount of picker filtering closes.
  // The scoped handle already resolved the active workspace, including the
  // x-agi-organization-id override. Re-resolving here would add a second round
  // trip to the hot path for an answer already in hand.
  // Both provider identities, spelled out at the call site: the VENDOR the
  // catalog says owns this model and, separately, the TRANSPORT the dispatch
  // layer resolved. See `resolveProviderIdentities` for why one string was not
  // enough, and the evaluator for what each identity is allowed to decide.
  //
  // Evaluated against the snapshot the RESOLVER already answered to, not a
  // second read: the router refuses a governed candidate during admission, so
  // this gate is the belt to that braces, and it must not be able to disagree
  // with the plan by reading a row that changed in between. An explicit model
  // selection the resolver admitted for other reasons still stops here.
  const primaryIdentities = resolveProviderIdentities(chatRequest.model, routeDecision.routeId);
  const modelAccess = evaluateRouteAccess(workspaceModelPolicy, {
    provider: primaryIdentities.vendor,
    transportProvider: primaryIdentities.transport,
    modelId: chatRequest.model,
    route: routeDecision.routeId ? routeDimensionsOf(routeDecision.routeId) : null,
  });
  if (!modelAccess.allowed) {
    logger.info(
      {
        requestId,
        provider: primaryIdentities.vendor,
        model: chatRequest.model,
        code: modelAccess.code,
      },
      '[model-policy] model refused by workspace policy',
    );
    return { ok: false, response: modelPolicyDenialResponse(modelAccess) };
  }

  const scopedForPolicy = await scopedDbPromise;

  if (requestedModel !== chatRequest.model) {
    logger.info(
      {
        userId: userId,
        requestedModel,
        resolvedModel: chatRequest.model,
        taskType: resolvedTaskType,
        taskConfidence: classifierResult.confidence,
        tier: subscription.plan_tier,
      },
      'Auto model resolved to actual model',
    );
  }

  const resolvedModelCaps = getModelMetadataById(chatRequest.model)?.capabilities;
  if (turnCarriesImagesTheModelCannotRead(chatRequest.messages, resolvedModelCaps)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: 'The selected model cannot read images. Choose a vision-capable model.',
            type: 'invalid_request_error',
            code: 'model_no_vision',
          },
        },
        { status: 400 },
      ),
    };
  }
  const detailRefusal = unsupportedImageDetail(chatRequest.messages, chatRequest.model);
  if (detailRefusal) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: imageDetailRefusalMessage(detailRefusal),
            type: 'invalid_request_error',
            code: 'image_detail_unsupported',
          },
        },
        { status: 400 },
      ),
    };
  }
  const imageLimit = maxImagesPerRequest(chatRequest.model, routeDecision.harnessId);
  if (imageLimit !== null && countImageParts(chatRequest.messages) > imageLimit) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: `This model takes up to ${imageLimit.toLocaleString('en-US')} images. Remove some or split the request.`,
            type: 'invalid_request_error',
            code: 'too_many_images',
          },
        },
        { status: 400 },
      ),
    };
  }
  if (chatRequest.n !== undefined && chatRequest.n > 1) {
    return unsupportedParameterResponse(
      'n',
      'This API returns one completion per request. Send one request for each completion instead.',
    );
  }
  const requestParameters = requestedParameters(chatRequest);
  const unsupportedParameter = unsupportedRequestParameter(
    requestParameters,
    chatRequest.model,
    routeDecision.harnessId,
  );
  if (unsupportedParameter) {
    return unsupportedParameterResponse(
      unsupportedParameter,
      `The selected model does not accept ${unsupportedParameter}. Remove it or choose a model that does.`,
    );
  }

  if (wantsJsonObject(chatRequest.response_format)) {
    applyJsonObjectMode(chatRequest, dynamicSystemMessageRefs);
  }
  if (wantsJsonSchema(chatRequest.response_format) && chatRequest.response_format?.json_schema) {
    if (resolvedModelCaps?.json !== true) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message:
                'The selected model does not support structured output. Choose a model that does, or use response_format json_object.',
              type: 'invalid_request_error',
              code: 'model_no_structured_output',
            },
          },
          { status: 400 },
        ),
      };
    }
    applyStaticSystemDirective(
      chatRequest,
      dynamicSystemMessageRefs,
      jsonSchemaDirective(chatRequest.response_format.json_schema),
      (existing, directive) => `${existing}\n\n${directive}`,
    );
  }

  const researchPlanRefusal = getResearchPlanRefusal(chatRequest.research, turnPlan);
  if (researchPlanRefusal) return researchPlanRefusal;
  let cloudExecutionSwitchedOff = false;
  let imagesSwitchedOff = false;
  let webSearchSwitchedOff = false;
  const webSearchAsked = chatRequest.web_search === true || chatRequest.web_fetch === true;
  const imageCardsAsked =
    chatRequest.x_interactive_cards?.supported.includes(IMAGE_CARD_KIND) === true;
  // Who the operator switches are read for. The tool loop reads them again
  // when a switchable tool runs, so a call the turn did not offer stays off.
  const killSwitchSubject = buildFlagSubject(request, {
    userId,
    workspaceId: (await scopedDbPromise).organizationId,
    role: null,
    plan: subscription.plan_tier,
    surface: chatSurface,
  });
  if (
    chatRequest.research === true ||
    chatRequest.work_mode === 'agiwork' ||
    chatRequest.code_execution === true ||
    webSearchAsked ||
    imageCardsAsked
  ) {
    if (chatRequest.work_mode === 'agiwork') {
      await assertCapabilityAvailable(killSwitchSubject, WORK_CAPABILITY, 'Multi-step tasks');
    }
    if (chatRequest.research === true) {
      await assertCapabilityAvailable(killSwitchSubject, 'canUseDeepResearch', 'Deep Research');
    }
    if (
      chatRequest.research === true ||
      (webSearchRequestedByCaller && chatRequest.work_mode !== 'agiwork')
    ) {
      await assertCapabilityAvailable(killSwitchSubject, 'canUseWebSearch', 'Web search');
    }
    const gate = await readKillSwitchGate(killSwitchSubject).catch((gateError: unknown) => {
      logger.error(
        { error: gateError, userId },
        'Kill-switch gate unreadable; switchable turn tools are withheld',
      );
      return null;
    });
    cloudExecutionSwitchedOff = gate?.capabilityAllowed('canUseCloudExecution') !== true;
    imagesSwitchedOff = gate?.capabilityAllowed('canUseImages') !== true;
    webSearchSwitchedOff = gate?.capabilityAllowed('canUseWebSearch') !== true;
  }
  const researchMode = researchModeAllowed(
    chatRequest,
    resolvedModelCaps,
    getModelMetadataById(chatRequest.model)?.contextWindow,
  );
  if (researchMode) {
    applyResearchMode(chatRequest, dynamicSystemMessageRefs, rolloutInputs.promptVariants);
  }
  if (webSearchSwitchedOff) {
    chatRequest.web_search = false;
    chatRequest.web_fetch = false;
  }
  // The paired browser on a desktop is bound by the same website rules as
  // web search and fetch, so a turn that may drive it reads them too.
  const drivesDeviceBrowser =
    deviceHost?.capabilities.some((capability) => capability.startsWith('browser.')) === true;
  const workspaceWebDomainPolicy =
    chatRequest.web_search || chatRequest.web_fetch || researchMode || drivesDeviceBrowser
      ? await scopedDbPromise.then((scoped) =>
          readWorkspaceWebDomainPolicy(scoped.db, scoped.organizationId),
        )
      : null;
  const narrowedDomainPolicy = resolveTurnWebDomainPolicy({
    workspace: workspaceWebDomainPolicy,
    agent: ownership.agentTurn
      ? {
          name: ownership.agentTurn.config.name,
          allow: ownership.agentTurn.config.allowedWebDomains,
          deny: ownership.agentTurn.config.blockedWebDomains,
        }
      : null,
    request: {
      allow: chatRequest.research_sources?.allow_domains,
      deny: chatRequest.research_sources?.deny_domains,
    },
  });
  if (!narrowedDomainPolicy.ok) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: narrowedDomainPolicy.message,
            type: 'invalid_request_error',
            code: narrowedDomainPolicy.code,
          },
        },
        { status: 403 },
      ),
    };
  }
  const webSearchDomainPolicy = narrowedDomainPolicy.policy;
  // The user asked for Deep Research and the routed model cannot do it, so the
  // research loop will not run and the turn says so, as
  // `codeExecutionUnavailable` does for code execution.
  const researchUnavailable = chatRequest.research === true && !researchMode;
  let accountLockdownRead: Promise<boolean | null> | undefined;
  const readAccountLockdown = (): Promise<boolean | null> =>
    (accountLockdownRead ??= scopedDbPromise.then(({ db }) => readLockdown(db, userId)));
  const [toolApprovalPolicy, toolLockdown]: readonly [ToolApprovalPolicy | undefined, boolean] =
    chatRequest.web_search || chatRequest.web_fetch || chatRequest.code_execution
      ? await timePhase(CHAT_TURN_PHASE.toolPermissions, async () => {
          const { db } = await scopedDbPromise;
          return Promise.all([
            // The effective level: the strictest of the agent's, the account's
            // and the workspace's, so an agent can tighten the native choice.
            loadToolApprovalPolicy(
              db,
              userId,
              agentToolApprovalContext(ownership.agentTurn, options.attendance ?? 'attended'),
            ),
            readAccountLockdown().then((lockdown) => lockdown !== false),
          ]);
        })
      : [undefined, false];
  const nativeToolPermitted = (gatedTwin: string): boolean =>
    toolApprovalPolicy !== undefined &&
    hostedToolRunsUnasked(toolApprovalPolicy, gatedTwin, toolLockdown);

  if (researchMode && toolLockdown) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message:
              'Lockdown mode turns off web tools, and Deep Research needs them. Turn Lockdown mode off in Settings to run it.',
            type: 'invalid_request_error',
            code: 'lockdown_blocks_research',
          },
        },
        { status: 403 },
      ),
    };
  }

  if (
    !freeTrialEnabled &&
    selectionIsNamed &&
    !checkModelTierAccess(chatRequest.model, modelPlan)
  ) {
    return {
      ok: false,
      response: modelNotOnPlanResponse(chatRequest.model, baseRoutingRequest),
    };
  }

  if (trainingOptOut && selectionIsNamed && !modelKeepsInputsOutOfTraining(chatRequest.model)) {
    return modelMayTrainRefusal(healthSpacePromise, googleUserDataPromise);
  }

  const preSkillMessageCount = chatRequest.messages.length;
  let selectedSkill: Skill | null = null;
  let skillOffer: ImplicitManagedSkillOffer = NO_IMPLICIT_SKILL_OFFER;
  const loadSkillInstallOverrides = (): Promise<SkillInstallOverrides> =>
    skillInstallOverridesPromise;
  const loadSkillCatalog = async (
    options: { includeNetworkBackedDirectorySkills?: boolean } = {},
  ): Promise<Skill[]> =>
    (
      await loadSelectableSkillCatalog({
        db: (await scopedDbPromise).db,
        organizationId: (await scopedDbPromise).organizationId,
        userId,
        loadEnabledPluginIds,
        loadInstallOverrides: loadSkillInstallOverrides,
        pluginsAllowed,
        ...options,
      })
    ).filter((skill) => agentAllowsSkill(ownership.agentTurn?.config ?? null, skill.name));
  const webSearchToolOfferPolicy = webSearchToolOfferPolicyFor({
    model: chatRequest.model,
    planTier: turnPlan,
  });
  const ambientToolsAllowed = webSearchToolOfferPolicy !== 'required_only';
  if (chatRequest.skill_name) {
    const requestedSkillName = chatRequest.skill_name;
    let managedSkillCatalog: Skill[];
    try {
      managedSkillCatalog = await timePhase(CHAT_TURN_PHASE.skillCatalog, loadSkillCatalog);
    } catch (error) {
      if (error instanceof SkillCatalogUnavailableError) {
        return {
          ok: false,
          response: NextResponse.json(
            {
              error: {
                message: error.message,
                type: 'server_error',
                code: 'skill_catalog_unavailable',
              },
            },
            { status: 503 },
          ),
        };
      }
      throw error;
    }
    if (resolvedModelCaps?.tools === false) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message: 'The selected model cannot load skills. Choose a tool-capable model.',
              type: 'invalid_request_error',
              code: 'skill_model_unsupported',
              param: 'model',
            },
          },
          { status: 422 },
        ),
      };
    }
    const selection = applyManagedSkillSelection(chatRequest, managedSkillCatalog);
    selectedSkill = managedSkillCatalog.find((skill) => skill.name === requestedSkillName) ?? null;
    if (!selection.ok) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message: selection.message,
              type: 'invalid_request_error',
              code: selection.code,
              param: 'skill_name',
            },
          },
          { status: 422 },
        ),
      };
    }
  } else if (!workspaceControls || workspaceControls.featureAccess.skills) {
    skillOffer = await timePhase(CHAT_TURN_PHASE.skillCatalog, () =>
      applyImplicitManagedSkillOffer(chatRequest, {
        prompt: lastUserText,
        surface: chatSurface,
        toolsCapable: resolvedModelCaps?.tools !== false,
        preloadFormatSkill: modelNeedsPreloadedFormatSkill(resolvedModelCaps),
        loadCatalog: () => loadSkillCatalog({ includeNetworkBackedDirectorySkills: false }),
      }),
    );
    if (skillOffer.turnMessage) {
      dynamicSystemMessageRefs.set(skillOffer.turnMessage as object, 'developer');
    }
    if (skillOffer.preloaded.length > 0) {
      logger.info(
        { requestId, userId, preloadedSkills: skillOffer.preloaded },
        '[skills] preloaded format skills for a model that does not chain tool calls',
      );
    }
  }
  if (chatRequest.skill_name && chatRequest.messages.length > preSkillMessageCount) {
    dynamicSystemMessageRefs.set(chatRequest.messages[0] as object, 'developer');
  }

  // A follow-up such as "edit that document and save it as v2" names no format,
  // so the wording alone never offered the office tool, and the edit path took
  // only this turn's attachments. The conversation's own record decides: when it
  // holds an office file the assistant made, the tool is offered with that file
  // as an edit source, as ChatGPT and Claude edit a file they made a turn before.
  // The wording only decides whether to force the tool; whenever the tool may
  // be offered at all (asked for, or a skill on this turn can add it), the
  // listing runs, so a skill-discovered tool also gets the earlier files.
  const forcesOfficeTool =
    chatRequest.office_creation === undefined && asksToChangeEarlierOfficeFile(lastUserText);
  const continuingFileWork =
    chatRequest.office_creation === undefined &&
    chatRequest.stream === true &&
    resolvedModelCaps?.tools !== false &&
    continuesOfficeFileWork(chatRequest.messages, lastUserIndex, lastUserText);
  const mayOfferOfficeTool =
    chatRequest.office_creation === true ||
    forcesOfficeTool ||
    continuingFileWork ||
    skillOffer.indexNeedsOfficeFileTool ||
    (selectedSkill !== null &&
      skillRequiredTools(selectedSkill).includes(MANAGED_OFFICE_FILE_TOOL_NAME));
  const earlierOfficeFileScope = async () => {
    const scoped = await scopedDbPromise;
    return {
      db: scoped.db,
      userId,
      organizationId: scoped.organizationId ?? null,
      conversationId: chatRequest.conversation_id!,
    };
  };
  const earlierOfficeFiles =
    chatRequest.conversation_id &&
    !conversationIsTemporary &&
    chatRequest.stream === true &&
    resolvedModelCaps?.tools !== false &&
    mayOfferOfficeTool
      ? await earlierOfficeFileScope()
          .then(listEarlierOfficeFiles)
          .catch((error: unknown) => {
            logger.warn(
              { error, requestId },
              '[office] earlier files in this conversation could not be listed',
            );
            return [] as EarlierOfficeFile[];
          })
      : [];
  if (forcesOfficeTool && earlierOfficeFiles.length > 0) {
    chatRequest.office_creation = true;
  }
  let carriesEarlierOfficeFile = false;
  if (
    changesEarlierOfficeFile(lastUserText, earlierOfficeFiles, {
      followsFileWork: continuesOfficeFileWork(chatRequest.messages, lastUserIndex, lastUserText),
      bringsOfficeFile: turnAttachments.some(
        (attachment) => officeDocumentKind(attachment.filename, attachment.mimeType) !== null,
      ),
    })
  ) {
    const currentText = await earlierOfficeFileScope()
      .then((scope) => currentTextOfEarlierOfficeFile(scope, earlierOfficeFiles, lastUserText))
      .catch((error: unknown) => {
        logger.warn(
          { error, requestId },
          '[office] an earlier file in this conversation could not be read for a change',
        );
        return null;
      });
    if (currentText !== null) {
      chatRequest.messages.unshift({ role: 'system', content: currentText });
      dynamicSystemMessageRefs.set(chatRequest.messages[0] as object, 'untrusted_context');
      carriesEarlierOfficeFile = true;
    }
  }

  if (chatRequest.office_creation) {
    if (!chatRequest.stream) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message: 'Office file creation requires a streaming chat request.',
              type: 'invalid_request_error',
              code: 'office_creation_stream_required',
              param: 'stream',
            },
          },
          { status: 422 },
        ),
      };
    }
    if (resolvedModelCaps?.tools === false) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error: {
              message:
                'The selected model cannot create Office files. Choose a tool-capable model.',
              type: 'invalid_request_error',
              code: 'office_creation_model_unsupported',
              param: 'model',
            },
          },
          { status: 422 },
        ),
      };
    }
    applyManagedOfficeFileCreation(chatRequest, turnAttachments, {
      earlierFiles: earlierOfficeFiles,
    });
  } else if (continuingFileWork) {
    applyManagedOfficeFileCreation(chatRequest, turnAttachments, {
      earlierFiles: earlierOfficeFiles,
      continuingFileWork: true,
    });
  }
  const selectedSkillDiscovery = withDiscoverableOfficeFileTool(chatRequest, chatRequest.tools, {
    skillNeedsOfficeFileTool:
      selectedSkill !== null &&
      skillRequiredTools(selectedSkill).includes(MANAGED_OFFICE_FILE_TOOL_NAME),
    toolsCapable: resolvedModelCaps?.tools !== false,
    attachments: turnAttachments,
    earlierFiles: earlierOfficeFiles,
  });
  if (selectedSkillDiscovery.added) {
    chatRequest.tools = selectedSkillDiscovery.tools as ChatCompletionRequest['tools'];
  }
  let officeFileToolDeferred = selectedSkillDiscovery.added;

  const skillRequirement = selectedSkillRequirementFailure(
    selectedSkill,
    new Set((chatRequest.tools ?? []).map((tool) => tool.function.name)),
  );
  if (skillRequirement) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: skillRequirement.message,
            type: 'invalid_request_error',
            code: skillRequirement.code,
            param: 'skill_name',
          },
        },
        { status: 422 },
      ),
    };
  }

  const stableTools = ambientToolsAllowed && stableTurnToolsEnabled();
  // Work tells the model to call a tool before every reply, so a card it can
  // always reach gets called to satisfy that rule rather than the request.
  const stableCardTools = stableTools && chatRequest.work_mode !== 'agiwork';
  const placesAvailable =
    placesBackendConfigured() &&
    (!freeTrialEnabled || fitsFreeTrialWindow(placesSearchMicrousdPerCall()));
  const placesRequirement = resolvePlacesRequirement({
    userMessage: lastUserText,
    toolsCapable: (resolvedModelCaps?.tools ?? true) && turnToolProhibition?.allTools !== true,
    stream: chatRequest.stream,
    backendConfigured: placesAvailable,
  });

  const itineraryOffer = applyItineraryToolCapability(chatRequest, {
    surface: chatSurface,
    toolsCapable: resolvedModelCaps?.tools ?? true,
    userMessage: lastUserText,
    stableTools: stableCardTools,
  });
  const itineraryOffered =
    itineraryOffer?.fitsTurn === true && (!stableCardTools || asksForItinerary(lastUserText));

  const mapSearchOffer = applyMapSearchCardCapability(chatRequest, {
    surface: chatSurface,
    toolsCapable: resolvedModelCaps?.tools ?? true,
    userMessage: lastUserText,
    placesSearchOffered: placesRequirement.offered || itineraryOffered,
    stableTools: stableCardTools,
  });

  applyTranslationToolCapability(chatRequest, {
    surface: chatSurface,
    toolsCapable: (resolvedModelCaps?.tools ?? true) && turnToolProhibition?.allTools !== true,
    userMessage: lastUserText,
    stableTools: stableCardTools,
  });

  applyTimeToolCapability(chatRequest, {
    surface: chatSurface,
    toolsCapable: (resolvedModelCaps?.tools ?? true) && turnToolProhibition?.allTools !== true,
    userMessage: lastUserText,
    stableTools: stableCardTools,
  });

  applyCurrencyToolCapability(chatRequest, {
    surface: chatSurface,
    toolsCapable: (resolvedModelCaps?.tools ?? true) && turnToolProhibition?.allTools !== true,
    userMessage: lastUserText,
    stableTools: stableCardTools,
  });

  applyQuizToolCapability(chatRequest, {
    surface: chatSurface,
    toolsCapable: (resolvedModelCaps?.tools ?? true) && turnToolProhibition?.allTools !== true,
    userMessage: lastUserText,
    stableTools: stableCardTools,
  });

  applyStockQuoteToolCapability(chatRequest, {
    surface: chatSurface,
    toolsCapable: (resolvedModelCaps?.tools ?? true) && turnToolProhibition?.allTools !== true,
    userMessage: lastUserText,
    stableTools: stableCardTools,
  });

  applyWeatherToolCapability(chatRequest, {
    surface: chatSurface,
    toolsCapable: (resolvedModelCaps?.tools ?? true) && turnToolProhibition?.allTools !== true,
    userMessage: lastUserText,
    stableTools: stableCardTools,
  });

  applyMemoryToolCapability(chatRequest, {
    surface: chatSurface,
    toolsCapable: resolvedModelCaps?.tools ?? true,
    memoryEnabled: managedMemoryPolicy.enabled,
    isTemporary: conversationIsTemporary,
    ambientToolsAllowed,
    userMessage: lastUserText,
    stableTools,
  });

  applyFileSearchToolCapability(chatRequest, {
    surface: chatSurface,
    toolsCapable: resolvedModelCaps?.tools ?? true,
    isTemporary: conversationIsTemporary,
    projectHasKnowledgeFiles: ownership.projectHasKnowledgeFiles,
    ambientToolsAllowed,
  });
  if (
    largeFiles.length > 0 &&
    chatRequest.stream &&
    (resolvedModelCaps?.tools ?? true) &&
    ambientToolsAllowed &&
    AMBIENT_TOOL_SURFACES.has(chatSurface) &&
    turnToolProhibition?.allTools !== true
  ) {
    chatRequest.tools = [
      ...(chatRequest.tools ?? []).filter((tool) => !isFileSearchTool(tool.function.name)),
      ...fileSearchToolDefinitions({ largeFileTurn: true }),
    ];
  }

  const ambientToolSurface = {
    surface: chatSurface,
    toolsCapable: resolvedModelCaps?.tools ?? true,
    isTemporary: conversationIsTemporary,
    ambientToolsAllowed,
  };
  // The plan list reads reachability without the Free search-cost policy, which
  // only keeps the tool off; dropping it there would hide that a paid plan adds schedules.
  const schedulesReachable =
    scheduleToolSurfaceEligible(chatRequest, {
      ...ambientToolSurface,
      ambientToolsAllowed: true,
    }) &&
    (await buildWorkspaceFeatureGateResponse(userId, request, 'schedules', chatSurface)) === null;
  const schedulesOnTurn = schedulesReachable && ambientToolsAllowed;
  const scheduleOffer = applyScheduleToolCapability(chatRequest, {
    ...ambientToolSurface,
    userMessage: lastUserText,
    stableTools,
    schedulesAllowed:
      schedulesOnTurn &&
      !planWithholdsScheduleTool(subscription.plan_tier, {
        variants: rolloutInputs.promptVariants,
      }),
  });

  const pluginDraftOffer = applyPluginDraftToolCapability(chatRequest, {
    ...ambientToolSurface,
    userMessage: lastUserText,
    stableTools,
    pluginDraftsAllowed:
      userSkillAuthoringEnabled() &&
      pluginDraftToolSurfaceEligible(chatRequest, ambientToolSurface) &&
      (await buildWorkspaceFeatureGateResponse(userId, request, 'plugins', chatSurface)) === null &&
      (await buildWorkspaceFeatureGateResponse(userId, request, 'skills', chatSurface)) === null,
  });

  const lastUserContent = lastUserMsg?.content;
  const clarifyOffer = applyClarifyCardCapability(chatRequest, {
    surface: chatSurface,
    toolsCapable: resolvedModelCaps?.tools ?? true,
    userMessage: lastUserText,
    hasAttachment:
      Array.isArray(lastUserContent) && lastUserContent.some((part) => part.type !== 'text'),
    stableTools,
  });

  applyAnswerUiCapability(chatRequest, { toolsCapable: resolvedModelCaps?.tools ?? true });

  const originalModel = freeAutoMoved ? requestedModel : chatRequest.model;
  let usedFallback = freeAutoMoved;
  let fallbackReason: string | undefined = freeAutoMoved ? 'managed_failover' : undefined;

  // Dispatch is the route admission chose, never a substitute for it. A route
  // whose provider holds no key here fails at dispatch with
  // `provider_not_configured`; it is not sent through a gateway nobody
  // admitted (policy verification W4).
  let provider = dispatchProviderForSelectedRoute(servedRoute);

  // Attribution only. Metering reads the model and the turn, never a slot lookup.
  const resolvedSlot: RoutingSlot | null = getSlotForModel(chatRequest.model);
  // Re-read after any credit fallback below, so the flag follows the model reserved.
  let isFlagshipRequest = isFlagshipModel(chatRequest.model);
  let quotaFeature: QuotaFeature = turnQuotaFeature({ model: chatRequest.model, deviceHost });
  let computerUseWithheld: string | null = null;

  let quotaWarningHeader: string | null = null;
  let computerUseSoftCapWarning: string | null = null;

  const providerBaseUrlEnvMap: Record<string, string> = {
    openai: 'OPENAI_BASE_URL',
    qwen: 'QWEN_US_BASE_URL',
    deepseek: 'DEEPSEEK_BASE_URL',
    moonshot: 'MOONSHOT_BASE_URL',
    anthropic: 'ANTHROPIC_BASE_URL',
    xai: 'XAI_BASE_URL',
    perplexity: 'PERPLEXITY_BASE_URL',
    zhipu: 'ZHIPU_BASE_URL',
    google: 'GOOGLE_BASE_URL',
  };
  const baseUrlEnvKey = providerBaseUrlEnvMap[provider.toLowerCase()];
  const customBaseUrl = baseUrlEnvKey ? process.env[baseUrlEnvKey] : undefined;

  if (customBaseUrl) {
    try {
      validateProviderBaseUrl(customBaseUrl);
    } catch (err) {
      if (err instanceof EgressPolicyError) {
        logger.warn(
          { provider, customBaseUrl, model: chatRequest.model },
          'Egress policy blocked custom provider base URL',
        );
        return {
          ok: false,
          response: NextResponse.json(
            {
              error: {
                message: 'Provider endpoint not in approved egress allowlist',
                type: 'invalid_request_error',
                code: 'egress_blocked',
              },
            },
            { status: 403 },
          ),
        };
      }
    }
  }

  const lengthRefusal = messageLengthRefusal(
    chatRequest.messages,
    Boolean(chatRequest.conversation_id),
  );
  if (lengthRefusal) {
    return {
      ok: false,
      response: NextResponse.json(
        { error: { message: lengthRefusal, type: 'invalid_request_error' } },
        { status: 400 },
      ),
    };
  }

  const rawPromptTokens = rawManagedPromptTokens(chatRequest);
  const promptTokensFor = (model: string) => managedPromptTokensFor(rawPromptTokens, model);
  let estimatedPromptTokens = promptTokensFor(chatRequest.model);

  const providerLower = provider.toLowerCase();

  if (chatRequest.web_search && !chatRequest.stream && webSearchNeedsGenericTool(providerLower)) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message:
              'Web search on this provider requires a streaming chat request. Set stream: true.',
            type: 'invalid_request_error',
            code: 'web_search_stream_required',
            param: 'stream',
          },
        },
        { status: 422 },
      ),
    };
  }
  if (
    chatRequest.web_fetch &&
    !chatRequest.stream &&
    !(providerLower === 'anthropic' && modelHasNativeAnthropicWebFetch(chatRequest.model))
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: 'Web fetch on this model requires a streaming chat request. Set stream: true.',
            type: 'invalid_request_error',
            code: 'web_fetch_stream_required',
            param: 'stream',
          },
        },
        { status: 422 },
      ),
    };
  }
  // Anthropic's own page fetch runs inside the provider's turn, where the
  // injection check never sees it, and its documentation warns against it where
  // untrusted input meets sensitive data. A chat that already holds outside
  // content gets the gated `url_fetch` instead.
  const turnCarriesUntrustedContent =
    attachmentAssetIds.length > 0 ||
    ownership.storedOutsideContent === true ||
    recalledChatsInContext ||
    memoryFromOutsideContent ||
    chatRequest.messages.some(
      (message) => dynamicSystemMessageRefs.get(message) === 'untrusted_context',
    ) ||
    hasUntrustedContext({}, chatRequest.messages);
  const nativeFetchPermitted = nativeToolPermitted(URL_FETCH_TOOL) && !turnCarriesUntrustedContent;
  const unstreamedToolNeedingApproval = chatRequest.stream
    ? undefined
    : [
        {
          requested: webSearchRequestedByCaller,
          permitted: nativeToolPermitted(WEB_SEARCH_TOOL),
          label: 'Web search',
          code: 'web_search_stream_required',
        },
        {
          requested: chatRequest.web_fetch === true,
          permitted: nativeFetchPermitted,
          label: 'Web fetch',
          code: 'web_fetch_stream_required',
        },
        {
          requested: chatRequest.code_execution === true,
          permitted: nativeToolPermitted(EXECUTE_CODE_TOOL),
          label: 'Code execution',
          code: 'code_execution_stream_required',
        },
      ].find((tool) => tool.requested && !tool.permitted);
  if (unstreamedToolNeedingApproval) {
    return {
      ok: false,
      response: toolLockdown
        ? NextResponse.json(
            {
              error: {
                message: `${unstreamedToolNeedingApproval.label} is off while Lockdown mode is on for this account.`,
                type: 'invalid_request_error',
                code: 'lockdown_tool_unavailable',
              },
            },
            { status: 403 },
          )
        : NextResponse.json(
            {
              error: {
                message: `${unstreamedToolNeedingApproval.label} needs approval under this account's tool approval setting or because the chat holds outside content, and only a streaming request can ask for it. Set stream: true.`,
                type: 'invalid_request_error',
                code: unstreamedToolNeedingApproval.code,
                param: 'stream',
              },
            },
            { status: 422 },
          ),
    };
  }

  const fastRefusal =
    chatRequest.speed === 'fast'
      ? fastModeRefusal({
          model: chatRequest.model,
          modelOffersFast: fastTierFor(providerLower, chatRequest.model) !== null,
          paidPlan: !isFreePlanTier(subscription.plan_tier) && !freeTrialEnabled && !freeLanePlan,
          workspaceAllowsFast: workspaceControls
            ? workspaceControls.featureAccess.fast_mode === true
            : true,
        })
      : null;
  if (fastRefusal) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: fastRefusal.message,
            type: 'invalid_request_error',
            code: 'fast_mode_unavailable',
            param: 'speed',
          },
        },
        { status: fastRefusal.status },
      ),
    };
  }
  if (
    chatRequest.speed === 'fast' &&
    !(await usageCreditsEnabled((await scopedDbPromise).db, userId))
  ) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: 'Fast mode uses credits. Turn them on in Settings > Billing.',
            type: 'invalid_request_error',
            code: 'extra_usage_required',
            param: 'speed',
          },
        },
        { status: 402 },
      ),
    };
  }
  let fastTier =
    chatRequest.speed === 'fast' ? fastTierFor(providerLower, chatRequest.model) : null;

  const requestedEffort = clampReasoningEffort(
    resolveRequestEffort(
      providerLower,
      chatRequest.model,
      chatRequest.effort,
      subscription.plan_tier,
    ),
    workspaceControls?.maxReasoningEffort ?? null,
  );
  const effectiveEffort = resolveTurnEffort({
    requested: requestedEffort,
    modelId: chatRequest.model,
    taskType: resolvedTaskType,
    answerDepth: planResponseBudget({ message: lastUserText, taskType: resolvedTaskType }).depth,
    messageChars: lastUserText.length,
    enabled: process.env['AGI_EFFORT_AS_CEILING'] !== '0',
    deepWork:
      researchMode ||
      chatRequest.work_mode === 'agiwork' ||
      chatRequest.research === true ||
      turnAttachments.length > 0 ||
      currentTurnTaskType !== resolvedTaskType,
  });
  let thinkingConfig: ReturnType<typeof buildThinkingConfig>;
  try {
    thinkingConfig = buildThinkingConfig({
      provider: providerLower,
      model: chatRequest.model,
      explicitThinking: chatRequest.thinking,
      thinkingMode: chatRequest.thinking_mode,
      effort: effectiveEffort,
    });
  } catch (error) {
    return {
      ok: false,
      response: NextResponse.json(
        {
          error: {
            message: error instanceof Error ? error.message : 'Invalid thinking configuration.',
            type: 'invalid_request_error',
            code: 'invalid_thinking_configuration',
            param: 'thinking_mode',
          },
        },
        { status: 422 },
      ),
    };
  }

  const responseBudget =
    chatSurface === 'api' || !adaptiveResponseBudgetEnabled
      ? null
      : planResponseBudget({
          message: lastUserText,
          taskType: resolvedTaskType,
          apiResponseFormat:
            wantsJsonObject(chatRequest.response_format) ||
            wantsJsonSchema(chatRequest.response_format)
              ? 'json_object'
              : null,
          requestedMaxOutputTokens,
          modelMaxOutputTokens: resolveMaxOutputTokens(chatRequest.model),
          modelMinimumOutputTokens: getModelMetadataById(chatRequest.model)
            ?.responseBudgetFloorTokens,
          semanticAssessment: semanticResponseAssessment.assessment,
        });
  const answerTokens =
    responseBudget?.outputTokenBudget ??
    requestedMaxOutputTokens ??
    resolveMaxOutputTokens(chatRequest.model);
  const freeTurn = freeTrialEnabled || freeLanePlan !== null || isFreePlanTier(turnPlan);
  const reasoningOutput = reasoningOutputRoomFor({
    callerSetOutputCap: requestedMaxOutputTokens !== undefined,
    freeTurn,
    effort: effectiveEffort,
    thinking: thinkingConfig,
  });
  const webAllowance = resolveTurnWebAllowance({
    researchMode,
    agiWork: chatRequest.work_mode === 'agiwork',
    freeTurn,
    effort: requestedEffort,
    researchTask:
      chatRequest.research === true ||
      currentTurnTaskType === 'research' ||
      resolvedTaskType === 'research',
  });
  const turnOutputTokensFor = (model: string): number =>
    reasoningOutput ? resolveTurnOutputTokens(model, answerTokens, reasoningOutput) : answerTokens;
  let maxTokens = turnOutputTokensFor(chatRequest.model);
  if (
    providerLower === 'anthropic' &&
    thinkingConfig?.type === 'enabled' &&
    typeof thinkingConfig.budget_tokens === 'number' &&
    thinkingConfig.budget_tokens >= maxTokens
  ) {
    maxTokens = Math.min(
      resolveModelOutputTokenLimit(chatRequest.model),
      thinkingConfig.budget_tokens +
        (responseBudget?.outputTokenBudget ?? requestedMaxOutputTokens ?? 1024),
    );
  }
  if (promotionTurn) maxTokens = Math.min(maxTokens, promotionTurn.promotion.outputTokenCap);
  if (responseBudget) {
    logger.info(
      {
        requestId,
        depth: responseBudget.depth,
        format: responseBudget.format,
        source: responseBudget.source,
        outputTokenBudget: responseBudget.outputTokenBudget,
        explanationRequired: responseBudget.explanationRequired,
        clarification: responseBudget.clarification,
      },
      'Response budget planned',
    );
  }

  let estimatedCostMicrousd =
    LLMCostCalculator.estimateListCostMicrousd(
      chatRequest.model,
      estimatedPromptTokens,
      maxTokens,
    ) ??
    LLMCostCalculator.estimateCostMicrousd(
      provider,
      chatRequest.model,
      estimatedPromptTokens,
      maxTokens,
    );
  if (fastTier) {
    estimatedCostMicrousd = Math.ceil(estimatedCostMicrousd * fastTier.priceMultiplier);
  }
  const turnCodeExecutionInput = {
    provider: providerLower,
    stream: chatRequest.stream,
    e2bEnabled: e2bProvisioningReady(),
    officeRendering: e2bChatTemplate() !== null,
    pageRendering: true,
    toolsCapable: resolvedModelCaps?.tools ?? true,
    codeExecutionCapable:
      resolvedModelCaps?.codeExecution === true &&
      nativeToolPermitted(EXECUTE_CODE_TOOL) &&
      promotionTurn?.hold.reservation.isolated !== true,
  };
  const codeExecutionHoldMicrousd =
    chatRequest.code_execution && !cloudExecutionSwitchedOff
      ? hostedCodeExecutionReserveMicrousd(turnCodeExecutionInput)
      : 0;
  if (
    !(await contextPolicySnapshotIsCurrent(
      contextPolicyScope.db,
      userId,
      contextPolicyScope.organizationId,
      contextPolicySnapshot,
    ))
  ) {
    return contextPolicyRestartResponse();
  }

  let freeTrial: FreeTrialReservation | undefined;
  let managedUsage: ManagedUsageRequestReservation | undefined;
  let researchRun: DeepResearchRunAdmission | null = null;
  let researchRunId: string | undefined;

  if (freeTrialEnabled) {
    estimatedCostMicrousd = 0;
  } else {
    // A registered test account's plan override has no subscriptions row, so no
    // monthly ledger: the entitlement owner confirms it, and the rolling windows
    // in the reservation below stay its limit.
    const monthlyLedgerExempt = await servesTestAccountWithoutMonthlyLedger(
      (await scopedDbPromise).db,
      userId,
      subscription,
    );
    let existingBalance = monthlyLedgerExempt
      ? null
      : await timePhase(
          CHAT_TURN_PHASE.creditCheck,
          async () =>
            creditBalancePromise ?? CreditService.getBalance((await scopedDbPromise).db, userId),
        );

    logger.debug(
      {
        userId: userId,
        hasBalance: !!existingBalance,
        accountId: existingBalance?.account_id,
        remaining: existingBalance?.credits_remaining_cents,
        planTier: subscription.plan_tier,
      },
      'Credit balance check',
    );

    if (!monthlyLedgerExempt && (!existingBalance || !existingBalance.account_id)) {
      logger.info(
        { userId: userId, subscriptionId: subscription.id, planTier: subscription.plan_tier },
        'No credit account found, allocating credits for subscription period',
      );

      try {
        const accountId = await SubscriptionService.allocateCreditsForPeriod(
          userId,
          subscription.id,
          subscription.plan_tier,
          subscription.current_period_start,
          subscription.current_period_end,
          { db: (await scopedDbPromise).db, stripePriceId: subscription.stripe_price_id },
        );

        if (accountId) {
          logger.info({ userId: userId, accountId }, 'Credits allocated successfully');
          existingBalance = await CreditService.getBalance((await scopedDbPromise).db, userId);
          logger.debug(
            {
              userId: userId,
              newBalance: existingBalance?.credits_remaining_cents,
              accountId: existingBalance?.account_id,
            },
            'Balance after allocation',
          );
        } else {
          logger.warn(
            { userId: userId, planTier: subscription.plan_tier },
            'Credit allocation returned no account ID - plan may not include credits',
          );
        }
      } catch (allocError) {
        logger.error(
          { error: allocError, userId: userId, planTier: subscription.plan_tier },
          'Failed to allocate credits - continuing with credit check',
        );
      }
    }

    if (
      !monthlyLedgerExempt &&
      !creditFunded &&
      billingPeriodLapsed(subscription, existingBalance)
    ) {
      return { ok: false, response: handleBillingPeriodLapsed(subscription) };
    }

    const hasCredits =
      monthlyLedgerExempt ||
      (await timePhase(CHAT_TURN_PHASE.creditCheck, async () =>
        CreditService.checkAvailableMicrousd(
          (await scopedDbPromise).db,
          userId,
          estimatedCostMicrousd,
          existingBalance,
        ),
      ));

    logger.debug(
      {
        userId: userId,
        estimatedCostMicrousd,
        hasCredits,
        balanceRemaining: existingBalance?.credits_remaining_cents,
      },
      'Credit availability check result',
    );

    if (!hasCredits && creditFunded) {
      return { ok: false, response: creditsSpentResponse() };
    }

    if (!hasCredits) {
      const planBudgetMicrousd = getPlanUsageBudgetMicrousd({
        tier: subscription.plan_tier,
        catalogVersion: subscription.plan_catalog_version,
      });
      if (existingBalance && existingBalance.credits_allocated_microusd < planBudgetMicrousd) {
        // Usage meters divide by the plan's allowance, so a period row sized
        // for another plan refuses while the meter still reads nearly empty.
        logger.warn(
          {
            userId,
            planTier: subscription.plan_tier,
            accountId: existingBalance.account_id,
            allocatedMicrousd: existingBalance.credits_allocated_microusd,
            planBudgetMicrousd,
          },
          'Period ledger allocation is below the plan allowance',
        );
      }
      const monthlyLimitRefusal = async (): Promise<ProcessFailure> => ({
        ok: false,
        response: handleCreditError(
          { code: 'MONTHLY_CREDIT_LIMIT_REACHED' },
          subscription,
          await planLimitContext({
            planTier: subscription.plan_tier,
            model: chatRequest.model,
            resetsAt: toIsoTimestamp(existingBalance?.period_end),
          }),
          {
            upgradesOpen: await upgradesOpenFor({ db: (await scopedDbPromise).db, userId }),
            resetShown: REFUSAL_RESET_SHOWN_SURFACES.has(chatSurface),
          },
        ),
      });
      const economyCostMicrousd = (route: SelectedAutoRoute): number =>
        LLMCostCalculator.estimateCostMicrousd(
          dispatchProviderForSelectedRoute(route),
          route.modelKey,
          promptTokensFor(route.modelKey),
          Math.min(maxTokens, turnOutputTokensFor(route.modelKey)),
        );
      const fallbackRoute = ownership.selectedRouteId
        ? null
        : cheaperEconomyRoute(
            baseRoutingRequest,
            chatRequest.model,
            estimatedCostMicrousd,
            economyCostMicrousd,
          );

      if (!fallbackRoute && workspaceModelPolicy && !ownership.selectedRouteId) {
        // Name the control that actually closed the door. A cheaper model that
        // exists and is affordable, and was removed only by the workspace
        // policy, reported as a credit limit sends the member off to buy
        // credits that cannot help them.
        const forbidden = cheaperEconomyRoute(
          { ...baseRoutingRequest, organizationPolicy: null },
          chatRequest.model,
          estimatedCostMicrousd,
          economyCostMicrousd,
        );
        const decision = forbidden
          ? evaluateRouteAccess(workspaceModelPolicy, {
              ...modelAccessAskFor(forbidden.modelKey),
              transportProvider: forbidden.provider,
              route: routeDimensionsOf(forbidden.routeId),
            })
          : null;
        if (decision && !decision.allowed) {
          return { ok: false, response: modelPolicyDenialResponse(decision) };
        }
      }

      if (fallbackRoute) {
        const fallbackModel = { model: fallbackRoute.modelKey };
        const fallbackProvider = dispatchProviderForSelectedRoute(fallbackRoute);
        if (trainingOptOut && !providerKeepsInputsOutOfTraining(fallbackProvider)) {
          return monthlyLimitRefusal();
        }
        const fallbackPromptTokens = promptTokensFor(fallbackModel.model);
        const fallbackMaxTokens = Math.min(maxTokens, turnOutputTokensFor(fallbackModel.model));
        const fallbackCostMicrousd = economyCostMicrousd(fallbackRoute);

        const hasFallbackCredits = await CreditService.checkAvailableMicrousd(
          (await scopedDbPromise).db,
          userId,
          fallbackCostMicrousd,
          existingBalance,
        );

        if (hasFallbackCredits && userPickedModel(requestedModel)) {
          // The owner's rule: a model the person chose is never swapped for a
          // cheaper one behind their back. They are told why and pick.
          return {
            ok: false,
            response: unaffordablePickResponse(subscription, {
              model: chatRequest.model,
              alternativeModel: fallbackModel.model,
              resetsAt: toIsoTimestamp(existingBalance?.period_end),
              upgradesOpen: await upgradesOpenFor({ db: (await scopedDbPromise).db, userId }),
            }),
          };
        }
        if (hasFallbackCredits) {
          usedFallback = true;
          fallbackReason = 'insufficient_credits';
          chatRequest.model = fallbackModel.model;
          provider = fallbackProvider;
          servedRoute = fallbackRoute;
          estimatedPromptTokens = fallbackPromptTokens;
          maxTokens = fallbackMaxTokens;
          estimatedCostMicrousd = fallbackCostMicrousd;
          fastTier = null;
        } else {
          return monthlyLimitRefusal();
        }
      } else {
        return monthlyLimitRefusal();
      }
    }

    // A Deep Research run is counted when it starts. A continuation is not
    // counted again only when it carries the id the server issued for that run.
    try {
      const scoped = await scopedDbPromise;
      if (scoped.userId !== userId) {
        throw new ManagedUsageRequestError(
          'Managed usage tenant mismatch.',
          403,
          'tenant_mismatch',
        );
      }
      if (researchMode) {
        researchRun = chatRequest.research_resume
          ? await admitDeepResearchContinuation({
              userId,
              plan: turnPlan,
              runId: chatRequest.research_resume.run_id,
              approvedSteps: chatRequest.research_resume.approved_steps ?? [],
              priorSteps: chatRequest.research_resume.steps ?? [],
              question: lastUserMessageText(chatRequest),
            })
          : await admitDeepResearchRun({
              userId,
              plan: turnPlan,
              question: lastUserMessageText(chatRequest),
            });
        researchRunId = researchRun.runId;
      }
      isFlagshipRequest = isFlagshipModel(chatRequest.model);
      quotaFeature = turnQuotaFeature({ model: chatRequest.model, deviceHost });
      if (quotaFeature === 'computer_use' && deviceHost) {
        try {
          const decision = await assertTierUnitAllowance({
            db: scoped.db,
            userId,
            planTier: subscription.plan_tier,
            unit: 'computer_use_requests',
            requestedUnits: 1,
          });
          if (decision.softLimitReached && decision.softLimit !== null) {
            computerUseSoftCapWarning = buildComputerUseSoftCapWarningHeader({
              usedUnits: decision.consumed + decision.requested,
              softLimitUnits: decision.softLimit,
            });
          }
        } catch (error) {
          // A spent computer-use allowance takes screen control off this turn,
          // not the turn itself: the same desktop still chats, reads files and
          // browses, and the model is told so it can say why.
          if (
            !(error instanceof ManagedUsageRequestError) ||
            error.code !== COMPUTER_USE_MONTHLY_LIMIT_CODE
          ) {
            throw error;
          }
          deviceHost = withoutComputerUse(deviceHost);
          quotaFeature = 'chat';
          computerUseWithheld = computerUseWithheldNotice(error.message);
        }
      }
      managedUsage = await timePhase(CHAT_TURN_PHASE.usageReservation, () =>
        reserveManagedUsageRequest({
          db: scoped.db,
          userId,
          organizationId: scoped.organizationId,
          idempotencyKey: requestId,
          requestHash: managedRequestHash,
          provider,
          model: chatRequest.model,
          estimatedCostMicrousd: estimatedCostMicrousd + codeExecutionHoldMicrousd,
          leaseSeconds: resolveManagedUsageLeaseSeconds(chatRequest),
          planTier: turnPlan,
          isFlagship: isFlagshipRequest,
          ...(fastTier || creditFunded ? { funding: 'extra_usage' as const } : {}),
          ...(creditFunded ? { countsAsCreditTurn: true } : {}),
          quotaFeature,
          attribution: {
            workload: resolveChatWorkload({
              workMode: researchMode ? 'research' : chatRequest.work_mode,
              quotaFeature,
            }),
            projectId: conversationProjectId,
            sessionId: chatRequest.conversation_id ?? null,
            surface: chatSurface === 'unknown' ? null : chatSurface,
          },
          ...(auth.apiKeyId ? { apiKeyId: auth.apiKeyId } : {}),
          ...(chatRequest.conversation_id ? { conversationId: chatRequest.conversation_id } : {}),
        }),
      );
      if (held.secondTry !== null) managedUsage.secondTry = true;
      held.reservation = managedUsage;
      if (creditFunded) keepCreditCallAlive(managedUsage);
      // The share was read before routing; a turn that spent its last part
      // since then can leave an Auto turn on a proprietary model past it. Auto
      // never runs on usage credits for a model nobody picked, so the hold is
      // released and the person is told that a resend goes to an open model.
      if (
        isAutoModeModelId(requestedModel) &&
        isFlagshipRequest &&
        managedUsage.fundedByUsageCredits &&
        (await isProprietaryShareSpent({
          db: scoped.db,
          userId,
          planTier: subscription.plan_tier,
        }))
      ) {
        held.reservation = null;
        await releaseUnownedReservation(managedUsage, userId);
        throw new ManagedUsageRequestError(
          "This week's share for proprietary models ran out as Auto started. Send it again and Auto will answer with an open model.",
          429,
          'flagship_weekly_limit_reached',
        );
      }
      estimatedCostMicrousd = estimateMicrousdOf(managedUsage);
    } catch (error) {
      await researchRun?.release();
      const managedError = managedUsageFailure(error, { phase: 'usage_reservation', userId });
      if (creditFunded && managedError.code === 'extra_usage_required') {
        return { ok: false, response: creditsSpentResponse() };
      }
      if (auth.apiKeyId && managedError.code === PROJECT_SPEND_HELD_CODE) {
        const spendRefusal = await developerProjectSpendRefusal({
          userId,
          apiKeyId: auth.apiKeyId,
        });
        if (spendRefusal) return { ok: false, response: spendRefusal };
      }
      return {
        ok: false,
        response: await managedUsageErrorResponse(
          managedError,
          subscription,
          { db: (await scopedDbPromise).db, userId },
          chatSurface,
        ),
      };
    }

    quotaWarningHeader =
      (await resolveUsageCreditsNotice({
        db: (await scopedDbPromise).db,
        userId,
        plan: subscription.plan_tier,
        reservationFundedByCredits: managedUsage?.fundedByUsageCredits === true,
        creditsUsedMicrousd: existingBalance?.credits_used_microusd ?? 0,
        creditsRemainingMicrousd: existingBalance?.credits_remaining_microusd ?? 0,
        estimatedCostMicrousd,
      })) ??
      buildQuotaWarningHeader({
        planTier: subscription.plan_tier,
        creditsUsedCents: ledgerCentsFromMicrousd(
          Math.max(
            0,
            (existingBalance?.credits_used_microusd ?? 0) -
              (existingBalance?.account_id
                ? await getAccountOverageMicrousd(
                    (await scopedDbPromise).db,
                    userId,
                    existingBalance.account_id,
                  )
                : 0),
          ),
        ),
        creditsAllocatedCents: getPlanUsageBudgetCents(subscription.plan_tier),
        estimatedCostCents: ledgerCentsFromMicrousd(estimatedCostMicrousd),
      }) ??
      computerUseSoftCapWarning;
  }

  const dynamicSystemBlocks: InstructionBlock[] = [];
  for (const msg of chatRequest.messages) {
    const layer = dynamicSystemMessageRefs.get(msg);
    if (layer) dynamicSystemBlocks.push({ layer, text: extractTextContent(msg.content) });
  }
  const staticSourceMessages = (
    chatSurface === 'api' ? chatRequest.messages : fillEmptyAssistantTurns(chatRequest.messages)
  ).filter((msg) => !dynamicSystemMessageRefs.has(msg));
  const internalMessages: ProcessedRequest['llmRequest']['messages'] = staticSourceMessages.map(
    (msg) => ({
      role: msg.role as 'system' | 'user' | 'assistant' | 'tool',
      content: extractTextContent(msg.content),
      multimodal_content: Array.isArray(msg.content) ? (msg.content as unknown[]) : undefined,
      tool_calls: msg.tool_calls as unknown[] | undefined,
      tool_call_id: msg.tool_call_id,
      ...(msg.role === 'assistant' && isEffort(msg.effort) ? { effort: msg.effort } : {}),
    }),
  );
  const dynamicSkillMemoryText = orderInstructionBlocks(dynamicSystemBlocks)
    .map((block) => block.text)
    .filter((text) => text.length > 0)
    .join('\n\n');
  const memoryCommandNote =
    chatRequest.memory_command && AMBIENT_TOOL_SURFACES.has(chatSurface)
      ? memoryCommandTurnNote(lastUserText, chatRequest.memory_command)
      : null;
  const dynamicTurnInstruction = [
    dynamicSkillMemoryText,
    memoryCommandNote ?? '',
    responseBudget?.instruction ?? '',
  ]
    .filter((text) => text.length > 0)
    .join('\n\n');

  const searchRequirement = resolveWebSearchRequirement({
    webSearchEnabled: chatRequest.web_search,
    searchRequested: chatRequest.search_requested === true,
    agiWorkRun: chatRequest.work_mode === 'agiwork',
    researchTask: chatRequest.research === true,
    userMessage: lastUserText,
  });
  const webSearchOptOut =
    chatSurface === 'web' &&
    chatRequest.search_requested !== true &&
    hasExplicitWebSearchOptOut(lastUserText);
  const webSearchFitsTurn = shouldOfferWebSearchForTurn({
    webSearchEnabled: chatRequest.web_search,
    requirement: searchRequirement,
    modelPolicy: webSearchToolOfferPolicy,
    surface: chatSurface,
    userMessage: lastUserText,
    userOptOut: webSearchOptOut,
  });
  const offerWebSearch = webSearchFitsTurn || (stableTools && chatRequest.web_search === true);
  const webSearchOffer: TurnToolOffer = offerWebSearch
    ? { name: WEB_SEARCH_TOOL, fitsTurn: stableTools ? !webSearchOptOut : webSearchFitsTurn }
    : null;

  let resolvedTools: unknown[] | undefined = chatRequest.tools;
  if (offerWebSearch && (chatRequest.stream || nativeToolPermitted(WEB_SEARCH_TOOL))) {
    const googleGroundingPoolAvailable =
      providerLower === 'google' ? (await peekGroundingPool(providerLower)).withinPool : true;
    resolvedTools = appendWebSearchTool(providerLower, resolvedTools, resolvedModelCaps, {
      researchMode,
      googleGroundingPoolAvailable,
      nativeSearches: webAllowance.nativeSearches,
      hostedSearchContext: webAllowance.hostedSearchContext,
    });

    if (
      shouldOfferGenericWebSearchTool({
        providerLower,
        toolsCapable: resolvedModelCaps?.tools ?? true,
        stream: chatRequest.stream,
        freeTrial: freeTrialEnabled,
        backendConfigured: webSearchBackendConfigured(),
      })
    ) {
      resolvedTools = [...(resolvedTools ?? []), webSearchToolDef()];
    }
    if (webSearchDomainPolicy) {
      resolvedTools = replaceNativeWebSearchTool(
        resolvedTools,
        chatRequest.stream === true && webSearchBackendConfigured(),
      );
    } else if (
      preferFunctionWebSearch({
        researchMode,
        stream: chatRequest.stream,
        backendConfigured: webSearchBackendConfigured(),
        searchPath: webAllowance.searchPath,
        // A workspace that needs zero retention or its own region keeps research inside the
        // model company it already admitted for that.
        researchUsesFunction:
          researchMode &&
          !zeroDataRetentionOnly &&
          !residencyRegion &&
          (await researchUsesPlatformSearch()),
      })
    ) {
      resolvedTools = replaceNativeWebSearchTool(resolvedTools, true);
    }
  }

  const imageSearchTool = imageSearchToolOffered({
    surface: chatSurface,
    webSearchOffered: offerWebSearch,
    toolsCapable: (resolvedModelCaps?.tools ?? true) && turnToolProhibition?.allTools !== true,
    stream: chatRequest.stream === true,
    supportedCardKinds: chatRequest.x_interactive_cards?.supported,
    domainRestricted: Boolean(webSearchDomainPolicy),
    backendConfigured: imageSearchBackendConfigured(),
    affordable: !freeTrialEnabled || fitsFreeTrialWindow(imageSearchMicrousdPerCall()),
  })
    ? imageSearchToolDefinition()
    : null;
  if (imageSearchTool) resolvedTools = [...(resolvedTools ?? []), imageSearchTool];
  const imageSearchOffer: TurnToolOffer = imageSearchTool
    ? { name: imageSearchTool.function.name, fitsTurn: webSearchOffer?.fitsTurn === true }
    : null;

  const placesOffer = placesToolOffer({
    surface: chatSurface,
    requirement: placesRequirement,
    toolsCapable: resolvedModelCaps?.tools ?? true,
    stream: chatRequest.stream,
    backendConfigured: placesAvailable,
    stableTools,
  });
  if (placesOffer) {
    resolvedTools = [...(resolvedTools ?? []), placesSearchToolDef()];
  }

  const productComparison = productComparisonOffer(chatRequest, {
    surface: chatSurface,
    toolsCapable: resolvedModelCaps?.tools ?? true,
    userMessage: lastUserText,
    tools: resolvedTools,
    stableTools: stableCardTools,
  });
  if (productComparison) {
    resolvedTools = [...(resolvedTools ?? []), productComparisonToolDefinition()];
  }
  const turnWithheldTools = withheldToolNames([
    itineraryOffer,
    mapSearchOffer,
    scheduleOffer,
    pluginDraftOffer,
    clarifyOffer,
    placesOffer,
    productComparison,
    webSearchOffer,
    imageSearchOffer,
  ]);

  const imageToolsConfirmed = resolvedModelCaps?.tools === true;
  const imageIntent = imageToolsConfirmed
    ? null
    : classifyImageToolIntent(lastUserText, { conversationHasImage: true });
  const imageSourceAvailable =
    (imageIntent === 'edit' || imageIntent === 'continuation') &&
    chatRequest.stream === true &&
    imageCardsAsked &&
    resolvedModelCaps?.tools !== false &&
    canUseBillingPlanCapability(subscription.plan_tier, 'image_generation') &&
    !imagesSwitchedOff &&
    agentAllowsImageGeneration(ownership.agentTurn) &&
    (await imageChatSourceAvailable({
      userId,
      organizationId: contextPolicyScope.organizationId,
      db: (await scopedDbPromise).db,
      conversationId: chatRequest.conversation_id ?? null,
      latestAttachedImage: () =>
        latestTurnImage({ turnAttachments, messages: chatRequest.messages }),
    }));
  const imageTools =
    imagesSwitchedOff || !agentAllowsImageGeneration(ownership.agentTurn)
      ? []
      : imageToolsForTurn(chatRequest, {
          surface: chatSurface,
          toolsCapable: resolvedModelCaps?.tools ?? true,
          toolsConfirmed: imageToolsConfirmed,
          planTier: turnPlan,
          userMessage: lastUserText,
          hasSourceImage: imageSourceAvailable,
        });
  if (imageTools.length > 0) {
    resolvedTools = [...(resolvedTools ?? []), ...imageTools];
  }

  if (deviceHost) {
    const deviceTools = deviceStepToolDefs(deviceHost);
    if (deviceTools.length > 0) {
      resolvedTools = [...(resolvedTools ?? []), ...deviceTools];
    }
  }
  if (cloudHost) {
    resolvedTools = [...(resolvedTools ?? []), ...cloudHostStepToolDefs(cloudHost)];
  }
  const placesEnforcement = resolveRequiredPlacesEnforcement({
    required: placesRequirement.required && !itineraryOffered,
    requestedToolChoice: chatRequest.tool_choice,
    model: chatRequest.model,
    tools: resolvedTools,
  });
  const turnSystemNotices: string[] = [];
  if (computerUseWithheld) turnSystemNotices.push(computerUseWithheld);
  if (placesEnforcement.mode === 'nudge' || placesRequirement.unavailable) {
    turnSystemNotices.push(
      placesRequirement.unavailable
        ? PLACES_UNAVAILABLE_SYSTEM_NOTICE
        : REQUIRED_PLACES_SYSTEM_NUDGE,
    );
  }

  const searchEnforcement = resolveRequiredSearchEnforcement({
    required: searchRequirement.required,
    requestedToolChoice: chatRequest.tool_choice,
    stream: chatRequest.stream,
    model: chatRequest.model,
    tools: resolvedTools,
  });
  if (searchEnforcement.mode === 'nudge') {
    turnSystemNotices.push(REQUIRED_SEARCH_SYSTEM_NUDGE);
  }

  if (
    chatRequest.web_fetch &&
    (chatSurface !== 'web' ||
      webSearchToolOfferPolicy !== 'required_only' ||
      offerWebSearch ||
      hasExplicitWebFetchIntent(lastUserText))
  ) {
    resolvedTools = resolveWebFetchTools({
      providerLower,
      model: chatRequest.model,
      tools: resolvedTools,
      toolsCapable: resolvedModelCaps?.tools ?? true,
      stream: chatRequest.stream,
      nativeFetchPermitted: nativeFetchPermitted && !webSearchDomainPolicy,
      pageFetches: webAllowance.pageFetches,
    });
  }

  // Asking the model to disclose the downgrade is not the same as disclosing
  // it: the preamble below tells the model to say Deep Research did not run,
  // but a model can still answer as if it had. The header does not depend on
  // the model complying.
  if (researchUnavailable && !fallbackReason) {
    fallbackReason = 'research_unsupported_model';
  }

  let codeExecutionUnavailable = false;
  if (chatRequest.code_execution && cloudExecutionSwitchedOff) {
    codeExecutionUnavailable = true;
  } else if (chatRequest.code_execution) {
    const turnCodeExecution = resolveTurnCodeExecutionTools(turnCodeExecutionInput);
    if (turnCodeExecution.tools.length > 0) {
      resolvedTools = [...(resolvedTools ?? []), ...turnCodeExecution.tools];
    }
    codeExecutionUnavailable = turnCodeExecution.unavailable;
  }
  if (turnToolProhibition?.allTools) resolvedTools = undefined;
  resolvedTools = attachSkillIndexToToolTurn(skillOffer, internalMessages, resolvedTools);
  if (
    textFilesLeftToSandbox.length > 0 &&
    !(resolvedTools ?? []).some(
      (tool) =>
        (tool as { function?: { name?: unknown } } | null)?.function?.name === EXECUTE_CODE_TOOL,
    )
  ) {
    for (const filename of textFilesLeftToSandbox) {
      if (!truncatedAttachments.includes(filename)) truncatedAttachments.push(filename);
    }
  }
  if (!officeFileToolDeferred) {
    const indexDiscovery = withDiscoverableOfficeFileTool(chatRequest, resolvedTools, {
      skillNeedsOfficeFileTool: skillOffer.indexNeedsOfficeFileTool,
      toolsCapable: resolvedModelCaps?.tools !== false,
      attachments: turnAttachments,
      earlierFiles: earlierOfficeFiles,
    });
    resolvedTools = indexDiscovery.tools;
    officeFileToolDeferred = indexDiscovery.added;
  }

  let largeFileTurn: LargeFileTurn | undefined;
  if (largeFiles.length > 0) {
    largeFileTurn = {
      assetIds: [...new Set(largeFiles.map((file) => file.assetId))],
      attachmentAssetIds,
      limitTokens: attachmentTurnTokenLimitForRoute(
        chatRequest.model,
        servedRoute.routeId,
        undefined,
        {
          planTier: subscription.plan_tier,
          maxOutputTokens: maxTokens,
        },
      ),
      charged: 0,
      readingClosed: false,
      fileToolsOffered:
        !researchMode &&
        (resolvedTools ?? []).some(
          (tool) =>
            (tool as { function?: { name?: unknown } } | null)?.function?.name ===
            OPEN_FILE_TOOL_NAME,
        ),
    };
    const firstStep = applyAttachmentTurnStep(internalMessages, largeFileTurn);
    largeFileTurn.pendingStepAllowance = firstStep.resultsAllowanceTokens;
    for (const filename of firstStep.cutLiveFilenames) {
      if (!truncatedAttachments.includes(filename)) truncatedAttachments.push(filename);
    }
  }

  const autoMemoryFactsRequireToolFreeTurn = !managedMemoryPolicy.allowToolAssistedGeneration;
  if (autoMemoryFactsRequireToolFreeTurn && isUnreportedToolAssistedTurn(chatRequest)) {
    autoMemoryFacts = [];
    autoMemorySourceText = '';
  }

  let connectorsAllowed: boolean | undefined;
  let managedToolInventoryVersion: number | undefined;
  let turnTimeContext = '';
  if (chatSurface !== 'api') {
    const turnMemory = chatTurnMemoryFor({
      read: managedMemoryPolicyRead,
      memoryOnForChat: chatRequest.memory_enabled !== false,
      contextAssembled: turnContext !== null,
    });
    const customInstructionsRead = await timePhase(
      CHAT_TURN_PHASE.customInstructions,
      () => customInstructionsPromise ?? Promise.resolve({ readable: true as const, text: null }),
    );
    const customInstructionsPreamble = customInstructionsRead.readable
      ? customInstructionsRead.text
      : null;
    const promptSelection = { variants: rolloutInputs.promptVariants };
    const productFactsInput = chatSystemPromptDescribesProductCapabilities(promptSelection)
      ? {
          userId,
          tier: subscription.plan_tier,
          surface: chatSurface,
          cloudExecutionDeploymentEnabled: e2bProvisioningReady(),
          allowSelectiveConnectors: !ownership.agentTurn,
          exclusions: await productCapabilityExclusions({
            request,
            userId,
            planTier: subscription.plan_tier,
            surface: chatSurface,
            scoped: await scopedDbPromise,
            workspaceControls,
          }),
        }
      : undefined;
    const productCapabilities = productFactsInput
      ? productCapabilityFacts(productFactsInput)
      : undefined;
    const planLockedFeatures = productFactsInput
      ? productPlanLockedFeatures({
          ...productFactsInput,
          schedulesOffered: schedulesReachable,
        })
      : undefined;
    const toolsSupported = resolvedModelCaps?.tools !== false;
    const describesConnectors =
      toolsSupported &&
      chatRequest.connector_tools_enabled !== false &&
      chatSystemPromptDescribesSetup(promptSelection);
    const [connectorLockdown, allowedForTurn]: readonly [boolean | null, boolean | undefined] =
      describesConnectors
        ? await Promise.all([
            readAccountLockdown(),
            scopedDbPromise.then(({ organizationId }) =>
              connectorsAllowedForTurn(request, userId, {
                organizationId,
                subscriptionTier: subscription.plan_tier,
                chatSurface,
                allowSelective: !ownership.agentTurn,
              }),
            ),
          ])
        : [false, undefined];
    connectorsAllowed = allowedForTurn;
    const toolInventory = createManagedToolInventoryMessage(
      resolvedTools,
      promptSelection,
      new Set(extractToolNames(callerToolFields.tools)),
    );
    managedToolInventoryVersion = toolInventory.__managedToolInventoryVersion;
    const capabilityPromptSelection = {
      variants: {
        ...promptSelection.variants,
        [CHAT_SYSTEM_PROMPT_ID]: managedToolInventoryVersion,
      },
    };
    const connectableConnectorIds =
      productCapabilities?.includes('canUseConnectors') === true &&
      chatSystemPromptCarriesProductFacts(capabilityPromptSelection)
        ? await scopedDbPromise.then(({ db, organizationId }) =>
            connectableConnectorIdsForUser({
              db,
              userId,
              organizationId,
              request,
              surface: chatSurface,
              connectorIds: offeredConnectorIds(),
            }),
          )
        : undefined;
    const timedCapabilityPreamble = buildCapabilityPreamble({
      tools: resolvedTools,
      includeToolInventory: false,
      surface: chatSurface,
      researchUnavailable,
      timeZone: chatRequest.client_timezone,
      codeExecutionUnavailable,
      attachmentSandboxPaths: stagedAttachmentPaths(turnAttachments),
      memory: turnMemory,
      artifacts: true,
      artifactConnectors:
        productCapabilities !== undefined &&
        productArtifactConnectors(subscription.plan_tier, productCapabilities),
      ...(productCapabilities ? { productCapabilities } : {}),
      ...(connectableConnectorIds ? { connectableConnectorIds } : {}),
      ...(planLockedFeatures ? { planLockedFeatures } : {}),
      fileFormats: offeredFileFormats(),
      conversation: {
        userTexts: internalMessages
          .filter((message) => message.role === 'user')
          .map((message) => message.content),
        assistantTexts: internalMessages
          .filter((message) => message.role === 'assistant')
          .map((message) => message.content),
        attachments: turnAttachments.length > 0,
      },
      ...(productCapabilities
        ? {
            liveCards: liveCardFacts(chatRequest, {
              surface: chatSurface,
              toolsCapable: toolsSupported && turnToolProhibition?.allTools !== true,
              placesAvailable,
            }),
          }
        : {}),
      sourceLinks: chatRequest[PAST_CHAT_LINKS_REQUEST_KEY] === true,
      writingCards: surfaceRendersWritingCards(chatSurface),
      artifactApps: surfacePublishesArtifactApps(chatSurface),
      promptSelection: capabilityPromptSelection,
      servingModel: servingModelFor(chatRequest.model, modelSelection),
      chatSetup: chatSetupFor({
        chatRequest,
        surface: chatSurface,
        temporaryChat: conversationIsTemporary,
        memoryRead: managedMemoryPolicyRead,
        contextAssembled: turnContext !== null,
        projectId: conversationProjectId,
        projectHasKnowledgeFiles: ownership.projectHasKnowledgeFiles,
        projectChats: turnProjectBlocks.some(
          (block) => block.sourceClass === 'project_sibling_chat',
        ),
        customInstructions: customInstructionsRead,
        toolsSupported,
        connectorLockdown,
        connectorsAllowed: allowedForTurn,
        skillsAllowed: !workspaceControls || workspaceControls.featureAccess.skills,
      }),
    });

    const { capabilityPreamble, turnTime } = separateTurnTime(timedCapabilityPreamble);
    turnTimeContext = turnTime;
    const preamble = composeManagedSystemPreamble({
      capabilityPreamble,
      customInstructionsPreamble,
      projectInstruction: projectInstructionBlock,
      studyInstruction: ownership.studyInstruction,
      conversationInstruction: ownership.conversationInstruction,
      dynamicSystemAddition: dynamicTurnInstruction,
    });
    const preambleSplit = preamble ? splitSystemPromptCacheBoundary(preamble) : undefined;
    const stablePreambleBlock = preambleSplit ? preambleSplit.stablePrefix : preamble;
    const dynamicPreambleBlock = preambleSplit ? preambleSplit.dynamicSuffix : '';

    if (stablePreambleBlock) {
      internalMessages.unshift({
        role: 'system',
        content: stablePreambleBlock,
        multimodal_content: undefined,
        tool_calls: undefined,
        tool_call_id: undefined,
      });
    }
    const inventoryInsertIndex = internalMessages.findIndex((message) => message.role !== 'system');
    internalMessages.splice(
      inventoryInsertIndex === -1 ? internalMessages.length : inventoryInsertIndex,
      0,
      toolInventory,
    );
    if (dynamicPreambleBlock) {
      // Inserted after every other leading system message (the client's own
      // system text, JSON/research mode directives, the tool inventory) so
      // those stay ahead of the boundary too: none of them vary with the
      // timestamp or matched skills/memories, so none belong in the uncacheable tail.
      const firstNonSystemIndex = internalMessages.findIndex((msg) => msg.role !== 'system');
      const dynamicInsertIndex =
        firstNonSystemIndex === -1 ? internalMessages.length : firstNonSystemIndex;
      internalMessages.splice(dynamicInsertIndex, 0, {
        role: 'system',
        content: `${SYSTEM_PROMPT_CACHE_BOUNDARY}${dynamicPreambleBlock}`,
        multimodal_content: undefined,
        tool_calls: undefined,
        tool_call_id: undefined,
      });
    }
  } else {
    if (dynamicTurnInstruction) {
      turnSystemNotices.push(dynamicTurnInstruction);
    }
    if (ownership.conversationInstruction) {
      internalMessages.unshift({
        role: 'system',
        content: ownership.conversationInstruction,
        multimodal_content: undefined,
        tool_calls: undefined,
        tool_call_id: undefined,
      });
    }
    if (projectInstructionBlock) {
      internalMessages.unshift({
        role: 'system',
        content: projectInstructionBlock,
        multimodal_content: undefined,
        tool_calls: undefined,
        tool_call_id: undefined,
      });
    }
  }

  const executionRequirement = resolveCodeExecutionRequirement({
    codeExecutionEnabled: chatRequest.code_execution,
    requestedByCaller: codeExecutionRequestedByCaller,
    userMessage: lastUserText,
  });
  const executionEnforcement = resolveRequiredExecutionEnforcement({
    required: executionRequirement.required,
    requestedToolChoice: chatRequest.tool_choice,
    stream: chatRequest.stream,
    model: chatRequest.model,
    tools: resolvedTools,
    planTier: turnPlan,
  });
  if (executionEnforcement.mode === 'nudge' || executionEnforcement.mode === 'plan-gated') {
    turnSystemNotices.push(
      executionEnforcement.mode === 'plan-gated'
        ? EXECUTION_PLAN_GATED_SYSTEM_NOTICE
        : REQUIRED_EXECUTION_SYSTEM_NUDGE,
    );
  }
  const officeOutputFormat = chatRequest.office_creation ? chatRequest.office_format : undefined;
  const officeOutputToolChoice =
    officeOutputFormat &&
    chatRequest.tool_choice === undefined &&
    modelAcceptsForcedToolChoice(chatRequest.model, thinkingConfig?.type) &&
    hasGenericFunctionTool(resolvedTools, MANAGED_OFFICE_FILE_TOOL_NAME) &&
    !hasGenericFunctionTool(resolvedTools, EXECUTE_CODE_TOOL)
      ? forcedFunctionToolChoice(MANAGED_OFFICE_FILE_TOOL_NAME)
      : undefined;
  if (officeOutputFormat) {
    turnSystemNotices.push(
      chatOutputFormatInstruction(officeOutputFormat, {
        sandboxOffered: hasGenericFunctionTool(resolvedTools, EXECUTE_CODE_TOOL),
      }),
    );
  }
  const withheldToolsNotice = resolvedTools ? withheldToolsTurnNotice(turnWithheldTools) : null;
  if (withheldToolsNotice) turnSystemNotices.push(withheldToolsNotice);
  const imagePlanNotice = planLockedImageRequestNotice({
    planTier: turnPlan,
    userMessage: lastUserText,
    turnOffersImageTool: hasGenericFunctionTool(resolvedTools, GENERATE_IMAGE_TOOL_NAME),
    clientOffersUpgrade: clientOffersPlanUpgrade(request.headers),
  });
  if (imagePlanNotice) turnSystemNotices.push(imagePlanNotice);
  placeTurnSystemNotices(internalMessages, turnSystemNotices);
  const responseFormat = requestedResponseFormat(chatRequest.response_format);
  const llmRequest: ProcessedRequest['llmRequest'] = {
    model: chatRequest.model,
    messages: internalMessages,
    temperature: chatRequest.temperature,
    max_tokens: maxTokens,
    stream: chatRequest.stream,
    tools: resolvedTools as unknown[] | undefined,
    tool_choice: turnToolProhibition?.allTools
      ? undefined
      : (executionEnforcement.toolChoice ??
        placesEnforcement.toolChoice ??
        searchEnforcement.toolChoice ??
        officeOutputToolChoice ??
        chatRequest.tool_choice),
    thinking_mode: chatRequest.thinking_mode,
    thinking: thinkingConfig,
    effort: effectiveEffort,
    ...(fastTier ? { speed: 'fast' as const } : {}),
    ...(responseFormat ? { responseFormat } : {}),
    ...(Object.keys(requestParameters).length > 0 ? { requestParameters } : {}),
    ...resolveTurnPromptCache({
      requested: chatRequest.use_prompt_cache,
      surface: chatSurface,
      temporaryChat: conversationIsTemporary,
      zeroDataRetentionOnly,
      organizationId: scopedForPolicy.organizationId,
      userId,
    }),
  };
  if (llmRequest.promptCacheScope && chatRequest.replays_reply_effort) {
    llmRequest.promptCacheScope = { ...llmRequest.promptCacheScope, repliesRecordEffort: true };
  }
  const cacheDialect = promptCacheLifetimeDialect(chatRequest.model);
  if (llmRequest.usePromptCache && llmRequest.promptCacheScope && cacheDialect) {
    const recentSessions = await readPromptCacheReuse({
      userId,
      organizationId: scopedForPolicy.organizationId,
      model: chatRequest.model,
      dialect: cacheDialect,
      privacyClass: llmRequest.promptCacheScope.privacyClass,
    });
    if (recentSessions) {
      llmRequest.promptCacheScope = { ...llmRequest.promptCacheScope, recentSessions };
    }
  }

  const scopedForCompaction = await scopedDbPromise;
  const referenceMessage = internalMessages.find(
    (message) =>
      message.role === 'system' &&
      message.content.startsWith(SYSTEM_PROMPT_CACHE_BOUNDARY) &&
      message.content.length > SYSTEM_PROMPT_CACHE_BOUNDARY.length,
  );
  const referenceBeforeFit = referenceMessage?.content;
  if (ownership.continuationSummary) {
    // Ahead of the history and inside the fit, so the plan budget counts it.
    // A system message is never dropped or shrunk by the fit.
    let insertAt = 0;
    while (insertAt < internalMessages.length && internalMessages[insertAt]?.role === 'system') {
      insertAt += 1;
    }
    internalMessages.splice(insertAt, 0, {
      role: 'system',
      content: formatContinuationSummaryBlock(
        ownership.continuationSummary.summary,
        ownership.continuationSummary.untrusted,
      ),
    });
  }
  const contextTrim = await timePhase(CHAT_TURN_PHASE.contextCompaction, () =>
    compactContextWindow({
      messages: internalMessages,
      model: chatRequest.model,
      maxOutputTokens: maxTokens,
      db: scopedForCompaction.db,
      userId,
      organizationId: scopedForCompaction.organizationId,
      conversationId: chatRequest.conversation_id ?? null,
      isTemporary: conversationIsTemporary,
      planTier: subscription.plan_tier,
      resolveEconomyRoute: () =>
        admitManagedCloudRoute({
          kind: 'utility',
          account: {
            db: scopedForCompaction.db,
            userId,
            organizationId: scopedForCompaction.organizationId,
          },
          need: { turnPolicy: routingPolicy, besideModel: chatRequest.model },
        }),
      tools: resolvedTools,
      ...(promotionTurn
        ? { sizing: freeModelPromotionContextSizing(promotionTurn.promotion, resolvedTools) }
        : {}),
    }),
  );
  if (contextTrim?.contextFull) {
    logger.info(
      {
        userId,
        requestId,
        model: chatRequest.model,
        planTier: subscription.plan_tier,
        estimatedTokensBefore: contextTrim.estimatedTokensBefore,
        budgetTokens: contextTrim.budgetTokens,
        limitedBy: contextTrim.limitedBy,
      },
      'Turn refused before the provider: the chat reached its plan context cap',
    );
    if (managedUsage) {
      await finalizeManagedUsageRequest({
        ...managedUsage,
        outcome: 'failed',
        attempt: { outcome: 'failed', errorClass: CONTEXT_WINDOW_FULL_CODE },
        actualCostCents: 0,
      }).catch((error: unknown) => {
        logger.error(
          { error, userId, requestId },
          'Managed chat reservation release could not be persisted',
        );
      });
    }
    return contextWindowFullResponse({
      planTier: subscription.plan_tier,
      isTemporary: conversationIsTemporary,
    });
  }
  if (contextTrim?.latestUserMessageOverflow) {
    logger.warn(
      {
        userId,
        requestId,
        model: chatRequest.model,
        estimatedTokensAfter: contextTrim.estimatedTokensAfter,
        budgetTokens: contextTrim.budgetTokens,
      },
      'Turn refused before the provider: the latest user message does not fit the selected model',
    );
    if (managedUsage) {
      await finalizeManagedUsageRequest({
        ...managedUsage,
        outcome: 'failed',
        attempt: { outcome: 'failed', errorClass: MESSAGE_TOO_LONG_CODE },
        actualCostCents: 0,
      }).catch((error: unknown) => {
        logger.error(
          { error, userId, requestId },
          'Managed chat reservation release could not be persisted',
        );
      });
    }
    return messageTooLongResponse(contextTrim.limitedBy);
  }
  const contextWindowNotice: ContextWindowNotice | undefined = contextTrim?.contextAlmostFull
    ? {
        stage: 'almost_full',
        continue_with_summary: !conversationIsTemporary,
        show_upgrade_cta: chatContextUpgradeAvailable(subscription.plan_tier),
      }
    : undefined;
  if (contextWindowNotice) {
    logger.info(
      {
        userId,
        requestId,
        model: chatRequest.model,
        planTier: subscription.plan_tier,
        estimatedTokensBefore: contextTrim?.estimatedTokensBefore,
        budgetTokens: contextTrim?.budgetTokens,
        limitedBy: contextTrim?.limitedBy,
      },
      'Turn admitted with a new chat offered: the chat is close to its plan context cap',
    );
  }
  if (turnTimeContext) {
    llmRequest.turnContext = { text: turnTimeContext, afterMessages: llmRequest.messages.length };
  }

  const sentCitations =
    referenceMessage && referenceBeforeFit !== undefined
      ? citationsSentAfterFit(
          { pastChatSources, memoryCitations },
          {
            pastChatPrompt: turnContext?.pastChatPrompt ?? null,
            memoryPrompt: turnContext?.memoryPrompt ?? null,
          },
          {
            original: referenceBeforeFit,
            keptLength: keptPrefixLength(referenceBeforeFit, referenceMessage.content),
          },
        )
      : { pastChatSources, memoryCitations };

  if (freeTrialEnabled) {
    const trialReservationResult = await beginFreeTrialRequest({
      userId,
      requestId,
      // Charged to the global event ceiling as well as this user's window, so
      // that an event which is within every per-user limit and simply far more
      // popular than expected still stops at a number the operator chose.
      eventPromoted: isEventPromotedRequest({
        requestedModel,
        planTier: subscription.plan_tier,
      }),
      freePoolRoute: freeLanePlan !== null,
      ...(promotionTurn ? { promotion: promotionTurn.hold.reservation } : {}),
      // Sized to the turn, not the window: a whole-window hold starved the
      // turn's own title and follow-up calls and the shared cohort budget.
      ...estimateFreeTurnHoldMicrousd({
        provider,
        model: chatRequest.model,
        request: llmRequest,
        priorCostMicrousd: codeExecutionHoldMicrousd,
      }),
      leaseSeconds: resolveManagedUsageLeaseSeconds(chatRequest),
      provider,
      model: chatRequest.model,
      ...(chatRequest.conversation_id ? { conversationId: chatRequest.conversation_id } : {}),
      feature: 'chat',
      surface: chatSurface === 'unknown' ? undefined : chatSurface,
      networkId: clientNetworkIdentifier(request),
    });
    if (!trialReservationResult.ok) {
      if (trialReservationResult.code === 'budget_reached' && trialReservationResult.repeated) {
        return {
          ok: false,
          response: await managedUsageErrorResponse(
            repeatedRequestRefusal(trialReservationResult.repeated),
            subscription,
            { db: scopedForCompaction.db, userId },
            chatSurface,
          ),
        };
      }
      return trialReservationResult.code === 'program_refused'
        ? freeTrialBudgetReachedResponse(subscription, {
            model: chatRequest.model,
            resetsAt: freeUsageRefusalResetAt(
              trialReservationResult.reason,
              trialReservationResult.resetAt,
            ),
            refusal: freeUsageRefusalError(
              trialReservationResult.reason,
              trialReservationResult.resetAt,
              trialReservationResult.feature,
            ),
            reason: trialReservationResult.reason,
          })
        : freeTrialBudgetReachedResponse(subscription, {
            model: chatRequest.model,
            resetsAt: trialReservationResult.resetAt,
            reason: FREE_ACCOUNT_CAP_REFUSAL_REASON,
          });
    }

    freeTrial = trialReservationResult.reservation;
    if (held.secondTry !== null) freeTrial.secondTry = true;
    if (freeTrial.promotion) promotionTurn?.hold.handOver();
    const fitted = applyFreeTrialProviderBudget({
      reservation: freeTrial,
      provider,
      request: llmRequest,
      priorCostMicrousd: codeExecutionHoldMicrousd,
    });
    if (!fitted.ok) {
      await settleFreeTrialRequest({
        reservation: freeTrial,
        outcome: 'failed',
        attempt: {
          outcome: 'failed',
          errorClass:
            fitted.code === FREE_MODEL_PROMOTION_LIMIT_CODE
              ? FREE_MODEL_PROMOTION_LIMIT_CODE
              : FREE_BUDGET_REACHED_ERROR_CLASS,
        },
      });
      return fitted.code === FREE_MODEL_PROMOTION_LIMIT_CODE
        ? freeModelPromotionLimitResponse()
        : freeTrialBudgetReachedResponse(subscription, {
            model: chatRequest.model,
            // A hold cut to the per-hold cap says nothing about the windows.
            resetsAt: freeTrial.heldAtCap ? null : await freeTrialResetAt(userId),
            reason: FREE_ACCOUNT_CAP_REFUSAL_REASON,
          });
    }
    maxTokens = llmRequest.max_tokens;
  }

  const commitReplacedTurn = async (): Promise<ReplacedTurnRefusal | null> => {
    if (request.signal.aborted) {
      await researchRun?.release();
      return {
        response: requestCancelledResponse(),
        errorClass: 'request_cancelled',
      };
    }
    const unsaved = await saveQuestion();
    if (!unsaved) return null;
    await researchRun?.release();
    return { response: unsaved.response, errorClass: 'user_message_persistence_failed' };
  };

  const organizationId = scopedForCompaction.organizationId;
  // Policy-filtered by the RESOLVER, not here: `organizationPolicy` is an
  // admission input, so a candidate the workspace may not run never enters the
  // plan and no rotation can land on one. An empty list is a rotation-free
  // request served by the primary model.
  // A free-lane dispatch keeps its plan: `routeDecision.fallbacks` is the
  // stage's ranked tail, every member already verified zero-cost, so rotation
  // cannot leave the lane. Free Auto keeps the plan's own model on its other
  // route and then the plan's fallback family, minus a provider an operator
  // paused for Free, all inside the hold taken above. Any other Free turn, a
  // picked model included, is rotation-free.
  const pausedForFree = await providersPausedForFreePromise;
  const failoverRoutes = (
    freeTrialEnabled && !freeLanePlan
      ? freeAutoFallbacks.filter(
          (route) => !pausedForFree.has(dispatchProviderForSelectedRoute(route)),
        )
      : buildFailoverRoutes(servedRoute.fallbacks)
  ).filter(
    (route) =>
      !trainingOptOut ||
      (modelKeepsInputsOutOfTraining(route.modelKey) &&
        providerKeepsInputsOutOfTraining(route.provider)),
  );

  if (
    routeDecision.shadow &&
    !trainingOptOut &&
    turnMayBeShadowMirrored({ temporaryChat: conversationIsTemporary, zeroDataRetentionOnly })
  ) {
    scheduleShadowDispatch({
      shadow: routeDecision.shadow,
      servedTrace: routingTrace,
      requestId,
      userId,
      organizationId,
      surface: chatSurface,
      messages: llmRequest.messages,
      maxTokens: llmRequest.max_tokens,
      flagVariants: rolloutInputs.flagVariants,
    });
  }

  const researchOffer = await offersDeepResearch({
    taskType: questionTaskType,
    researchAsked: chatRequest.research === true,
    continuesAnswer: ownership.assistantContinuationSeed !== undefined,
    plan: turnPlan,
    pickedModel: selectionIsNamed
      ? {
          capabilities: resolvedModelCaps,
          contextWindow: getModelMetadataById(chatRequest.model)?.contextWindow,
        }
      : null,
    readLockdown: readAccountLockdown,
    killSwitchSubject,
  });

  return {
    ok: true,
    ...(replacesEarlierTurn ? { commitReplacedTurn } : {}),
    ...(replacesEarlierTurn && savedQuestion
      ? { questionToReplace: { ...savedQuestion, replacesMessageIds } }
      : {}),
    ...(withdrawQuestion ? { withdrawQuestion } : {}),
    requestId,
    chatSurface,
    ...(deviceHost ? { deviceHost } : {}),
    ...(deviceHost ? { deviceStepOrigin: await deviceStepOrigin } : {}),
    ...(cloudHost ? { cloudHost } : {}),
    ...((deviceHost || cloudHost) && webSearchDomainPolicy
      ? { deviceWebDomainPolicy: webSearchDomainPolicy }
      : {}),
    organizationId,
    zeroDataRetentionOnly,
    decisionScope,
    managedUsage,
    chatRequest,
    callerToolFields,
    killSwitchSubject,
    conversationId: chatRequest.conversation_id,
    conversationIsTemporary,
    healthSpaceProjectId: await healthSpacePromise,
    googleUserData: (await googleUserDataPromise) !== null,
    contextPolicySnapshot,
    ...(ownership.ok && ownership.projectSources?.length
      ? { projectSources: ownership.projectSources }
      : {}),
    ...(sentCitations.pastChatSources.length
      ? { pastChatSources: sentCitations.pastChatSources }
      : {}),
    ...(sentCitations.memoryCitations.length
      ? { memoryCitations: sentCitations.memoryCitations }
      : {}),
    memoryInContext,
    globalPrivacyControl: readGlobalPrivacyControlHeader(request.headers),
    assistantMessageId: chatRequest.assistant_message_id,
    ...(ownership.assistantContinuationSeed !== undefined
      ? { assistantContinuationSeed: ownership.assistantContinuationSeed }
      : {}),
    ...(ownership.assistantContentEditRevision !== undefined
      ? { assistantContentEditRevision: ownership.assistantContentEditRevision }
      : {}),
    assistantParentId: chatRequest.assistant_parent_id,
    ...(chatRequest.user_message ? { userMessageId: chatRequest.user_message.id } : {}),
    autoMemoryFacts,
    autoMemoryFactsRequireToolFreeTurn,
    ...(autoMemorySourceText ? { autoMemorySourceText } : {}),
    typedUserText: requestedUserText,
    autoMemoryIncludeSensitiveTopics: managedMemoryPolicy.includeSensitiveTopics === true,
    promptVariants: rolloutInputs.promptVariants,
    ...(dynamicSystemBlocks.some((block) => block.layer === 'untrusted_context') ||
    contextTrim?.droppedUntrustedToolContent === true ||
    recalledChatsInContext ||
    memoryFromOutsideContent ||
    ownership.continuationSummary?.untrusted === true ||
    ownership.storedOutsideContent === true ||
    attachmentAssetIds.length > 0
      ? { untrustedContextPresent: true }
      : {}),
    ...(toolApprovalPolicy ? { toolApprovalPolicy } : {}),
    ...(toolLockdown ? { toolLockdown: true } : {}),
    ...(connectorsAllowed === undefined ? {} : { connectorsAllowed }),
    ...(managedToolInventoryVersion === undefined ? {} : { managedToolInventoryVersion }),
    ...(ownership.agentTurn ? { agentTurn: ownership.agentTurn } : {}),
    requestedModel,
    ...(selectedModel ? { selectedModel } : {}),
    ...(freeAuto ? { freeAuto: true as const } : {}),
    provider,
    estimatedCostMicrousd,
    estimatedCostCents: ledgerCentsFromMicrousd(estimatedCostMicrousd),
    estimatedPromptTokens,
    maxTokens,
    ...(responseBudget ? { responseBudget } : {}),
    promptIds: routingPromptIds,
    ...(reasoningOutput ? { reasoningRoomInOutputCap: true } : {}),
    ...(requestedEffort ? { requestedEffort } : {}),
    webAllowance,
    usedFallback,
    fallbackReason,
    originalModel,
    modelSelection,
    ...(movedFromModel ? { movedFromModel } : {}),
    ...(movedFromModel && movedReason ? { movedReason } : {}),
    fallbackModels: failoverRoutes.map((route) => route.modelKey),
    fallbackRoutes: failoverRoutes,
    ...(ownership.selectedRouteId ? { pinnedRouteId: ownership.selectedRouteId } : {}),
    admittedRouteId: servedRoute.routeId,
    servingHarnessId: servedRoute.harnessId,
    ...(freeLanePlan ? { freeLane: freeLanePlan, routeLane: ROUTE_LANES.free } : {}),
    workModeResolution,
    // Carried, not re-read: every failover hop is re-admitted against this same
    // snapshot (`routingPolicy`), which holds it too.
    modelPolicy: workspaceModelPolicy,
    ...(trainingOptOut ? { noTrainingOnly: true } : {}),
    switchedOff,
    routingPolicy,
    subscriptionTier: turnPlan,
    ...(creditFunded ? { contextPlanTier: subscription.plan_tier } : {}),
    ...(creditFunded ? { creditFunded: true as const } : {}),
    routePlanId: buildInterimRoutePlanId(servedRoute),
    resolvedTaskType,
    ...(researchOffer ? { researchOffer } : {}),
    searchRequirement,
    searchEnforcement,
    executionRequirement,
    executionEnforcement,
    ...(turnToolProhibition ? { turnToolProhibition } : {}),
    ...(resolvedTools && turnWithheldTools.length > 0 ? { turnWithheldTools } : {}),
    turnAttachments,
    ...(earlierOfficeFiles.length > 0 ? { earlierOfficeFiles } : {}),
    ...(carriesEarlierOfficeFile ? { carriesEarlierOfficeFile } : {}),
    truncatedAttachments,
    ...(largeFileTurn ? { largeFileTurn } : {}),
    ...(officeFileToolDeferred ? { officeFileToolDeferred: true } : {}),
    placesRequirement,
    placesEnforcement,
    classifierConfidence: classifierResult.confidence,
    resolvedSlot,
    quotaFeature,
    quotaWarningHeader,
    isFlagshipRequest,
    researchMode,
    ...(researchRunId ? { researchRunId } : {}),
    ...(webSearchDomainPolicy ? { webSearchDomainPolicy } : {}),
    ...(researchMode && chatRequest.research_sources
      ? {
          researchSources: {
            files: chatRequest.research_sources.files === true,
            allowDomains: chatRequest.research_sources.allow_domains ?? [],
            denyDomains: chatRequest.research_sources.deny_domains ?? [],
            connectors: chatRequest.research_sources.connectors ?? [],
          },
        }
      : {}),
    ...(researchMode && chatRequest.research_resume
      ? {
          researchResume: {
            sources: chatRequest.research_resume.sources ?? [],
            steps: (chatRequest.research_resume.steps ?? []) as ResearchStep[],
            approvedSteps: (chatRequest.research_resume.approved_steps ?? []) as ResearchStep[],
            deliverable: normalizeResearchDeliverable(chatRequest.research_resume.deliverable),
            ...(chatRequest.research_resume.guidance
              ? { guidance: chatRequest.research_resume.guidance }
              : {}),
          },
        }
      : {}),
    indicResult,
    freeTrial,
    contextTrim,
    ...(contextWindowNotice ? { contextWindowNotice } : {}),
    ...(routeAffinity ? { routeAffinity } : {}),
    llmRequest,
  };
}
