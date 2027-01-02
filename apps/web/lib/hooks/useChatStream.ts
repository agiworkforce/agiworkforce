'use client';

import { RESEARCH_OFFER_HEADER, readResearchOfferHeader } from '@/lib/research-offer';
import { CONNECTOR_OFFER_HEADER, readConnectorOfferHeader } from '@agiworkforce/cloud-contracts';
import {
  assistantErrorContent,
  interruptedTurnFailure,
} from '@/features/chat/lib/turn-error-notice';
import type { FreeLimit } from '@agiworkforce/cloud-contracts';
import { readFreeLimit } from '@/features/chat/lib/freeLimitRecovery';
import {
  isMessageHeld,
  isMessageUnsent,
  noteMessageHeld,
  noteMessageSaved,
  noteMessageSaving,
  noteMessageUnsent,
} from '@/features/chat/lib/cached-transcript';
import { trackMessageSave } from '@/features/chat/lib/pending-message-saves';
import { forgetUnsentQuestion, keepUnsentQuestion } from '@/features/chat/lib/unsent-questions';
import { parkUnsentDraft } from '@/features/chat/lib/parked-draft';
import type { ChatOutputFormat } from '@/lib/chat-output-format';
import { EMPTY_KEPT_ASSISTANT_CONTENT } from '@/lib/chat-kept-messages';
import {
  chatCompletionEndpoint,
  freeQuotaSelection,
} from '@/features/chat/lib/free-quota-selection';
import {
  createContext,
  useCallback,
  useContext,
  useRef,
  useEffect,
  useState,
  useSyncExternalStore,
  type MutableRefObject,
} from 'react';
import {
  admitInteractiveCard,
  capInteractiveCards,
  INITIAL_STREAM_SEQUENCE_STATE,
  INTERACTIVE_CARD_DELTA_KEY,
  INTERACTIVE_CARD_REQUEST_KEY,
  INTERACTIVE_CARDS_MAX_PER_MESSAGE,
  inspectStreamSequence,
  isStreamEnvelope,
  messageKindForAgentEvent,
  readUsageLimitStop,
  SAFETY_DECLINED_ANSWER,
  TERMINAL_AGENT_TASK_STATES,
  USAGE_LIMIT_STOP_DELTA_KEY,
  type InteractiveCard,
  type InteractiveCardClientCapability,
  type AnswerUiValue,
  type InteractiveCardResponsePayload,
  type KnownInteractiveCardKind,
  type StreamSequenceState,
} from '@agiworkforce/types';
import {
  answeringRunOf,
  CLIENT_CAPABILITIES_REQUEST_HEADER,
  PLAN_UPGRADE_CAPABILITY,
  parseInteractiveCardDelta,
} from '@agiworkforce/cloud-contracts';
import { accountSecurityVerifyPageHref } from '@agiworkforce/cloud-contracts/account-security';
import { EXPLICIT_ARTIFACT_DERIVATION_POLICY } from '@agiworkforce/artifacts';
import { webSearchAskedInText } from '@/lib/web-search/asked-in-text';
import { asksForSourceList } from '@agiworkforce/search';
import { useSession } from '@/lib/identity/client';
import {
  useSessionSnapshot,
  type IdentitySessionSnapshot,
} from '@/lib/identity/useSessionSnapshot';
import { createRequestAuthority, type RequestAuthority } from '@/lib/identity/request-authority';
import {
  createChatRequestSettlements,
  createChatRequestToken as settlementToken,
  type ChatRequestAuthToken,
  type ChatRequestSettlement,
  type ChatRequestSettlements,
} from './chat-request-settlement';
import { toast } from 'sonner';
import {
  generatedFileFromArtifactEvent,
  mergeProducedFile,
} from './generatedFileFromArtifactEvent';
import {
  useChatStore,
  selectIsActiveConversationStreaming,
  type Message,
  type Attachment,
  type MessageMetadata,
  type MessageResearchState,
  type MessageToolEntry,
} from '@shared/stores/web-chat-store';
import { useThinkingStore } from '@shared/stores/thinking-store';
import {
  ASSISTANT_CONTENT_CHANGED_REASON,
  readRunningChat,
  type RunningChatReference,
} from '@agiworkforce/cloud-contracts';
import { useFastModeAllowanceStore } from '@shared/stores/fast-mode-allowance-store';
import { readSelectedLocalModel } from '@features/desktop-host';
import {
  LOCAL_ATTACHMENTS_UNSUPPORTED,
  LOCAL_TURN_IN_CLOUD_CHAT,
  conversationHoldsLocalTurns,
  resolveLocalModel,
  runLocalTurn,
  toLocalChatMessages,
} from '@features/chat/lib/local-turn';
import { readLocalPersonalContext } from '@features/chat/lib/local-personal-context';
import { onAppCommand } from '@shared/lib/app-commands';
import { isLeftOnServer, serverTurnsOpen, stopServerTurn } from '@shared/lib/server-turns';
import { ActiveRuns } from './active-runs';
import { logger } from '@shared/lib/logger';
import { trackProductEvent } from '@shared/lib/product-analytics';
import {
  APPLIED_EFFORT_HEADER,
  REQUESTED_EFFORT_HEADER,
  getModelMetadataById,
  readServedModelFrame,
  SERVED_MODEL_DELTA_KEY,
  MANAGED_MEMORY_CITATIONS_HEADER,
  managedMemoryLocalTurnContext,
  resolveThinkingSendPolicy,
  resolveRequestedThinking,
  thinkingOnByDefault,
  thinkingRequestFields,
  resolveModelEffort,
  turnRequestsReasoning,
  WEB_SEARCH_CITATION_DELTA_KEY,
  WEB_SEARCH_CITATION_KIND,
  AGI_WORK_MODE,
  type CloudWorkModeRequest,
  type Effort,
  type WebSearchCitationDeltaWire,
} from '@agiworkforce/types';
import { createManagedChatIdempotencyKey } from '@agiworkforce/utils/managed-chat-idempotency';
import {
  endStepsLeftBehind,
  postDeviceStepResults,
  readDeviceStepRequested,
  readPendingDeviceSteps,
  waitForDeviceSteps,
  type DeviceWaitEnd,
  type PendingDeviceStep,
} from '@/features/desktop-host';
import { readChatHostContext } from '@/lib/device-steps/host-headers';
import {
  AGENT_EVENT_SCHEMA_VERSION,
  createManagedCloudChatClient,
  cancelRunOfStoppedSend,
  createManagedCloudAgentRunClient,
  ManagedCloudAgentRunHttpError,
  ManagedCloudChatHttpError,
  parseAgentEventDelta,
  parseGeneratedFilesDelta,
  reconcileManagedCloudPublicText,
  readPersistedCloudToolApproval,
  isApprovingToolDecision,
  readToolApprovalRequestContext,
  readToolApprovalReview,
  TOOL_APPROVAL_SCOPE_DECISIONS,
  readManagedCloudAgentRunHandle,
  managedCloudAgentRunPath,
  MANAGED_CLOUD_AGENT_RUN_ID_HEADER,
  MANAGED_CLOUD_AGENT_RUN_URL_HEADER,
  MANAGED_CLOUD_TOOL_LOOP_DURABLE,
  MANAGED_CLOUD_TOOL_LOOP_HEADER,
  CloudToolApprovalProjectionSchema,
  TOOL_APPROVAL_RESUME_PATH,
  TOOL_INPUT_RESUME_PATH,
  managedCloudMessagePath,
  type ManagedCloudAgentRunHandle,
  type ManagedCloudAgentRunReference,
  type ManagedCloudMessageMark,
  type ManagedCloudSaveMessageOptions,
  type ToolInputResumeRequest,
  type ToolApprovalDecisionValue,
} from '@agiworkforce/cloud-contracts';
import {
  applyAgentActivityEvent,
  finishAgentActivityLocally,
  isBrowserUserActive,
  isBrowserUserWatching,
  startAgentActivityLocally,
  subscribeBrowserActivity,
  withoutGenerationProgress,
  type AgentActivityState,
  type AgentActivityToolEntry,
  readServerSentEvents,
  ServerSentEventDecoder,
  splitJoinedServerSentEventData,
  SSE_DONE_DATA,
} from '@agiworkforce/client-runtime';
import {
  AnswerUiMessageResponseSchema,
  INTERACTIVE_CARD_RESPONSE_PATH,
  RESPONDABLE_INTERACTIVE_CARD_KIND,
  interactiveCardAcceptsResponse,
  interactiveCardNeedsResume,
  type InteractiveCardResponseRequest,
} from '@agiworkforce/cloud-contracts';
import { addCsrfHeaders, getCsrfToken } from '@/lib/client/csrf';
import {
  fallbackStepLabel,
  FALLBACK_REASON_HEADER,
  handedOverTurnReason,
  MOVED_FROM_MODEL_HEADER,
  MOVED_REASON_HEADER,
  type FreeModelHandoffReasonCode,
} from '@/lib/chat-fallback-reason';
import {
  IN_FLIGHT_TURN_RECHECK_MS,
  IN_FLIGHT_TURN_STALL_DEADLINE_MS,
  TRANSCRIPT_REREAD_EVENT,
  TURN_MAY_RUN_EVENT,
  announceInFlightTurnSettled,
  askWhetherTurnIsRunning,
  shouldAskWhetherTurnIsRunning,
  type InFlightTurnRecovery,
  type InFlightTurnSettledDetail,
} from './inFlightTurnRecovery';
import {
  startTurnStartTicker,
  turnStartSummary,
  withTurnStartSummary,
  type TurnStartTicker,
} from './turnStartProgress';
import { SECRET_REDACTION_COUNT_HEADER } from '@agiworkforce/cloud-contracts';
import {
  CONTEXT_WINDOW_NOTICE_HEADER,
  readContextWindowNoticeHeader,
} from '@agiworkforce/cloud-contracts';
import {
  ATTACHMENTS_TRUNCATED_HEADER,
  readAttachmentTruncationHeader,
} from '@agiworkforce/cloud-contracts';
import {
  PAST_CHAT_CITATIONS_HEADER,
  PAST_CHAT_LINKS_REQUEST_KEY,
  PROJECT_FILE_CITATIONS_HEADER,
  readMemoryCitationsHeaderValue,
  readPastChatSourcesHeaderValue,
  readProjectSourcesHeaderValue,
} from '@/lib/chat-project-sources';
import { getBrowserTimeZone } from '@/lib/client/browser-timezone';
import { createFrameCoalescedAppender } from '@/lib/client/frame-coalesced-appender';
import { startChatLatencyTrace, type ChatLatencyTrace } from '@/lib/client/chat-latency';
import {
  ThinkingTagSplitter,
  type ThinkingTagPart,
} from '@agiworkforce/provider-protocol/thinking-tag-splitter';
import {
  isFreeTrialErrorCode,
  isOwnFreeLimit,
  useFreeTrialStore,
} from '@/features/chat/stores/freeTrialStore';
import type {
  AgentEvent,
  AgentEventEnvelope,
  AgentEventToolCategory,
  AgentTaskState,
  ResearchDeliverableSpec,
  ResearchStep,
} from '@agiworkforce/types';
import {
  elapsedAtStop,
  interruptedResearch,
  parseResearchPlanClarify,
  parseResearchPlanEvent,
  parseResearchPlanTitle,
  rendersResearchPlan,
  researchAfterRunEnded,
  researchFromRunEvent,
} from '@/features/chat/utils/research-plan';
import { noteResearchPlanAsked } from '@/features/chat/lib/research-plan-decision';
import {
  parseResearchPlanQuestions,
  parseResearchRunConfig,
} from '@agiworkforce/unified-chat/research-plan';
import { parseResearchGapsEvent } from '@/features/chat/components/research/ResearchPlan';
import { settingsSectionPath } from '@/features/settings/lib/web-settings-sections';
import { surfaceUsageCreditsNotice } from '@/features/billing/lib/usage-credits-notice';
import { deriveAgentActivityLabel, extractToolActivityArgument } from './agentActivityLabel';
import {
  isAnswerDeleted,
  isUnbranchedThread,
  resolveVisibleThread,
  stampLinearParents,
  threadEnd,
} from '@/features/chat/lib/messageThread';
import {
  parseAgiWorkPlanEvent,
  parseAgiWorkPlanReview,
  type AgiWorkGoalInput,
  type AgiWorkPlanReview,
} from '@/features/chat/utils/agiwork-plan';
import {
  resolveQuotaPaywallSlot,
  type ServerQuotaRecovery,
} from '@/features/chat/lib/quotaPaywallSlot';
import { isAccountWideUsageBlock } from '@/features/chat/stores/account-usage-block';
import { readRetryAt } from '@/features/chat/lib/freeCapacityRecovery';
import { ROUTE_LANE_HEADER, readRouteLane } from '@agiworkforce/cloud-contracts';
import {
  WORK_MODE_DELTA_KEY,
  SECOND_TRY,
  SECOND_TRY_REQUEST_HEADER,
  WORK_MODE_HEADER,
  WORK_WITHHELD_DELTA_KEY,
  WORK_WITHHELD_HEADER,
  readWorkModeSignal,
  readWorkWithheldSignal,
  type WorkWithheldReason,
} from '@agiworkforce/cloud-contracts';
import { useBillingStore } from '@shared/stores/web-auth-store';
import {
  createSendReplayMetadata,
  replayedThinking,
  hasWebSearchSources,
  type SearchResult,
} from '@/features/chat/types/message-metadata';
import {
  CONTINUE_GENERATION_INSTRUCTION,
  hasVisibleContent,
  isMessageContinuable,
} from '@/features/chat/lib/continue-generation';
import { turnWaitsForDevice } from '@/features/chat/lib/pending-approval';
import { isTerminalAgentEventEnvelope } from '@/features/chat/lib/agent-activity-notice';
import { applyTurnEvidenceEvent } from '@agiworkforce/unified-chat/turn-evidence';
import {
  hasCanonicalToolActivity,
  insertCitationMarkers,
  normalizeCitationUrl,
  repairContinuationSeam,
  SEAM_INSPECTION_WINDOW,
  type CitationSpan,
  settledActivityStatus,
} from '@agiworkforce/unified-chat';
import { networkErrorMessage, toUserMessage } from '@/lib/user-error-message';
import { durableAttachmentDescriptors } from '@/features/chat/lib/persisted-attachments';
import { normalizePromotionalChatHistory } from '@/features/chat/lib/promotional-chat-request';
import { buildModelHistory, type ModelHistoryMessage } from '@/features/chat/lib/model-history';
import {
  citationSpansFromAnchors,
  type CitationAnchor,
} from '@/features/chat/lib/citation-anchors';
import {
  freeModelAttachmentKind,
  freeQuotaChatOffering,
  routeFreeModelTurn,
} from '@/features/chat/lib/free-model-handoff';
import { CHINESE_HQ_PROVIDER_NOT_OPTED_IN_CODE } from '@agiworkforce/compliance';
import { announceNamedProviderConsentRequired } from '@/features/models/lib/named-provider-consent-client';
import { beginStreamPhase, endStreamPhase } from '@/features/chat/stores/stream-phase-store';
import {
  cancelCloudRunAndConfirm,
  CLOUD_STOP_FAILED_MESSAGE,
  CLOUD_STOP_UNCONFIRMED_MESSAGE,
} from '@/features/chat/lib/cancel-cloud-run';
import {
  reasoningBlockSeconds,
  turnThinkingSeconds,
} from '@agiworkforce/unified-chat/thinking-duration';
import { summarizeMcpContext } from '@/features/chat/lib/mcp-context-summary';
import type { McpContextSelection } from '@/features/connectors/lib/mcp-context-selection';
import type { MemoryCommandReport } from '@/features/chat/hooks/use-explicit-memory-commands';
import type { RoutingProfileChoice } from '@agiworkforce/types';
import { createAgentEventLedger, type AgentEventLedger } from '@/lib/streaming/agent-event-id';
import {
  citedSourcesFirst,
  CitationOffsetRecorder,
  displaySourceSnippet,
  mergeNumberedSearchResults,
} from '@agiworkforce/unified-chat/message-sources';

interface SendMessageOptions {
  model?: string;
  userMessageId?: string;
  assistantMessageId?: string;
  temperature?: number;
  maxTokens?: number;
  attachments?: Attachment[];
  conversationId?: string;
  authority?: RequestAuthority;
  webSearch?: boolean;
  searchRequested?: boolean;
  webFetch?: boolean;
  codeExecution?: boolean;
  officeCreation?: boolean;
  officeFormat?: ChatOutputFormat;
  thinkingEnabled?: boolean;
  thinkingEffort?: Effort;
  styleMode?: string;
  styleInstruction?: string;
  artifactInstruction?: string;
  attachmentRefusalNote?: string;
  /** Kept with the question for a model on this device; a cloud turn has no use for it. */
  localReference?: string;
  skillName?: string;
  mcpContext?: McpContextSelection;
  /** Connector ids switched off for this conversation; their tools are not offered to the model. */
  disabledConnectorIds?: string[];
  /** False only after the first-party client has confirmed that no account connector is enabled. */
  connectorToolsEnabled?: boolean;
  /** Per-chat Memory override. False skips injecting and writing account memories for this turn. */
  memoryEnabled?: boolean;
  memoryCommand?: MemoryCommandReport;
  /** Another device asked for this turn, so the server holds it to the remote work switch. */
  askedRemotely?: boolean;
  routingProfile?: RoutingProfileChoice;
  research?: boolean;
  /** §24: what this research run may read, chosen on the plan card. */
  researchSources?: {
    files?: boolean;
    allowDomains?: string[];
    denyDomains?: string[];
    connectors?: string[];
  };
  researchResume?: {
    sources: Array<{ url: string; title?: string; snippet?: string; retrievedAt?: string }>;
    steps: ResearchStep[];
    /** The plan the user pressed Start on after the server paused for approval. */
    approvedSteps?: ResearchStep[];
    /** What that approved run was asked to produce. */
    deliverable?: ResearchDeliverableSpec;
    guidance?: string;
    /** The id the run's last plan event carried; without it the server counts a new run. */
    runId?: string;
    /** The message of the plan this starts. The server refuses one that is no longer there. */
    planMessageId?: string;
    /** The person pressed Retry, or Start again on a cancelled plan; a plan's own Start never says so. */
    retriesRun?: boolean;
  };
  workMode?: CloudWorkModeRequest;
  agiWorkGoal?: AgiWorkGoalInput;
  /** Steps the user approved, edited or chose to retry; the server runs them instead of planning. */
  agiWorkPlan?: string[];
  onTurnCommitted?: (replacedOnServer: boolean) => void;
  /** Rows this turn replaces; the server removes them in the write that saves the new question. */
  replacesMessageIds?: readonly string[];
  /**
   * Edit-as-sibling: the parent the REVISED user message hangs from, which is
   * the edited message's own parent. The two become variants of the same turn
   * and the original keeps the tail it already produced.
   */
  userMessageParentId?: string | null;
  /**
   * Regenerate-as-sibling: the user message to answer again. No user message is
   * created or persisted, the new answer hangs straight off this one, beside
   * the answer that is already there.
   */
  regenerateParentMessageId?: string;
  /**
   * The caller painted this turn under a client-generated placeholder id
   * because the real conversation did not exist yet (the fresh-chat send
   * path). Resolves to the server id once the create call lands, or null if
   * it never does; `sendMessage` renames the placeholder to that id before
   * touching the network.
   */
  ensureConversationId?: () => Promise<string | null>;
  /** Whether the chat `ensureConversationId` creates is temporary, so that nothing of it is kept. */
  startsTemporaryChat?: boolean;
}

const CLIENT_MESSAGE_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function resolveClientMessageId(value: string | undefined): string {
  return value && CLIENT_MESSAGE_ID_PATTERN.test(value) ? value : crypto.randomUUID();
}

const STYLE_SYSTEM_INSTRUCTIONS: Record<string, string> = {
  concise: 'Be concise. Give short, direct answers without unnecessary detail.',
  formal: 'Use formal, professional language. Be precise and structured.',
  explanatory: 'Be thorough and educational. Explain concepts in detail with examples.',
};

export type ToolApprovalDecision = ToolApprovalDecisionValue;

type ActiveRun = Pick<ManagedCloudAgentRunHandle, 'runId'> & {
  resumed?: boolean;
  assistantMessageId?: string;
  authority?: RequestAuthority;
  settlement?: ChatRequestSettlement;
};

/** Names the server run an answer sets going again. The result ends that. */
type TrackResumedRun = (conversationId: string, run: ActiveRun) => () => void;

export interface UseChatStreamReturn {
  sendMessage: (content: string, options?: SendMessageOptions) => Promise<boolean>;
  stopGeneration: (conversationId?: string) => void;
  continueGeneration: (
    assistantMessageId: string,
    options?: { conversationId?: string },
  ) => Promise<void>;
  resumeInteractiveCardTurn: (
    assistantMessageId: string,
    options?: { force?: boolean },
  ) => Promise<void>;
  respondToInteractiveCard: (
    binding: InteractiveCardResponseBinding,
    payload: InteractiveCardResponsePayload,
  ) => Promise<void>;
  isInteractiveCardResponsePending: (binding: InteractiveCardResponseBinding) => boolean;
  requestAnswerUiMessage: (
    binding: InteractiveCardResponseBinding,
    actionId: string,
    values: Record<string, AnswerUiValue>,
  ) => Promise<string | null>;
  resolveToolApproval: (
    assistantMessageId: string,
    toolCallId: string,
    decision: ToolApprovalDecision,
    guidance?: string,
  ) => Promise<void>;
  resolveToolInput: (
    assistantMessageId: string,
    toolCallId: string,
    inputResponses: Record<string, unknown>,
  ) => Promise<boolean>;
  steerActiveTurn: (conversationId: string, message: string) => Promise<string | null>;
  isStreaming: boolean;
}

const NO_RECOVERY_OPTIONS: readonly ServerQuotaRecovery[] = Object.freeze([]);

class ChatApiError extends Error {
  code: string | undefined;
  reason: string | undefined;
  status: number | undefined;
  resetAt: string | undefined;
  retryAt: string | undefined;
  recovery: readonly ServerQuotaRecovery[];
  freeLimit: FreeLimit | undefined;
  alternativeModel: string | undefined;
  /** On a refusal because another turn runs: the chat holds the question all the same. */
  questionSaved: boolean;
  /** The turn that runs answers this very question. */
  questionBeingAnswered: boolean;
  /** On a refusal because the plan's answers are taken: a chat that takes one. */
  runningChat: RunningChatReference | undefined;

  constructor(
    message: string,
    options: {
      code?: string;
      reason?: string;
      status?: number;
      resetAt?: string;
      retryAt?: string;
      recovery?: readonly ServerQuotaRecovery[];
      freeLimit?: FreeLimit;
      alternativeModel?: string;
      questionSaved?: boolean;
      questionBeingAnswered?: boolean;
      runningChat?: RunningChatReference;
    } = {},
  ) {
    super(message);
    this.name = 'ChatApiError';
    this.code = options.code;
    this.reason = options.reason;
    this.status = options.status;
    this.resetAt = options.resetAt;
    this.retryAt = options.retryAt;
    this.recovery = options.recovery ?? NO_RECOVERY_OPTIONS;
    this.freeLimit = options.freeLimit;
    this.alternativeModel = options.alternativeModel;
    this.questionSaved = options.questionSaved === true;
    this.questionBeingAnswered = options.questionBeingAnswered === true;
    this.runningChat = options.runningChat;
  }
}

const CONVERSATION_RUN_IN_PROGRESS_CODE = 'conversation_run_in_progress';

/** The chat is being answered, from another tab or device: nothing began, and nothing failed. */
function isRunningElsewhere(error: unknown): error is ChatApiError {
  return error instanceof ChatApiError && error.code === CONVERSATION_RUN_IN_PROGRESS_CODE;
}

function readErrorResetAt(payload: unknown, response: Response): string | undefined {
  if (payload && typeof payload === 'object') {
    const body = payload as Record<string, unknown>;
    const error = body['error'];
    const candidate =
      error && typeof error === 'object'
        ? (error as Record<string, unknown>)['resets_at']
        : body['resets_at'];
    if (typeof candidate === 'string' && !Number.isNaN(Date.parse(candidate))) {
      return new Date(candidate).toISOString();
    }
  }
  const retryAfter = response.headers.get('retry-after');
  if (retryAfter) {
    const seconds = Number(retryAfter);
    if (Number.isFinite(seconds) && seconds > 0) {
      return new Date(Date.now() + seconds * 1000).toISOString();
    }
  }
  return undefined;
}

function readString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function readServerQuotaRecoveryOption(value: unknown): ServerQuotaRecovery | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const action = readString((value as Record<string, unknown>)['action']);
  const href = readString((value as Record<string, unknown>)['href']);
  return action && href ? { action, href } : undefined;
}

/**
 * Both shapes the wire uses. A managed quota refusal names one way out and sends
 * an object; the free lane offers several and sends an array. Reading only the
 * object left every free-lane recovery on the floor, so the client keeps one
 * list and lets the resolvers decide which entries they can render.
 */
function readServerQuotaRecoveries(value: unknown): readonly ServerQuotaRecovery[] {
  if (Array.isArray(value)) {
    return value.flatMap((entry) => {
      const option = readServerQuotaRecoveryOption(entry);
      return option ? [option] : [];
    });
  }
  const option = readServerQuotaRecoveryOption(value);
  return option ? [option] : NO_RECOVERY_OPTIONS;
}

/**
 * True only for an expired or missing session. A 403 is a permission answer and
 * a 429 is a quota answer, neither means "sign in and try that again", so
 * neither should repopulate the composer.
 */
function isSessionExpiredError(error: unknown): boolean {
  if (error instanceof ChatApiError) return error.status === 401;
  return false;
}

function isPasskeyRequiredChatError(error: unknown): boolean {
  return (
    error instanceof ChatApiError &&
    error.status === 403 &&
    error.code?.toUpperCase() === 'PASSKEY_REQUIRED'
  );
}

/**
 * The gateway refuses a turn when the account has no terms acceptance on
 * record or is past a material revision's deadline. The acceptance page is the
 * only way forward, so the draft is parked and the page opened, as for a
 * passkey step-up.
 */
function isTermsAcceptanceRequiredChatError(error: unknown): boolean {
  return (
    error instanceof ChatApiError &&
    error.status === 403 &&
    error.code?.toLowerCase() === 'terms_acceptance_required'
  );
}

function termsAcceptancePageHref(returnTo: string, review = false): string {
  return `/login/complete?${review ? 'review=terms&' : ''}redirectTo=${encodeURIComponent(returnTo)}`;
}

const TERMS_NOTICE_SEEN_KEY = 'agi.terms-notice-seen';

/**
 * The gateway names a newer Terms of Service version on a turn from an account
 * that accepted an older one. Continued use accepts it, as with ChatGPT and
 * Claude, so this is a one-time notice per version, not a click-through;
 * while a material revision is pending it names the date and offers to accept.
 */
function surfaceTermsNotice(response: Response): void {
  const version = response.headers.get('X-AGI-Terms-Notice')?.trim();
  if (!version) return;
  try {
    if (window.localStorage.getItem(TERMS_NOTICE_SEEN_KEY) === version) return;
    window.localStorage.setItem(TERMS_NOTICE_SEEN_KEY, version);
  } catch {
    return;
  }
  const requiredFrom = Date.parse(response.headers.get('X-AGI-Terms-Required-From') ?? '');
  if (Number.isFinite(requiredFrom)) {
    const deadline = new Date(requiredFrom).toLocaleDateString(undefined, { dateStyle: 'long' });
    const returnTo = `${window.location.pathname}${window.location.search}`;
    toast.info(`Our Terms of Service changed. Accept them by ${deadline} to keep chatting.`, {
      duration: 15_000,
      action: {
        label: 'Review terms',
        onClick: () => window.location.assign(termsAcceptancePageHref(returnTo, true)),
      },
    });
    return;
  }
  toast.info('Our Terms of Service were updated. Using AGI means you accept them.', {
    duration: 8_000,
    action: { label: 'Read terms', onClick: () => window.open('/terms', '_blank', 'noopener') },
  });
}

const BILLING_NOTICE_SEEN_KEY = 'agi.billing-notice-seen';

// A lapsed paid plan is served as Free and the gateway names the subscription
// status. Once per status per browser session, so it reminds without nagging.
function surfaceBillingNotice(response: Response): void {
  const status = response.headers.get('X-AGI-Billing-Notice')?.trim();
  if (!status) return;
  try {
    if (window.sessionStorage.getItem(BILLING_NOTICE_SEEN_KEY) === status) return;
    window.sessionStorage.setItem(BILLING_NOTICE_SEEN_KEY, status);
  } catch {
    return;
  }
  toast.info('Your plan lapsed. Update your payment method.', {
    duration: 15_000,
    action: {
      label: 'Open billing',
      onClick: () => window.location.assign(settingsSectionPath('billing')),
    },
  });
}

function readChatApiErrorPayload(
  payload: unknown,
  fallbackMessage: string,
): {
  message: string;
  code?: string;
  reason?: string;
  recovery?: readonly ServerQuotaRecovery[];
  retryAt?: string;
  freeLimit?: FreeLimit;
  alternativeModel?: string;
  questionSaved?: boolean;
  questionBeingAnswered?: boolean;
  runningChat?: RunningChatReference;
} {
  if (!payload || typeof payload !== 'object') {
    return { message: fallbackMessage };
  }

  const body = payload as Record<string, unknown>;
  const topLevelMessage = readString(body['message']);
  const topLevelCode = readString(body['code']);
  const error = body['error'];

  if (typeof error === 'string') {
    return { message: readString(error) ?? fallbackMessage, code: topLevelCode };
  }

  if (error && typeof error === 'object') {
    const errorBody = error as Record<string, unknown>;
    const nestedMessage = readString(errorBody['message']);
    const nestedCode = readString(errorBody['code']);
    const reason = readString(errorBody['reason']);
    const recovery = readServerQuotaRecoveries(errorBody['recovery']);
    const retryAt = readRetryAt(errorBody['retry_at']);
    const freeLimit = readFreeLimit(errorBody['free_limit']);
    const alternativeModel = readString(errorBody['alternative_model']);
    const runningChat = readRunningChat(errorBody);
    return {
      message: nestedMessage ?? topLevelMessage ?? fallbackMessage,
      code: nestedCode ?? topLevelCode,
      ...(reason ? { reason } : {}),
      ...(recovery.length > 0 ? { recovery } : {}),
      ...(retryAt ? { retryAt } : {}),
      ...(freeLimit ? { freeLimit } : {}),
      ...(alternativeModel ? { alternativeModel } : {}),
      ...(errorBody['question_saved'] === true ? { questionSaved: true } : {}),
      ...(errorBody['question_being_answered'] === true ? { questionBeingAnswered: true } : {}),
      ...(runningChat ? { runningChat } : {}),
    };
  }

  return { message: topLevelMessage ?? fallbackMessage, code: topLevelCode };
}

async function chatApiErrorFromResponse(
  response: Response,
  fallbackMessage: string,
): Promise<ChatApiError> {
  const errorData: unknown = await response.json().catch(() => ({}));
  const {
    message,
    code,
    reason,
    recovery,
    retryAt,
    freeLimit,
    alternativeModel,
    questionSaved,
    questionBeingAnswered,
    runningChat,
  } = readChatApiErrorPayload(errorData, fallbackMessage);
  return new ChatApiError(message, {
    code,
    ...(reason ? { reason } : {}),
    status: response.status,
    resetAt: readErrorResetAt(errorData, response),
    ...(recovery ? { recovery } : {}),
    ...(retryAt ? { retryAt } : {}),
    ...(freeLimit ? { freeLimit } : {}),
    ...(alternativeModel ? { alternativeModel } : {}),
    ...(questionSaved ? { questionSaved } : {}),
    ...(questionBeingAnswered ? { questionBeingAnswered } : {}),
    ...(runningChat ? { runningChat } : {}),
  });
}

function getVisibleErrorMessage(error: unknown): string {
  if (typeof error === 'string' && error.trim()) {
    return networkErrorMessage(error) ?? error.trim();
  }
  return toUserMessage(error, 'An unknown error occurred');
}

export interface StreamErrorInfo {
  message: string;
  code?: string;
  retryable?: boolean;
  /** Only ever the figure the provider supplied; never defaulted here. */
  retryAfterSeconds?: number;
  requestId?: string;
}

/**
 * The activity a Continue starts from. A leg that failed left the activity
 * closed as failed, with the failure this client appended for it; closed, it
 * would ignore the new leg and be saved as failed however the leg ends. It is
 * reopened so the new leg's own ending closes it, keeping every other entry.
 */
function reopenedAfterFailedLeg(
  activity: AgentActivityState | undefined,
): AgentActivityState | undefined {
  if (activity?.status !== 'failed') return activity;
  const { completedAtMs: _closedAt, stopReason: _stopReason, ...open } = activity;
  return {
    ...open,
    status: 'running',
    entries: activity.entries.flatMap((entry) => {
      if (entry.kind === 'error' && entry.id.startsWith('error:local:')) return [];
      if (entry.kind !== 'progress' || entry.progressId !== 'local-starting') return [entry];
      const { completedAtMs: _entryClosedAt, ...running } = entry;
      return [{ ...running, status: 'running' as const }];
    }),
  };
}

/**
 * A mid-stream failure, whichever of the three frames carried it: the legacy
 * web wire's `x_stream_error` delta, an agent-event envelope, or a bare
 * string. Read in one place because the fields a reader needs kept arriving on
 * one of the three only.
 */
function readStreamErrorFrame(raw: unknown): StreamErrorInfo | undefined {
  if (typeof raw === 'string') return raw ? { message: raw } : undefined;
  if (!raw || typeof raw !== 'object') return undefined;
  const frame = raw as Record<string, unknown>;
  const message = frame['message'];
  if (typeof message !== 'string' || !message) return undefined;
  const code = frame['code'];
  const retryable = frame['retryable'];
  const retryAfterSeconds = frame['retryAfterSeconds'];
  const requestId = frame['requestId'];
  return {
    message,
    ...(typeof code === 'string' && code ? { code } : {}),
    ...(typeof retryable === 'boolean' ? { retryable } : {}),
    ...(typeof retryAfterSeconds === 'number' && Number.isFinite(retryAfterSeconds)
      ? { retryAfterSeconds }
      : {}),
    ...(typeof requestId === 'string' && requestId ? { requestId } : {}),
  };
}

const STOPPED_FINISH_REASON = 'stopped';
/** Why a request ends when the person stops it, and not its session or its page. */
const STOPPED_BY_PERSON = new DOMException('The person stopped the turn', 'AbortError');
const RATE_LIMITED_SAVE_STATUS = 429;

type AuthTokenProvider = ChatRequestAuthToken;

function authorityToken(
  authority: RequestAuthority,
  requests?: ChatRequestSettlements,
): AuthTokenProvider {
  return Object.assign(() => authority.getToken(), { authority, requests });
}

function isSameSession(one: IdentitySessionSnapshot, other: IdentitySessionSnapshot): boolean {
  return one.userId === other.userId && one.sessionId === other.sessionId;
}

type RenewAuthority = (conversationId: string, stale: RequestAuthority) => RequestAuthority | null;

/** The same request under the person's session as it reads now, or null when it is not theirs. */
function renewRequestOwner(
  stale: AuthTokenProvider,
  request: ChatRequestSettlement,
  requests: ChatRequestSettlements,
  renewAuthority: RenewAuthority | undefined,
): AuthTokenProvider | null {
  if (!stale.authority || !request.isCurrent()) return null;
  const renewed = renewAuthority?.(request.conversationId, stale.authority);
  return renewed ? settlementToken(authorityToken(renewed, requests), request, requests) : null;
}

function trackSettlement<T>(getAuthToken: AuthTokenProvider, work: Promise<T>): Promise<T> {
  return getAuthToken.settlement?.track(work) ?? work;
}

function assertTokenOwner(getAuthToken: AuthTokenProvider): void {
  getAuthToken.authority?.assertCurrent();
  getAuthToken.settlement?.assertCurrent();
}

function tokenOwnerCurrent(getAuthToken: AuthTokenProvider): boolean {
  return (
    (getAuthToken.authority?.isCurrent() ?? true) && (getAuthToken.settlement?.isCurrent() ?? true)
  );
}

function ownerFetch(getAuthToken: AuthTokenProvider): typeof fetch {
  if (getAuthToken.dispatchFetch) {
    return async (input, init) => {
      assertTokenOwner(getAuthToken);
      const response = await getAuthToken.dispatchFetch!(input, init);
      assertTokenOwner(getAuthToken);
      return response;
    };
  }
  return getAuthToken.authority?.fetch ?? fetch;
}

type SaveRetryOptions = ManagedCloudSaveMessageOptions;

const messageSavesInFlight = new Map<string, Promise<unknown>>();

/**
 * The Deep Research run id each answer's latest plan event carried, by message.
 * A continuation that replaces that answer sends it back, so the server
 * continues the counted run instead of counting a new one.
 */
const researchRunIdsByMessage = new Map<string, string>();
const MAX_REMEMBERED_RESEARCH_RUNS = 200;

function rememberResearchRunId(messageId: string, plan: unknown): void {
  const runId = (plan as { run_id?: unknown } | null)?.run_id;
  if (typeof runId !== 'string' || !runId) return;
  researchRunIdsByMessage.delete(messageId);
  researchRunIdsByMessage.set(messageId, runId);
  if (researchRunIdsByMessage.size > MAX_REMEMBERED_RESEARCH_RUNS) {
    const oldest = researchRunIdsByMessage.keys().next().value;
    if (oldest !== undefined) researchRunIdsByMessage.delete(oldest);
  }
}

export function researchRunIdField(
  resume: { runId?: string } | undefined,
  replacesMessageIds: readonly string[] | undefined,
): { run_id?: string } {
  if (resume?.runId) return { run_id: resume.runId };
  for (const messageId of replacesMessageIds ?? []) {
    const runId = researchRunIdsByMessage.get(messageId);
    if (runId) return { run_id: runId };
  }
  return {};
}

async function saveMessageToDb(
  conversationId: string,
  message: {
    id?: string;
    role: string;
    content: string;
    model?: string;
    metadata?: MessageMetadata;
    /**
     * Names the row this message branches from; null asks for the root sibling
     * group. Omitted, the server chains it onto whatever the conversation's
     * active leaf is, which is the right answer for a normal turn and the wrong
     * one for a variant, so every sibling write states its parent explicitly.
     *
     * A function is asked when the save starts, so a message that waits to learn its
     * parent already counts as being saved.
     */
    parentId?: string | null | (() => Promise<string | null | undefined>);
    /** `parentId` is only the last message this page shows, and not the place of an edit. */
    continues?: boolean;
  },
  getAuthToken: AuthTokenProvider,
  options: SaveRetryOptions = {},
): Promise<{ id: string }> {
  const id =
    message.id && CLIENT_MESSAGE_ID_PATTERN.test(message.id) ? message.id : crypto.randomUUID();
  const assertWriter = getAuthToken.settlement?.claimMessageWrite(id);
  const receiptAuthority =
    getAuthToken.settlement && getAuthToken.authority
      ? createRequestAuthority(getAuthToken.authority.session, undefined, assertWriter)
      : undefined;
  const receiptToken = receiptAuthority?.getToken ?? getAuthToken;
  const client = createManagedCloudChatClient({
    getAuthToken: receiptToken,
    decorateMutationHeaders: addCsrfHeaders,
    fetchImpl: receiptAuthority?.fetch ?? ownerFetch(getAuthToken),
  });
  const send = async () => {
    const parentId =
      typeof message.parentId === 'function' ? await message.parentId() : message.parentId;
    if (assertWriter) assertWriter();
    else assertTokenOwner(getAuthToken);
    return client.saveMessage(
      conversationId,
      {
        id,
        role: message.role as 'user' | 'assistant' | 'system',
        content: message.content,
        model: message.model,
        metadata: message.metadata ? { ...message.metadata } : undefined,
        // Null is a value the route reads, not an omission: it is the only way
        // to say "root sibling" rather than "continue from the leaf".
        ...(parentId === undefined ? {} : { parentId }),
        ...(parentId && message.continues ? { continues: true } : {}),
      },
      options,
    );
  };
  noteMessageSaving(id);
  const save = (messageSavesInFlight.get(id) ?? Promise.resolve()).then(send, send);
  messageSavesInFlight.set(id, save);
  try {
    const saved = await save;
    if (messageSavesInFlight.get(id) === save) noteMessageSaved(saved.id);
    if (receiptAuthority) receiptAuthority.assertCurrent();
    else assertTokenOwner(getAuthToken);
    return { id: saved.id };
  } catch (error) {
    noteMessageUnsent(id);
    if (error instanceof ManagedCloudChatHttpError) {
      if (error.status === 409 && error.reason === ASSISTANT_CONTENT_CHANGED_REASON) throw error;
      if (error.status === RATE_LIMITED_SAVE_STATUS) {
        console.warn('[useChatStream] Message persistence rate-limited; every retry was refused');
      }
      throw new Error(`Failed to save message to DB: ${error.status}`, { cause: error });
    }
    throw error;
  } finally {
    receiptAuthority?.retire();
    if (messageSavesInFlight.get(id) === save) messageSavesInFlight.delete(id);
  }
}

/**
 * A save that failed after its retries is not something the user can fix, and
 * a toast about it lands over the transcript it is complaining about. Neither
 * leader shows one. The failure is logged so it is still diagnosable.
 */
function notifyPersistenceFailure(kind: 'user' | 'assistant', error: unknown): void {
  console.error(`[useChatStream] Failed to save ${kind} message:`, error);
}

export { saveMessageToDb, notifyPersistenceFailure };

/**
 * The server treats an absent field as "on", so every request that produces a
 * turn in an existing conversation must carry these or the user's opt-outs are lost.
 */
function turnPrivacyRequestFields(
  options: Pick<
    SendMessageOptions,
    'disabledConnectorIds' | 'connectorToolsEnabled' | 'memoryEnabled'
  >,
  isTemporaryConversation: boolean,
) {
  return {
    disabled_connector_ids: options.disabledConnectorIds?.length
      ? options.disabledConnectorIds
      : undefined,
    connector_tools_enabled: options.connectorToolsEnabled,
    memory_enabled: options.memoryEnabled === false ? false : undefined,
    personalization:
      isTemporaryConversation && !useChatStore.getState().temporaryChatPersonalized
        ? false
        : undefined,
  };
}

/** Every row this conversation has loaded, variants included. */
function readConversationRows(conversationId: string): Message[] {
  const state = useChatStore.getState();
  const bucket = state.messagesByConversation[conversationId];
  if (bucket) return bucket;
  return state.activeConversationId === conversationId ? state.messages : [];
}

function readActiveLeaf(conversationId: string): string | null {
  return useChatStore.getState().activeLeafByConversation[conversationId] ?? null;
}

/**
 * Whether this conversation is a tree yet. A conversation that has never
 * branched must keep naming no parents at all: that is what routes its writes
 * down the server's single-statement fast path and keeps a chat nobody has
 * regenerated byte-identical to what it was before variants existed.
 */
function isThreadedConversation(conversationId: string): boolean {
  return !isUnbranchedThread(readConversationRows(conversationId), readActiveLeaf(conversationId));
}

/** Questions placed as a version of another one. Any other follows the last message shown. */
const questionVersions = new Set<string>();

/** A temporary chat leaves nothing behind, not even the words of a message that did not go. */
function isTemporarySend(conversationId: string, options: SendMessageOptions): boolean {
  if (options.ensureConversationId) return options.startsTemporaryChat !== false;
  return Boolean(
    useChatStore.getState().conversations.find((entry) => entry.id === conversationId)?.isTemporary,
  );
}

/**
 * The parent a user message states, in the three-way distinction the write
 * routes share (see `resolveParentId` in the messages route's message-thread
 * lib): a uuid names the branch point, null asks for the root sibling group.
 * which is what an edit of the opening turn is, and absent means this caller
 * has nothing to say about the tree, so a threaded conversation continues from
 * its leaf exactly as the server would.
 */
function resolveUserMessageParentId(
  conversationId: string,
  explicitParentId: string | null | undefined,
): string | null | undefined {
  if (explicitParentId !== undefined) return explicitParentId;
  if (!isThreadedConversation(conversationId)) return undefined;
  return (
    threadEnd(readConversationRows(conversationId), readActiveLeaf(conversationId)) ?? undefined
  );
}

/**
 * Whether regenerating under `parentMessageId` would actually produce a second
 * answer, or merely the first one.
 *
 * The error banner's Retry comes through the same flow, and there the question
 * has no answer yet: converting that conversation to a tree would buy a row lock
 * on every subsequent write and a `parent_id` on every row, for a sibling group
 * of one. Stamping in memory is what lets the linear case be asked the same
 * question as the threaded one.
 */
function regenerateCreatesSibling(conversationId: string, parentMessageId: string): boolean {
  const rows = readConversationRows(conversationId);
  const stamped = stampLinearParents(rows, readActiveLeaf(conversationId));
  return stamped.some((row) => row.parentId === parentMessageId);
}

/** Drops the mark a deleted answer left on its question, and says whether it had one. */
function takeAnswerDeletedMark(conversationId: string, questionId: string): boolean {
  const question = readConversationRows(conversationId).find((row) => row.id === questionId);
  if (!question || !isAnswerDeleted(question)) return false;
  const { answerDeleted: _asked, ...metadata } = question.metadata ?? {};
  useChatStore.getState().updateMessage(questionId, { metadata }, conversationId);
  return true;
}

/**
 * Drops the same mark on the server, and nothing else: saving the question again
 * would replace what the server alone knows of it, such as its stored pictures.
 */
async function clearSavedAnswerDeletedMark(
  conversationId: string,
  questionId: string,
  getAuthToken: AuthTokenProvider,
): Promise<void> {
  const response = await ownerFetch(getAuthToken)(
    managedCloudMessagePath(conversationId, questionId),
    {
      method: 'PATCH',
      headers: await addCsrfHeaders({
        'Content-Type': 'application/json',
        Authorization: `Bearer ${await getAuthToken()}`,
      }),
      body: JSON.stringify({ answerDeleted: false } satisfies ManagedCloudMessageMark),
    },
  );
  if (!response.ok) throw new Error(`Failed to update message: ${response.status}`);
}

/**
 * The parent to name to the server: the nearest row it holds. A row that is only on
 * this page is passed over, such as a question that never got there or the card of a
 * limit that refused a turn: the server refuses a message whose parent it cannot find.
 * A row whose save is still on its way is waited for. Undefined leaves the place to
 * the server.
 *
 * An `answer` that passes over another answer still being written passes over the
 * question of that one too: below it the two would be versions of each other, and the
 * one saved last would hide the other.
 */
async function sentParentId(
  conversationId: string,
  parentId: string | null,
  role: 'question' | 'answer' = 'question',
): Promise<string | null | undefined> {
  if (parentId === null) return null;
  const byId = new Map(readConversationRows(conversationId).map((row) => [row.id, row]));
  const seen = new Set<string>();
  let id: string | null | undefined = parentId;
  let passedAnswer = false;
  let awaitsAnswer: string | undefined;
  while (id && !seen.has(id)) {
    seen.add(id);
    const row = byId.get(id);
    if (!isMessageHeld(id)) await messageSavesInFlight.get(id)?.catch(() => undefined);
    if (isMessageUnsent(id)) {
      passedAnswer = role === 'answer' && row?.role === 'assistant' && row.isStreaming === true;
    } else if (passedAnswer && row?.role === 'user') {
      awaitsAnswer ??= id;
      passedAnswer = false;
    } else {
      return row?.role === 'user' ? id : (awaitsAnswer ?? id);
    }
    id = row?.parentId;
  }
  return awaitsAnswer;
}

/**
 * The parent to name when a row this page already shows is saved, such as a spoken turn:
 * the one it stands under here. Undefined in a chat that names no parents.
 */
export async function shownParentId(
  conversationId: string,
  messageId: string,
): Promise<string | null | undefined> {
  const row = readConversationRows(conversationId).find(({ id }) => id === messageId);
  if (row?.parentId === undefined) return undefined;
  return sentParentId(
    conversationId,
    row.parentId,
    row.role === 'assistant' ? 'answer' : 'question',
  );
}

/** An answer always hangs off the question it answers, once there is a tree. */
function resolveAssistantParentId(
  conversationId: string,
  userMessageId: string,
): string | undefined {
  return isThreadedConversation(conversationId) ? userMessageId : undefined;
}

/**
 * The question to name when an answer is saved, in every chat: another tab may have given a
 * chat its versions since this page read it, and the server alone knows whether the answer
 * still comes last. Undefined while the question itself is only on this page.
 */
function answeredQuestionId(conversationId: string, answerId: string): string | undefined {
  const thread = readConversationMessages(conversationId);
  const place = thread.findIndex((message) => message.id === answerId);
  const questionId =
    thread[place]?.parentId ??
    thread.slice(0, Math.max(place, 0)).findLast((message) => message.role === 'user')?.id;
  const isNamed =
    questionId && CLIENT_MESSAGE_ID_PATTERN.test(questionId) && !isMessageUnsent(questionId);
  return isNamed ? questionId : undefined;
}

/**
 * The conversation as the reader sees it, and the ONLY thing an LLM request is
 * ever built from. Both context-assembly sites, the send path and the continue
 * path, go through here, so an abandoned variant cannot reach a prompt without
 * first becoming visible in the transcript.
 *
 * A conversation with no leaf resolves to its bucket by identity, so a chat that
 * has never branched assembles exactly the array it always did.
 */
function readConversationMessages(conversationId: string): Message[] {
  const state = useChatStore.getState();
  return resolveVisibleThread(
    readConversationRows(conversationId),
    state.activeLeafByConversation[conversationId] ?? null,
  );
}

function findConversationMessage(conversationId: string, messageId: string): Message | undefined {
  return readConversationMessages(conversationId).find((message) => message.id === messageId);
}

function disclosedFallbackReason(
  message: Message | undefined,
): Pick<MessageMetadata, 'fallbackReason'> {
  return message?.fallbackReason ? { fallbackReason: message.fallbackReason } : {};
}

interface PendingApprovalCall {
  toolCallId: string;
  name: string;
  args: Record<string, unknown>;
  /** The server's hash of this exact call, returned with the decision. */
  actionHash?: string;
}

interface PendingTurn {
  authority?: RequestAuthority;
  runId: string;
  model: string;
  conversationId: string;
  isTemporaryConversation: boolean;
  calls: PendingApprovalCall[];
  decisions: Map<string, ToolApprovalDecision>;
  resolving: boolean;
  guidance?: string;
  /** The last answer's request got no reply, so the server may hold it already. */
  answerUnconfirmed?: boolean;
}

const pendingTurns = new Map<string, PendingTurn>();

interface PendingInputCall {
  toolCallId: string;
  name: string;
  connectorId: string;
  inputRequests: Record<string, unknown>;
}

interface PendingInputTurn {
  authority?: RequestAuthority;
  runId: string;
  model: string;
  conversationId: string;
  isTemporaryConversation: boolean;
  calls: PendingInputCall[];
  responses: Map<string, Record<string, unknown>>;
  resolving: boolean;
}

const pendingInputTurns = new Map<string, PendingInputTurn>();

/** The session of the person who was asked, also once it was read again since. */
function bindPendingTurnAuthority(
  turn: PendingTurn | PendingInputTurn,
  captureSessionSnapshot: () => IdentitySessionSnapshot | null,
): RequestAuthority | null {
  if (turn.authority?.isCurrent()) return turn.authority;
  const snapshot = captureSessionSnapshot();
  if (!snapshot || (turn.authority && !isSameSession(turn.authority.session, snapshot))) {
    return null;
  }
  const authority = createRequestAuthority(snapshot);
  if (!authority.isCurrent()) return null;
  turn.authority = authority;
  return authority;
}

const expiredPausedTurnIds = new Set<string>();
const expiredPausedTurnListeners = new Set<() => void>();
let expiredPausedTurnsVersion = 0;

function subscribeExpiredPausedTurns(listener: () => void): () => void {
  expiredPausedTurnListeners.add(listener);
  return () => {
    expiredPausedTurnListeners.delete(listener);
  };
}

function readExpiredPausedTurnsVersion(): number {
  return expiredPausedTurnsVersion;
}

// MessageBubble's memo comparator cannot see this registry, so a bubble that
// reads isApprovalTurnLive or isInputTurnLive re-renders through its resolver hook.
function useExpiredPausedTurnsVersion(): number {
  return useSyncExternalStore(
    subscribeExpiredPausedTurns,
    readExpiredPausedTurnsVersion,
    readExpiredPausedTurnsVersion,
  );
}

/** Also called when only time has passed, which no store write would announce. */
export function notifyPausedTurnListeners(): void {
  expiredPausedTurnsVersion += 1;
  for (const listener of expiredPausedTurnListeners) listener();
}

function markPausedTurnExpired(assistantMessageId: string): void {
  expiredPausedTurnIds.add(assistantMessageId);
  notifyPausedTurnListeners();
}

const unsentPausedAnswerIds = new Set<string>();

function markPausedAnswerUnsent(assistantMessageId: string, unsent: boolean): void {
  if (unsentPausedAnswerIds.has(assistantMessageId) === unsent) return;
  if (unsent) unsentPausedAnswerIds.add(assistantMessageId);
  else unsentPausedAnswerIds.delete(assistantMessageId);
  notifyPausedTurnListeners();
}

/** The last answer to this message's request never reached the server, so the request is open again. */
export function isPausedAnswerUnsent(assistantMessageId: string): boolean {
  return (
    unsentPausedAnswerIds.has(assistantMessageId) &&
    (isApprovalTurnLive(assistantMessageId) || isInputTurnLive(assistantMessageId))
  );
}

export function __resetPendingTurnsForTests(): void {
  pendingTurns.clear();
  pendingInputTurns.clear();
  remoteApprovalWatches.clear();
  expiredPausedTurnIds.clear();
  unsentPausedAnswerIds.clear();
}

function isPausedTurnSuperseded(conversationId: string, assistantMessageId: string): boolean {
  const thread = readConversationMessages(conversationId);
  const index = thread.findIndex((message) => message.id === assistantMessageId);
  return (
    index >= 0 &&
    thread
      .slice(index + 1)
      .some((message) => message.role === 'user' || message.role === 'assistant')
  );
}

function expirePausedTurn(turn: PendingTurn | PendingInputTurn, assistantMessageId: string): void {
  markPausedTurnExpired(assistantMessageId);
  pendingTurns.delete(assistantMessageId);
  pendingInputTurns.delete(assistantMessageId);
  useChatStore.getState().updateMessage(assistantMessageId, {}, turn.conversationId);
}

// A paused request belongs to the newest turn only. Resuming it after a newer
// turn started would abort that reply and stream above it.
function expireIfSuperseded(
  turn: PendingTurn | PendingInputTurn,
  assistantMessageId: string,
  requests: ChatRequestSettlements,
): boolean {
  if (
    !isPausedTurnSuperseded(turn.conversationId, assistantMessageId) &&
    !requests.isBusyWithOtherMessage(turn.conversationId, assistantMessageId)
  ) {
    return false;
  }
  expirePausedTurn(turn, assistantMessageId);
  return true;
}

function isPausedTurnLive(
  assistantMessageId: string,
  turn: PendingTurn | PendingInputTurn | null,
): boolean {
  return (
    turn !== null &&
    !expiredPausedTurnIds.has(assistantMessageId) &&
    !isPausedTurnSuperseded(turn.conversationId, assistantMessageId)
  );
}

export function isInputTurnLive(assistantMessageId: string): boolean {
  return isPausedTurnLive(
    assistantMessageId,
    pendingInputTurns.get(assistantMessageId) ?? restorePendingInputTurn(assistantMessageId),
  );
}

function readPendingInputCalls(metadata: MessageMetadata | undefined): PendingInputCall[] {
  const calls = new Map<string, PendingInputCall>();
  for (const entry of metadata?.agentActivity?.entries ?? []) {
    if (entry.kind !== 'tool' || !entry.inputRequest) continue;
    const { connectorId, inputRequests } = entry.inputRequest;
    if (!inputRequests || typeof inputRequests !== 'object' || Array.isArray(inputRequests)) {
      continue;
    }
    calls.set(entry.toolCallId, {
      toolCallId: entry.toolCallId,
      name: entry.name,
      connectorId,
      inputRequests: inputRequests as Record<string, unknown>,
    });
  }
  for (const tool of metadata?.tools ?? []) {
    if (!tool.toolCallId) continue;
    if (tool.status !== 'awaiting_input' || !tool.inputRequests) {
      calls.delete(tool.toolCallId);
      continue;
    }
    calls.set(tool.toolCallId, {
      toolCallId: tool.toolCallId,
      name: tool.name,
      connectorId: tool.connectorId ?? '',
      inputRequests: tool.inputRequests,
    });
  }
  return [...calls.values()];
}

function restorePendingInputTurn(assistantMessageId: string): PendingInputTurn | null {
  const store = useChatStore.getState();
  const message = store.messages.find((candidate) => candidate.id === assistantMessageId);
  const conversationId = store.activeConversationId;
  const runId = message?.metadata?.cloudAgentRun?.runId;
  const calls = readPendingInputCalls(message?.metadata);
  if (!message || !runId || !conversationId || calls.length === 0) return null;

  const turn: PendingInputTurn = {
    runId,
    model: message.model ?? message.metadata?.model ?? 'auto',
    conversationId,
    isTemporaryConversation:
      store.conversations.find((conversation) => conversation.id === conversationId)?.isTemporary ??
      false,
    calls,
    responses: new Map(),
    resolving: false,
  };
  pendingInputTurns.set(assistantMessageId, turn);
  return turn;
}

export function isApprovalTurnLive(assistantMessageId: string): boolean {
  return (
    isPausedTurnLive(
      assistantMessageId,
      pendingTurns.get(assistantMessageId) ?? restorePendingTurn(assistantMessageId),
    ) && !approvalTimeIsOver(assistantMessageId)
  );
}

function approvalTimeIsOver(assistantMessageId: string): boolean {
  const message = useChatStore
    .getState()
    .messages.find((candidate) => candidate.id === assistantMessageId);
  return (message?.metadata?.tools ?? []).some(
    (tool) =>
      tool.status === 'awaiting_approval' &&
      tool.approved === undefined &&
      tool.approvalRequest?.expiresAt !== undefined &&
      Date.parse(tool.approvalRequest.expiresAt) <= Date.now(),
  );
}

function restorePendingTurn(assistantMessageId: string): PendingTurn | null {
  const store = useChatStore.getState();
  const message = store.messages.find((candidate) => candidate.id === assistantMessageId);
  const conversationId = store.activeConversationId;
  const persisted = readPersistedCloudToolApproval(message?.metadata);
  if (message && conversationId && persisted) {
    const turn: PendingTurn = {
      runId: persisted.runReference.runId,
      model: message.model ?? message.metadata?.model ?? 'auto',
      conversationId,
      isTemporaryConversation:
        store.conversations.find((conversation) => conversation.id === conversationId)
          ?.isTemporary ?? false,
      calls: persisted.projection.calls.map((call) => ({
        toolCallId: call.toolCallId,
        name: call.name,
        args: parseApprovalInput(call.input),
        ...(call.actionHash ? { actionHash: call.actionHash } : {}),
      })),
      decisions: new Map(
        persisted.projection.calls.flatMap((call) =>
          call.approvalDecision
            ? [
                [
                  call.toolCallId,
                  call.approvalDecision === 'approved'
                    ? TOOL_APPROVAL_SCOPE_DECISIONS[call.approvalScope ?? 'once']
                    : 'rejected',
                ] as const,
              ]
            : [],
        ),
      ),
      resolving: false,
    };
    pendingTurns.set(assistantMessageId, turn);
    return turn;
  }

  const runId = message?.metadata?.cloudAgentRun?.runId;
  const approvalTools = (message?.metadata?.tools ?? []).filter(
    (tool) => tool.requiresApproval === true && typeof tool.toolCallId === 'string',
  );
  if (!message || !runId || !conversationId || approvalTools.length === 0) return null;

  const turn: PendingTurn = {
    runId,
    model: message.model ?? message.metadata?.model ?? 'auto',
    conversationId,
    isTemporaryConversation:
      store.conversations.find((conversation) => conversation.id === conversationId)?.isTemporary ??
      false,
    calls: approvalTools.map((tool) => ({
      toolCallId: tool.toolCallId!,
      name: tool.name,
      args: tool.parameters ?? tool.rawArgs ?? {},
    })),
    decisions: new Map(
      approvalTools.flatMap((tool) =>
        typeof tool.approved === 'boolean'
          ? [[tool.toolCallId!, tool.approved ? 'approved' : 'rejected'] as const]
          : [],
      ),
    ),
    resolving: false,
  };
  pendingTurns.set(assistantMessageId, turn);
  return turn;
}

function parseApprovalInput(input: string | undefined): Record<string, unknown> {
  if (!input) return {};
  try {
    const parsed: unknown = JSON.parse(input);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : { value: parsed };
  } catch {
    return { value: input };
  }
}

function stringifyApprovalInput(input: Record<string, unknown> | undefined): string | undefined {
  if (!input || Object.keys(input).length === 0) return undefined;
  try {
    const serialized = JSON.stringify(input);
    return serialized.length <= 100_000 ? serialized : undefined;
  } catch {
    return undefined;
  }
}

function readCitationSpans(value: unknown): CitationSpan[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const { endIndex, positions } = entry as { endIndex?: unknown; positions?: unknown };
    if (typeof endIndex !== 'number' || !Number.isFinite(endIndex)) return [];
    if (!Array.isArray(positions)) return [];
    const cited = positions.filter((n): n is number => Number.isInteger(n) && n >= 1);
    return cited.length > 0 ? [{ endIndex, positions: cited }] : [];
  });
}

function projectPendingTurn(turn: PendingTurn) {
  return CloudToolApprovalProjectionSchema.parse({
    schemaVersion: 1,
    runId: turn.runId,
    calls: turn.calls.map((call) => {
      const input = stringifyApprovalInput(call.args);
      const approvalDecision = turn.decisions.get(call.toolCallId);
      return {
        toolCallId: call.toolCallId,
        name: call.name,
        ...(input ? { input } : {}),
        ...(call.actionHash ? { actionHash: call.actionHash } : {}),
        ...(approvalDecision
          ? {
              approvalDecision: isApprovingToolDecision(approvalDecision) ? 'approved' : 'rejected',
              ...(approvalDecision === 'approved-for-session'
                ? { approvalScope: 'session' }
                : approvalDecision === 'approved-always'
                  ? { approvalScope: 'always' }
                  : {}),
            }
          : {}),
      };
    }),
  });
}

type ResolveToolApprovalFn = UseChatStreamReturn['resolveToolApproval'];
const ToolApprovalContext = createContext<ResolveToolApprovalFn | null>(null);
export const ToolApprovalProvider = ToolApprovalContext.Provider;
export function useToolApprovalResolver(): ResolveToolApprovalFn | null {
  useExpiredPausedTurnsVersion();
  return useContext(ToolApprovalContext);
}

type ResolveToolInputFn = UseChatStreamReturn['resolveToolInput'];
const ToolInputContext = createContext<ResolveToolInputFn | null>(null);
export const ToolInputProvider = ToolInputContext.Provider;
export function useToolInputResolver(): ResolveToolInputFn | null {
  useExpiredPausedTurnsVersion();
  return useContext(ToolInputContext);
}

type ResumeInteractiveCardTurnFn = UseChatStreamReturn['resumeInteractiveCardTurn'];
const InteractiveCardResumeContext = createContext<ResumeInteractiveCardTurnFn | null>(null);
export const InteractiveCardResumeProvider = InteractiveCardResumeContext.Provider;
export function useInteractiveCardResume(): ResumeInteractiveCardTurnFn | null {
  return useContext(InteractiveCardResumeContext);
}

export interface InteractiveCardResponseBinding {
  conversationId: string;
  messageId: string;
  cardId: string;
}

export const WEB_INTERACTIVE_CARD_KINDS = [
  'answer-ui.v1',
  'clarify.v1',
  'image.v1',
  'itinerary.v1',
  'map-search.v1',
  'mcp-app.v1',
  'places.v1',
  'product-comparison.v1',
  'quiz.v1',
  'stock-quote.v1',
  'translation.v1',
  'web-images.v1',
] as const satisfies readonly KnownInteractiveCardKind[];

export type WebInteractiveCardKind = (typeof WEB_INTERACTIVE_CARD_KINDS)[number];

const WEB_INTERACTIVE_CARD_CAPABILITY: InteractiveCardClientCapability = {
  supported: [...WEB_INTERACTIVE_CARD_KINDS],
  canRespond: WEB_INTERACTIVE_CARD_KINDS.includes(RESPONDABLE_INTERACTIVE_CARD_KIND),
};

const INTERACTIVE_CARD_RESPONSE_FAILURE_MESSAGE = "Couldn't send that answer. Try again.";

/**
 * The client default is one poll per second, 60 requests a minute against a
 * per-minute limiter, which leaves no headroom for a second surface following
 * the same run and buys nothing: the journal is written in coalesced batches,
 * so a faster poll returns the same rows more often.
 */
const DURABLE_RUN_POLL_INTERVAL_MS = 2_500;

/**
 * A journal page replays in one task. Every event writes the message, and React
 * renders each write back to back until it gives up on the nested updates, so
 * the replay hands the task back now and then and lets the page settle.
 */
const REPLAY_EVENTS_PER_RENDER_TURN = 20;

function yieldToRenderer(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof MessageChannel === 'undefined') {
      setTimeout(resolve, 0);
      return;
    }
    const channel = new MessageChannel();
    channel.port1.onmessage = () => {
      channel.port1.close();
      resolve();
    };
    channel.port2.postMessage(null);
  });
}

const ROUTE_SWITCH_PROGRESS_ID = 'route-switch';

function hasResumableInteractiveCard(message: Message | undefined): boolean {
  if (!message || message.role !== 'assistant' || message.isStreaming) return false;
  return (message.metadata?.interactiveCards ?? []).some(interactiveCardNeedsResume);
}

function interactiveCardResponseKey(binding: InteractiveCardResponseBinding): string {
  return JSON.stringify([binding.conversationId, binding.messageId, binding.cardId]);
}

function patchInteractiveCardSubmissionError(
  binding: InteractiveCardResponseBinding,
  errorMessage: string | undefined,
): void {
  const message = findConversationMessage(binding.conversationId, binding.messageId);
  const errors = { ...message?.metadata?.interactiveCardSubmissionErrors };
  if (errorMessage) {
    errors[binding.cardId] = errorMessage;
  } else if (!(binding.cardId in errors)) {
    return;
  } else {
    delete errors[binding.cardId];
  }
  useChatStore.getState().updateMessage(
    binding.messageId,
    {
      metadata: {
        ...message?.metadata,
        interactiveCardSubmissionErrors: Object.keys(errors).length > 0 ? errors : undefined,
      },
    },
    binding.conversationId,
  );
}

const REMOTE_APPROVAL_POLL_INTERVAL_MS = 5_000;
const REMOTE_APPROVAL_MAX_BACKOFF_MS = 60_000;
const REMOTE_APPROVAL_FATAL_STATUSES: ReadonlySet<number> = new Set([401, 403, 404]);
let remoteApprovalFollowers = 0;
const WAITING_RUN_STATES: ReadonlySet<string> = new Set(['awaiting_input', 'paused']);
const remoteApprovalWatches = new Map<string, { isCurrent: () => boolean }>();

function journalFollowResponse(runId: string): Response {
  const frame = { choices: [{ index: 0, delta: { x_run_detached: { run_id: runId } } }] };
  return new Response(`data: ${JSON.stringify(frame)}\n\n`, {
    headers: {
      'Content-Type': 'text/event-stream',
      [MANAGED_CLOUD_AGENT_RUN_ID_HEADER]: runId,
      [MANAGED_CLOUD_AGENT_RUN_URL_HEADER]: managedCloudAgentRunPath(runId),
      [MANAGED_CLOUD_TOOL_LOOP_HEADER]: MANAGED_CLOUD_TOOL_LOOP_DURABLE,
    },
  });
}

async function continueRemotelyAnsweredTurn(
  assistantMessageId: string,
  turn: PendingTurn,
  getAuthToken: AuthTokenProvider,
  renewAuthority?: (stale: RequestAuthority) => RequestAuthority | null,
): Promise<void> {
  if (!tokenOwnerCurrent(getAuthToken)) return;
  const requests = getAuthToken.requests;
  const request = requests?.begin(turn.conversationId, assistantMessageId);
  if (request && requests) getAuthToken = settlementToken(getAuthToken, request, requests);
  // Stop reaches the run through what this page says it follows.
  const endRun = request
    ? requests?.trackRun?.(turn.conversationId, {
        runId: turn.runId,
        assistantMessageId,
        ...(getAuthToken.authority ? { authority: getAuthToken.authority } : {}),
        settlement: request,
      })
    : undefined;
  const store = useChatStore.getState();
  pendingTurns.delete(assistantMessageId);
  for (const call of turn.calls) {
    store.updateToolEntry(
      assistantMessageId,
      call.toolCallId,
      { requiresApproval: false, status: 'running' },
      turn.conversationId,
    );
  }
  const message = findConversationMessage(turn.conversationId, assistantMessageId);
  const { cloudApproval: _answered, ...metadata } = message?.metadata ?? {};
  store.updateMessage(assistantMessageId, { metadata }, turn.conversationId);
  store.startStreaming(assistantMessageId, turn.conversationId);
  store.setLoading(true, turn.conversationId);
  try {
    const outcome = await consumeAssistantStream({
      response: journalFollowResponse(turn.runId),
      ...(request ? { signal: request.controller.signal } : {}),
      assistantMessageId,
      model: turn.model,
      conversationId: turn.conversationId,
      isTemporaryConversation: turn.isTemporaryConversation,
      getAuthToken,
      seedContent: message?.content ?? '',
      seedMetadata: message?.metadata ?? {},
      ...(message?.metadata?.tools
        ? { seedTools: message.metadata.tools.map((tool) => ({ ...tool })) }
        : {}),
      ...(renewAuthority
        ? {
            renewFollowAuthority: (stale: AuthTokenProvider) => {
              const renewed = stale.authority ? renewAuthority(stale.authority) : null;
              if (!renewed) return null;
              const token = authorityToken(renewed, requests);
              getAuthToken =
                request && requests ? settlementToken(token, request, requests) : token;
              return getAuthToken;
            },
          }
        : {}),
    });
    assertTokenOwner(getAuthToken);
    if (outcome.suspended && outcome.pendingCalls.length > 0) {
      pendingTurns.set(assistantMessageId, {
        authority: getAuthToken.authority,
        runId: turn.runId,
        model: turn.model,
        conversationId: turn.conversationId,
        isTemporaryConversation: turn.isTemporaryConversation,
        calls: outcome.pendingCalls,
        decisions: new Map(),
        resolving: false,
      });
      followRemoteApproval(assistantMessageId, getAuthToken);
    }
    if (outcome.suspended && outcome.pendingInputs.length > 0) {
      pendingInputTurns.set(assistantMessageId, {
        authority: getAuthToken.authority,
        runId: turn.runId,
        model: turn.model,
        conversationId: turn.conversationId,
        isTemporaryConversation: turn.isTemporaryConversation,
        calls: outcome.pendingInputs,
        responses: new Map(),
        resolving: false,
      });
    }
  } catch (error) {
    await handleStreamError(error, {
      assistantMessageId,
      model: turn.model,
      conversationId: turn.conversationId,
      isTemporaryConversation: turn.isTemporaryConversation,
      getAuthToken,
      setError: store.setError,
      stopStreaming: store.stopStreaming,
      setLoading: store.setLoading,
      updateMessage: store.updateMessage,
    });
  } finally {
    endRun?.();
    request?.finish();
  }
}

export interface ReattachableRun {
  runId: string;
  assistantMessageId: string;
  model: string;
  startedAtMs: number;
}

function holdsRow(conversationId: string, messageId: string): boolean {
  return readConversationRows(conversationId).some((row) => row.id === messageId);
}

/**
 * The question a running turn answers: the one that names its run, wherever it stands, and in a
 * chat where none does the last one, unless it is only on this page. Undefined when the page has
 * not read that question yet.
 */
function questionOfRun(conversationId: string, runId: string): Message | undefined {
  const named = readConversationRows(conversationId).find(
    (row) => row.role === 'user' && answeringRunOf(row) === runId,
  );
  if (named) return named;
  const last = readConversationMessages(conversationId).at(-1);
  const isItsQuestion =
    last?.role === 'user' && answeringRunOf(last) === null && !isMessageUnsent(last.id);
  return isItsQuestion ? last : undefined;
}

/**
 * Shows the answer of a run under its question. One that is asked again becomes a version beside
 * the answer it has, and a message sent in the meantime moves below the new answer.
 */
function addAnswerOfRun(conversationId: string, question: Message, answer: Message): void {
  const store = useChatStore.getState();
  if (regenerateCreatesSibling(conversationId, question.id)) {
    store.ensureLocalThreadParents(conversationId);
  }
  if (!resolveAssistantParentId(conversationId, question.id)) {
    store.addMessage(answer, conversationId);
    return;
  }
  const shown = readConversationMessages(conversationId);
  const next = shown[shown.findIndex((row) => row.id === question.id) + 1];
  store.addMessage({ ...answer, parentId: question.id }, conversationId);
  const movesBelow = next?.role === 'user' && next.parentId === question.id;
  if (movesBelow) store.updateMessage(next.id, { parentId: answer.id }, conversationId);
  store.setActiveLeaf(conversationId, movesBelow ? (shown.at(-1)?.id ?? null) : answer.id);
}

export async function reattachRunningTurn(
  run: ReattachableRun,
  conversationId: string,
  getAuthToken: AuthTokenProvider,
  onAttached: () => void,
  renewAuthority?: (stale: RequestAuthority) => RequestAuthority | null,
): Promise<boolean> {
  if (!tokenOwnerCurrent(getAuthToken)) return false;
  const client = createManagedCloudAgentRunClient({
    getAuthToken,
    fetchImpl: ownerFetch(getAuthToken),
  });
  try {
    await client.getRun(run.runId, { afterSequence: -1, limit: 1 });
  } catch {
    return false;
  }
  if (!tokenOwnerCurrent(getAuthToken)) return false;
  const store = useChatStore.getState();
  if (!holdsRow(conversationId, run.assistantMessageId)) {
    const question = questionOfRun(conversationId, run.runId);
    if (!question) return false;
    addAnswerOfRun(conversationId, question, {
      id: run.assistantMessageId,
      role: 'assistant',
      content: '',
      createdAt: new Date(
        Math.max(run.startedAtMs, Date.parse(question.createdAt) + 1),
      ).toISOString(),
      model: run.model,
      isStreaming: true,
      metadata: {
        reasoningRequested: turnRequestsReasoning({
          modelId: run.model,
          requestedThinking: replayedThinking(run.model, question.metadata?.sendReplay),
          requestedEffort: question.metadata?.sendReplay?.thinkingEffort,
        }),
        agentActivity: startAgentActivityLocally({
          sessionId: conversationId,
          turnId: run.assistantMessageId,
          summary: deriveAgentActivityLabel({ kind: 'idle' }),
          startedAtMs: run.startedAtMs,
        }),
      },
    });
  }
  store.updateMessage(run.assistantMessageId, { followedAfterReload: true }, conversationId);
  onAttached();
  await continueRemotelyAnsweredTurn(
    run.assistantMessageId,
    {
      authority: getAuthToken.authority,
      runId: run.runId,
      model: run.model,
      conversationId,
      isTemporaryConversation: false,
      calls: [],
      decisions: new Map(),
      resolving: false,
    },
    getAuthToken,
    renewAuthority,
  );
  return true;
}

function pausedApprovalHasExpired(turn: PendingTurn, assistantMessageId: string): boolean {
  const asked = new Set(turn.calls.map((call) => call.toolCallId));
  const tools = findConversationMessage(turn.conversationId, assistantMessageId)?.metadata?.tools;
  return (tools ?? []).some(
    ({ toolCallId, approvalRequest }) =>
      toolCallId !== undefined &&
      asked.has(toolCallId) &&
      approvalRequest?.expiresAt !== undefined &&
      Date.parse(approvalRequest.expiresAt) <= Date.now(),
  );
}

interface ApprovalCheckPace {
  /** Ends after the delay, or at once when someone comes back to a page nobody was watching. */
  wait: (delayMs: number, unattended: boolean) => Promise<void>;
  stop: () => void;
}

function createApprovalCheckPace(): ApprovalCheckPace {
  let resume: (() => void) | null = null;
  const stop = subscribeBrowserActivity(() => {
    if (isBrowserUserActive()) resume?.();
  });
  return {
    stop,
    wait: (delayMs, unattended) =>
      new Promise((resolve) => {
        const finish = () => {
          clearTimeout(timer);
          resume = null;
          resolve();
        };
        const timer = setTimeout(finish, delayMs);
        if (unattended) resume = finish;
      }),
  };
}

async function watchRemoteApproval(
  assistantMessageId: string,
  getAuthToken: AuthTokenProvider,
  isObservationCurrent: () => boolean,
  pace: ApprovalCheckPace,
): Promise<void> {
  const client = createManagedCloudAgentRunClient({
    getAuthToken,
    fetchImpl: ownerFetch(getAuthToken),
  });
  let failures = 0;
  let unattended = false;
  for (;;) {
    await pace.wait(
      Math.min(REMOTE_APPROVAL_POLL_INTERVAL_MS * 2 ** failures, REMOTE_APPROVAL_MAX_BACKOFF_MS),
      unattended,
    );
    if (!isObservationCurrent() || getAuthToken.settlement?.controller.signal.aborted) return;
    const turn = pendingTurns.get(assistantMessageId);
    if (!turn || turn.resolving || remoteApprovalFollowers === 0) return;
    if (useChatStore.getState().activeConversationId !== turn.conversationId) return;
    // The request can wait for a day; a page left open on it must not ask all that time.
    unattended = !isBrowserUserWatching();
    if (unattended) continue;
    const lastSequence =
      findConversationMessage(turn.conversationId, assistantMessageId)?.metadata?.agentActivity
        ?.lastSequence ?? -1;
    let progressed: boolean;
    try {
      const snapshot = await client.getRun(turn.runId, {
        afterSequence: lastSequence,
        limit: 1,
      });
      assertTokenOwner(getAuthToken);
      if (!isObservationCurrent() || getAuthToken.settlement?.controller.signal.aborted) return;
      failures = 0;
      progressed =
        !WAITING_RUN_STATES.has(snapshot.run.state) ||
        (lastSequence >= 0 && snapshot.events.length > 0);
    } catch (error) {
      if (!isObservationCurrent()) return;
      logger.warn('[useChatStream] Could not check a waiting run for a remote answer', error);
      if (
        error instanceof ManagedCloudAgentRunHttpError &&
        REMOTE_APPROVAL_FATAL_STATUSES.has(error.status)
      ) {
        return;
      }
      failures += 1;
      continue;
    }
    if (!isObservationCurrent() || pendingTurns.get(assistantMessageId) !== turn || turn.resolving)
      return;
    if (!progressed) {
      if (!pausedApprovalHasExpired(turn, assistantMessageId)) continue;
      expirePausedTurn(turn, assistantMessageId);
      return;
    }
    await continueRemotelyAnsweredTurn(assistantMessageId, turn, getAuthToken);
    return;
  }
}

function followRemoteApproval(assistantMessageId: string, getAuthToken: AuthTokenProvider): void {
  const previous = remoteApprovalWatches.get(assistantMessageId);
  if (previous?.isCurrent()) return;
  if (!tokenOwnerCurrent(getAuthToken)) return;
  const turn = pendingTurns.get(assistantMessageId);
  if (!turn) return;
  const observation = getAuthToken.requests?.observe(turn.conversationId);
  const watch = {
    isCurrent: () => tokenOwnerCurrent(getAuthToken) && (observation?.isCurrent() ?? true),
  };
  remoteApprovalWatches.set(assistantMessageId, watch);
  const pace = createApprovalCheckPace();
  void trackSettlement(
    getAuthToken,
    watchRemoteApproval(assistantMessageId, getAuthToken, watch.isCurrent, pace).finally(() => {
      pace.stop();
      observation?.release();
      if (remoteApprovalWatches.get(assistantMessageId) === watch)
        remoteApprovalWatches.delete(assistantMessageId);
    }),
  );
}

interface StreamOutcome {
  suspended: boolean;
  pendingCalls: PendingApprovalCall[];
  pendingDeviceSteps: PendingDeviceStep[];
  pendingInputs: PendingInputCall[];
  runHandle: ManagedCloudAgentRunHandle | null;
  /** The owner the leg ended under, which a renewed session replaces on the way. */
  getAuthToken: AuthTokenProvider;
  saveEmptyTurn?: () => void;
}

interface ConsumeStreamContext {
  response: Response;
  signal?: AbortSignal;
  assistantMessageId: string;
  model: string;
  conversationId: string;
  isTemporaryConversation: boolean;
  getAuthToken: AuthTokenProvider;
  latencyTrace?: ChatLatencyTrace;
  seedContent?: string;
  seedTools?: MessageToolEntry[];
  seedMetadata?: MessageMetadata;
  /**
   * The row this answer branches from, on a conversation that has variants. The
   * turn is only durable once the stream ends, so this has to travel with the
   * stream: without it the server would chain the answer onto whatever the leaf
   * had become, which after a second regenerate is a different variant.
   */
  assistantParentId?: string;
  onRunHandle?: (handle: ManagedCloudAgentRunHandle | null) => void;
  renewFollowAuthority?: (stale: AuthTokenProvider) => AuthTokenProvider | null;
  retriesEmptyTurn?: boolean;
  /**
   * Why a message sent with a free model selected went to Auto instead. The
   * server answered the model it was asked for, so it sends no substitution
   * header; this is the only record of the move and it is saved with the reply.
   */
  handoffReason?: FreeModelHandoffReasonCode;
}

/**
 * Events already applied to an assistant turn, kept across reconnects.
 *
 * The stream's own sequence counter restarts with the connection, so a turn
 * that reconnects mid-answer re-delivers events the row has already rendered
 * and they are applied a second time: duplicated text, duplicated tool cards.
 * The ledger is keyed on the assistant row, which survives the reconnect, and
 * on the event identity, which is reproduced exactly when the turn is replayed.
 */
const appliedAgentEvents = new Map<string, AgentEventLedger>();

const STREAM_RESUME_ATTEMPTS = 3;
const STREAM_RESUME_RETRY_MS = 500;

function turnResumeEndpoint(turnId: string): string {
  return `/api/llm/v1/chat/completions/runs/${encodeURIComponent(turnId)}/resume/stream`;
}

interface TurnResumeReplay {
  /** Only the assistant text the cursor did not cover. */
  text: string;
  finishReason: string | null;
  streamError: StreamErrorInfo | undefined;
}

/** Reads the replay leg: the uncovered text and how the stored turn ended. */
async function readTurnResumeReplay(body: ReadableStream<Uint8Array>): Promise<TurnResumeReplay> {
  const replay: TurnResumeReplay = { text: '', finishReason: null, streamError: undefined };
  for await (const event of readServerSentEvents(body, { acceptUnterminatedFinalFrame: true })) {
    for (const payload of splitJoinedServerSentEventData(event.data)) {
      if (!payload || payload === SSE_DONE_DATA) continue;
      try {
        const parsed = JSON.parse(payload) as {
          choices?: Array<{
            delta?: { content?: unknown; x_stream_error?: unknown };
            finish_reason?: unknown;
          }>;
        };
        for (const choice of parsed.choices ?? []) {
          if (typeof choice.delta?.content === 'string') replay.text += choice.delta.content;
          replay.streamError ??= readStreamErrorFrame(choice.delta?.x_stream_error);
          if (typeof choice.finish_reason === 'string' && choice.finish_reason) {
            replay.finishReason = choice.finish_reason;
          }
        }
      } catch {
        continue;
      }
    }
  }
  return replay;
}

function awaitsDevice(activity: AgentActivityState | undefined): boolean {
  return activity !== undefined && settledActivityStatus(activity) === 'awaiting-device';
}

function admitAgentEvent(
  turnKey: string,
  envelope: Pick<AgentEventEnvelope, 'sessionId' | 'turnId' | 'sequence'>,
): boolean {
  const ledger = appliedAgentEvents.get(turnKey) ?? createAgentEventLedger();
  appliedAgentEvents.set(turnKey, ledger);
  return ledger.admit(envelope);
}

function forgetAgentEvents(turnKey: string): void {
  appliedAgentEvents.delete(turnKey);
}

const EMPTY_RESPONSE_STREAM_ERROR_CODE = 'empty_response';
const BLOCKED_STREAM_ERROR_CODES: ReadonlySet<string> = new Set([
  'content_blocked',
  'content_filter',
]);
const MAX_TOKENS_FINISH_REASONS: ReadonlySet<string> = new Set(['length', 'max_tokens']);

function countToolSteps(activity: AgentActivityState | undefined): number {
  return activity?.entries.filter((entry) => entry.kind === 'tool').length ?? 0;
}

function hasVisibleText(content: string): boolean {
  return content.replace(/[\u200B\uFEFF]/g, '').trim().length > 0;
}

/**
 * A finished assistant turn that produced nothing: no text, no tool call, no
 * error. Mirrors the render-time "no visible output" check in MessageBubble
 * (`producedNoVisibleOutput`) -- the card that turn falls through to if the
 * retry this drives also comes back empty -- so both use the same definition
 * of empty and the retry never fires on a turn the UI wouldn't otherwise flag.
 */
function isEmptyAssistantTurn(
  message: Message | undefined | null,
  requestedModel: string,
): boolean {
  if (!message || message.role !== 'assistant') return false;
  if (message.isStreaming || message.error) return false;
  if (hasVisibleText(message.content)) return false;
  if ((message.attachments?.length ?? 0) > 0) return false;
  const meta = message.metadata;
  if (!meta) return true;
  const streamErrorCode = meta.streamError?.code;
  if (streamErrorCode && BLOCKED_STREAM_ERROR_CODES.has(streamErrorCode)) return false;
  if (meta.finishReason && MAX_TOKENS_FINISH_REASONS.has(meta.finishReason)) {
    if (message.model !== requestedModel) return false;
  } else if (meta.streamError && streamErrorCode !== EMPTY_RESPONSE_STREAM_ERROR_CODE) {
    return false;
  }
  if (
    !meta.streamError &&
    (meta.agentActivity?.status === 'failed' || meta.agentActivity?.status === 'partial')
  ) {
    return false;
  }
  if ((meta.tools?.length ?? 0) > 0) return false;
  if (hasCanonicalToolActivity(meta.agentActivity)) return false;
  if (rendersResearchPlan(meta.research)) return false;
  if (meta.council) return false;
  return !(
    meta.imageUrl ||
    meta.videoUrl ||
    meta.videoStatus ||
    meta.documentData ||
    meta.generatedFile ||
    meta.artifactManifest ||
    meta.computeSession ||
    meta.codeExecutionResult ||
    meta.isExecutingCode ||
    (meta.interactiveCards?.length ?? 0) > 0 ||
    meta.paywall
  );
}

/**
 * Resets the assistant placeholder for one silent retry of an empty turn
 * (see isEmptyAssistantTurn). The activity label reads "Retrying", never the
 * normal starting summary -- a turn that quietly failed once and is being
 * resent gets a truthful state, not a fresh-looking progress indicator.
 */
function beginEmptyTurnRetry(
  conversationId: string,
  assistantMessageId: string,
  currentMetadata: MessageMetadata | undefined,
  updateMessage: (id: string, updates: Partial<Message>, conversationId?: string) => void,
): void {
  updateMessage(
    assistantMessageId,
    {
      content: '',
      isStreaming: true,
      metadata: {
        ...(currentMetadata?.reasoningRequested === undefined
          ? {}
          : { reasoningRequested: currentMetadata.reasoningRequested }),
        ...(currentMetadata?.webSearchRequested ? { webSearchRequested: true } : {}),
        ...(currentMetadata?.webSearchAskedInText ? { webSearchAskedInText: true } : {}),
        ...(currentMetadata?.sourceListAskedInText ? { sourceListAskedInText: true } : {}),
        agentActivity: startAgentActivityLocally({
          sessionId: conversationId,
          turnId: assistantMessageId,
          summary: 'Retrying',
          startedAtMs: Date.now(),
          isRetry: true,
        }),
      },
    },
    conversationId,
  );
}

function readToolInputRequest(raw: Record<string, unknown>): PendingInputCall | null {
  const toolCallId = raw['tool_call_id'];
  const name = raw['name'];
  const connectorId = raw['connector_id'];
  const inputRequests = raw['input_requests'];
  if (
    typeof toolCallId !== 'string' ||
    !toolCallId ||
    typeof name !== 'string' ||
    !name ||
    !inputRequests ||
    typeof inputRequests !== 'object' ||
    Array.isArray(inputRequests)
  ) {
    return null;
  }
  return {
    toolCallId,
    name,
    connectorId: typeof connectorId === 'string' ? connectorId : '',
    inputRequests: inputRequests as Record<string, unknown>,
  };
}

function readDeviceStepRequest(raw: Record<string, unknown>): PendingDeviceStep | null {
  const toolCallId = raw['tool_call_id'];
  const name = raw['name'];
  const deviceId = raw['device_id'];
  const deviceName = raw['device_name'];
  const summary = raw['summary'];
  const input = raw['input'];
  if (
    typeof toolCallId !== 'string' ||
    !toolCallId ||
    typeof name !== 'string' ||
    !name ||
    typeof deviceId !== 'string' ||
    !deviceId ||
    typeof deviceName !== 'string' ||
    !deviceName ||
    typeof summary !== 'string' ||
    !summary
  ) {
    return null;
  }
  return {
    toolCallId,
    name,
    deviceId,
    deviceName,
    summary,
    input:
      input && typeof input === 'object' && !Array.isArray(input)
        ? (input as Record<string, unknown>)
        : {},
  };
}

/**
 * A turn that ended because of the step a device had, not because of what the
 * person last answered in the chat. An approval whose turn then failed on this
 * computer stays given.
 */
class DeviceStepTurnError extends Error {
  constructor(override readonly cause: unknown) {
    super(getVisibleErrorMessage(cause));
    this.name = 'DeviceStepTurnError';
  }
}

/**
 * Follows an answer to the end of its turn.
 *
 * One turn can take several connections: the run pauses for a step only the
 * person's own device can carry out, and its answer goes on in another
 * response. The end of such a connection is not the end of the turn, so
 * whoever asked for the answer hears nothing until the turn is over or waits
 * for the person in the chat itself.
 */
async function consumeAssistantStream(ctx: ConsumeStreamContext): Promise<StreamOutcome> {
  let leg = await consumeStreamLeg(ctx);
  while (leg.suspended && leg.pendingDeviceSteps.length > 0) {
    leg = await consumeStreamLeg(await goOnAfterDeviceSteps(ctx, leg));
  }
  return leg;
}

const SESSION_RETURN_POLL_MS = 250;
const SESSION_RETURN_WAIT_MS = 10_000;

async function goOnAfterDeviceSteps(
  ctx: ConsumeStreamContext,
  leg: StreamOutcome,
): Promise<ConsumeStreamContext> {
  const { assistantMessageId, conversationId } = ctx;
  const { updateToolEntry } = useChatStore.getState();
  const steps = leg.pendingDeviceSteps;
  let { getAuthToken } = leg;
  let { signal } = ctx;
  if (!leg.runHandle) {
    throw new DeviceStepTurnError(
      new Error('The managed agent did not return a durable run handle.'),
    );
  }
  const { runId } = leg.runHandle;
  // A wait can outlast the session snapshot it began under, while the person stays the same.
  const owner = (): AuthTokenProvider => {
    const { authority, settlement } = getAuthToken;
    if (authority?.isCurrent() === false && (settlement?.isCurrent() ?? true)) {
      getAuthToken = ctx.renewFollowAuthority?.(getAuthToken) ?? getAuthToken;
    }
    return getAuthToken;
  };
  /** A session that is read again is nobody's for a moment before the same person has it back. */
  const ownerReturned = async (): Promise<boolean> => {
    for (let waited = 0; !tokenOwnerCurrent(owner()); waited += SESSION_RETURN_POLL_MS) {
      const replaced = getAuthToken.settlement?.isCurrent() !== true;
      if (replaced || waited >= SESSION_RETURN_WAIT_MS) return false;
      await new Promise((resolve) => setTimeout(resolve, SESSION_RETURN_POLL_MS));
    }
    return true;
  };
  const runs = createManagedCloudAgentRunClient({
    getAuthToken: () => owner()(),
    fetchImpl: (input, init) => ownerFetch(owner())(input, init),
    decorateMutationHeaders: addCsrfHeaders,
  });
  const endRun = (): void => {
    void runs.cancelRun(runId).catch(() => undefined);
  };

  let end: DeviceWaitEnd;
  for (;;) {
    let stopped = false;
    try {
      end = await waitForDeviceSteps({
        runId,
        conversationId,
        steps,
        lastSequence:
          findConversationMessage(conversationId, assistantMessageId)?.metadata?.agentActivity
            ?.lastSequence ?? -1,
        runs,
        post: (deviceId, results) =>
          postDeviceStepResults({
            runId,
            conversationId,
            deviceId,
            results,
            getToken: () => owner()(),
            fetchImpl: (input, init) => ownerFetch(owner())(input, init),
            signal,
          }),
        refusal: (response) =>
          chatApiErrorFromResponse(response, `Device step resume failed: ${response.status}`),
        signal,
        // An owner that is gone took its page along, and the step goes on for the next one.
        wasStopped: () =>
          (stopped = tokenOwnerCurrent(
            signal?.reason === STOPPED_BY_PERSON ? owner() : getAuthToken,
          )),
        onStepHere: (step, outcome) => {
          if (!tokenOwnerCurrent(owner())) return;
          updateToolEntry(
            assistantMessageId,
            step.toolCallId,
            outcome
              ? {
                  status: outcome.isError ? 'failed' : 'completed',
                  result: outcome.content,
                  ...(outcome.isError ? { error: outcome.content } : {}),
                  ...(outcome.image
                    ? {
                        resultImage: `data:${outcome.image.mimeType};base64,${outcome.image.base64}`,
                      }
                    : {}),
                }
              : { status: 'running' },
            conversationId,
          );
        },
        onStepElsewhere: (step) =>
          updateToolEntry(
            assistantMessageId,
            step.toolCallId,
            { onOtherDevice: true },
            conversationId,
          ),
      });
      break;
    } catch (error) {
      const isAbort =
        typeof error === 'object' &&
        error !== null &&
        (error as { name?: unknown }).name === 'AbortError';
      if (!isAbort) {
        endRun();
        throw new DeviceStepTurnError(error);
      }
      if (stopped || !(await ownerReturned())) throw error;
      signal = getAuthToken.settlement?.renewSignal();
    }
  }
  assertTokenOwner(getAuthToken);
  if (end.kind === 'expired') {
    endRun();
    for (const step of steps) {
      updateToolEntry(
        assistantMessageId,
        step.toolCallId,
        { status: 'failed', error: end.message },
        conversationId,
      );
    }
    throw new DeviceStepTurnError(new Error(end.message));
  }

  const response = end.kind === 'answered' ? end.response : journalFollowResponse(runId);
  const message = findConversationMessage(conversationId, assistantMessageId);
  const seedTools = message?.metadata?.tools;
  return {
    response,
    signal,
    assistantMessageId,
    model: response.headers.get('X-AGI-Resolved-Model')?.trim() || message?.model || ctx.model,
    conversationId,
    isTemporaryConversation: ctx.isTemporaryConversation,
    getAuthToken,
    seedContent: message?.content ?? '',
    seedMetadata: message?.metadata ?? {},
    ...(seedTools ? { seedTools: seedTools.map((tool) => ({ ...tool })) } : {}),
    ...(ctx.renewFollowAuthority ? { renewFollowAuthority: ctx.renewFollowAuthority } : {}),
  };
}

async function consumeStreamLeg(ctx: ConsumeStreamContext): Promise<StreamOutcome> {
  const {
    response,
    assistantMessageId,
    model,
    conversationId,
    isTemporaryConversation,
    latencyTrace,
  } = ctx;
  let getAuthToken = ctx.getAuthToken;
  assertTokenOwner(getAuthToken);

  const store = useChatStore.getState();
  const runHandle = readManagedCloudAgentRunHandle(response);
  ctx.onRunHandle?.(runHandle);
  const updateMessage = store.updateMessage;
  const streamFallbackReason = handedOverTurnReason(
    ctx.handoffReason,
    response.headers.get(FALLBACK_REASON_HEADER)?.trim(),
  );
  // D-2026-09-05-06. Persisted, like the substitution code above once its
  // reply has text: a continuity receipt the transcript forgets on reload would
  // leave the move unexplained the next time the conversation is opened.
  const movedFromModel = response.headers.get(MOVED_FROM_MODEL_HEADER)?.trim();
  const movedReason = response.headers.get(MOVED_REASON_HEADER)?.trim();
  // The effort that ran, and the picked one when the turn ran below it, so the
  // reply never claims a deeper setting than the one the server sent.
  const appliedEffort = response.headers.get(APPLIED_EFFORT_HEADER)?.trim() || undefined;
  const requestedEffort = response.headers.get(REQUESTED_EFFORT_HEADER)?.trim() || undefined;
  const isTurnContinuation = ctx.seedContent !== undefined;
  if (!isTurnContinuation) {
    updateMessage(assistantMessageId, { fallbackReason: undefined }, conversationId);
  }
  // Read here rather than at each caller so a continuation and a resumed run
  // disclose the lane on the same terms as a first attempt. Cleared on the same
  // condition as the substitution code above: absent means the response never
  // consulted the lane, which is an answer, not a gap to leave stale.
  const streamRouteLane = readRouteLane(response.headers.get(ROUTE_LANE_HEADER));
  if (streamRouteLane) {
    updateMessage(assistantMessageId, { routeLane: streamRouteLane }, conversationId);
  } else if (!isTurnContinuation) {
    updateMessage(assistantMessageId, { routeLane: undefined }, conversationId);
  }
  let streamWorkWithheld: WorkWithheldReason | undefined;
  const applyWorkModeSignal = (mode: unknown, withheld: unknown) => {
    if (readWorkModeSignal(mode) === AGI_WORK_MODE) {
      store.markConversationWork(conversationId);
      updateMessage(
        assistantMessageId,
        {
          ranAsTask: true,
          // A task is presented as work that outlives the tab, so the reader is
          // owed a correction when the server could not make it durable.
          ...(runHandle ? { turnDetachable: runHandle.detachable } : {}),
        },
        conversationId,
      );
    }
    const reason = readWorkWithheldSignal(withheld);
    if (!reason || reason === streamWorkWithheld) return;
    streamWorkWithheld = reason;
    const current = findConversationMessage(conversationId, assistantMessageId)?.metadata;
    updateMessage(
      assistantMessageId,
      { metadata: { ...current, workWithheld: reason } },
      conversationId,
    );
  };
  applyWorkModeSignal(
    response.headers.get(WORK_MODE_HEADER),
    response.headers.get(WORK_WITHHELD_HEADER),
  );
  const connectorOffer = readConnectorOfferHeader(response.headers.get(CONNECTOR_OFFER_HEADER));
  if (connectorOffer) {
    const current = findConversationMessage(conversationId, assistantMessageId)?.metadata;
    updateMessage(assistantMessageId, { metadata: { ...current, connectorOffer } }, conversationId);
  }
  const researchOffer = readResearchOfferHeader(response.headers.get(RESEARCH_OFFER_HEADER));
  if (researchOffer) {
    const current = findConversationMessage(conversationId, assistantMessageId)?.metadata;
    updateMessage(
      assistantMessageId,
      { metadata: { ...current, researchOffer: true } },
      conversationId,
    );
  }
  // Kept in a variable, not only on the message: buildAssistantMetadata rebuilds
  // the metadata from scratch on the final persist. A continuation (a resumed or
  // approved turn) is the same turn and its response does not resend the header;
  // a regenerated turn that is no longer close to the cap drops the offer.
  const streamContextWindowNotice =
    readContextWindowNoticeHeader(response.headers.get(CONTEXT_WINDOW_NOTICE_HEADER)) ??
    (isTurnContinuation ? ctx.seedMetadata?.contextWindow : undefined);
  const streamProjectSources = readProjectSourcesHeaderValue(
    response.headers.get(PROJECT_FILE_CITATIONS_HEADER),
  );
  if (streamProjectSources.length > 0) {
    store.setProjectSources(assistantMessageId, streamProjectSources, conversationId);
  } else if (!isTurnContinuation) {
    store.setProjectSources(assistantMessageId, undefined, conversationId);
  }
  const streamPastChatSources = readPastChatSourcesHeaderValue(
    response.headers.get(PAST_CHAT_CITATIONS_HEADER),
  );
  if (streamPastChatSources.length > 0) {
    store.setPastChatSources(assistantMessageId, streamPastChatSources, conversationId);
  } else if (!isTurnContinuation) {
    store.setPastChatSources(assistantMessageId, undefined, conversationId);
  }
  const streamMemoryCitations = readMemoryCitationsHeaderValue(
    response.headers.get(MANAGED_MEMORY_CITATIONS_HEADER),
  );
  if (streamMemoryCitations) {
    store.setMemoryCitations(assistantMessageId, streamMemoryCitations, conversationId);
  } else if (!isTurnContinuation) {
    store.setMemoryCitations(assistantMessageId, undefined, conversationId);
  }
  const streamSecretRedactionCount = response.headers.get(SECRET_REDACTION_COUNT_HEADER);
  if (streamSecretRedactionCount) {
    updateMessage(
      assistantMessageId,
      { secretRedactionCount: Number(streamSecretRedactionCount) },
      conversationId,
    );
  } else if (!isTurnContinuation) {
    updateMessage(assistantMessageId, { secretRedactionCount: undefined }, conversationId);
  }
  const appendToMessage = store.appendToMessage;
  const appendToThinking = store.appendToThinking;
  let fallbackDisclosed = false;
  const coalescedAppends = createFrameCoalescedAppender({
    onFlush: (kind, messageId, text) => {
      if (!tokenOwnerCurrent(getAuthToken)) return;
      if (kind === 'thinking') {
        appendToThinking(messageId, text, conversationId);
        return;
      }
      appendToMessage(messageId, text, conversationId);
      if (streamFallbackReason && !fallbackDisclosed) {
        fallbackDisclosed = true;
        updateMessage(messageId, { fallbackReason: streamFallbackReason }, conversationId);
      }
      latencyTrace?.scheduleFirstPaint();
    },
  });
  const setSearching = store.setSearching;
  const setExecutingCode = store.setExecutingCode;
  const setSearchResults = store.setSearchResults;
  const setCodeExecutionResult = store.setCodeExecutionResult;
  const setToolTimeline = store.setToolTimeline;
  const setResearchState = store.setResearchState;
  const setAgiWorkPlan = store.setAgiWorkPlan;
  const stopStreaming = store.stopStreaming;
  const setLoading = store.setLoading;

  const toolTimeline: MessageToolEntry[] = ctx.seedTools
    ? ctx.seedTools.map((t) => ({ ...t }))
    : [];
  const toolStartTimes = new Map<string, number>();
  const pendingCalls: PendingApprovalCall[] = [];
  const pendingDeviceSteps: PendingDeviceStep[] = [];
  const pendingInputs: PendingInputCall[] = [];
  let suspended = false;
  const waitsForDevice = (): boolean => suspended && pendingDeviceSteps.length > 0;
  const liveMessageMetadata = findConversationMessage(
    conversationId,
    ctx.assistantMessageId,
  )?.metadata;
  const seedMetadata = ctx.seedMetadata;
  // Stamped on the assistant placeholder at send time (see sendMessage); read here
  // once, up front, because buildAssistantMetadata rebuilds metadata from scratch
  // and would otherwise drop it on the final persist.
  const webSearchRequestedForTurn = liveMessageMetadata?.webSearchRequested === true;
  const reasoningRequestedForTurn = liveMessageMetadata?.reasoningRequested;
  const webSearchAskedInTextForTurn = liveMessageMetadata?.webSearchAskedInText === true;
  const sourceListAskedInTextForTurn = liveMessageMetadata?.sourceListAskedInText === true;
  const interactiveCardsResumed = seedMetadata?.interactiveCardsResumed;
  let currentSearchResults: MessageMetadata['searchResults'] = seedMetadata?.searchResults;
  const citationsInModelMarkerOrder: NonNullable<MessageMetadata['citations']> = [
    ...(seedMetadata?.citations ?? []),
  ];
  const citationOffsets = new CitationOffsetRecorder(
    ctx.seedContent ? { text: ctx.seedContent, stored: seedMetadata?.citationOffsets } : undefined,
  );
  let currentCodeExecutionResult: MessageMetadata['codeExecutionResult'] =
    seedMetadata?.codeExecutionResult;
  let currentResearch: MessageResearchState | undefined = seedMetadata?.research
    ? { ...seedMetadata.research }
    : undefined;
  // Research known only from the run's journal is less than the server keeps with the reply, so it
  // is shown and never saved over that.
  let researchFromJournal = false;
  let currentAgiWorkPlan: MessageMetadata['agiWorkPlan'] = seedMetadata?.agiWorkPlan;
  let currentAgiWorkPlanReview: AgiWorkPlanReview | undefined = seedMetadata?.agiWorkPlanReview;
  let currentGeneratedFiles: MessageMetadata['generatedFiles'] = seedMetadata?.generatedFiles;
  let currentAgentActivity: AgentActivityState | undefined = liveMessageMetadata?.agentActivity;
  let currentCloudAgentRun: ManagedCloudAgentRunReference | undefined = runHandle
    ? {
        ...runHandle,
        lastSequence: seedMetadata?.agentActivity?.lastSequence ?? -1,
      }
    : seedMetadata?.cloudAgentRun;
  let finishReason: string | undefined;
  let streamErrorInfo: StreamErrorInfo | undefined = seedMetadata?.streamError;
  const interactiveCards = new Map<string, InteractiveCard>(
    capInteractiveCards(
      seedMetadata?.interactiveCards ?? [],
      INTERACTIVE_CARDS_MAX_PER_MESSAGE,
    ).map((card) => [card.cardId, card]),
  );
  const interactiveCardTextOffsets: Record<string, number> = {
    ...seedMetadata?.interactiveCardTextOffsets,
  };

  // Where the reply's text stood each time a tool step started, so the
  // bubble can show text written before a step as a status note rather than
  // as the start of the answer. The stream's text is read through a function
  // because the text buffer is declared after this point.
  const toolTextOffsets: number[] = [...(seedMetadata?.toolTextOffsets ?? [])];
  let toolStepsSeen = countToolSteps(currentAgentActivity);
  let readStreamedText = (): string => ctx.seedContent ?? '';
  const noteToolStepOffset = (activity: AgentActivityState | undefined): number[] | undefined => {
    const count = countToolSteps(activity);
    if (count <= toolStepsSeen) return undefined;
    toolStepsSeen = count;
    const text = readStreamedText();
    const offset = hasVisibleText(text) ? text.length : 0;
    if (offset <= (toolTextOffsets[toolTextOffsets.length - 1] ?? 0)) return undefined;
    toolTextOffsets.push(offset);
    return [...toolTextOffsets];
  };

  const patchMessageMeta = (patch: Partial<MessageMetadata>) => {
    if (!tokenOwnerCurrent(getAuthToken)) return;
    const offsets = patch.agentActivity ? noteToolStepOffset(patch.agentActivity) : undefined;
    const current = findConversationMessage(conversationId, assistantMessageId)?.metadata;
    updateMessage(
      assistantMessageId,
      { metadata: { ...current, ...patch, ...(offsets ? { toolTextOffsets: offsets } : {}) } },
      conversationId,
    );
  };
  // A tool the provider runs inside its own response (Anthropic's web fetch,
  // say) never adds a step to the activity count above, so text written before
  // it would read as answer. Kept apart from toolTextOffsets, whose first cut
  // the history builder reads, so this only changes what the bubble folds.
  const providerToolTextOffsets: number[] = [...(seedMetadata?.providerToolTextOffsets ?? [])];
  const noteProviderToolOffset = (): void => {
    const text = readStreamedText();
    if (!hasVisibleText(text)) return;
    const offset = text.length;
    if (offset <= (providerToolTextOffsets[providerToolTextOffsets.length - 1] ?? 0)) return;
    providerToolTextOffsets.push(offset);
    patchMessageMeta({ providerToolTextOffsets: [...providerToolTextOffsets] });
  };

  if (appliedEffort && !isTurnContinuation) {
    patchMessageMeta({
      appliedEffort,
      ...(requestedEffort ? { requestedEffort } : { requestedEffort: undefined }),
    });
  }

  const existingSearchResults = (): SearchResult[] =>
    Array.isArray(currentSearchResults)
      ? currentSearchResults
      : (currentSearchResults?.results ?? []);

  const mergeSearchResults = (incoming: SearchResult[]): SearchResult[] | undefined => {
    const existing = existingSearchResults();
    const merged = mergeNumberedSearchResults(existing, incoming);
    if (merged.length === existing.length && merged.every((source, i) => source === existing[i])) {
      return undefined;
    }
    currentSearchResults = merged;
    setSearchResults(assistantMessageId, merged, conversationId);
    return merged;
  };

  let providerCitationSpans: { spans: CitationSpan[]; urls: string[] } | null = null;

  const citationAnchors: CitationAnchor[] = [];
  const withProviderCitationMarkers = (content: string, upTo = content.length): string => {
    const insertMarkers = (spans: CitationSpan[], citationCount: number): string =>
      insertCitationMarkers(
        content.slice(0, upTo),
        spans.filter((span) => span.endIndex <= upTo),
        citationCount,
      );
    if (!content) return content;
    if (!providerCitationSpans) {
      if (citationAnchors.length === 0) return content.slice(0, upTo);
      return insertMarkers(
        citationSpansFromAnchors(content, citationAnchors),
        citationsInModelMarkerOrder.length,
      );
    }
    const delivered = existingSearchResults();
    const indexOfUrl = new Map(
      delivered.map(
        (result, index) =>
          [normalizeCitationUrl(result.url) ?? result.url, result.position ?? index + 1] as const,
      ),
    );
    const resolved = providerCitationSpans.spans.flatMap((span) => {
      const positions = span.positions.flatMap((position) => {
        const url = providerCitationSpans?.urls[position - 1];
        const delivered = url ? indexOfUrl.get(normalizeCitationUrl(url) ?? url) : undefined;
        return delivered === undefined ? [] : [delivered];
      });
      return positions.length > 0 ? [{ endIndex: span.endIndex, positions }] : [];
    });
    return insertMarkers(resolved, Math.max(0, ...indexOfUrl.values()));
  };

  const appendMarkerOrderedCitation = (url: string, title: string) => {
    if (!url || !title) return;
    const dedupeKey = normalizeCitationUrl(url) ?? url;
    const existingKey = (existingUrl: string | undefined) =>
      existingUrl ? (normalizeCitationUrl(existingUrl) ?? existingUrl) : existingUrl;
    if (citationsInModelMarkerOrder.some((c) => existingKey(c.url) === dedupeKey)) return;
    citationsInModelMarkerOrder.push({ type: WEB_SEARCH_CITATION_KIND, url, title });
    patchMessageMeta({ citations: [...citationsInModelMarkerOrder] });
  };

  const applyTurnEvidence = (envelope: AgentEventEnvelope): AgentActivityState => {
    const existing = existingSearchResults();
    const next = applyTurnEvidenceEvent<SearchResult>(
      { agentActivity: currentAgentActivity, searchResults: existing },
      envelope,
    );
    if (next.searchResults !== existing) {
      currentSearchResults = [...next.searchResults];
      setSearchResults(assistantMessageId, currentSearchResults, conversationId);
    }
    currentAgentActivity = next.agentActivity;
    return next.agentActivity;
  };

  // A turn that gets the structured `x_agent_event` stream (the managed cloud
  // chat / agent run dialect, not only AGI Work) already drives truthful
  // phase labels through applyAgentActivityEvent below. A turn that never
  // sees one of those only gets the older `x_tool_status` / `x_search_results`
  // deltas, which used to update nothing but the legacy tool timeline,
  // leaving the header stuck on its starting label. Projecting those through
  // the identical state machine gives both dialects the same labels
  // ("Searching the web" -> "Reading N sources" -> "Writing response") from
  // the same kind of event, without a second, bespoke label deriver.
  //
  // Real `x_agent_event`s always win: `sawRealAgentEvent` flips true the
  // moment one is parsed (seeded true if this message already carries one
  // from an earlier chunk) and permanently disables synthesis for the turn,
  // so a stream carrying both dialects for the same tool call never lets the
  // synthetic projection collide with the canonical one.
  let sawRealAgentEvent = (currentAgentActivity?.lastSequence ?? -1) > -1;
  let localAgentEventSequence = 0;
  const applyLocalAgentEvent = (event: AgentEvent) => {
    if (sawRealAgentEvent) return;
    closeFirstTokenWait();
    currentAgentActivity = applyAgentActivityEvent(currentAgentActivity, {
      schemaVersion: AGENT_EVENT_SCHEMA_VERSION,
      sessionId: conversationId,
      turnId: assistantMessageId,
      sequence: localAgentEventSequence++,
      emittedAtMs: Date.now(),
      event,
    });
    patchMessageMeta({ agentActivity: currentAgentActivity });
  };

  const waitingModelName = getModelMetadataById(model)?.name;
  let firstTokenWaitStartedAtMs: number | null = null;
  let firstTokenWaitTicker: TurnStartTicker | null = null;

  function paintFirstTokenWait(): void {
    if (firstTokenWaitStartedAtMs === null) return;
    const next = withTurnStartSummary(
      currentAgentActivity,
      turnStartSummary('waiting', waitingModelName, Date.now() - firstTokenWaitStartedAtMs),
    );
    if (!next || next === currentAgentActivity) return;
    currentAgentActivity = next;
    patchMessageMeta({ agentActivity: currentAgentActivity });
  }

  function closeFirstTokenWait(): void {
    firstTokenWaitTicker?.stop();
    firstTokenWaitTicker = null;
    firstTokenWaitStartedAtMs = null;
  }

  function appendRouteSwitchEntry(summary: string): void {
    if (!currentAgentActivity) return;
    const id = `progress:${ROUTE_SWITCH_PROGRESS_ID}`;
    if (currentAgentActivity.entries.some((entry) => entry.id === id)) return;
    const completedAtMs = Date.now();
    currentAgentActivity = {
      ...currentAgentActivity,
      entries: [
        ...currentAgentActivity.entries,
        {
          kind: 'progress',
          id,
          progressId: ROUTE_SWITCH_PROGRESS_ID,
          summary,
          status: 'completed',
          startedAtMs: completedAtMs,
          completedAtMs,
        },
      ],
      updatedAtMs: completedAtMs,
    };
    patchMessageMeta({ agentActivity: currentAgentActivity });
  }

  function openFirstTokenWait(): void {
    if (sawRealAgentEvent || firstTokenWaitStartedAtMs !== null) return;
    if (streamFallbackReason) {
      const switched = fallbackStepLabel(streamFallbackReason, null);
      if (switched) appendRouteSwitchEntry(switched);
    }
    firstTokenWaitStartedAtMs = Date.now();
    paintFirstTokenWait();
    firstTokenWaitTicker = startTurnStartTicker({
      phase: 'waiting',
      modelName: waitingModelName,
      startedAtMs: firstTokenWaitStartedAtMs,
      onSummary: paintFirstTokenWait,
    });
  }

  const nativeToolCategory = (name: string): AgentEventToolCategory => {
    if (name === 'web_search' || name === 'gemini_grounding') return 'web-search';
    if (name === 'web_fetch' || name === 'url_fetch') return 'web-fetch';
    if (name === 'code_execution') return 'code-execution';
    return 'other';
  };

  const nativeToolCallId = (name: string) => `native:${name}`;

  // Google's grounded search has no separate "started" signal on the wire at
  // all (packages/ai/providers/google/src/stream.ts yields only a single
  // server-tool-result once grounding is already done), and the server's
  // canonical forwarding for native search (tool-loop.ts) only pairs a
  // start with a result, it never covers Google's result-only shape. So a
  // Gemini turn can legitimately see OTHER real x_agent_events (lifecycle,
  // text-delta) while never seeing one for the search itself, which is why
  // this is its own mechanism instead of another `applyLocalAgentEvent`
  // case gated on `sawRealAgentEvent`: it upserts the entries array
  // directly, never touching `lastSequence`, so it stays safe to run
  // alongside a real event stream that covers everything except this one
  // tool. `hasCanonicalWebSearchEntry` yields to a real forwarded entry the
  // moment one appears (a different id, since real ones carry a server
  // toolCallId), and `reconcileNativeWebSearchEntry` drops this synthetic
  // row if a real one lands after it already started one, so a same-call
  // race never leaves two rows on screen.
  const nativeWebSearchEntryId = `tool:${nativeToolCallId('web_search')}`;
  const hasCanonicalWebSearchEntry = () =>
    currentAgentActivity?.entries.some(
      (entry) =>
        entry.kind === 'tool' &&
        entry.category === 'web-search' &&
        entry.id !== nativeWebSearchEntryId,
    ) ?? false;

  const upsertNativeWebSearchEntry = (patch: Partial<AgentActivityToolEntry>) => {
    if (!currentAgentActivity || currentAgentActivity.status !== 'running') return;
    if (hasCanonicalWebSearchEntry()) return;
    const index = currentAgentActivity.entries.findIndex(
      (entry) => entry.id === nativeWebSearchEntryId,
    );
    const existing =
      index >= 0 ? (currentAgentActivity.entries[index] as AgentActivityToolEntry) : undefined;
    const merged: AgentActivityToolEntry = {
      kind: 'tool',
      id: nativeWebSearchEntryId,
      toolCallId: nativeToolCallId('web_search'),
      name: 'web_search',
      category: 'web-search',
      summary: 'Searching the web',
      status: 'running',
      startedAtMs: Date.now(),
      ...existing,
      ...patch,
    };
    // Google names its search only once the text is written, so a step first seen with its
    // outcome is counted without a text offset: the text before it is the answer, not a note.
    if (!existing && (patch.sources || patch.error)) toolStepsSeen += 1;
    const entries =
      index >= 0
        ? currentAgentActivity.entries.map((entry, i) => (i === index ? merged : entry))
        : [...currentAgentActivity.entries, merged];
    currentAgentActivity = { ...currentAgentActivity, entries, updatedAtMs: Date.now() };
    patchMessageMeta({ agentActivity: currentAgentActivity });
  };

  const reconcileNativeWebSearchEntry = () => {
    if (!currentAgentActivity || !hasCanonicalWebSearchEntry()) return;
    if (!currentAgentActivity.entries.some((entry) => entry.id === nativeWebSearchEntryId)) return;
    currentAgentActivity = {
      ...currentAgentActivity,
      entries: currentAgentActivity.entries.filter((entry) => entry.id !== nativeWebSearchEntryId),
    };
    patchMessageMeta({ agentActivity: currentAgentActivity });
  };

  let hasSyncedWritingResponse = false;
  const syncWritingResponseOnce = (delta: string) => {
    if (sawRealAgentEvent || hasSyncedWritingResponse) return;
    hasSyncedWritingResponse = true;
    applyLocalAgentEvent({ type: 'text-delta', delta });
  };

  // The stream ending is itself the terminal signal: a run that never emitted a
  // stop envelope (deep research, server tools) would otherwise keep rendering
  // "Working…" under a finished answer.
  const settleAgentActivity = () => {
    if (!currentAgentActivity) return;
    if (currentAgentActivity.status !== 'running') return;
    if (suspended) return;
    if (streamErrorInfo) {
      currentAgentActivity = finishAgentActivityLocally(currentAgentActivity, {
        status: 'failed',
        completedAtMs: Date.now(),
        error: streamErrorInfo.message,
      });
      patchMessageMeta({ agentActivity: currentAgentActivity });
      return;
    }
    currentAgentActivity = {
      ...currentAgentActivity,
      entries: withoutGenerationProgress(currentAgentActivity.entries).map((entry) =>
        entry.kind === 'progress' && entry.progressId === 'local-starting'
          ? { ...entry, summary: 'Response ready' }
          : entry,
      ),
    };
    currentAgentActivity = finishAgentActivityLocally(currentAgentActivity, {
      status: 'completed',
      completedAtMs: Date.now(),
    });
    patchMessageMeta({ agentActivity: currentAgentActivity });
  };

  if (currentCloudAgentRun) {
    patchMessageMeta({ cloudAgentRun: { ...currentCloudAgentRun } });
  }

  const publishCloudRunReference = (patch: Partial<ManagedCloudAgentRunReference> = {}): void => {
    if (!currentCloudAgentRun) return;
    currentCloudAgentRun = {
      ...currentCloudAgentRun,
      ...patch,
      lastSequence: Math.max(
        currentCloudAgentRun.lastSequence,
        currentAgentActivity?.lastSequence ?? -1,
        patch.lastSequence ?? -1,
      ),
    };
    patchMessageMeta({ cloudAgentRun: { ...currentCloudAgentRun } });
  };

  const finalCloudRunState = (fallback: AgentTaskState): AgentTaskState => {
    const observed = currentAgentActivity?.taskState;
    return observed && TERMINAL_AGENT_TASK_STATES.has(observed) ? observed : fallback;
  };

  let thinkingContent = seedMetadata?.thinkingContent ?? '';
  let thinkingStartedAt: string | undefined = seedMetadata?.thinkingStartedAt;
  let thinkingCompletedAt: string | undefined = seedMetadata?.thinkingCompletedAt;
  const seededThinkingDurationSeconds = seedMetadata?.thinkingDurationSeconds;

  const thinkingSegments: NonNullable<MessageMetadata['thinkingSegments']> =
    seedMetadata?.thinkingSegments?.map((segment) => ({ ...segment })) ?? [];

  const publishThinkingSegments = () => {
    if (thinkingSegments.length < 2) return;
    patchMessageMeta({ thinkingSegments: thinkingSegments.map((s) => ({ ...s })) });
  };

  const streamOpenedAt = new Date().toISOString();
  let thinkingActivityOpen = false;
  const openThinkingSegment = () => {
    coalescedAppends.flush();
    const firstStepOfTurn =
      thinkingSegments.length === 0 && !thinkingStartedAt && toolTimeline.length === 0;
    const startedAt = firstStepOfTurn ? streamOpenedAt : new Date().toISOString();
    thinkingStartedAt = startedAt;
    thinkingSegments.push({
      id: `${assistantMessageId}-think-${thinkingSegments.length}`,
      content: '',
      isStreaming: true,
      startedAt,
      completedAt: null,
    });
    patchMessageMeta({ isThinkingStreaming: true, thinkingStartedAt: startedAt });
    publishThinkingSegments();
    thinkingActivityOpen = true;
    applyLocalAgentEvent({
      type: 'progress-update',
      progressId: 'thinking',
      summary: deriveAgentActivityLabel({ kind: 'thinking' }),
      status: 'running',
    });
  };

  const appendThinkingText = (text: string) => {
    thinkingContent += text;
    coalescedAppends.append('thinking', assistantMessageId, text);
    const seg = thinkingSegments[thinkingSegments.length - 1];
    if (seg) {
      seg.content += text;
      publishThinkingSegments();
    }
  };

  const closeThinkingSegment = () => {
    coalescedAppends.flush();
    const completedAt = new Date().toISOString();
    thinkingCompletedAt = completedAt;
    const seg = thinkingSegments[thinkingSegments.length - 1];
    if (seg && seg.isStreaming) {
      seg.isStreaming = false;
      seg.completedAt = completedAt;
      seg.durationSeconds = Math.max(
        0,
        Math.round((Date.parse(completedAt) - Date.parse(seg.startedAt)) / 1000),
      );
    }
    patchMessageMeta({ isThinkingStreaming: false, thinkingCompletedAt: completedAt });
    publishThinkingSegments();
    if (thinkingActivityOpen) {
      thinkingActivityOpen = false;
      applyLocalAgentEvent({
        type: 'progress-update',
        progressId: 'thinking',
        summary: deriveAgentActivityLabel({ kind: 'thinking' }),
        status: 'completed',
      });
    }
  };

  const publishToolTimeline = () => {
    if (toolTimeline.length === 0) return;
    setToolTimeline(
      assistantMessageId,
      toolTimeline.map((tool) => ({ ...tool })),
      conversationId,
    );
  };

  // Parallel calls of one tool share a name, so an event that names its call
  // settles only that call's entry. An event that names no call (an older
  // server, a provider-run tool's bare result) falls back to the newest entry
  // of that name that names no call either, and never touches one that does.
  const findLastToolIndex = (name: string, statuses?: MessageToolEntry['status'][]) => {
    for (let index = toolTimeline.length - 1; index >= 0; index -= 1) {
      const tool = toolTimeline[index];
      if (!tool || tool.name !== name || tool.toolCallId) continue;
      if (!statuses || statuses.includes(tool.status)) return index;
    }
    return -1;
  };

  const findToolCallIndex = (toolCallId: string | undefined) =>
    toolCallId ? toolTimeline.findIndex((tool) => tool.toolCallId === toolCallId) : -1;

  const namedCallOwns = (name: string) =>
    toolTimeline.some((tool) => tool.name === name && Boolean(tool.toolCallId));

  const readCallId = (value: unknown): string | undefined =>
    typeof value === 'string' && value.length > 0 ? value : undefined;

  const createToolId = (name: string) =>
    `${assistantMessageId}-${name.replace(/[^a-z0-9_-]/gi, '-').toLowerCase()}-${
      toolTimeline.length + 1
    }`;

  const normalizeToolName = (name: unknown) =>
    typeof name === 'string' && name.trim() ? name.trim() : 'server_tool';

  const startTool = (
    rawName: unknown,
    args?: string,
    statusPhrase?: string,
    parameters?: Record<string, unknown>,
    parallelGroup?: string,
    toolCallId?: string,
  ) => {
    const name = normalizeToolName(rawName);
    const existingIndex = toolCallId
      ? findToolCallIndex(toolCallId)
      : findLastToolIndex(name, ['pending', 'running']);
    if (existingIndex >= 0) {
      const existing = toolTimeline[existingIndex];
      if (existing) {
        existing.status = 'running';
        existing.args = args ?? existing.args;
        if (statusPhrase) existing.statusPhrase = statusPhrase;
        if (parameters && Object.keys(parameters).length > 0) existing.parameters = parameters;
        if (parallelGroup) existing.parallelGroup = parallelGroup;
      }
      publishToolTimeline();
      return;
    }

    const id = createToolId(name);
    toolStartTimes.set(id, Date.now());
    toolTimeline.push({
      id,
      name,
      status: 'running',
      args,
      statusPhrase,
      parameters,
      ...(parallelGroup ? { parallelGroup } : {}),
      ...(toolCallId ? { toolCallId } : {}),
    });
    publishToolTimeline();
  };

  const finishTool = (
    rawName: unknown,
    status: Extract<MessageToolEntry['status'], 'completed' | 'failed'>,
    error?: string,
    toolCallId?: string,
  ) => {
    const name = normalizeToolName(rawName);
    let index = toolCallId
      ? findToolCallIndex(toolCallId)
      : findLastToolIndex(name, ['pending', 'running']);
    if (index < 0) {
      // A bare finish whose tool has named calls belongs to one of them, and
      // that call's own events settle it.
      if (!toolCallId && namedCallOwns(name)) return;
      const id = createToolId(name);
      toolStartTimes.set(id, Date.now());
      toolTimeline.push({ id, name, status: 'running', ...(toolCallId ? { toolCallId } : {}) });
      index = toolTimeline.length - 1;
    }

    const tool = toolTimeline[index];
    if (!tool) return;
    const startedAt = tool.id ? toolStartTimes.get(tool.id) : undefined;
    tool.status = status;
    tool.durationMs = startedAt ? Date.now() - startedAt : tool.durationMs;
    tool.error = error;
    publishToolTimeline();
  };

  const finishRunningTools = (
    status: Extract<MessageToolEntry['status'], 'completed' | 'failed'> = 'completed',
    error?: string,
  ) => {
    for (const tool of toolTimeline) {
      if (tool.status !== 'pending' && tool.status !== 'running') continue;
      const startedAt = tool.id ? toolStartTimes.get(tool.id) : undefined;
      tool.status = status;
      tool.durationMs = startedAt ? Date.now() - startedAt : tool.durationMs;
      tool.error = error;
    }
    publishToolTimeline();
  };

  const recordInputRequest = (request: PendingInputCall) => {
    suspended = true;
    const known = pendingInputs.findIndex((call) => call.toolCallId === request.toolCallId);
    if (known >= 0) pendingInputs[known] = request;
    else pendingInputs.push(request);

    let index = toolTimeline.findIndex((tool) => tool.toolCallId === request.toolCallId);
    if (index < 0) {
      const running = findLastToolIndex(request.name, ['pending', 'running']);
      const candidate = running >= 0 ? toolTimeline[running] : undefined;
      if (candidate && !candidate.toolCallId) index = running;
    }
    const paused = {
      status: 'awaiting_input' as const,
      toolCallId: request.toolCallId,
      ...(request.connectorId ? { connectorId: request.connectorId } : {}),
      inputRequests: request.inputRequests,
    };
    const existing = index >= 0 ? toolTimeline[index] : undefined;
    if (existing) {
      Object.assign(existing, paused);
    } else {
      toolTimeline.push({ id: createToolId(request.name), name: request.name, ...paused });
    }
    publishToolTimeline();
  };

  const recordDeviceStep = (step: PendingDeviceStep) => {
    suspended = true;
    if (pendingDeviceSteps.some(({ toolCallId }) => toolCallId === step.toolCallId)) return;
    pendingDeviceSteps.push(step);
    const waiting = {
      status: 'awaiting_device' as const,
      toolCallId: step.toolCallId,
      summary: step.summary,
      deviceName: step.deviceName,
      parameters: step.input,
    };
    const existing = toolTimeline[findToolCallIndex(step.toolCallId)];
    if (existing) Object.assign(existing, waiting);
    else toolTimeline.push({ id: createToolId(step.name), name: step.name, ...waiting });
    publishToolTimeline();
  };

  /** A step the journal says is done was carried out by a page that is not this one. */
  const settleDeviceStep = (toolCallId: string, failed: boolean) => {
    const entry = toolTimeline[findToolCallIndex(toolCallId)];
    if (entry && (entry.status === 'awaiting_device' || entry.status === 'running')) {
      entry.status = failed ? 'failed' : 'completed';
      publishToolTimeline();
    }
    const index = pendingDeviceSteps.findIndex((step) => step.toolCallId === toolCallId);
    if (index < 0) return;
    pendingDeviceSteps.splice(index, 1);
    suspended = pendingCalls.length + pendingInputs.length + pendingDeviceSteps.length > 0;
  };

  const recordDeviceStepEvent = (event: AgentEvent) => {
    const requested = readDeviceStepRequested(event);
    if (requested) recordDeviceStep(requested);
    else if (event.type === 'device-step-resolved') {
      settleDeviceStep(event.toolCallId, event.outcome !== 'completed');
    }
  };

  const buildAssistantMetadata = (
    generatedVideoUrl: string | null,
    answerText: string,
  ): MessageMetadata | undefined => {
    const metadata: MessageMetadata = {
      artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY,
    };
    if (seedMetadata?.assistantContentEdit) {
      metadata.assistantContentEdit = seedMetadata.assistantContentEdit;
    }
    const requestedModel =
      findConversationMessage(conversationId, assistantMessageId)?.requestedModel ??
      seedMetadata?.requestedModel;
    if (requestedModel) {
      metadata.requestedModel = requestedModel;
    }
    if (generatedVideoUrl) {
      metadata.toolType = 'video-generation';
      metadata.videoStatus = 'completed';
      metadata.videoUrl = generatedVideoUrl;
    }
    if (streamRouteLane) {
      metadata.routeLane = streamRouteLane;
    }
    if (streamWorkWithheld) {
      metadata.workWithheld = streamWorkWithheld;
    }
    if (streamContextWindowNotice) {
      metadata.contextWindow = streamContextWindowNotice;
    }
    // A continuation of the same reply (an approval, a resumed run) carries
    // no offer header; the reply keeps the offers its first response made.
    const offer = connectorOffer ?? seedMetadata?.connectorOffer;
    if (offer) {
      metadata.connectorOffer = offer;
    }
    if (researchOffer || seedMetadata?.researchOffer) {
      metadata.researchOffer = true;
    }
    if (movedFromModel) {
      metadata.movedFromModel = movedFromModel;
      if (movedReason) metadata.movedReason = movedReason;
    }
    if (appliedEffort) {
      metadata.appliedEffort = appliedEffort;
      if (requestedEffort) metadata.requestedEffort = requestedEffort;
    }
    const fallbackReason = fallbackDisclosed ? streamFallbackReason : seedMetadata?.fallbackReason;
    if (fallbackReason) {
      metadata.fallbackReason = fallbackReason;
    }
    if (toolTimeline.length > 0) {
      metadata.tools = toolTimeline.map((tool) => ({ ...tool }));
    }
    if (currentAgentActivity) {
      metadata.agentActivity = currentAgentActivity;
    }
    if (currentCloudAgentRun) {
      metadata.cloudAgentRun = { ...currentCloudAgentRun };
      const approvalCalls = toolTimeline
        .filter(
          (tool) =>
            tool.requiresApproval === true &&
            typeof tool.toolCallId === 'string' &&
            tool.toolCallId.length > 0,
        )
        .map((tool) => {
          const input = stringifyApprovalInput(tool.parameters ?? tool.rawArgs);
          return {
            toolCallId: tool.toolCallId as string,
            name: tool.name,
            ...(input ? { input } : {}),
            ...(typeof tool.approved === 'boolean'
              ? { approvalDecision: tool.approved ? ('approved' as const) : ('rejected' as const) }
              : {}),
          };
        });
      metadata.cloudApproval =
        approvalCalls.length > 0
          ? CloudToolApprovalProjectionSchema.parse({
              schemaVersion: 1,
              runId: currentCloudAgentRun.runId,
              calls: approvalCalls,
            })
          : null;
    }
    if (hasWebSearchSources(currentSearchResults)) {
      metadata.searchResults = Array.isArray(currentSearchResults)
        ? citedSourcesFirst(answerText, currentSearchResults)
        : currentSearchResults;
    }
    const projectSources = streamProjectSources.length
      ? streamProjectSources
      : findConversationMessage(conversationId, assistantMessageId)?.metadata?.projectSources;
    if (projectSources?.length) {
      metadata.projectSources = projectSources;
    }
    const pastChatSources = streamPastChatSources.length
      ? streamPastChatSources
      : findConversationMessage(conversationId, assistantMessageId)?.metadata?.pastChatSources;
    if (pastChatSources?.length) {
      metadata.pastChatSources = pastChatSources;
    }
    const memoryCitations =
      streamMemoryCitations ??
      findConversationMessage(conversationId, assistantMessageId)?.metadata?.memoryCitations;
    if (memoryCitations) {
      metadata.memoryCitations = memoryCitations;
    }
    // A provider that gave us character positions has already had its markers
    // renumbered onto the DELIVERED source order by withProviderCitationMarkers,
    // so the citation list must be that same order or [2] opens whatever happens
    // to sit second in the provider's own annotation order instead.
    const deliveredCitationOrder = providerCitationSpans
      ? existingSearchResults().map((result) => ({
          type: WEB_SEARCH_CITATION_KIND,
          url: result.url,
          title: result.title || result.url,
        }))
      : [];
    const citationsForTurn =
      deliveredCitationOrder.length > 0 ? deliveredCitationOrder : citationsInModelMarkerOrder;
    if (citationsForTurn.length > 0) {
      metadata.citations = citationsForTurn;
    }
    // The offsets describe the text as it streamed. Markers this client
    // inserted itself move that text, and those markers already follow the
    // citation order, so the offsets are kept only for the model's own text.
    const streamedText = readStreamedText();
    const markersInserted = answerText !== streamedText;
    const offsetsForTurn = markersInserted ? undefined : citationOffsets.snapshot(answerText);
    const savedTextOffsets = (offsets: readonly number[]): number[] =>
      markersInserted
        ? offsets.map((offset) => withProviderCitationMarkers(streamedText, offset).length)
        : [...offsets];
    if (offsetsForTurn) {
      metadata.citationOffsets = offsetsForTurn;
    }
    if (reasoningRequestedForTurn !== undefined) {
      metadata.reasoningRequested = reasoningRequestedForTurn;
    }
    if (webSearchRequestedForTurn) {
      metadata.webSearchRequested = true;
    }
    if (webSearchAskedInTextForTurn) {
      metadata.webSearchAskedInText = true;
    }
    if (sourceListAskedInTextForTurn) {
      metadata.sourceListAskedInText = true;
    }
    if (currentCodeExecutionResult) {
      metadata.codeExecutionResult = currentCodeExecutionResult;
    }
    if (currentGeneratedFiles && currentGeneratedFiles.length > 0) {
      metadata.generatedFiles = currentGeneratedFiles.map((f) => ({ ...f }));
    }
    if (currentResearch) {
      metadata.research = { ...currentResearch };
    }
    if (seedMetadata?.council) {
      metadata.council = seedMetadata.council;
    }
    if (currentAgiWorkPlan) {
      metadata.agiWorkPlan = currentAgiWorkPlan.map((step) => ({ ...step }));
    }
    if (currentAgiWorkPlanReview) {
      metadata.agiWorkPlanReview = { ...currentAgiWorkPlanReview };
    }
    if (interactiveCards.size > 0) {
      metadata.interactiveCards = [...interactiveCards.values()];
      metadata.interactiveCardTextOffsets = { ...interactiveCardTextOffsets };
    }
    if (toolTextOffsets.length > 0) {
      metadata.toolTextOffsets = savedTextOffsets(toolTextOffsets);
    }
    if (providerToolTextOffsets.length > 0) {
      metadata.providerToolTextOffsets = savedTextOffsets(providerToolTextOffsets);
    }
    if (interactiveCardsResumed) {
      metadata.interactiveCardsResumed = true;
    }
    if (finishReason) {
      metadata.finishReason = finishReason;
    }
    if (streamErrorInfo) {
      metadata.streamError = streamErrorInfo;
    }
    if (thinkingSegments.length >= 2) {
      metadata.thinkingSegments = thinkingSegments.map((s) => ({ ...s, isStreaming: false }));
    }
    if (thinkingContent.trim().length > 0) {
      metadata.thinkingContent = thinkingContent;
      metadata.isThinkingStreaming = false;
      if (thinkingStartedAt) metadata.thinkingStartedAt = thinkingStartedAt;
      if (thinkingCompletedAt) {
        metadata.thinkingCompletedAt = thinkingCompletedAt;
      }
      const seededOutsideSegments = seedMetadata?.thinkingSegments?.length
        ? undefined
        : seededThinkingDurationSeconds;
      const segmentSeconds = turnThinkingSeconds(thinkingSegments);
      const duration =
        segmentSeconds === undefined && seededOutsideSegments === undefined
          ? reasoningBlockSeconds({
              startedAt: thinkingStartedAt ?? null,
              completedAt: thinkingCompletedAt ?? null,
            })
          : (seededOutsideSegments ?? 0) + (segmentSeconds ?? 0);
      if (duration !== undefined) metadata.thinkingDurationSeconds = duration;
    }
    return Object.keys(metadata).length > 0 ? metadata : undefined;
  };

  let heldEmptyTurnSave: (() => void) | undefined;

  const persistAssistant = (streamedContent: string) => {
    if (!tokenOwnerCurrent(getAuthToken)) return;
    const deliveredContent = withProviderCitationMarkers(streamedContent);
    const generatedVideoUrl =
      freeQuotaSelection(model)?.category === 'video'
        ? (/^\[View generated video\]\(<(\/api\/files\/[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})>\)$/iu.exec(
            deliveredContent,
          )?.[1] ?? null)
        : null;
    const fullContent = generatedVideoUrl ? 'Video generated.' : deliveredContent;
    const metadata = buildAssistantMetadata(generatedVideoUrl, fullContent);
    if (fullContent !== streamedContent) {
      updateMessage(assistantMessageId, { content: fullContent }, conversationId);
    }
    if (metadata) {
      updateMessage(assistantMessageId, { metadata }, conversationId);
    }
    if (isTemporaryConversation) return;
    const hasMeaningfulMetadata = Boolean(
      metadata &&
      ((metadata.tools?.length ?? 0) > 0 ||
        metadata.agentActivity ||
        metadata.videoUrl ||
        (metadata.generatedFiles?.length ?? 0) > 0 ||
        metadata.searchResults ||
        (metadata.projectSources?.length ?? 0) > 0 ||
        metadata.codeExecutionResult ||
        metadata.research ||
        metadata.council ||
        (metadata.interactiveCards?.length ?? 0) > 0 ||
        metadata.cloudAgentRun ||
        metadata.cloudApproval ||
        metadata.thinkingContent ||
        (metadata.thinkingSegments?.length ?? 0) > 0 ||
        metadata.streamError ||
        metadata.routeLane ||
        metadata.finishReason === STOPPED_FINISH_REASON),
    );
    if (!fullContent && !hasMeaningfulMetadata) return;
    const save = () => {
      // The server saves the answer it streamed, whatever becomes of this copy.
      noteMessageHeld(assistantMessageId);
      void trackSettlement(
        getAuthToken,
        saveMessageToDb(
          conversationId,
          {
            id: assistantMessageId,
            role: 'assistant',
            content: fullContent || EMPTY_KEPT_ASSISTANT_CONTENT,
            model,
            metadata: researchFromJournal ? { ...metadata, research: undefined } : metadata,
            parentId:
              ctx.assistantParentId ?? answeredQuestionId(conversationId, assistantMessageId),
          },
          getAuthToken,
        )
          .then((saved) => {
            if (!tokenOwnerCurrent(getAuthToken)) return;
            if (saved?.id && saved.id !== assistantMessageId) {
              updateMessage(assistantMessageId, { id: saved.id }, conversationId);
            }
          })
          .catch((err) => {
            if (!tokenOwnerCurrent(getAuthToken)) return;
            notifyPersistenceFailure('assistant', err);
            if (
              err instanceof ManagedCloudChatHttpError &&
              err.reason === ASSISTANT_CONTENT_CHANGED_REASON
            ) {
              const current = findConversationMessage(conversationId, assistantMessageId);
              updateMessage(
                assistantMessageId,
                {
                  metadata: { ...current?.metadata, contentSaveConflict: true },
                },
                conversationId,
              );
              return;
            }
            // The retries inside saveMessageToDb are spent. Everything the reader
            // can see that is not the answer text, the tool timeline, the reasoning
            // blocks, the generated-file list, exists only in this tab now, and a
            // reload will show an answer that looks as though it never had any of
            // it. Say so, rather than let them find out.
            if (!hasMeaningfulMetadata) return;
            const current = findConversationMessage(conversationId, assistantMessageId);
            updateMessage(
              assistantMessageId,
              { metadata: { ...current?.metadata, metadataNotSaved: true } },
              conversationId,
            );
          }),
      );
    };
    if (ctx.retriesEmptyTurn && !suspended && !hasVisibleText(fullContent)) {
      heldEmptyTurnSave = save;
      return;
    }
    save();
  };

  /**
   * The connection is over. The turn is too, unless a device has a step of it:
   * then it goes on in another connection, and the chat stays at work until that.
   */
  const settledOutcome = (): StreamOutcome => {
    if (!waitsForDevice()) {
      stopStreaming(conversationId);
      setLoading(false, conversationId);
    }
    return {
      suspended,
      pendingCalls,
      pendingDeviceSteps,
      pendingInputs,
      runHandle,
      getAuthToken,
      ...(heldEmptyTurnSave ? { saveEmptyTurn: heldEmptyTurnSave } : {}),
    };
  };

  if (!response.body) {
    throw new Error('No response body');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const frames = new ServerSentEventDecoder();
  let fullAssistantContent = ctx.seedContent ?? '';
  readStreamedText = () => fullAssistantContent;
  const contentSplitter = new ThinkingTagSplitter();
  let unacknowledgedPublicText = '';
  let streamSequence: StreamSequenceState = INITIAL_STREAM_SEQUENCE_STATE;
  let deliveredCharacters = 0;
  let sequenceGapSeen = false;

  openFirstTokenWait();

  const seamSeed = ctx.seedContent ?? '';
  let seamPending = seamSeed.length > 0;
  let seamBuffer = '';

  const emitPublicText = (text: string, isFinal: boolean): void => {
    if (seamPending) {
      seamBuffer += text;
      if (!isFinal && seamBuffer.length < SEAM_INSPECTION_WINDOW) return;
      const repaired = repairContinuationSeam(seamSeed, seamBuffer);
      seamPending = false;
      seamBuffer = '';
      if (!repaired) return;
      fullAssistantContent += repaired;
      deliveredCharacters += repaired.length;
      unacknowledgedPublicText += repaired;
      coalescedAppends.append('content', assistantMessageId, repaired);
      latencyTrace?.observeAssistantText(fullAssistantContent);
      return;
    }

    if (!text) return;
    fullAssistantContent += text;
    deliveredCharacters += text.length;
    unacknowledgedPublicText += text;
    coalescedAppends.append('content', assistantMessageId, text);
    latencyTrace?.observeAssistantText(fullAssistantContent);
  };

  // A direct stream carries the same reasoning twice, inline in tags and as
  // reasoning events, while the durable route carries only the events: the
  // first channel to deliver reasoning is the one shown for the whole turn.
  let thinkingChannel: 'tagged' | 'event' | null = null;
  const thinkingFrom = (channel: 'tagged' | 'event'): boolean => {
    thinkingChannel ??= channel;
    return thinkingChannel === channel;
  };
  let eventThinkingOpen = false;
  const closeEventThinking = (): boolean => {
    if (!eventThinkingOpen) return false;
    eventThinkingOpen = false;
    return true;
  };
  const consumeReasoningEvent = (event: AgentEvent): void => {
    const kind = messageKindForAgentEvent(event.type);
    if (kind === 'reasoning' && event.type === 'reasoning-delta') {
      if (!event.delta || !thinkingFrom('event')) return;
      if (!eventThinkingOpen) {
        openThinkingSegment();
        eventThinkingOpen = true;
      }
      appendThinkingText(event.delta);
      return;
    }
    if (kind !== null && kind !== 'status' && closeEventThinking()) closeThinkingSegment();
  };

  const consumeThinkingParts = (parts: readonly ThinkingTagPart[], isFinal = false): void => {
    for (const part of parts) {
      switch (part.type) {
        case 'text':
          emitPublicText(part.text, isFinal);
          break;
        case 'thinking':
          if (thinkingFrom('tagged')) appendThinkingText(part.text);
          break;
        case 'thinking-start':
          if (thinkingFrom('tagged')) openThinkingSegment();
          break;
        case 'thinking-end':
          if (thinkingFrom('tagged')) closeThinkingSegment();
          break;
      }
    }
  };
  const flushContentBuffer = (isFinal = false) => {
    consumeThinkingParts(contentSplitter.flush(isFinal), isFinal);
    if (isFinal && seamPending && seamBuffer) emitPublicText('', true);
    if (isFinal) coalescedAppends.flush();
  };

  if (toolTimeline.length > 0) publishToolTimeline();

  /**
   * Fills in what a dropped or gapped connection never delivered, from the turn
   * the server persisted. The cursor is what this client already rendered, so
   * the replay can only ever append.
   */
  const replayFromCursor = async (): Promise<boolean> => {
    for (let attempt = 0; attempt < STREAM_RESUME_ATTEMPTS; attempt += 1) {
      ctx.signal?.throwIfAborted();
      if (attempt > 0) {
        await new Promise((resolve) => setTimeout(resolve, STREAM_RESUME_RETRY_MS));
      }
      let response: Response;
      try {
        response = await ownerFetch(getAuthToken)(turnResumeEndpoint(assistantMessageId), {
          method: 'POST',
          signal: ctx.signal,
          credentials: 'same-origin',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${await getAuthToken()}`,
          },
          body: JSON.stringify({
            conversation_id: conversationId,
            cursor: {
              sequence: streamSequence.lastSequence ?? 0,
              characters: deliveredCharacters,
            },
          }),
        });
      } catch {
        assertTokenOwner(getAuthToken);
        ctx.signal?.throwIfAborted();
        continue;
      }
      // The turn is written once the server's own leg settles, which can be
      // after the client noticed the drop.
      if (response.status === 404) continue;
      if (!response.ok || !response.body) return false;

      const replay = await readTurnResumeReplay(response.body);
      assertTokenOwner(getAuthToken);
      ctx.signal?.throwIfAborted();
      if (replay.text) {
        contentSplitter.discardPendingPublic();
        emitPublicText(replay.text, true);
        coalescedAppends.flush();
      }
      // A Stop pressed here aborts before this replay runs, so a stored Stop came
      // from another tab and stays a Stop. Any other turn the server saved as cut
      // short failed: for the reason it stored, or the dropped connection.
      const stoppedElsewhere = replay.finishReason === STOPPED_FINISH_REASON && !replay.streamError;
      const cutShort = Boolean(response.headers.get('X-AGI-Stream-Truncation'));
      if (!streamErrorInfo && !stoppedElsewhere) {
        streamErrorInfo =
          replay.streamError ??
          (cutShort ? interruptedTurnFailure(fullAssistantContent) : undefined);
      }
      if (!finishReason) finishReason = replay.finishReason ?? (cutShort ? 'error' : 'stop');
      return true;
    }
    return false;
  };

  const resumeFromCursor = async (): Promise<boolean> => {
    if (isTurnContinuation || isTemporaryConversation || runHandle) return false;
    beginStreamPhase(assistantMessageId, 'reconnecting');
    try {
      return await replayFromCursor();
    } finally {
      if (tokenOwnerCurrent(getAuthToken)) endStreamPhase(assistantMessageId, 'reconnecting');
    }
  };

  const settleStream = (): StreamOutcome => {
    assertTokenOwner(getAuthToken);
    flushContentBuffer(true);
    if (contentSplitter.closeThinking() || closeEventThinking()) {
      closeThinkingSegment();
    }
    finishRunningTools();
    if (finishReason) {
      patchMessageMeta({ finishReason });
    }
    if (streamErrorInfo) {
      patchMessageMeta({ streamError: streamErrorInfo });
    }
    settleAgentActivity();
    forgetAgentEvents(assistantMessageId);
    publishCloudRunReference({
      state: finalCloudRunState(streamErrorInfo ? 'failed' : 'ready_for_review'),
    });
    persistAssistant(fullAssistantContent);
    return settledOutcome();
  };

  // A block before any content ends as the server's declined sentence, a finished
  // answer: the wire finish says `stop`, or, on a replay that carries canonical
  // events only, the text is that sentence and nothing else. Its canonical
  // `refusal` stop must not draw the "stopped" line under it.
  const declinedBeforeContent = (): boolean =>
    finishReason === 'stop' || fullAssistantContent.trim() === SAFETY_DECLINED_ANSWER;

  const recordAgentEventOutcome = (event: AgentEvent) => {
    const kind = messageKindForAgentEvent(event.type);
    if (kind === 'error' && event.type === 'error' && !streamErrorInfo) {
      streamErrorInfo = readStreamErrorFrame(event);
    }
    if (event.type === 'stop') {
      finishReason =
        event.reason === 'max-tokens'
          ? 'length'
          : event.reason === 'cancelled'
            ? 'stopped'
            : event.reason === 'error'
              ? 'error'
              : event.reason === 'refusal'
                ? declinedBeforeContent()
                  ? 'stop'
                  : 'refusal'
                : 'stop';
    }
    return kind;
  };

  const replayDurableRun = async (): Promise<StreamOutcome> => {
    if (!runHandle) throw new Error('Managed Cloud run handle is unavailable');
    beginStreamPhase(assistantMessageId, 'reconnecting');

    flushContentBuffer(true);
    if (contentSplitter.closeThinking() || closeEventThinking()) {
      closeThinkingSegment();
    }

    const afterSequence = Math.max(
      currentCloudAgentRun?.lastSequence ?? -1,
      currentAgentActivity?.lastSequence ?? -1,
    );
    const terminalFollowAbort = new AbortController();
    let sawTerminalAgentEvent = false;

    let runState: AgentTaskState;
    let replayedEventsThisTurn = 0;
    let lastKnownSequence = afterSequence;
    let cancellationRequestedAt: string | null | undefined;
    let followSignal: AbortSignal | undefined = ctx.signal;

    const renewedFollowOwner = (error: unknown): AuthTokenProvider | null => {
      const isAbortError =
        typeof error === 'object' &&
        error !== null &&
        (error as { name?: unknown }).name === 'AbortError';
      if (!isAbortError || sawTerminalAgentEvent) return null;
      if (getAuthToken.authority?.isCurrent() !== false) return null;
      return ctx.renewFollowAuthority?.(getAuthToken) ?? null;
    };
    const followWithOwnerRenewal = async <T>(
      follow: (client: ReturnType<typeof createManagedCloudAgentRunClient>) => Promise<T>,
    ): Promise<T> => {
      for (;;) {
        try {
          return await follow(
            createManagedCloudAgentRunClient({
              getAuthToken,
              fetchImpl: ownerFetch(getAuthToken),
            }),
          );
        } catch (error) {
          const renewed = renewedFollowOwner(error);
          if (!renewed) throw error;
          getAuthToken = renewed;
          followSignal = renewed.settlement?.renewSignal();
        }
      }
    };

    try {
      const followed = await followWithOwnerRenewal((client) =>
        client.followRun(runHandle.runId, {
          afterSequence: lastKnownSequence,
          pollIntervalMs: DURABLE_RUN_POLL_INTERVAL_MS,
          signal: AbortSignal.any([
            terminalFollowAbort.signal,
            ...(getAuthToken.authority ? [getAuthToken.authority.signal] : []),
            ...(followSignal ? [followSignal] : []),
          ]),
          onEvent: async (envelope) => {
            assertTokenOwner(getAuthToken);
            followSignal?.throwIfAborted();
            endStreamPhase(assistantMessageId, 'reconnecting');
            const kind = recordAgentEventOutcome(envelope.event);
            consumeReasoningEvent(envelope.event);
            if (kind === 'text' && envelope.event.type === 'text-delta' && envelope.event.delta) {
              const reconciled = reconcileManagedCloudPublicText(
                unacknowledgedPublicText,
                envelope.event.delta,
              );
              unacknowledgedPublicText = reconciled.pending;
              if (reconciled.unmatchedIncoming) {
                fullAssistantContent += reconciled.unmatchedIncoming;
                coalescedAppends.append(
                  'content',
                  assistantMessageId,
                  reconciled.unmatchedIncoming,
                );
              }
            }
            if (kind === 'approval' && envelope.event.type === 'input-requested') {
              const { toolCallId, connectorId, toolName, inputRequests } = envelope.event;
              if (
                inputRequests &&
                typeof inputRequests === 'object' &&
                !Array.isArray(inputRequests)
              ) {
                recordInputRequest({
                  toolCallId,
                  name: `mcp__${connectorId}__${toolName}`,
                  connectorId,
                  inputRequests: inputRequests as Record<string, unknown>,
                });
              }
            }
            sawRealAgentEvent = true;
            recordDeviceStepEvent(envelope.event);
            applyTurnEvidence(envelope);
            patchMessageMeta({ agentActivity: currentAgentActivity });
            const followedResearch = researchFromRunEvent(currentResearch, envelope);
            if (followedResearch && followedResearch !== currentResearch) {
              researchFromJournal ||= currentResearch === undefined;
              currentResearch = followedResearch;
              setResearchState(assistantMessageId, followedResearch, conversationId);
            }
            if (envelope.event.type === 'artifact-produced') {
              currentGeneratedFiles = mergeProducedFile(
                currentGeneratedFiles,
                generatedFileFromArtifactEvent(envelope.event),
              );
              patchMessageMeta({ generatedFiles: currentGeneratedFiles.map((f) => ({ ...f })) });
            }
            reconcileNativeWebSearchEntry();
            publishCloudRunReference({ lastSequence: envelope.sequence });
            lastKnownSequence = Math.max(lastKnownSequence, envelope.sequence);
            if (isTerminalAgentEventEnvelope(envelope)) {
              sawTerminalAgentEvent = true;
              terminalFollowAbort.abort();
            }
            replayedEventsThisTurn += 1;
            if (
              replayedEventsThisTurn >= REPLAY_EVENTS_PER_RENDER_TURN ||
              envelope.event.type === 'tool-execution-start'
            ) {
              replayedEventsThisTurn = 0;
              await yieldToRenderer();
            }
          },
          onSnapshot: (snapshot) => {
            assertTokenOwner(getAuthToken);
            followSignal?.throwIfAborted();
            endStreamPhase(assistantMessageId, 'reconnecting');
            publishCloudRunReference({
              lastSequence: snapshot.nextAfterSequence,
              state: snapshot.run.state,
              cancellationRequestedAt: snapshot.run.cancellationRequestedAt,
            });
          },
        }),
      );
      assertTokenOwner(getAuthToken);
      followSignal?.throwIfAborted();
      lastKnownSequence = followed.lastSequence;
      runState = followed.run.state;
      cancellationRequestedAt = followed.run.cancellationRequestedAt;
    } catch (error) {
      assertTokenOwner(getAuthToken);
      followSignal?.throwIfAborted();
      const isAbortError =
        typeof error === 'object' &&
        error !== null &&
        (error as { name?: unknown }).name === 'AbortError';
      if (!sawTerminalAgentEvent || !isAbortError) throw error;
      lastKnownSequence = currentAgentActivity?.lastSequence ?? afterSequence;
      runState = 'failed';
    }

    if (runState === 'awaiting_input' && !suspended && awaitsDevice(currentAgentActivity)) {
      // The request came before what this page follows from, as after a reload.
      const steps = await followWithOwnerRenewal((client) =>
        readPendingDeviceSteps(client, runHandle.runId, lastKnownSequence),
      );
      for (const step of steps) recordDeviceStep(step);
    }
    if (runState !== 'awaiting_input') {
      const endedResearch = researchAfterRunEnded(currentResearch);
      if (endedResearch && endedResearch !== currentResearch) {
        currentResearch = endedResearch;
        setResearchState(assistantMessageId, endedResearch, conversationId);
      }
    }
    coalescedAppends.flush();
    publishCloudRunReference({
      lastSequence: lastKnownSequence,
      state: runState,
      ...(cancellationRequestedAt !== undefined ? { cancellationRequestedAt } : {}),
    });
    if (runState === 'failed') {
      finishRunningTools('failed', 'The managed agent run failed.');
    } else if (runState !== 'awaiting_input' && runState !== 'paused') {
      finishRunningTools();
    }
    setSearching(assistantMessageId, false, conversationId);
    setExecutingCode(assistantMessageId, false, conversationId);
    if (finishReason) patchMessageMeta({ finishReason });
    if (runState !== 'awaiting_input' && runState !== 'paused') {
      settleAgentActivity();
      forgetAgentEvents(assistantMessageId);
    }
    persistAssistant(fullAssistantContent);
    return settledOutcome();
  };

  const drainEventPayloads = (text: string, done: boolean): string[] => {
    const events = frames.push(text);
    if (done) events.push(...frames.finish({ acceptUnterminatedFrame: true }).events);
    return events.flatMap((event) => splitJoinedServerSentEventData(event.data));
  };

  try {
    while (true) {
      const { done, value } = await reader.read();
      assertTokenOwner(getAuthToken);
      ctx.signal?.throwIfAborted();
      if (!done && value && value.byteLength > 0) latencyTrace?.markFirstChunk();

      const text = done ? decoder.decode() : decoder.decode(value, { stream: true });

      for (const data of drainEventPayloads(text, done)) {
        if (data === SSE_DONE_DATA) {
          // A terminator only says the producer is finished. If this client
          // missed an earlier frame, settlement must wait for cursor replay.
          if (sequenceGapSeen) continue;
          latencyTrace?.markDone();
          flushContentBuffer(true);
          if (contentSplitter.closeThinking() || closeEventThinking()) {
            closeThinkingSegment();
          }
          finishRunningTools();
          setSearching(assistantMessageId, false, conversationId);
          setExecutingCode(assistantMessageId, false, conversationId);
          if (finishReason) {
            patchMessageMeta({ finishReason });
          }
          if (streamErrorInfo) {
            patchMessageMeta({ streamError: streamErrorInfo });
          }
          settleAgentActivity();
          forgetAgentEvents(assistantMessageId);
          publishCloudRunReference({
            state: waitsForDevice()
              ? 'awaiting_input'
              : finalCloudRunState(streamErrorInfo ? 'failed' : 'ready_for_review'),
          });
          persistAssistant(fullAssistantContent);
          return settledOutcome();
        }

        try {
          const parsed = JSON.parse(data);

          // A frame with no envelope is an older producer, not a broken one, so
          // `unsequenced` reads the stream exactly as this client always has.
          if (sequenceGapSeen) continue;
          const nextStreamSequence = inspectStreamSequence(
            streamSequence,
            isStreamEnvelope(parsed.envelope) ? parsed.envelope : null,
          );
          if (nextStreamSequence.verdict === 'duplicate') continue;
          if (nextStreamSequence.verdict === 'gap') {
            sequenceGapSeen = true;
            continue;
          }
          // Once a gap appears, later frames are no longer a contiguous prefix
          // of the persisted answer. Rendering them would make a character
          // cursor skip the missing middle and duplicate the tail on resume.
          streamSequence = nextStreamSequence;

          const agentEnvelope = parseAgentEventDelta(parsed.choices?.[0]?.delta?.x_agent_event);
          if (agentEnvelope) {
            closeFirstTokenWait();
            sawRealAgentEvent = true;
          }
          // Reconnect-safe: the ledger outlives this connection, so a replayed
          // event is refused although its sequence looks new to this stream.
          const duplicateAgentEnvelope = Boolean(
            agentEnvelope && !admitAgentEvent(assistantMessageId, agentEnvelope),
          );
          if (agentEnvelope && !duplicateAgentEnvelope) {
            const kind = recordAgentEventOutcome(agentEnvelope.event);
            consumeReasoningEvent(agentEnvelope.event);
            recordDeviceStepEvent(agentEnvelope.event);
            if (kind === 'text' && agentEnvelope.event.type === 'text-delta') {
              unacknowledgedPublicText = reconcileManagedCloudPublicText(
                unacknowledgedPublicText,
                agentEnvelope.event.delta,
              ).pending;
            }
            const previousAgentActivity = currentAgentActivity;
            const nextAgentActivity = applyTurnEvidence(agentEnvelope);
            if (
              nextAgentActivity.entries !== previousAgentActivity?.entries ||
              nextAgentActivity.status !== previousAgentActivity?.status
            ) {
              patchMessageMeta({ agentActivity: currentAgentActivity });
            }
            reconcileNativeWebSearchEntry();
            publishCloudRunReference({ lastSequence: agentEnvelope.sequence });
          }

          let chunk: string | null = null;
          const deltaContent = parsed.choices?.[0]?.delta?.content;
          if (!duplicateAgentEnvelope && typeof deltaContent === 'string') {
            chunk = deltaContent;
          } else if (!duplicateAgentEnvelope && deltaContent != null) {
            logger.warn('[useChatStream] Ignoring non-string delta.content', {
              type: typeof deltaContent,
              isArray: Array.isArray(deltaContent),
            });
          } else if (parsed.type === 'content_block_delta' && parsed.delta?.text) {
            chunk = parsed.delta.text;
          }

          if (chunk !== null) {
            consumeThinkingParts(contentSplitter.push(chunk));
            syncWritingResponseOnce(chunk);
          }

          const researchStatus = parsed.choices?.[0]?.delta?.x_research_status;
          if (researchStatus && typeof researchStatus === 'object') {
            const phase = researchStatus.phase;
            if (
              phase === 'planning' ||
              phase === 'awaiting_approval' ||
              phase === 'searching' ||
              phase === 'synthesizing' ||
              phase === 'paused' ||
              phase === 'complete' ||
              phase === 'error'
            ) {
              if (phase === 'awaiting_approval') {
                noteResearchPlanAsked(assistantMessageId, conversationId);
              }
              currentResearch = {
                ...currentResearch,
                phase,
                label: typeof researchStatus.label === 'string' ? researchStatus.label : undefined,
                iteration:
                  typeof researchStatus.iteration === 'number'
                    ? researchStatus.iteration
                    : currentResearch?.iteration,
                maxIterations:
                  typeof researchStatus.max_iterations === 'number'
                    ? researchStatus.max_iterations
                    : currentResearch?.maxIterations,
                searches:
                  typeof researchStatus.searches === 'number'
                    ? researchStatus.searches
                    : currentResearch?.searches,
                maxSearches:
                  typeof researchStatus.max_searches === 'number'
                    ? researchStatus.max_searches
                    : currentResearch?.maxSearches,
                sources:
                  typeof researchStatus.sources === 'number'
                    ? researchStatus.sources
                    : currentResearch?.sources,
                elapsedMs:
                  typeof researchStatus.elapsed_ms === 'number'
                    ? researchStatus.elapsed_ms
                    : currentResearch?.elapsedMs,
                round:
                  typeof researchStatus.round === 'number'
                    ? researchStatus.round
                    : currentResearch?.round,
                maxRounds:
                  typeof researchStatus.max_rounds === 'number'
                    ? researchStatus.max_rounds
                    : currentResearch?.maxRounds,
                requestId:
                  typeof researchStatus.request_id === 'string'
                    ? researchStatus.request_id
                    : currentResearch?.requestId,
                startedAt: currentResearch?.startedAt ?? new Date().toISOString(),
                error:
                  phase === 'error'
                    ? typeof researchStatus.label === 'string'
                      ? researchStatus.label
                      : 'Research run failed'
                    : undefined,
                steps: currentResearch?.steps,
                gaps: currentResearch?.gaps,
                sourcesForRetry: currentResearch?.sourcesForRetry,
                runConfig: currentResearch?.runConfig,
              };
              setResearchState(assistantMessageId, { ...currentResearch }, conversationId);
            }
          }

          const researchPlan = parsed.choices?.[0]?.delta?.x_research_plan;
          if (researchPlan) {
            rememberResearchRunId(assistantMessageId, researchPlan);
            const planSteps = parseResearchPlanEvent(researchPlan);
            const runConfig = parseResearchRunConfig(researchPlan);
            const planQuestions = parseResearchPlanQuestions(researchPlan);
            const planClarify = parseResearchPlanClarify(researchPlan);
            const planTitle = parseResearchPlanTitle(researchPlan);
            if (planSteps) {
              if (!currentResearch) {
                applyLocalAgentEvent({
                  type: 'progress-update',
                  progressId: 'planning',
                  summary: deriveAgentActivityLabel({ kind: 'planning' }),
                  status: 'running',
                });
              }
              currentResearch = {
                ...(currentResearch ?? {
                  phase: 'planning',
                  startedAt: new Date().toISOString(),
                }),
                steps: planSteps,
                ...(runConfig ? { runConfig } : {}),
                ...(planQuestions.length > 0 ? { questions: planQuestions } : {}),
                ...(planClarify.length > 0 ? { clarify: planClarify } : {}),
                ...(planTitle ? { planTitle } : {}),
                ...(typeof (researchPlan as { run_id?: unknown }).run_id === 'string'
                  ? { runId: (researchPlan as { run_id: string }).run_id }
                  : {}),
              };
              setResearchState(assistantMessageId, { ...currentResearch }, conversationId);
            }
          }

          const researchGaps = parseResearchGapsEvent(parsed.choices?.[0]?.delta?.x_research_gaps);
          if (researchGaps && currentResearch) {
            currentResearch = { ...currentResearch, gaps: researchGaps };
            setResearchState(assistantMessageId, { ...currentResearch }, conversationId);
          }

          const workSignalDelta = parsed.choices?.[0]?.delta;
          if (
            workSignalDelta?.[WORK_MODE_DELTA_KEY] ||
            workSignalDelta?.[WORK_WITHHELD_DELTA_KEY]
          ) {
            applyWorkModeSignal(
              workSignalDelta[WORK_MODE_DELTA_KEY],
              workSignalDelta[WORK_WITHHELD_DELTA_KEY],
            );
          }

          const agiWorkPlan = parsed.choices?.[0]?.delta?.x_agiwork_plan;
          if (agiWorkPlan) {
            const planSteps = parseAgiWorkPlanEvent(agiWorkPlan);
            if (planSteps) {
              currentAgiWorkPlan = planSteps;
              setAgiWorkPlan(assistantMessageId, planSteps, conversationId);
            }
            const review = parseAgiWorkPlanReview(agiWorkPlan);
            if (review) {
              currentAgiWorkPlanReview = review;
              patchMessageMeta({ agiWorkPlanReview: review });
            }
          }

          const toolStatus = parsed.choices?.[0]?.delta?.x_tool_status;
          if (toolStatus?.type === 'server_tool_use') {
            noteProviderToolOffset();
            startTool(
              toolStatus.name,
              undefined,
              toolStatus.status_phrase,
              undefined,
              undefined,
              readCallId(toolStatus.tool_use_id),
            );
            const name = typeof toolStatus.name === 'string' ? toolStatus.name : 'server_tool';
            const category = nativeToolCategory(name);
            const phrase =
              typeof toolStatus.status_phrase === 'string'
                ? toolStatus.status_phrase
                : deriveAgentActivityLabel({
                    kind: 'tool',
                    name,
                    category,
                    argument: extractToolActivityArgument(toolStatus.args),
                  });
            if (name === 'web_search' || name === 'gemini_grounding') {
              upsertNativeWebSearchEntry({ summary: phrase, status: 'running' });
            } else {
              applyLocalAgentEvent({
                type: 'tool-execution-start',
                toolCallId: nativeToolCallId(name),
                name,
                category,
                summary: phrase,
                input: null,
              });
            }
          }
          if (toolStatus?.type === 'mcp_tool_use') {
            if (toolStatus.status === 'running') {
              const phrase =
                typeof toolStatus.status_phrase === 'string' ? toolStatus.status_phrase : undefined;
              const parameters =
                toolStatus.args != null &&
                typeof toolStatus.args === 'object' &&
                !Array.isArray(toolStatus.args)
                  ? (toolStatus.args as Record<string, unknown>)
                  : undefined;
              startTool(
                toolStatus.name,
                undefined,
                phrase,
                parameters,
                typeof toolStatus.parallel_group === 'string'
                  ? toolStatus.parallel_group
                  : undefined,
                readCallId(toolStatus.tool_call_id),
              );
            } else if (toolStatus.status === 'completed' || toolStatus.status === 'failed') {
              finishTool(
                toolStatus.name,
                toolStatus.status,
                undefined,
                readCallId(toolStatus.tool_call_id),
              );
            }
          }
          if (toolStatus?.status === 'searching' || toolStatus?.status === 'fetching') {
            setSearching(assistantMessageId, true, conversationId);
          } else if (toolStatus?.status === 'executing') {
            setExecutingCode(assistantMessageId, true, conversationId);
          }

          const streamErrorDelta = parsed.choices?.[0]?.delta?.x_stream_error;
          if (!streamErrorInfo) {
            streamErrorInfo = readStreamErrorFrame(streamErrorDelta);
          }

          // A later step answered by another model relabels the reply, since
          // the header named only the first step's model.
          const servedModelFrame = readServedModelFrame(
            parsed.choices?.[0]?.delta?.[SERVED_MODEL_DELTA_KEY],
          );
          const servedModelId = servedModelFrame
            ? getModelMetadataById(servedModelFrame.model)?.id
            : undefined;
          if (servedModelId && tokenOwnerCurrent(getAuthToken)) {
            updateMessage(assistantMessageId, { model: servedModelId }, conversationId);
          }

          // A plan limit stopped the turn between steps: the answer so far
          // stays, and the limit rides beside it as the same card a refused
          // send gets, with its reset and its way out.
          const usageLimitStop = readUsageLimitStop(
            parsed.choices?.[0]?.delta?.[USAGE_LIMIT_STOP_DELTA_KEY],
          );
          if (usageLimitStop) {
            const billing = useBillingStore.getState().subscription;
            const limitSlot = resolveQuotaPaywallSlot({
              code: usageLimitStop.code,
              message: usageLimitStop.message,
              planTier: billing?.tier,
              subscriptionSource: billing?.subscription_source,
              ...(usageLimitStop.resets_at ? { resetAt: usageLimitStop.resets_at } : {}),
              ...(usageLimitStop.alternative_model
                ? { alternativeModel: usageLimitStop.alternative_model }
                : {}),
            });
            if (limitSlot) {
              patchMessageMeta({ paywall: { ...limitSlot, keepsPartialAnswer: true } });
              if (isAccountWideUsageBlock(limitSlot)) {
                useChatStore.getState().setAccountUsageBlock(limitSlot);
              }
            }
          }

          // The function budget ended this connection, not the run; follow it in the journal.
          if (parsed.choices?.[0]?.delta?.x_run_detached && runHandle) {
            return await replayDurableRun();
          }

          const approvalReq = parsed.choices?.[0]?.delta?.x_tool_approval_request;
          if (approvalReq && typeof approvalReq === 'object') {
            const tcId = (approvalReq as Record<string, unknown>)['tool_call_id'];
            const name = (approvalReq as Record<string, unknown>)['name'];
            const rawArgs = (approvalReq as Record<string, unknown>)['args'];
            if (
              typeof tcId === 'string' &&
              tcId &&
              typeof name === 'string' &&
              name &&
              !pendingCalls.some((call) => call.toolCallId === tcId)
            ) {
              const args =
                rawArgs && typeof rawArgs === 'object' && !Array.isArray(rawArgs)
                  ? (rawArgs as Record<string, unknown>)
                  : {};
              suspended = true;
              const approvalRequest = readToolApprovalRequestContext(approvalReq);
              pendingCalls.push({
                toolCallId: tcId,
                name,
                args,
                ...(approvalRequest.actionHash ? { actionHash: approvalRequest.actionHash } : {}),
              });
              const id = createToolId(name);
              toolTimeline.push({
                id,
                name,
                status: 'awaiting_approval',
                requiresApproval: true,
                approvalReview: readToolApprovalReview(approvalReq),
                approvalRequest,
                toolCallId: tcId,
                parameters: Object.keys(args).length > 0 ? args : undefined,
              });
              publishToolTimeline();
            }
          }

          const inputReq = parsed.choices?.[0]?.delta?.x_tool_input_request;
          if (inputReq && typeof inputReq === 'object') {
            const request = readToolInputRequest(inputReq as Record<string, unknown>);
            if (request) recordInputRequest(request);
          }

          const deviceStepReq = parsed.choices?.[0]?.delta?.x_device_step_request;
          if (deviceStepReq && typeof deviceStepReq === 'object') {
            const step = readDeviceStepRequest(deviceStepReq as Record<string, unknown>);
            if (step) recordDeviceStep(step);
          }

          const cardDelta = parsed.choices?.[0]?.delta?.[INTERACTIVE_CARD_DELTA_KEY];
          if (cardDelta) {
            const card = parseInteractiveCardDelta(cardDelta);
            const current = [...interactiveCards.values()];
            const admitted = card
              ? admitInteractiveCard(current, card, INTERACTIVE_CARDS_MAX_PER_MESSAGE)
              : current;
            if (card && admitted !== current) {
              interactiveCards.clear();
              for (const kept of admitted) interactiveCards.set(kept.cardId, kept);
              for (const dropped of current) {
                if (!interactiveCards.has(dropped.cardId)) {
                  delete interactiveCardTextOffsets[dropped.cardId];
                }
              }
              if (interactiveCardTextOffsets[card.cardId] === undefined) {
                interactiveCardTextOffsets[card.cardId] = hasVisibleText(fullAssistantContent)
                  ? fullAssistantContent.length
                  : 0;
              }
              patchMessageMeta({
                interactiveCards: [...interactiveCards.values()],
                interactiveCardTextOffsets: { ...interactiveCardTextOffsets },
              });
            }
          }

          const codeResultBlock = parsed.choices?.[0]?.delta?.x_code_result;
          if (codeResultBlock) {
            const result = codeResultBlock.content as Record<string, unknown> | undefined;
            const codeCallId = readCallId(
              (codeResultBlock as { tool_use_id?: unknown }).tool_use_id,
            );
            if (result?.['type'] === 'code_execution_tool_result_error') {
              const errorCode = (result['error_code'] as string | undefined) || 'unknown_error';
              finishTool(
                'code_execution',
                'failed',
                `Code execution failed: ${errorCode}`,
                codeCallId,
              );
            } else {
              const stdout =
                typeof result?.['stdout'] === 'string' ? (result['stdout'] as string) : '';
              const stderr =
                typeof result?.['stderr'] === 'string' ? (result['stderr'] as string) : '';
              const returnCode =
                typeof result?.['return_code'] === 'number' ? (result['return_code'] as number) : 0;
              currentCodeExecutionResult = { stdout, stderr, returnCode };
              setCodeExecutionResult(
                assistantMessageId,
                currentCodeExecutionResult,
                conversationId,
              );
              finishTool('code_execution', 'completed', undefined, codeCallId);
            }
          }

          const citationBlock = parsed.choices?.[0]?.delta?.[WEB_SEARCH_CITATION_DELTA_KEY] as
            Partial<WebSearchCitationDeltaWire> | undefined;
          if (typeof citationBlock?.url === 'string' && typeof citationBlock.title === 'string') {
            appendMarkerOrderedCitation(citationBlock.url, citationBlock.title);
            if (!seamPending) {
              citationOffsets.record(fullAssistantContent.length, citationBlock.url);
              patchMessageMeta({
                citationOffsets: citationOffsets.snapshot(fullAssistantContent),
              });
            }
            const citedKey = normalizeCitationUrl(citationBlock.url) ?? citationBlock.url;
            const marker =
              citationsInModelMarkerOrder.findIndex(
                (citation) =>
                  citation.url !== undefined &&
                  (normalizeCitationUrl(citation.url) ?? citation.url) === citedKey,
              ) + 1;
            if (marker > 0 && !seamPending) {
              citationAnchors.push({ offset: fullAssistantContent.length, marker });
            }
          }

          const searchResultsBlock = parsed.choices?.[0]?.delta?.x_search_results;
          if (searchResultsBlock?.content && Array.isArray(searchResultsBlock.content)) {
            const receivedAt = new Date().toISOString();
            const results = (searchResultsBlock.content as Record<string, unknown>[])
              .filter((r) => r['type'] === 'web_search_result' && r['url'])
              .map((r) => ({
                url: r['url'] as string,
                title: (r['title'] as string) || (r['url'] as string),
                snippet: displaySourceSnippet(r['encrypted_content']),
                ...(typeof r['page_age'] === 'string' && r['page_age']
                  ? { publishedDate: r['page_age'] }
                  : {}),
                ...(typeof r['position'] === 'number' ? { position: r['position'] } : {}),
                retrievedAt:
                  typeof r['retrieved_at'] === 'string' && r['retrieved_at']
                    ? r['retrieved_at']
                    : receivedAt,
              }));
            if (results.length > 0) {
              const spans = readCitationSpans(searchResultsBlock.citation_spans);
              if (spans.length > 0) {
                providerCitationSpans = { spans, urls: results.map((r) => r.url) };
              }
              const merged = mergeSearchResults(results);
              if (merged && currentResearch) {
                currentResearch = { ...currentResearch, sourcesForRetry: merged };
                setResearchState(assistantMessageId, { ...currentResearch }, conversationId);
              }
              if (searchResultsBlock.tool !== 'url_fetch') {
                upsertNativeWebSearchEntry({ sources: results, status: 'running' });
              }
            }
            if (searchResultsBlock.tool !== 'url_fetch') {
              finishTool(
                'web_search',
                'completed',
                undefined,
                readCallId((searchResultsBlock as { tool_use_id?: unknown }).tool_use_id),
              );
            }
          } else if (
            searchResultsBlock?.content &&
            typeof searchResultsBlock.content === 'object' &&
            !Array.isArray(searchResultsBlock.content) &&
            (searchResultsBlock.content as Record<string, unknown>)['type'] ===
              'web_search_tool_result_error'
          ) {
            const errorCode =
              ((searchResultsBlock.content as Record<string, unknown>)['error_code'] as
                string | undefined) || 'unknown_error';
            const failure = webSearchFailureSentence(errorCode);
            finishTool(
              'web_search',
              'failed',
              failure,
              readCallId((searchResultsBlock as { tool_use_id?: unknown }).tool_use_id),
            );
            upsertNativeWebSearchEntry({
              status: 'failed',
              error: failure,
              completedAtMs: Date.now(),
            });
          }

          const toolResultBlock = parsed.choices?.[0]?.delta?.x_tool_result;
          if (toolResultBlock) {
            const { tool_call_id, name, content, is_error } = toolResultBlock as {
              tool_call_id?: string;
              name?: string;
              content?: unknown;
              is_error?: boolean;
            };
            if (name) {
              const resultCallId = readCallId(tool_call_id);
              let idx = findToolCallIndex(resultCallId);
              if (idx < 0) {
                idx = findLastToolIndex(name, [
                  'running',
                  'completed',
                  'awaiting_approval',
                  'failed',
                ]);
              }
              if (idx < 0) {
                const id = createToolId(name);
                toolStartTimes.set(id, Date.now());
                toolTimeline.push({
                  id,
                  name,
                  status: 'running',
                  ...(resultCallId ? { toolCallId: resultCallId } : {}),
                });
                idx = toolTimeline.length - 1;
              }
              const entry = toolTimeline[idx];
              if (entry) {
                const resultText =
                  typeof content === 'string'
                    ? content
                    : Array.isArray(content)
                      ? (content as Record<string, unknown>[])
                          .filter((c) => c['type'] === 'text')
                          .map((c) => c['text'] as string)
                          .join('\n')
                      : content != null
                        ? String(content)
                        : '';
                entry.result = resultText;
                entry.status = is_error ? 'failed' : 'completed';
                entry.error = is_error ? resultText : entry.error;
              }
              publishToolTimeline();
            }
          }

          {
            const incoming = parseGeneratedFilesDelta(
              parsed.choices?.[0]?.delta?.x_generated_files,
            ).map((f) => ({
              id: f.id,
              fileName: f.file_name,
              mimeType: f.mime_type,
              uri: f.uri,
              byteCount: f.byte_count,
              kind: f.kind,
              ...(f.checksum_sha256 ? { checksumSha256: f.checksum_sha256 } : {}),
              ...(f.render_identity ? { renderIdentity: f.render_identity } : {}),
              surface: f.surface,
              previewable: f.previewable,
            }));
            if (incoming.length > 0) {
              const merged = [...(currentGeneratedFiles ?? [])];
              for (const file of incoming) {
                const existing = merged.findIndex((m) => m.id === file.id);
                if (existing >= 0) merged[existing] = file;
                else merged.push(file);
              }
              currentGeneratedFiles = merged;
              patchMessageMeta({ generatedFiles: merged.map((f) => ({ ...f })) });
            }
          }

          // A finish frame ends one provider step; a tool-using turn sends one per
          // step. Only the terminator, end of stream, abort or error ends the turn.
          if (parsed.choices?.[0]?.finish_reason || parsed.type === 'message_stop') {
            const reason = parsed.choices?.[0]?.finish_reason;
            if (typeof reason === 'string' && reason) {
              finishReason = reason;
            }
            flushContentBuffer(true);
            coalescedAppends.flush();
          }
        } catch {
          // Ignore parse errors for incomplete chunks.
        }
      }

      if (done) break;
    }

    // The connection closed without the producer's terminator, so a durable
    // run may still be writing; its journal holds whatever this client missed.
    if (runHandle) return await replayDurableRun();

    // A gap means frames the transport lost, so the text this turn rendered is
    // short of what the server has. The cursor replay is what closes it.
    if (sequenceGapSeen) {
      flushContentBuffer(false);
      if (!(await resumeFromCursor())) {
        throw new Error('The answer stream lost events and could not be resumed.');
      }
    }
    return settleStream();
  } catch (error) {
    assertTokenOwner(getAuthToken);
    let isAbort =
      typeof error === 'object' &&
      error !== null &&
      (error as { name?: unknown }).name === 'AbortError';
    let terminalError = error;

    if (!isAbort && runHandle) {
      try {
        return await replayDurableRun();
      } catch (replayError) {
        terminalError = replayError;
      }
    }
    isAbort = isAbort || ctx.signal?.aborted === true;

    // A plain streaming turn has no run to follow, so the persisted turn is the
    // only record of what the connection was carrying when it dropped.
    if (!isAbort && !runHandle && (await resumeFromCursor())) {
      return settleStream();
    }

    assertTokenOwner(getAuthToken);
    if (currentAgentActivity) {
      const completedAtMs = Date.now();
      currentAgentActivity = finishAgentActivityLocally(currentAgentActivity, {
        status: isAbort ? 'cancelled' : 'failed',
        completedAtMs,
        ...(!isAbort ? { error: getVisibleErrorMessage(terminalError) } : {}),
      });
      patchMessageMeta({ agentActivity: currentAgentActivity });
    }

    if (isAbort) {
      flushContentBuffer(true);
    }

    const researchActive = currentResearch && currentResearch.phase !== 'complete';

    if (isAbort && !researchActive) {
      // The user stopped this turn, so the turn is stopped - whether or not
      // this particular request had produced any text yet. Gating the stamp on
      // new content meant a continuation stopped early kept no stopped marker,
      // so the message announced "Response complete" over partial text and lost
      // its Continue action, leaving only Regenerate.
      finishReason = STOPPED_FINISH_REASON;
      patchMessageMeta({ finishReason });
      publishCloudRunReference({ state: 'cancelled' });
      persistAssistant(fullAssistantContent);
    }

    if (researchActive && isAbort) {
      currentResearch = interruptedResearch(
        currentResearch!,
        elapsedAtStop(currentResearch!, Date.now()),
      );
      setResearchState(assistantMessageId, { ...currentResearch }, conversationId);
      finishRunningTools();
      persistAssistant(fullAssistantContent);
    } else if (researchActive && !isAbort) {
      const errorMessage = getVisibleErrorMessage(terminalError);
      currentResearch = { ...currentResearch!, phase: 'error', error: errorMessage };
      setResearchState(assistantMessageId, { ...currentResearch }, conversationId);
      finishRunningTools('failed', errorMessage);
      if (fullAssistantContent) {
        flushContentBuffer(true);
        const partialContent = `${fullAssistantContent}\n\n${assistantErrorContent(errorMessage)}`;
        updateMessage(
          assistantMessageId,
          { isStreaming: false, content: partialContent, error: true },
          conversationId,
        );
        persistAssistant(partialContent);
        useChatStore.getState().setError(errorMessage, conversationId);
        return settledOutcome();
      }
    }
    flushContentBuffer(true);
    if (contentSplitter.closeThinking() || closeEventThinking()) {
      closeThinkingSegment();
    }
    throw terminalError;
  } finally {
    if (tokenOwnerCurrent(getAuthToken)) endStreamPhase(assistantMessageId, 'reconnecting');
    closeFirstTokenWait();
    coalescedAppends.flush();
    await reader.cancel().catch(() => undefined);
  }
}

/**
 * The provider's own search error codes, in the reader's words. A code the table
 * does not know is reported as the search being unavailable, never as the code.
 */
const WEB_SEARCH_FAILURE_SENTENCES: Readonly<Record<string, string>> = {
  too_many_requests: 'Web search is receiving too many requests right now.',
  max_uses_exceeded: 'Web search reached the most searches allowed for one answer.',
  query_too_long: 'The search query was too long to run.',
  invalid_input: 'The search query could not be run.',
};

export function webSearchFailureSentence(code: string): string {
  return WEB_SEARCH_FAILURE_SENTENCES[code] ?? 'Web search is unavailable right now.';
}

/** Whether the server turned a send away. A conflict can also mean that its run goes on without this page. */
function refusedToRun({ status }: Response): boolean {
  return status >= 400 && status < 500 && status !== 409;
}

export function useChatStream(
  options: { followActiveConversation?: boolean } = {},
): UseChatStreamReturn {
  const followActiveConversation = options.followActiveConversation !== false;
  const { getToken, userId, isSignedIn } = useSession();
  const captureSessionSnapshot = useSessionSnapshot();
  const requestAuthoritiesRef = useRef(new Map<string, RequestAuthority>());
  const turnAuthoritiesRef = useRef(new Map<string, RequestAuthority>());
  const ownedAuthoritiesRef = useRef(new Set<RequestAuthority>());
  const cardResponsesRef = useRef(new Map<string, RequestAuthority>());
  const cardResponseRuntimeActiveRef = useRef(false);
  const [, refreshCardResponses] = useState(0);
  useEffect(() => {
    const ownedAuthorities = ownedAuthoritiesRef.current;
    const requestAuthorities = requestAuthoritiesRef.current;
    const turnAuthorities = turnAuthoritiesRef.current;
    const cardResponses = cardResponsesRef.current;
    cardResponseRuntimeActiveRef.current = true;
    return () => {
      cardResponseRuntimeActiveRef.current = false;
      for (const authority of ownedAuthorities) authority.retire();
      ownedAuthorities.clear();
      requestAuthorities.clear();
      turnAuthorities.clear();
      cardResponses.clear();
    };
  }, []);
  useEffect(() => {
    for (const authority of ownedAuthoritiesRef.current) {
      if (authority.isCurrent()) continue;
      ownedAuthoritiesRef.current.delete(authority);
    }
    const state = useChatStore.getState();
    const retainedMessages = new Set([
      ...state.messages.map((message) => message.id),
      ...Object.values(state.messagesByConversation).flatMap((messages) =>
        messages.map((message) => message.id),
      ),
    ]);
    for (const [id] of turnAuthoritiesRef.current) {
      if (!retainedMessages.has(id)) turnAuthoritiesRef.current.delete(id);
    }
  });
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const activeRunsRef = useRef<ActiveRuns<ActiveRun>>(null!);
  activeRunsRef.current ??= new ActiveRuns();
  /** The runs a session left when it was read again, for the same person to take up. */
  const leftRunsRef = useRef<Map<string, ActiveRun>>(new Map());
  const recoveryVersionsRef = useRef<Map<string, number>>(new Map());
  const reattachedRunsRef = useRef<Set<string>>(new Set());
  const cancellationsRef = useRef<Map<string, 'pending' | 'unconfirmed'>>(new Map());
  const ownerVersionRef = useRef(0);
  /** Chats whose running turn refused a message of this page, until that turn is over. */
  const runningElsewhereRef = useRef<Set<string>>(new Set());
  /** Shows that turn here: the chat is read again, and its answer followed from there. */
  const joinRunningTurn = useCallback((conversationId: string): void => {
    runningElsewhereRef.current.add(conversationId);
    announceInFlightTurnSettled(conversationId);
  }, []);

  const invalidateRecovery = useCallback((conversationId: string): number => {
    const version = (recoveryVersionsRef.current.get(conversationId) ?? 0) + 1;
    recoveryVersionsRef.current.set(conversationId, version);
    return version;
  }, []);

  const trackResumedRun = useCallback<TrackResumedRun>((conversationId, run) => {
    activeRunsRef.current.set(conversationId, { ...run, resumed: true });
    return () => {
      const activeRun = activeRunsRef.current.get(conversationId);
      if (activeRun?.settlement === run.settlement && !cancellationsRef.current.has(run.runId)) {
        activeRunsRef.current.delete(conversationId);
      }
    };
  }, []);

  /** The replies this page asked for or followed, whose end it hears of itself. */
  const ownRepliesRef = useRef<Set<string>>(new Set());
  const requestSettlementsRef = useRef<ChatRequestSettlements | null>(null);
  if (!requestSettlementsRef.current) {
    requestSettlementsRef.current = createChatRequestSettlements(
      abortControllersRef.current,
      (conversationId, messageId) => {
        ownRepliesRef.current.add(messageId);
        invalidateRecovery(conversationId);
        const activeRun = activeRunsRef.current.get(conversationId);
        activeRunsRef.current.delete(conversationId);
        if (activeRun) cancellationsRef.current.delete(activeRun.runId);
      },
    );
  }
  const requestSettlements = requestSettlementsRef.current;
  requestSettlements.trackRun = trackResumedRun;
  useEffect(() => () => requestSettlements.dispose(), [requestSettlements]);

  // streamingConversationIds only flips after the auth-token await below, so it
  // cannot stop a second click that arrives inside that gap. Claim the
  // conversation synchronously instead, or a double-click bills two runs.
  const continuationClaimsRef = useRef<Set<string>>(new Set());

  const abortConversation = useCallback((conversationId: string): void => {
    const controller = abortControllersRef.current.get(conversationId);
    if (!controller) return;
    abortControllersRef.current.delete(conversationId);
    controller.abort(STOPPED_BY_PERSON);
  }, []);

  const beginConversationRequest = useCallback(
    (conversationId: string, assistantMessageId: string): ChatRequestSettlement =>
      requestSettlements.begin(conversationId, assistantMessageId),
    [requestSettlements],
  );

  const endConversationRequest = useCallback(
    (conversationId: string, request: ChatRequestSettlement): void => {
      request.finish();
      activeRunsRef.current.giveUp(conversationId, request);
    },
    [],
  );

  const addMessage = useChatStore((state) => state.addMessage);
  const deleteMessage = useChatStore((state) => state.deleteMessage);
  const updateMessage = useChatStore((state) => state.updateMessage);
  const startStreaming = useChatStore((state) => state.startStreaming);
  const stopStreaming = useChatStore((state) => state.stopStreaming);
  const writeLoading = useChatStore((state) => state.setLoading);
  const setLoading = useCallback(
    (loading: boolean, conversationId?: string): void => {
      const targetId = conversationId ?? useChatStore.getState().activeConversationId;
      const activeRun = targetId ? activeRunsRef.current.get(targetId) : undefined;
      writeLoading(
        loading || Boolean(activeRun && cancellationsRef.current.has(activeRun.runId)),
        conversationId,
      );
    },
    [writeLoading],
  );
  const setError = useChatStore((state) => state.setError);
  const selectedModel = useChatStore((state) => state.selectedModel);
  const isStreaming = useChatStore(selectIsActiveConversationStreaming);

  useEffect(() => {
    const activeRuns = activeRunsRef.current;
    const leftRuns = leftRunsRef.current;
    const cancellations = cancellationsRef.current;
    const recoveryVersions = recoveryVersionsRef.current;
    const controllers = abortControllersRef.current;
    ownerVersionRef.current += 1;
    return () => {
      ownerVersionRef.current += 1;
      const left = new Set([...controllers.keys(), ...activeRuns.keys()]);
      for (const [id, run] of activeRuns) leftRuns.set(id, run);
      activeRuns.clear();
      if (serverTurnsOpen()) {
        for (const id of left) {
          if (isLeftOnServer({ kind: 'chat', id })) continue;
          stopStreaming(id);
          writeLoading(false, id);
        }
      }
      cancellations.clear();
      recoveryVersions.clear();
    };
  }, [userId, isSignedIn, stopStreaming, writeLoading]);

  /** The same person's session under a new snapshot, for a run that is followed for long. */
  const renewFollowedAuthority = useCallback(
    (conversationId: string, stale: RequestAuthority): RequestAuthority | null => {
      const snapshot = captureSessionSnapshot();
      if (!snapshot || !isSameSession(stale.session, snapshot)) return null;
      const renewed = createRequestAuthority(snapshot);
      ownedAuthoritiesRef.current.add(renewed);
      requestAuthoritiesRef.current.set(conversationId, renewed);
      const current =
        activeRunsRef.current.get(conversationId) ?? leftRunsRef.current.get(conversationId);
      leftRunsRef.current.delete(conversationId);
      if (current?.authority === stale && (current.settlement?.isCurrent() ?? true)) {
        activeRunsRef.current.set(conversationId, { ...current, authority: renewed });
      }
      return renewed;
    },
    [captureSessionSnapshot],
  );

  useEffect(() => {
    if (!followActiveConversation) return undefined;
    remoteApprovalFollowers += 1;
    const checked = new Set<string>();
    // A reply left while a device had a step of it goes on by itself, so it is shown at work
    // from the start and followed until its turn is over.
    const followLeftDeviceWait = (messages: readonly Message[]): void => {
      const conversationId = useChatStore.getState().activeConversationId;
      const reply = messages.at(-1);
      const run = reply?.metadata?.cloudAgentRun;
      if (!conversationId || !reply || !run || ownRepliesRef.current.has(reply.id)) return;
      if (reply.error || !turnWaitsForDevice(reply)) return;
      const shownAtWork =
        reply.isStreaming ||
        useChatStore.getState().streamingConversationIds.includes(conversationId);
      // Only the desktop app has something beside this that follows a chat.
      const followedBeside =
        serverTurnsOpen() && !isLeftOnServer({ kind: 'chat', id: conversationId });
      if (shownAtWork && followedBeside) return;
      const snapshot = captureSessionSnapshot();
      if (!snapshot) return;
      const authority = createRequestAuthority(snapshot);
      ownedAuthoritiesRef.current.add(authority);
      requestAuthoritiesRef.current.set(conversationId, authority);
      void continueRemotelyAnsweredTurn(
        reply.id,
        {
          authority,
          runId: run.runId,
          model: reply.model ?? '',
          conversationId,
          isTemporaryConversation: false,
          calls: [],
          decisions: new Map(),
          resolving: false,
        },
        authorityToken(authority, requestSettlements),
        (stale) => renewFollowedAuthority(conversationId, stale),
      );
    };
    const followRestored = (messages: readonly Message[]): void => {
      followLeftDeviceWait(messages);
      for (const message of messages) {
        if (checked.has(message.id) || !message.metadata?.cloudApproval) continue;
        checked.add(message.id);
        if (!isApprovalTurnLive(message.id)) continue;
        const turn = pendingTurns.get(message.id);
        if (!turn) continue;
        const authority = bindPendingTurnAuthority(turn, captureSessionSnapshot);
        if (authority)
          followRemoteApproval(message.id, authorityToken(authority, requestSettlements));
      }
    };
    followRestored(useChatStore.getState().messages);
    const unsubscribe = useChatStore.subscribe((state, previous) => {
      if (state.activeConversationId !== previous.activeConversationId) checked.clear();
      if (
        state.messages !== previous.messages ||
        state.activeConversationId !== previous.activeConversationId
      ) {
        followRestored(state.messages);
      }
    });
    return () => {
      unsubscribe();
      remoteApprovalFollowers -= 1;
    };
  }, [
    followActiveConversation,
    captureSessionSnapshot,
    renewFollowedAuthority,
    requestSettlements,
  ]);

  const activeConversationId = useChatStore((state) => state.activeConversationId);
  useEffect(() => {
    if (!followActiveConversation) return undefined;
    const snapshot = captureSessionSnapshot();
    if (!snapshot) return undefined;
    const authority = createRequestAuthority(snapshot);
    const activeRuns = activeRunsRef.current;
    const cancellations = cancellationsRef.current;
    let adopted: { conversationId: string; runId: string } | null = null;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;
    let announcedSettled = false;
    let asking = false;
    const readForRuns = new Map<string, number>();

    const ask = async (): Promise<void> => {
      if (asking) return;
      asking = true;
      clearTimeout(timer);
      try {
        await askOnce();
      } finally {
        asking = false;
      }
    };
    const askOnce = async (): Promise<void> => {
      if (stopped || !authority.isCurrent()) return;
      const store = useChatStore.getState();
      const conversationId = store.activeConversationId;
      const activeRun = conversationId ? activeRunsRef.current.get(conversationId) : undefined;
      if (activeRun && cancellationsRef.current.has(activeRun.runId)) return;
      if (
        !shouldAskWhetherTurnIsRunning({
          conversationId,
          messages: readConversationMessages(conversationId ?? ''),
          isLoading:
            store.isLoading &&
            ((activeRun
              ? Boolean(activeRun.assistantMessageId)
              : !isLeftOnServer({ kind: 'chat', id: conversationId ?? '' })) ||
              abortControllersRef.current.has(conversationId as string)),
          isTemporaryConversation:
            store.conversations.find((entry) => entry.id === conversationId)?.isTemporary ?? false,
          rows: readConversationRows(conversationId ?? ''),
          knownToRun: runningElsewhereRef.current.has(conversationId ?? ''),
        })
      ) {
        return;
      }
      const version = recoveryVersionsRef.current.get(conversationId as string) ?? 0;
      let recovery: InFlightTurnRecovery;
      try {
        recovery = await askWhetherTurnIsRunning(
          conversationId as string,
          controller.signal,
          authority.fetch,
        );
      } catch {
        recovery = { verdict: 'idle', verified: false };
      }
      if (
        stopped ||
        !authority.isCurrent() ||
        useChatStore.getState().activeConversationId !== conversationId ||
        (recoveryVersionsRef.current.get(conversationId as string) ?? 0) !== version ||
        abortControllersRef.current.has(conversationId as string)
      ) {
        return;
      }
      const { verdict, runId } = recovery;
      if (
        activeRun &&
        !activeRun.assistantMessageId &&
        (!recovery.verified || (verdict === 'running' && !runId))
      ) {
        timer = setTimeout(() => void ask(), IN_FLIGHT_TURN_RECHECK_MS);
        return;
      }
      if (runId) {
        if (!recovery.verified) return;
        activeRunsRef.current.set(conversationId as string, { runId, authority });
        ownedAuthoritiesRef.current.add(authority);
        adopted = { conversationId: conversationId as string, runId };
      } else if (!activeRunsRef.current.get(conversationId as string)?.assistantMessageId) {
        activeRunsRef.current.delete(conversationId as string);
      }
      // What is being answered is not on this page: another tab asked it, or it replaces an
      // earlier turn and is saved only once the answer begins. A chat that is loading is not read
      // again, so it is read before it is shown as answering, for as long as an answer may take to
      // begin.
      const readAt = runId ? readForRuns.get(runId) : undefined;
      if (
        verdict === 'running' &&
        runId &&
        recovery.assistantMessageId &&
        (readAt === undefined ||
          Date.now() - (recovery.startedAtMs ?? 0) < IN_FLIGHT_TURN_STALL_DEADLINE_MS) &&
        !holdsRow(conversationId as string, recovery.assistantMessageId) &&
        !questionOfRun(conversationId as string, runId)
      ) {
        if (readAt === undefined || Date.now() - readAt >= IN_FLIGHT_TURN_RECHECK_MS) {
          readForRuns.set(runId, Date.now());
          announceInFlightTurnSettled(conversationId as string);
        }
        timer = setTimeout(() => void ask(), IN_FLIGHT_TURN_RECHECK_MS);
        return;
      }
      useChatStore.getState().setLoading(verdict === 'running', conversationId as string);
      if (verdict !== 'running') runningElsewhereRef.current.delete(conversationId as string);
      if (verdict === 'running') {
        announcedSettled = false;
        if (
          runId &&
          recovery.assistantMessageId &&
          recovery.model &&
          recovery.startedAtMs !== undefined &&
          !activeRun?.assistantMessageId &&
          !reattachedRunsRef.current.has(runId)
        ) {
          reattachedRunsRef.current.add(runId);
          const reattachedConversationId = conversationId as string;
          void reattachRunningTurn(
            {
              runId,
              assistantMessageId: recovery.assistantMessageId,
              model: recovery.model,
              startedAtMs: recovery.startedAtMs,
            },
            reattachedConversationId,
            authorityToken(authority, requestSettlements),
            () =>
              activeRunsRef.current.set(reattachedConversationId, {
                runId,
                authority,
                assistantMessageId: recovery.assistantMessageId,
              }),
            (stale) => renewFollowedAuthority(reattachedConversationId, stale),
          ).then((attached) => {
            if (!attached) {
              reattachedRunsRef.current.delete(runId);
              return;
            }
            const current = activeRunsRef.current.get(reattachedConversationId);
            if (current?.runId === runId && !cancellationsRef.current.has(runId)) {
              activeRunsRef.current.delete(reattachedConversationId);
            }
            // The saved reply holds what the journal does not (sources, the whole plan). The server
            // writes it just after the run's last event, so it is read again if that was too soon.
            // The follow outlives a visit to another chat, so what is open now decides, and not
            // whether this is still the effect that started it.
            const readSavedReply = () => {
              const session = captureSessionSnapshot();
              if (
                session?.userId !== authority.session.userId ||
                session.sessionId !== authority.session.sessionId ||
                useChatStore.getState().activeConversationId !== reattachedConversationId
              ) {
                return;
              }
              const reply = findConversationMessage(
                reattachedConversationId,
                recovery.assistantMessageId as string,
              );
              if (reply?.followedAfterReload) announceInFlightTurnSettled(reattachedConversationId);
            };
            readSavedReply();
            setTimeout(readSavedReply, IN_FLIGHT_TURN_RECHECK_MS);
          });
        }
        timer = setTimeout(() => void ask(), IN_FLIGHT_TURN_RECHECK_MS);
        return;
      }
      // The conversation looked unfinished when we asked, and nothing on this
      // page is streaming it, so the server may have saved an answer after the
      // page loaded the conversation. Ask once for it to be read again.
      if (verdict === 'idle' && recovery.verified && !announcedSettled) {
        announcedSettled = true;
        announceInFlightTurnSettled(conversationId as string);
      }
      // A stalled row would otherwise keep showing "Generating response" with a
      // Stop button until the reaper ends it, at best at the next quarter hour.
      if (verdict === 'stalled') {
        useChatStore
          .getState()
          .setError('This turn stopped. Send it again.', conversationId as string);
      }
    };

    const askAfterReread = (event: Event): void => {
      const { conversationId } = (event as CustomEvent<InFlightTurnSettledDetail>).detail;
      if (conversationId === useChatStore.getState().activeConversationId) void ask();
    };
    const askAfterReload = (event: Event): void => {
      const { conversationId } = (event as CustomEvent<InFlightTurnSettledDetail>).detail;
      runningElsewhereRef.current.add(conversationId);
      askAfterReread(event);
    };
    window.addEventListener(TRANSCRIPT_REREAD_EVENT, askAfterReread);
    window.addEventListener(TURN_MAY_RUN_EVENT, askAfterReload);
    void ask();
    return () => {
      stopped = true;
      window.removeEventListener(TRANSCRIPT_REREAD_EVENT, askAfterReread);
      window.removeEventListener(TURN_MAY_RUN_EVENT, askAfterReload);
      controller.abort();
      if (timer) clearTimeout(timer);
      if (!adopted) {
        authority.retire();
        return;
      }
      const { conversationId, runId } = adopted;
      const run = activeRuns.get(conversationId);
      // Nothing here streams a run whose message is not known; only this effect asked after it.
      if (
        serverTurnsOpen() &&
        run?.runId === runId &&
        !run.assistantMessageId &&
        !cancellations.has(runId)
      ) {
        activeRuns.handOver(conversationId);
      }
    };
  }, [
    activeConversationId,
    followActiveConversation,
    userId,
    isSignedIn,
    captureSessionSnapshot,
    renewFollowedAuthority,
    requestSettlements,
  ]);

  const resolveToolApproval = useResolveToolApproval(
    abortControllersRef,
    requestSettlements,
    trackResumedRun,
    renewFollowedAuthority,
  );
  const resolveToolInput = useResolveToolInput(
    abortControllersRef,
    requestSettlements,
    trackResumedRun,
    renewFollowedAuthority,
  );

  const sendMessage = useCallback(
    async (content: string, options: SendMessageOptions = {}): Promise<boolean> => {
      if (!content.trim() && !options.attachments?.length) return false;
      if (options.regenerateParentMessageId) trackProductEvent('response_regenerated');

      let conversationId = options.conversationId || useChatStore.getState().activeConversationId;
      if (!conversationId) {
        console.error('[useChatStream] No conversation ID available');
        setError('No active conversation. Please create a new conversation first.');
        return false;
      }

      // Local is a trust boundary, not a routing preference: the answer is
      // produced on this machine, so this turn never reaches the completions
      // route, the managed ledger, or the conversation's cloud rows. The id
      // decides it, which is why a regenerate of a local answer stays local.
      const selectedLocalModel = readSelectedLocalModel();
      const turnRoute = routeFreeModelTurn({
        model: options.model || selectedLocalModel?.id || selectedModel,
        planTier: useBillingStore.getState().subscription?.tier,
        choices: {
          searchRequested: options.searchRequested,
          research: options.research,
          codeExecution: options.codeExecution,
          officeCreation: options.officeCreation,
          skillName: options.skillName,
          mcpContext: options.mcpContext,
          attachments: options.attachments?.map(freeModelAttachmentKind),
        },
      });
      const model = turnRoute.model;
      const localModel = resolveLocalModel(model, selectedLocalModel);
      const session = options.authority ? null : captureSessionSnapshot();
      const authority =
        options.authority ?? (session ? createRequestAuthority(session) : undefined);
      if (!localModel && (!authority || !authority.isCurrent())) return false;
      if (authority) {
        if (!authority.isCurrent()) return false;
        const previous = requestAuthoritiesRef.current.get(conversationId);
        if (previous && previous !== authority) {
          previous.retire();
          ownedAuthoritiesRef.current.delete(previous);
        }
        requestAuthoritiesRef.current.set(conversationId, authority);
        ownedAuthoritiesRef.current.add(authority);
      }

      if (localModel && options.attachments?.length) {
        setError(LOCAL_ATTACHMENTS_UNSUPPORTED, conversationId);
        return false;
      }
      if (!localModel && conversationHoldsLocalTurns(readConversationMessages(conversationId))) {
        setError(LOCAL_TURN_IN_CLOUD_CHAT, conversationId);
        return false;
      }
      const latencyTrace = localModel ? undefined : startChatLatencyTrace();
      const thinkingAtSend = useThinkingStore.getState();
      const conversationThinkingAtSend = thinkingAtSend.byConversation[conversationId];
      const pickedThinking =
        options.thinkingEnabled ?? conversationThinkingAtSend?.enabled ?? thinkingAtSend.enabled;
      const inheritedEffort =
        conversationThinkingAtSend?.effort ?? thinkingAtSend.effort ?? undefined;
      const requestedEffort =
        options.thinkingEffort ??
        (options.thinkingEnabled === true && inheritedEffort === 'none'
          ? resolveModelEffort(model, undefined)
          : inheritedEffort);
      const requestedThinking = resolveRequestedThinking(model, pickedThinking, requestedEffort);
      const startsOn = thinkingOnByDefault(model);
      const sendReplay = createSendReplayMetadata({
        webSearchEnabled: options.webSearch,
        // On a model that starts on, only a pick is saved, and a picked off is saved with the
        // `none` effort: older messages hold an off nobody chose.
        thinkingEnabled: startsOn ? (pickedThinking ?? undefined) : requestedThinking,
        thinkingEffort: startsOn && !requestedThinking ? 'none' : requestedEffort,
        codeExecutionEnabled: options.codeExecution,
        officeCreationEnabled: options.officeCreation,
        officeOutputFormat: options.officeFormat,
        workMode: options.workMode,
        styleMode: options.styleMode,
        hasSkillInstruction: Boolean(options.skillName),
        ...(options.skillName ? { skillName: options.skillName } : {}),
      });
      const persistedAttachments = durableAttachmentDescriptors(options.attachments);
      const mcpContext = summarizeMcpContext(options.mcpContext);
      const localReference = localModel ? options.localReference : undefined;
      const userMetadata: MessageMetadata | undefined =
        sendReplay ||
        persistedAttachments ||
        mcpContext ||
        turnRoute.handoffReason ||
        localReference
          ? {
              ...(sendReplay ? { sendReplay } : {}),
              ...(persistedAttachments ? { attachments: persistedAttachments } : {}),
              ...(mcpContext ? { mcpContext } : {}),
              ...(turnRoute.handoffReason ? { freeModelHandoff: turnRoute.handoffReason } : {}),
              ...(localReference ? { localReference } : {}),
            }
          : undefined;
      let getAuthToken: AuthTokenProvider = authority
        ? authorityToken(authority, requestSettlements)
        : async () => {
            const token = await getToken();
            if (!token) throw new Error('Not authenticated');
            return token;
          };
      void getCsrfToken().catch(() => undefined);

      // Regenerate answers a user message that is already here, so this send
      // creates no user message at all: the new answer becomes a sibling of the
      // old one under the same question.
      const regenerateParentId = options.regenerateParentMessageId;
      // Stamping local parents is what gives the row about to be written
      // something to branch FROM, so it has to run before that row exists and
      // only when this write really does branch. An edit always does, the root
      // included; a regenerate only when the question already has an answer.
      const branchesFromSibling = regenerateParentId
        ? regenerateCreatesSibling(conversationId, regenerateParentId)
        : options.userMessageParentId !== undefined;
      if (branchesFromSibling || isThreadedConversation(conversationId)) {
        useChatStore.getState().ensureLocalThreadParents(conversationId);
      }
      // Where the visible path has to go back to if this turn never commits.
      const restoreLeafId = readActiveLeaf(conversationId);

      const userMessageId = regenerateParentId ?? resolveClientMessageId(options.userMessageId);
      // The row the answer hangs off. It is the user message id until the server
      // hands back a different one, and a tree that kept naming the old id would
      // orphan the answer from the question it belongs to.
      const turnAnchorId = userMessageId;
      const userMessageParentId = regenerateParentId
        ? undefined
        : resolveUserMessageParentId(conversationId, options.userMessageParentId);
      const threadsThisWrite = !regenerateParentId && userMessageParentId !== undefined;

      let turnCommittedReported = false;
      const reportTurnCommitted = (replacedOnServer = false) => {
        if (!tokenOwnerCurrent(getAuthToken)) return;
        if (turnCommittedReported) return;
        turnCommittedReported = true;
        try {
          options.onTurnCommitted?.(replacedOnServer);
        } catch (callbackError) {
          logger.warn('[useChatStream] onTurnCommitted callback threw', {
            error: getVisibleErrorMessage(callbackError),
          });
        }
      };

      // Everything below is synchronous: the user bubble and the assistant
      // placeholder both paint before the first await, so the turn is on
      // screen in the same frame as the click. Persistence is reconciled
      // once the network catches up.
      // A conversation later stamped into a tree chains rows by (createdAt, id)
      // (stampLinearParents), and this pair is built synchronously in the same
      // tick: two Date.now() calls a few statements apart can land on the same
      // millisecond, at which point the id tiebreak is a coin flip and can chain
      // the parent onto its own child. userMessageStartedAtMs floors the
      // assistant placeholder's timestamp one millisecond past its question's.
      const userMessageStartedAtMs = Date.now();
      let keepsWords = false;
      if (!regenerateParentId) {
        const userMessage: Message = {
          id: userMessageId,
          role: 'user',
          content: content.trim(),
          createdAt: new Date(userMessageStartedAtMs).toISOString(),
          attachments: options.attachments,
          metadata: userMetadata,
          ...(threadsThisWrite ? { parentId: userMessageParentId } : {}),
        };
        addMessage(userMessage, conversationId);
        keepsWords = !localModel && !isTemporarySend(conversationId, options);
        if (keepsWords) {
          keepUnsentQuestion(options.ensureConversationId ? null : conversationId, {
            id: userMessageId,
            text: content.trim(),
          });
        }
        if (options.userMessageParentId !== undefined) questionVersions.add(userMessageId);
        if (threadsThisWrite) {
          useChatStore.getState().setActiveLeaf(conversationId, userMessageId);
        }
      }
      // A question whose answer was deleted is asked again, so it can go unanswered again.
      const reasksDeletedAnswer = regenerateParentId
        ? takeAnswerDeletedMark(conversationId, regenerateParentId)
        : false;

      const assistantMessageId = resolveClientMessageId(options.assistantMessageId);
      const request = beginConversationRequest(conversationId, assistantMessageId);
      const abortController = request.controller;
      getAuthToken = settlementToken(getAuthToken, request, requestSettlements);
      const retireTransport = () => abortController.abort();
      authority?.signal.addEventListener('abort', retireTransport, { once: true });

      if (authority) turnAuthoritiesRef.current.set(assistantMessageId, authority);
      if (options.workMode === AGI_WORK_MODE) {
        useChatStore.getState().markConversationWork(conversationId);
      }
      const assistantParentId = resolveAssistantParentId(conversationId, turnAnchorId);
      const assistantStartedAtMs = regenerateParentId
        ? Date.now()
        : Math.max(Date.now(), userMessageStartedAtMs + 1);
      const assistantMessage: Message = {
        id: assistantMessageId,
        role: 'assistant',
        content: '',
        createdAt: new Date(assistantStartedAtMs).toISOString(),
        model,
        requestedModel: turnRoute.requestedModel,
        isStreaming: true,
        ...(assistantParentId ? { parentId: assistantParentId } : {}),
        metadata: {
          artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY,
          // A local model's request carries no thinking switch, so it asks for
          // none; reasoning it streams anyway still shows once it arrives.
          reasoningRequested:
            !localModel &&
            turnRequestsReasoning({
              modelId: model,
              requestedThinking,
              requestedEffort,
            }),
          ...(options.webSearch ? { webSearchRequested: true } : {}),
          ...(webSearchAskedInText(content) ? { webSearchAskedInText: true } : {}),
          ...(asksForSourceList(content) ? { sourceListAskedInText: true } : {}),
          agentActivity: startAgentActivityLocally({
            sessionId: conversationId,
            turnId: assistantMessageId,
            summary:
              options.workMode === 'agiwork'
                ? 'Starting the task'
                : deriveAgentActivityLabel({
                    kind: 'idle',
                    modelName: getModelMetadataById(model)?.name,
                  }),
            startedAtMs: assistantStartedAtMs,
          }),
        },
      };
      addMessage(assistantMessage, conversationId);
      // The placeholder is the end of the path now, or a regenerated answer
      // would stream into a row the transcript is not showing.
      if (assistantParentId) {
        useChatStore.getState().setActiveLeaf(conversationId, assistantMessageId);
      }
      startStreaming(assistantMessageId, conversationId);
      setLoading(true, conversationId);
      setError(null, conversationId);

      const turnConversationId = conversationId;
      const abandonTurn = () => {
        latencyTrace?.cancel();
        authority?.signal.removeEventListener('abort', retireTransport);
        if (!tokenOwnerCurrent(getAuthToken)) {
          endConversationRequest(turnConversationId, request);
          return;
        }
        stopStreaming(turnConversationId);
        setLoading(false, turnConversationId);
        deleteMessage(assistantMessageId, turnConversationId);
        // The question stays on screen with its Retry, but it never reached the
        // server, so it may only become the leaf of a conversation that was
        // already a tree; naming it as the leaf of a linear one made the next
        // send state a parent the server has never seen.
        useChatStore
          .getState()
          .setActiveLeaf(
            turnConversationId,
            regenerateParentId || !threadsThisWrite ? restoreLeafId : userMessageId,
          );
        endConversationRequest(turnConversationId, request);
      };

      let createdConversation = false;
      if (options.ensureConversationId) {
        let realConversationId: string | null = null;
        try {
          realConversationId = await options.ensureConversationId();
        } catch {
          realConversationId = null;
        }
        if (!tokenOwnerCurrent(getAuthToken)) {
          authority?.signal.removeEventListener('abort', retireTransport);
          endConversationRequest(conversationId, request);
          return false;
        }
        if (!realConversationId) {
          setError(
            useChatStore.getState().error ?? 'Could not start the conversation.',
            conversationId,
          );
          abandonTurn();
          return false;
        }
        if (realConversationId !== conversationId) {
          if (authority && requestAuthoritiesRef.current.get(conversationId) === authority) {
            requestAuthoritiesRef.current.delete(conversationId);
            requestAuthoritiesRef.current.get(realConversationId)?.retire();
            requestAuthoritiesRef.current.set(realConversationId, authority);
          }
          request.move(realConversationId);
          useChatStore.getState().renameConversationId(conversationId, realConversationId);
          useThinkingStore
            .getState()
            .adoptConversationPreference(conversationId, realConversationId);
          conversationId = realConversationId;
        }
        if (keepsWords) {
          keepUnsentQuestion(conversationId, { id: userMessageId, text: content.trim() });
        }
        createdConversation = true;
      }

      const isTemporaryConversation = Boolean(
        useChatStore
          .getState()
          .conversations.find((conversation) => conversation.id === conversationId)?.isTemporary,
      );
      if (!localModel && !isTemporaryConversation) {
        if (!regenerateParentId) noteMessageUnsent(userMessageId);
        noteMessageUnsent(assistantMessageId);
      }
      // A question asked again travels with the turn when the server never got it, or
      // its answer would name a parent nobody can find and be refused.
      const sendsQuestion =
        !isTemporaryConversation && (!regenerateParentId || isMessageUnsent(regenerateParentId));
      const asked = readConversationRows(conversationId).find((row) => row.id === userMessageId);
      const questionToSave = sendsQuestion
        ? {
            id: userMessageId,
            content,
            metadata: asked?.metadata ?? userMetadata,
            parentId:
              asked?.parentId === undefined
                ? undefined
                : await sentParentId(conversationId, asked.parentId),
            continues: !questionVersions.has(userMessageId),
          }
        : null;

      if (!localModel) {
        try {
          await getAuthToken();
        } catch {
          if (tokenOwnerCurrent(getAuthToken)) {
            setError('Your session has expired. Please sign in again.', conversationId);
          }
          abandonTurn();
          return false;
        }
      }

      if (localModel) {
        reportTurnCommitted();
      } else if (regenerateParentId) {
        reportTurnCommitted();
      } else if (isTemporaryConversation) {
        reportTurnCommitted();
      }

      const connectingTicker = startTurnStartTicker({
        modelName: getModelMetadataById(model)?.name,
        startedAtMs: assistantStartedAtMs,
        onSummary: (summary) => {
          if (!tokenOwnerCurrent(getAuthToken)) return;
          const current = findConversationMessage(conversationId, assistantMessageId)?.metadata;
          const next = withTurnStartSummary(current?.agentActivity, summary);
          if (!next || next === current?.agentActivity) return;
          updateMessage(
            assistantMessageId,
            { metadata: { ...current, agentActivity: next } },
            conversationId,
          );
        },
      });

      let retriedEmptyTurn = false;
      let userMessageAccepted = false;
      let runsElsewhere = false;
      try {
        if (localModel) {
          connectingTicker.stop();
          const chatState = useChatStore.getState();
          const personalization = !(
            isTemporaryConversation && !chatState.temporaryChatPersonalized
          );
          const personalContext = personalization
            ? readLocalPersonalContext(
                chatState.conversations.find((conversation) => conversation.id === conversationId)
                  ?.projectId ?? null,
                authority?.session ?? null,
              )
            : null;
          const styleInstruction =
            options.styleInstruction ||
            (options.styleMode && options.styleMode !== 'normal'
              ? STYLE_SYSTEM_INSTRUCTIONS[options.styleMode]
              : undefined);
          const localContext = personalContext
            ? managedMemoryLocalTurnContext(personalContext, {
                temporary: isTemporaryConversation,
                memoryEnabled: options.memoryEnabled !== false,
                personalization,
              })
            : null;
          const systemBlocks = [
            ...(localContext?.blocks ?? []),
            styleInstruction,
            options.artifactInstruction,
            options.attachmentRefusalNote,
          ].filter((block): block is string => Boolean(block));
          const localMessages = toLocalChatMessages(
            readConversationMessages(conversationId),
            assistantMessageId,
          );
          const outcome = await runLocalTurn({
            conversationId,
            assistantMessageId,
            model: localModel,
            messages: [
              ...systemBlocks.map((content) => ({ role: 'system' as const, content })),
              ...localMessages,
            ],
            personalContextMissing: personalization && personalContext === null,
            memoryCitations: localContext?.memoryCitations ?? null,
            signal: abortController.signal,
          });
          if (!tokenOwnerCurrent(getAuthToken)) return false;
          if (outcome.error) setError(outcome.error, conversationId);
          stopStreaming(conversationId);
          setLoading(false, conversationId);
          return outcome.error === null;
        }

        if (createdConversation && !isTemporaryConversation) {
          await saveUnsentQuestions(
            conversationId,
            [userMessageId, assistantMessageId],
            getAuthToken,
          );
        }

        if (reasksDeletedAnswer && !isTemporaryConversation && !questionToSave) {
          await clearSavedAnswerDeletedMark(conversationId, userMessageId, getAuthToken).catch(
            (err) => notifyPersistenceFailure('user', err),
          );
        }

        for (;;) {
          const currentMessages = readConversationMessages(conversationId);

          const apiMessages: ModelHistoryMessage[] = buildModelHistory(
            currentMessages.filter((m) => m.id !== assistantMessageId),
          );

          if (options.artifactInstruction) {
            apiMessages.unshift({ role: 'system', content: options.artifactInstruction });
          }

          if (options.attachmentRefusalNote) {
            apiMessages.unshift({ role: 'system', content: options.attachmentRefusalNote });
          }

          if (options.styleInstruction) {
            apiMessages.unshift({ role: 'system', content: options.styleInstruction });
          } else if (options.styleMode && options.styleMode !== 'normal') {
            const styleInstruction = STYLE_SYSTEM_INSTRUCTIONS[options.styleMode];
            if (styleInstruction) {
              apiMessages.unshift({ role: 'system', content: styleInstruction });
            }
          }

          const hostContext = await readChatHostContext(conversationId);
          const requestId = createManagedChatIdempotencyKey({
            surface: hostContext.surface,
            purpose: 'send',
            operationId: retriedEmptyTurn ? `${assistantMessageId}-retry` : assistantMessageId,
          });
          const headers = await addCsrfHeaders({
            'Content-Type': 'application/json',
            Authorization: `Bearer ${await getAuthToken()}`,
            'X-AGI-Surface': hostContext.surface,
            [CLIENT_CAPABILITIES_REQUEST_HEADER]: PLAN_UPGRADE_CAPABILITY,
            'Idempotency-Key': requestId,
            ...(retriedEmptyTurn ? { [SECOND_TRY_REQUEST_HEADER]: SECOND_TRY } : {}),
            ...hostContext.headers,
            ...(latencyTrace ? { traceparent: latencyTrace.traceparent } : {}),
          });
          const thinkingState = useThinkingStore.getState();
          const thinkingPolicy = resolveThinkingSendPolicy({
            modelId: model,
            requestedThinking,
            requestedEffort,
          });
          const selectedModelMetadata = getModelMetadataById(model);
          const promotionalOffering = freeQuotaSelection(model);
          const freeQuotaChatTurn = freeQuotaChatOffering(model) !== null;
          const promotionalMedia =
            promotionalOffering?.category === 'image' || promotionalOffering?.category === 'video';
          const requestMessages = promotionalMedia
            ? apiMessages.filter((message) => message.role === 'user').slice(-1)
            : promotionalOffering?.quotaProbeProtocol === 'chat'
              ? normalizePromotionalChatHistory(apiMessages)
              : apiMessages;
          latencyTrace?.markFetchIssued();
          if (!isTemporaryConversation) {
            activeRunsRef.current.expect(conversationId, request, requestId);
          }
          const response = await ownerFetch(getAuthToken)(chatCompletionEndpoint(model), {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model,
              messages: requestMessages,
              conversation_id: conversationId,
              assistant_message_id: assistantMessageId,
              assistant_parent_id: assistantParentId ?? regenerateParentId,
              user_message: questionToSave
                ? {
                    id: questionToSave.id,
                    metadata: questionToSave.metadata,
                    ...(questionToSave.parentId === undefined
                      ? {}
                      : { parent_id: questionToSave.parentId }),
                    ...(questionToSave.parentId && questionToSave.continues
                      ? { continues: true }
                      : {}),
                    ...(options.replacesMessageIds?.length
                      ? { replaces_message_ids: [...options.replacesMessageIds] }
                      : {}),
                  }
                : undefined,
              stream: true,
              [INTERACTIVE_CARD_REQUEST_KEY]: WEB_INTERACTIVE_CARD_CAPABILITY,
              [PAST_CHAT_LINKS_REQUEST_KEY]: true,
              temperature: options.temperature,
              max_tokens: options.maxTokens,
              web_search: freeQuotaChatTurn
                ? undefined
                : options.webSearch || options.research || undefined,
              search_requested: options.searchRequested || undefined,
              web_fetch: freeQuotaChatTurn ? undefined : options.webFetch || undefined,
              research: options.research || undefined,
              research_sources:
                options.research && options.researchSources
                  ? {
                      ...(options.researchSources.files ? { files: true } : {}),
                      ...(options.researchSources.allowDomains?.length
                        ? { allow_domains: options.researchSources.allowDomains }
                        : {}),
                      ...(options.researchSources.denyDomains?.length
                        ? { deny_domains: options.researchSources.denyDomains }
                        : {}),
                      ...(options.researchSources.connectors?.length
                        ? { connectors: options.researchSources.connectors }
                        : {}),
                    }
                  : undefined,
              research_resume:
                options.research && options.researchResume
                  ? {
                      sources: options.researchResume.sources.map(({ retrievedAt, ...source }) => {
                        const retrievedMs = retrievedAt ? Date.parse(retrievedAt) : Number.NaN;
                        return {
                          ...source,
                          ...(Number.isFinite(retrievedMs)
                            ? { retrieved_at: new Date(retrievedMs).toISOString() }
                            : {}),
                        };
                      }),
                      steps: options.researchResume.steps,
                      ...(options.researchResume.approvedSteps?.length
                        ? { approved_steps: options.researchResume.approvedSteps }
                        : {}),
                      ...(options.researchResume.deliverable
                        ? { deliverable: options.researchResume.deliverable }
                        : {}),
                      ...(options.researchResume.guidance
                        ? { guidance: options.researchResume.guidance }
                        : {}),
                      ...researchRunIdField(options.researchResume, options.replacesMessageIds),
                      // Sent again after an empty reply, the plan has already given way to it.
                      ...(options.researchResume.planMessageId && !retriedEmptyTurn
                        ? { plan_message_id: options.researchResume.planMessageId }
                        : {}),
                      ...(options.researchResume.retriesRun ? { retries_run: true as const } : {}),
                    }
                  : undefined,
              code_execution: options.codeExecution || undefined,
              office_creation: options.officeCreation || undefined,
              office_format: (options.officeCreation && options.officeFormat) || undefined,
              skill_name: options.skillName,
              ...turnPrivacyRequestFields(options, isTemporaryConversation),
              memory_command: options.memoryCommand,
              asked_remotely: options.askedRemotely || undefined,
              routing_profile:
                options.routingProfile && options.routingProfile !== 'auto'
                  ? options.routingProfile
                  : undefined,
              mcp_context: options.mcpContext
                ? {
                    ...(options.mcpContext.prompt ? { prompt: options.mcpContext.prompt } : {}),
                    ...(options.mcpContext.resources
                      ? {
                          resources: options.mcpContext.resources.map(({ connectorId, uri }) => ({
                            connectorId,
                            uri,
                          })),
                        }
                      : {}),
                  }
                : undefined,
              work_mode: options.workMode,
              agi_work_goal: options.workMode === 'agiwork' ? options.agiWorkGoal : undefined,
              agi_work_plan:
                options.workMode === 'agiwork' && options.agiWorkPlan?.length
                  ? { steps: options.agiWorkPlan }
                  : undefined,
              // Work starts on the goal and shows its plan as progress, as ChatGPT Work
              // does; it no longer stops for the plan to be approved first. Actions
              // that change things outside the chat still ask through the approvals
              // policy. API callers can still send agi_work_plan_approval.
              ...thinkingRequestFields({
                modelId: model,
                picked: pickedThinking,
                thinkingEnabled: thinkingPolicy.thinkingEnabled,
              }),
              effort: startsOn && !requestedEffort ? undefined : thinkingPolicy.effort,
              speed:
                thinkingState.fast &&
                useFastModeAllowanceStore.getState().allowed &&
                selectedModelMetadata?.fastTier
                  ? 'fast'
                  : undefined,
              client_timezone: getBrowserTimeZone(),
              use_prompt_cache: true,
              replays_reply_effort: true,
            }),
            signal: abortController.signal,
          });
          connectingTicker.stop();
          assertTokenOwner(getAuthToken);

          const resolvedModel = response.headers.get('X-AGI-Resolved-Model')?.trim() || model;
          if (resolvedModel !== model) {
            updateMessage(
              assistantMessageId,
              {
                model: resolvedModel,
                metadata: {
                  ...findConversationMessage(conversationId, assistantMessageId)?.metadata,
                  reasoningRequested: turnRequestsReasoning({
                    modelId: resolvedModel,
                    requestedThinking: resolveRequestedThinking(
                      resolvedModel,
                      pickedThinking,
                      requestedEffort,
                    ),
                    requestedEffort,
                  }),
                },
              },
              conversationId,
            );
          }

          if (!response.ok) {
            if (refusedToRun(response)) activeRunsRef.current.ranNothing(conversationId, request);
            throw await chatApiErrorFromResponse(response, `Request failed: ${response.status}`);
          }
          userMessageAccepted = true;
          if (questionToSave) noteMessageSaved(questionToSave.id);

          if (!isTemporaryConversation && !regenerateParentId) {
            reportTurnCommitted(Boolean(options.replacesMessageIds?.length));
          }

          surfaceTermsNotice(response);
          surfaceBillingNotice(response);
          surfaceUsageCreditsNotice(response);
          const truncatedAttachments = readAttachmentTruncationHeader(
            response.headers.get(ATTACHMENTS_TRUNCATED_HEADER),
          );
          if (truncatedAttachments.length > 0) {
            updateMessage(userMessageId, { truncatedAttachments }, conversationId);
          }

          const retriesEmptyTurn = !retriedEmptyTurn && !freeQuotaSelection(model);
          const outcome = await consumeAssistantStream({
            response,
            signal: abortController.signal,
            assistantMessageId,
            model: resolvedModel,
            conversationId,
            isTemporaryConversation,
            getAuthToken,
            retriesEmptyTurn,
            ...(turnRoute.handoffReason ? { handoffReason: turnRoute.handoffReason } : {}),
            ...(latencyTrace ? { latencyTrace } : {}),
            ...(assistantParentId ? { assistantParentId } : {}),
            renewFollowAuthority: (stale) => {
              const renewed = renewRequestOwner(
                stale,
                request,
                requestSettlements,
                renewFollowedAuthority,
              );
              if (renewed) getAuthToken = renewed;
              return renewed;
            },
            onRunHandle: (handle) => {
              if (!tokenOwnerCurrent(getAuthToken)) return;
              if (handle) {
                activeRunsRef.current.set(conversationId, {
                  ...handle,
                  assistantMessageId,
                  authority,
                  settlement: request,
                });
                // A task the caller asked for by mode gets no mode header back.
                if (options.workMode === 'agiwork') {
                  updateMessage(
                    assistantMessageId,
                    { ranAsTask: true, turnDetachable: handle.detachable },
                    conversationId,
                  );
                }
              } else {
                activeRunsRef.current.delete(conversationId);
                activeRunsRef.current.ranNothing(conversationId, request);
              }
            },
          });

          assertTokenOwner(getAuthToken);
          if (outcome.suspended && outcome.pendingCalls.length > 0) {
            if (!outcome.runHandle) {
              throw new Error('The managed agent did not return a durable run handle.');
            }
            pendingTurns.set(assistantMessageId, {
              authority: getAuthToken.authority,
              runId: outcome.runHandle.runId,
              model,
              conversationId,
              isTemporaryConversation,
              calls: outcome.pendingCalls,
              decisions: new Map(),
              resolving: false,
            });
            followRemoteApproval(assistantMessageId, getAuthToken);
            break;
          }

          if (outcome.suspended && outcome.pendingInputs.length > 0) {
            if (!outcome.runHandle) {
              throw new Error('The managed agent did not return a durable run handle.');
            }
            pendingInputTurns.set(assistantMessageId, {
              authority: getAuthToken.authority,
              runId: outcome.runHandle.runId,
              model,
              conversationId,
              isTemporaryConversation,
              calls: outcome.pendingInputs,
              responses: new Map(),
              resolving: false,
            });
            break;
          }

          // ChatGPT parity: a turn that ends with no content, no tool call and
          // no error gets one silent retry (same request, same conversation, no
          // duplicate user message) before the reader ever sees the "model
          // finished without returning a response" card.
          if (
            retriesEmptyTurn &&
            isEmptyAssistantTurn(findConversationMessage(conversationId, assistantMessageId), model)
          ) {
            retriedEmptyTurn = true;
            beginEmptyTurnRetry(
              conversationId,
              assistantMessageId,
              findConversationMessage(conversationId, assistantMessageId)?.metadata,
              updateMessage,
            );
            startStreaming(assistantMessageId, conversationId);
            setLoading(true, conversationId);
            continue;
          }

          outcome.saveEmptyTurn?.();
          break;
        }
      } catch (error) {
        latencyTrace?.cancel();
        if (!tokenOwnerCurrent(getAuthToken)) return false;
        // CAP-040: a turn interrupted by an expired session was unrecoverable.
        // The composer clears on send, so by the time the 401 came back the
        // user's text survived only as a failed turn in the transcript, sign
        // back in and you retype it.
        if (
          isSessionExpiredError(error) ||
          isPasskeyRequiredChatError(error) ||
          isTermsAcceptanceRequiredChatError(error)
        ) {
          parkUnsentDraft(conversationId, content);
          forgetUnsentQuestion(userMessageId);
        }
        if (isRunningElsewhere(error)) {
          runsElsewhere = true;
          stopStreaming(conversationId);
          setLoading(false, conversationId);
          deleteMessage(assistantMessageId, conversationId);
          // A question asked again stays where it is, and so does one the chat holds all the
          // same; any other goes back to the caller.
          const questionStays = regenerateParentId !== undefined || error.questionSaved;
          if (questionStays) {
            if (error.questionSaved) noteMessageSaved(userMessageId);
          } else {
            deleteMessage(userMessageId, conversationId);
            forgetUnsentQuestion(userMessageId);
          }
          useChatStore
            .getState()
            .setActiveLeaf(
              conversationId,
              questionStays && threadsThisWrite ? userMessageId : restoreLeafId,
            );
          if (!error.questionBeingAnswered) {
            toast.error(getVisibleErrorMessage(error), {
              id: `running-elsewhere:${conversationId}`,
            });
          }
          return questionStays;
        }
        if (isPasskeyRequiredChatError(error)) {
          window.location.assign(
            accountSecurityVerifyPageHref(`${window.location.pathname}${window.location.search}`),
          );
        }
        if (isTermsAcceptanceRequiredChatError(error)) {
          window.location.assign(
            termsAcceptancePageHref(`${window.location.pathname}${window.location.search}`),
          );
        }
        const refusedProvider =
          error instanceof ChatApiError && error.code === CHINESE_HQ_PROVIDER_NOT_OPTED_IN_CODE
            ? freeQuotaSelection(model)?.provider
            : undefined;
        if (refusedProvider) announceNamedProviderConsentRequired(refusedProvider, model);
        // The server removes the replaced rows only once nothing can refuse the
        // turn, so the caller puts them back, and checks with the server in case
        // it was the answer that was lost.
        const replacedTurnStands =
          Boolean(options.replacesMessageIds?.length) &&
          !localModel &&
          !regenerateParentId &&
          !userMessageAccepted;
        await handleStreamError(error, {
          assistantMessageId,
          model,
          conversationId,
          isTemporaryConversation,
          getAuthToken,
          setError,
          stopStreaming,
          setLoading,
          updateMessage,
          ...(questionToSave ? { userMessage: questionToSave, userMessageAccepted } : {}),
          ...(regenerateParentId && !branchesFromSibling
            ? { retriedQuestionId: regenerateParentId }
            : {}),
          ...(regenerateParentId && branchesFromSibling
            ? { variantRestore: { previousLeafId: restoreLeafId } }
            : {}),
          replacedTurnStands,
        });
        if (replacedTurnStands) {
          forgetUnsentQuestion(userMessageId);
          return false;
        }
      } finally {
        connectingTicker.stop();
        authority?.signal.removeEventListener('abort', retireTransport);
        const activeRun = activeRunsRef.current.get(conversationId);
        if (
          tokenOwnerCurrent(getAuthToken) &&
          activeRun?.settlement === request &&
          !cancellationsRef.current.has(activeRun.runId)
        ) {
          activeRunsRef.current.delete(conversationId);
        }
        endConversationRequest(conversationId, request);
        if (runsElsewhere) joinRunningTurn(conversationId);
      }
      return true;
    },
    [
      selectedModel,
      addMessage,
      deleteMessage,
      updateMessage,
      startStreaming,
      stopStreaming,
      setLoading,
      setError,
      getToken,
      beginConversationRequest,
      endConversationRequest,
      captureSessionSnapshot,
      renewFollowedAuthority,
      requestSettlements,
      joinRunningTurn,
    ],
  );

  const continueGeneration = useCallback(
    async (assistantMessageId: string, options: { conversationId?: string } = {}) => {
      const store = useChatStore.getState();
      const conversationId = options.conversationId ?? store.activeConversationId;
      const existingAuthority =
        turnAuthoritiesRef.current.get(assistantMessageId) ??
        (conversationId ? requestAuthoritiesRef.current.get(conversationId) : undefined);
      const snapshot = existingAuthority ? null : captureSessionSnapshot();
      const authority =
        existingAuthority ?? (snapshot ? createRequestAuthority(snapshot) : undefined);
      if (!authority?.isCurrent()) return;
      if (conversationId && store.streamingConversationIds.includes(conversationId)) return;
      if (conversationId && continuationClaimsRef.current.has(conversationId)) return;
      const conversationMessages = conversationId
        ? readConversationMessages(conversationId)
        : store.messages;
      const messageIndex = conversationMessages.findIndex((m) => m.id === assistantMessageId);
      const message = messageIndex >= 0 ? conversationMessages[messageIndex] : undefined;
      const resumingCard = hasResumableInteractiveCard(message);
      if (!message || (!isMessageContinuable(message) && !resumingCard)) return;

      if (!conversationId) {
        setError('No active conversation. Please create a new conversation first.');
        return;
      }
      continuationClaimsRef.current.add(conversationId);
      const request = beginConversationRequest(conversationId, assistantMessageId);
      const abortController = request.controller;
      let getAuthToken = settlementToken(
        authorityToken(authority, requestSettlements),
        request,
        requestSettlements,
      );
      let runsElsewhere = false;
      try {
        const isTemporaryConversation = Boolean(
          store.conversations.find((conversation) => conversation.id === conversationId)
            ?.isTemporary,
        );
        const model = message.model || selectedModel;
        let originUser: Message | undefined;
        for (let index = messageIndex - 1; index >= 0; index -= 1) {
          if (conversationMessages[index]?.role === 'user') {
            originUser = conversationMessages[index];
            break;
          }
        }
        const replay = originUser?.metadata?.sendReplay ?? message.metadata?.sendReplay;
        const thinkingState = useThinkingStore.getState();
        const inherited = thinkingState.byConversation[conversationId] ?? thinkingState;
        const pickedThinking = replayedThinking(model, replay) ?? inherited.enabled;
        const replayedEffort =
          replay?.thinkingEffort ??
          (replay?.thinkingEnabled === true && inherited.effort === 'none'
            ? resolveModelEffort(model, undefined)
            : (inherited.effort ?? undefined));
        const thinkingPolicy = resolveThinkingSendPolicy({
          modelId: model,
          requestedThinking: resolveRequestedThinking(model, pickedThinking, replayedEffort),
          requestedEffort: replayedEffort,
        });

        requestAuthoritiesRef.current.set(conversationId, authority);
        turnAuthoritiesRef.current.set(assistantMessageId, authority);
        ownedAuthoritiesRef.current.add(authority);
        let authToken: string;
        try {
          authToken = await getAuthToken();
        } catch {
          if (!tokenOwnerCurrent(getAuthToken) || abortController.signal.aborted) return;
          setError('Not authenticated', conversationId);
          return;
        }
        if (!tokenOwnerCurrent(getAuthToken) || abortController.signal.aborted) return;

        const apiMessages: ModelHistoryMessage[] = buildModelHistory(
          conversationMessages.slice(0, messageIndex + 1),
          { content: 'stored' },
        );
        if (!resumingCard) {
          apiMessages.push({ role: 'user', content: CONTINUE_GENERATION_INSTRUCTION });
        }

        const seedContent = message.content;
        const seedTools = message.metadata?.tools?.map((t) => ({ ...t }));
        // A Continue is a new leg: its own ending decides whether the answer
        // failed. A failure the earlier leg left would otherwise be re-saved
        // over a continuation that finished, and would mask a new one. A
        // Continue refused before it ran puts the earlier metadata back whole.
        const earlierLegMetadata = message.metadata;
        const { streamError: _earlierLegFailure, ...continuedMetadata } = earlierLegMetadata ?? {};
        const reopenedActivity = reopenedAfterFailedLeg(continuedMetadata.agentActivity);
        const priorMetadata: MessageMetadata = reopenedActivity
          ? { ...continuedMetadata, agentActivity: reopenedActivity }
          : continuedMetadata;

        updateMessage(
          assistantMessageId,
          { isStreaming: true, metadata: { ...priorMetadata, finishReason: undefined } },
          conversationId,
        );
        startStreaming(assistantMessageId, conversationId);
        setLoading(true, conversationId);
        setError(null, conversationId);

        try {
          const continuationOperationId = crypto.randomUUID();
          const hostContext = await readChatHostContext(conversationId);
          const requestId = createManagedChatIdempotencyKey({
            surface: hostContext.surface,
            purpose: 'continue',
            operationId: continuationOperationId,
          });
          const headers = await addCsrfHeaders({
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
            'X-AGI-Surface': hostContext.surface,
            [CLIENT_CAPABILITIES_REQUEST_HEADER]: PLAN_UPGRADE_CAPABILITY,
            'Idempotency-Key': requestId,
            ...hostContext.headers,
          });
          if (!isTemporaryConversation) {
            activeRunsRef.current.expect(conversationId, request, requestId);
          }
          const response = await ownerFetch(getAuthToken)(chatCompletionEndpoint(model), {
            method: 'POST',
            headers,
            body: JSON.stringify({
              model,
              messages: apiMessages,
              conversation_id: conversationId,
              assistant_message_id: assistantMessageId,
              stream: true,
              [PAST_CHAT_LINKS_REQUEST_KEY]: true,
              ...thinkingRequestFields({
                modelId: model,
                picked: pickedThinking,
                thinkingEnabled: thinkingPolicy.thinkingEnabled,
              }),
              effort:
                thinkingOnByDefault(model) && !replayedEffort ? undefined : thinkingPolicy.effort,
              use_prompt_cache: true,
              replays_reply_effort: true,
              ...turnPrivacyRequestFields(
                {
                  disabledConnectorIds: store.getDisabledConnectorIds(conversationId),
                  memoryEnabled: store.getMemoryEnabled(conversationId),
                },
                isTemporaryConversation,
              ),
            }),
            signal: abortController.signal,
          });

          if (!response.ok) {
            if (refusedToRun(response)) activeRunsRef.current.ranNothing(conversationId, request);
            throw await chatApiErrorFromResponse(response, `Request failed: ${response.status}`);
          }

          // The account just sent a turn, so whatever capacity was exhausted
          // has returned. This is the acceptance the banner waits for; nothing
          // else can prove the block has lifted.
          useChatStore.getState().setAccountUsageBlock(null);

          await consumeAssistantStream({
            response,
            signal: abortController.signal,
            assistantMessageId,
            model: response.headers.get('X-AGI-Resolved-Model')?.trim() || model,
            conversationId,
            isTemporaryConversation,
            getAuthToken,
            seedContent,
            seedTools,
            seedMetadata: priorMetadata,
            renewFollowAuthority: (stale) => {
              const renewed = renewRequestOwner(
                stale,
                request,
                requestSettlements,
                renewFollowedAuthority,
              );
              if (renewed) getAuthToken = renewed;
              return renewed;
            },
            onRunHandle: (handle) => {
              if (!tokenOwnerCurrent(getAuthToken)) return;
              if (handle) {
                activeRunsRef.current.set(conversationId, {
                  ...handle,
                  assistantMessageId,
                  authority,
                  settlement: request,
                });
              } else {
                activeRunsRef.current.delete(conversationId);
                activeRunsRef.current.ranNothing(conversationId, request);
              }
            },
          });
          assertTokenOwner(getAuthToken);
        } catch (error) {
          if (!tokenOwnerCurrent(getAuthToken)) return;
          const isAbort =
            typeof error === 'object' &&
            error !== null &&
            (error as { name?: unknown }).name === 'AbortError';
          if (isAbort) {
            updateMessage(assistantMessageId, { isStreaming: false }, conversationId);
            stopStreaming(conversationId);
            setLoading(false, conversationId);
            return;
          }

          const errorMessage = getVisibleErrorMessage(error);
          const errorCode = error instanceof ChatApiError ? error.code : undefined;

          if (isRunningElsewhere(error)) {
            runsElsewhere = true;
            updateMessage(
              assistantMessageId,
              { isStreaming: false, metadata: earlierLegMetadata },
              conversationId,
            );
            toast.error(errorMessage, { id: `running-elsewhere:${conversationId}` });
            stopStreaming(conversationId);
            setLoading(false, conversationId);
            return;
          }

          if (isFreeTrialErrorCode(errorCode)) {
            if (error instanceof ChatApiError && isOwnFreeLimit(error)) {
              useFreeTrialStore.getState().markLimitReached();
            }
            // The composer reads the reset time from the account block and
            // lifts the Free limit when it passes; without the block the
            // refusal would stay with no time on it.
            const trialBilling = useBillingStore.getState().subscription;
            const trialLimit = resolveQuotaPaywallSlot({
              code: errorCode,
              message: errorMessage,
              planTier: trialBilling?.tier,
              subscriptionSource: trialBilling?.subscription_source,
              ...(error instanceof ChatApiError && error.recovery.length > 0
                ? { recovery: error.recovery }
                : {}),
              ...(error instanceof ChatApiError && error.resetAt ? { resetAt: error.resetAt } : {}),
            });
            if (trialLimit && isAccountWideUsageBlock(trialLimit)) {
              useChatStore.getState().setAccountUsageBlock(trialLimit);
            }
            updateMessage(
              assistantMessageId,
              { isStreaming: false, metadata: earlierLegMetadata },
              conversationId,
            );
            setError(errorMessage, conversationId);
            stopStreaming(conversationId);
            setLoading(false, conversationId);
            return;
          }

          // A Continue refused by a plan limit keeps the answer as it was,
          // still continuable, with the limit card under it: no error text is
          // appended to work the person already has.
          const billing = useBillingStore.getState().subscription;
          const continueLimit = resolveQuotaPaywallSlot({
            code: errorCode,
            message: errorMessage,
            planTier: billing?.tier,
            subscriptionSource: billing?.subscription_source,
            ...(error instanceof ChatApiError && error.recovery.length > 0
              ? { recovery: error.recovery }
              : {}),
            ...(error instanceof ChatApiError && error.resetAt ? { resetAt: error.resetAt } : {}),
            ...(error instanceof ChatApiError && error.alternativeModel
              ? { alternativeModel: error.alternativeModel }
              : {}),
          });
          if (continueLimit) {
            updateMessage(
              assistantMessageId,
              {
                isStreaming: false,
                metadata: {
                  ...earlierLegMetadata,
                  paywall: { ...continueLimit, keepsPartialAnswer: true },
                },
              },
              conversationId,
            );
            if (isAccountWideUsageBlock(continueLimit)) {
              useChatStore.getState().setAccountUsageBlock(continueLimit);
            }
            stopStreaming(conversationId);
            setLoading(false, conversationId);
            return;
          }

          const interrupted = findConversationMessage(conversationId, assistantMessageId);
          const streamedSoFar = interrupted?.content ?? seedContent;
          const mergedContent = `${streamedSoFar}\n\n${assistantErrorContent(errorMessage, errorCode)}`;
          const interruptedMetadata: MessageMetadata = {
            ...priorMetadata,
            ...disclosedFallbackReason(interrupted),
            ...(errorCode ? { errorCode } : {}),
          };
          updateMessage(
            assistantMessageId,
            {
              isStreaming: false,
              content: mergedContent,
              error: true,
              metadata: interruptedMetadata,
            },
            conversationId,
          );
          setError(errorMessage, conversationId);
          if (!isTemporaryConversation) {
            void trackSettlement(
              getAuthToken,
              saveMessageToDb(
                conversationId,
                {
                  id: assistantMessageId,
                  role: 'assistant',
                  content: mergedContent,
                  model,
                  metadata: { ...interruptedMetadata, finishReason: undefined },
                },
                getAuthToken,
              ).catch((err) => {
                if (tokenOwnerCurrent(getAuthToken)) notifyPersistenceFailure('assistant', err);
              }),
            );
          }
          stopStreaming(conversationId);
          setLoading(false, conversationId);
        }
      } finally {
        const activeRun = activeRunsRef.current.get(conversationId);
        if (
          tokenOwnerCurrent(getAuthToken) &&
          activeRun?.settlement === request &&
          !cancellationsRef.current.has(activeRun.runId)
        ) {
          activeRunsRef.current.delete(conversationId);
        }
        endConversationRequest(conversationId, request);
        continuationClaimsRef.current.delete(conversationId);
        if (runsElsewhere) joinRunningTurn(conversationId);
      }
    },
    [
      selectedModel,
      updateMessage,
      startStreaming,
      stopStreaming,
      setLoading,
      setError,
      beginConversationRequest,
      endConversationRequest,
      captureSessionSnapshot,
      renewFollowedAuthority,
      requestSettlements,
      joinRunningTurn,
    ],
  );

  const isInteractiveCardResponsePending = useCallback(
    (binding: InteractiveCardResponseBinding): boolean =>
      cardResponsesRef.current.get(interactiveCardResponseKey(binding))?.isCurrent() ?? false,
    [],
  );

  const respondToInteractiveCard = useCallback(
    async (
      input: InteractiveCardResponseBinding,
      payload: InteractiveCardResponsePayload,
    ): Promise<void> => {
      if (!cardResponseRuntimeActiveRef.current) return;
      const binding = { ...input };
      const key = interactiveCardResponseKey(binding);
      if (cardResponsesRef.current.get(key)?.isCurrent()) return;
      const existingAuthority =
        turnAuthoritiesRef.current.get(binding.messageId) ??
        requestAuthoritiesRef.current.get(binding.conversationId);
      const snapshot = existingAuthority ? null : captureSessionSnapshot();
      const owner = existingAuthority ?? (snapshot ? createRequestAuthority(snapshot) : undefined);
      if (!owner?.isCurrent()) return;
      const message = findConversationMessage(binding.conversationId, binding.messageId);
      const card = message?.metadata?.interactiveCards?.find(
        (candidate) => candidate.cardId === binding.cardId,
      );
      if (!message || !card || !interactiveCardAcceptsResponse(card)) return;
      turnAuthoritiesRef.current.set(binding.messageId, owner);
      ownedAuthoritiesRef.current.add(owner);
      const authority = createRequestAuthority(
        owner.session,
        () => cardResponseRuntimeActiveRef.current && owner.isCurrent(),
      );
      ownedAuthoritiesRef.current.add(authority);
      cardResponsesRef.current.set(key, authority);
      refreshCardResponses((revision) => revision + 1);
      patchInteractiveCardSubmissionError(binding, undefined);

      try {
        const body = JSON.stringify({
          conversation_id: binding.conversationId,
          message_id: binding.messageId,
          card_id: binding.cardId,
          response: payload,
        } satisfies InteractiveCardResponseRequest);
        const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
        authority.assertCurrent();
        const response = await authority.fetch(INTERACTIVE_CARD_RESPONSE_PATH, {
          method: 'POST',
          headers,
          body,
        });
        authority.assertCurrent();
        if (!response.ok) {
          throw new Error(`Interactive card response rejected with ${response.status}`);
        }
        const decoded: unknown = await response.json();
        authority.assertCurrent();
        const settled = parseInteractiveCardDelta(decoded);
        if (
          !settled?.recognized ||
          settled.cardId !== binding.cardId ||
          settled.kind !== card.kind
        ) {
          throw new Error('Interactive card response returned a card that failed validation');
        }
        const currentMessage = findConversationMessage(binding.conversationId, binding.messageId);
        if (!currentMessage) return;
        useChatStore.getState().updateMessage(
          binding.messageId,
          {
            metadata: {
              ...currentMessage.metadata,
              interactiveCards: (currentMessage.metadata?.interactiveCards ?? []).map(
                (candidate) => (candidate.cardId === settled.cardId ? settled : candidate),
              ),
            },
          },
          binding.conversationId,
        );
      } catch (error) {
        if (!authority.isCurrent()) return;
        logger.error('[useChatStream] Interactive card response failed', error);
        toast.error(INTERACTIVE_CARD_RESPONSE_FAILURE_MESSAGE);
        patchInteractiveCardSubmissionError(binding, INTERACTIVE_CARD_RESPONSE_FAILURE_MESSAGE);
      } finally {
        const current = authority.isCurrent();
        if (cardResponsesRef.current.get(key) === authority) {
          cardResponsesRef.current.delete(key);
          if (current) refreshCardResponses((revision) => revision + 1);
        }
        ownedAuthoritiesRef.current.delete(authority);
        authority.retire();
      }
    },
    [captureSessionSnapshot],
  );

  const requestAnswerUiMessage = useCallback(
    async (
      binding: InteractiveCardResponseBinding,
      actionId: string,
      values: Record<string, AnswerUiValue>,
    ): Promise<string | null> => {
      if (!cardResponseRuntimeActiveRef.current) return null;
      const snapshot = captureSessionSnapshot();
      if (!snapshot) return null;
      const authority = createRequestAuthority(
        snapshot,
        () => cardResponseRuntimeActiveRef.current,
      );
      ownedAuthoritiesRef.current.add(authority);
      try {
        const headers = await addCsrfHeaders({ 'Content-Type': 'application/json' });
        const response = await authority.fetch(INTERACTIVE_CARD_RESPONSE_PATH, {
          method: 'POST',
          headers,
          body: JSON.stringify({
            conversation_id: binding.conversationId,
            message_id: binding.messageId,
            card_id: binding.cardId,
            response: { kind: 'message', action_id: actionId, values },
          } satisfies InteractiveCardResponseRequest),
        });
        if (!response.ok) {
          throw new Error(`Answer UI message rejected with ${response.status}`);
        }
        const decoded: unknown = await response.json();
        authority.assertCurrent();
        return AnswerUiMessageResponseSchema.parse(decoded).message;
      } catch (error) {
        if (!authority.isCurrent()) return null;
        throw error;
      } finally {
        ownedAuthoritiesRef.current.delete(authority);
        authority.retire();
      }
    },
    [captureSessionSnapshot],
  );

  const resumeInteractiveCardTurn = useCallback(
    async (assistantMessageId: string, options: { force?: boolean } = {}): Promise<void> => {
      const store = useChatStore.getState();
      const conversationId = store.activeConversationId;
      if (!conversationId) return;
      if (requestSettlements.isBusyWithOtherMessage(conversationId, assistantMessageId)) return;
      const existingAuthority =
        turnAuthoritiesRef.current.get(assistantMessageId) ??
        requestAuthoritiesRef.current.get(conversationId);
      const snapshot = existingAuthority ? null : captureSessionSnapshot();
      const authority =
        existingAuthority ?? (snapshot ? createRequestAuthority(snapshot) : undefined);
      if (!authority?.isCurrent()) return;
      requestAuthoritiesRef.current.set(conversationId, authority);
      turnAuthoritiesRef.current.set(assistantMessageId, authority);
      ownedAuthoritiesRef.current.add(authority);
      const message = findConversationMessage(conversationId, assistantMessageId);
      if (!message || !hasResumableInteractiveCard(message)) return;
      if (message.metadata?.interactiveCardsResumed && !options.force) return;

      const request = beginConversationRequest(conversationId, assistantMessageId);
      const getAuthToken = settlementToken(
        authorityToken(authority, requestSettlements),
        request,
        requestSettlements,
      );
      try {
        const nextMetadata: MessageMetadata = {
          ...message.metadata,
          interactiveCardsResumed: true,
        };
        updateMessage(assistantMessageId, { metadata: nextMetadata }, conversationId);

        const isTemporaryConversation = Boolean(
          store.conversations.find((conversation) => conversation.id === conversationId)
            ?.isTemporary,
        );
        if (!isTemporaryConversation) {
          try {
            const token = await getAuthToken();
            if (token) {
              await saveMessageToDb(
                conversationId,
                {
                  id: assistantMessageId,
                  role: 'assistant',
                  content: message.content || EMPTY_KEPT_ASSISTANT_CONTENT,
                  model: message.model,
                  metadata: nextMetadata,
                },
                getAuthToken,
              );
            }
          } catch (error) {
            if (tokenOwnerCurrent(getAuthToken)) notifyPersistenceFailure('assistant', error);
          }
        }

        if (tokenOwnerCurrent(getAuthToken) && !request.controller.signal.aborted) {
          await continueGeneration(assistantMessageId, { conversationId });
        }
      } finally {
        request.finish();
      }
    },
    [
      continueGeneration,
      updateMessage,
      captureSessionSnapshot,
      beginConversationRequest,
      requestSettlements,
    ],
  );

  const stopGeneration = useCallback(
    (conversationId?: string) => {
      const targetConversationId = conversationId ?? useChatStore.getState().activeConversationId;
      if (!targetConversationId) return;

      const leftRun = leftRunsRef.current.get(targetConversationId);
      let authority =
        activeRunsRef.current.get(targetConversationId)?.authority ??
        (leftRun?.settlement?.isCurrent()
          ? leftRun.authority
          : requestAuthoritiesRef.current.get(targetConversationId));
      if (authority && !authority.isCurrent()) {
        authority = renewFollowedAuthority(targetConversationId, authority) ?? undefined;
        if (!authority) return;
      }
      const activeRun = activeRunsRef.current.get(targetConversationId);
      if (activeRun && !authority) return;
      if (activeRun && cancellationsRef.current.get(activeRun.runId) === 'pending') return;
      const version = invalidateRecovery(targetConversationId);
      const ownerVersion = ownerVersionRef.current;
      abortConversation(targetConversationId);
      trackProductEvent('generation_stopped');
      stopStreaming(targetConversationId);

      if (activeRun) {
        endStepsLeftBehind(activeRun.runId);
        cancellationsRef.current.set(activeRun.runId, 'pending');
        const client = createManagedCloudAgentRunClient({
          getAuthToken: authority!.getToken,
          fetchImpl: authority!.fetch,
          decorateMutationHeaders: addCsrfHeaders,
        });
        setLoading(true, targetConversationId);
        if (activeRun.assistantMessageId)
          beginStreamPhase(activeRun.assistantMessageId, 'stopping');
        const ownsCancellation = (): boolean =>
          authority!.isCurrent() &&
          ownerVersionRef.current === ownerVersion &&
          recoveryVersionsRef.current.get(targetConversationId) === version;
        const isCurrentRun = (): boolean =>
          ownsCancellation() && activeRunsRef.current.get(targetConversationId) === activeRun;
        void cancelCloudRunAndConfirm(client, activeRun.runId)
          .then((stopped) => {
            if (!isCurrentRun()) return;
            if (stopped) {
              activeRunsRef.current.delete(targetConversationId);
              cancellationsRef.current.delete(activeRun.runId);
            } else {
              cancellationsRef.current.set(activeRun.runId, 'unconfirmed');
            }
            setLoading(!stopped, targetConversationId);
            if (!stopped) {
              toast.error(CLOUD_STOP_UNCONFIRMED_MESSAGE);
            }
          })
          .catch(() => {
            if (!isCurrentRun()) return;
            cancellationsRef.current.set(activeRun.runId, 'unconfirmed');
            setLoading(true, targetConversationId);
            toast.error(CLOUD_STOP_FAILED_MESSAGE);
          })
          .finally(() => {
            if (ownsCancellation() && cancellationsRef.current.get(activeRun.runId) === 'pending') {
              cancellationsRef.current.delete(activeRun.runId);
            }
            // A waiting message can start the next turn first; only a later stop of this same
            // message keeps the phase it began.
            const run = activeRunsRef.current.get(targetConversationId);
            const stoppedAgain =
              run !== activeRun && run?.assistantMessageId === activeRun.assistantMessageId;
            if (
              activeRun.assistantMessageId &&
              ownerVersionRef.current === ownerVersion &&
              !stoppedAgain
            ) {
              endStreamPhase(activeRun.assistantMessageId, 'stopping');
            }
          });
        return;
      }
      setLoading(false, targetConversationId);
      const requestId = activeRunsRef.current.abandon(targetConversationId);
      if (stopServerTurn({ kind: 'chat', id: targetConversationId }) || !requestId) return;
      const session = captureSessionSnapshot();
      if (!session) return;
      // One of its own: the next message of the chat retires the one the stopped send had.
      const lookup = createRequestAuthority(session);
      void cancelRunOfStoppedSend(
        createManagedCloudAgentRunClient({
          getAuthToken: lookup.getToken,
          fetchImpl: lookup.fetch,
          decorateMutationHeaders: addCsrfHeaders,
        }),
        requestId,
      )
        .catch(() => {
          if (lookup.isCurrent()) toast.error(CLOUD_STOP_UNCONFIRMED_MESSAGE);
        })
        .finally(() => lookup.retire());
    },
    [
      stopStreaming,
      setLoading,
      abortConversation,
      invalidateRecovery,
      renewFollowedAuthority,
      captureSessionSnapshot,
    ],
  );

  // A page holds several of these, and only the one that started a turn can end it: another would
  // mark it stopped and leave it running.
  useEffect(
    () =>
      onAppCommand('stop-running-turns', () => {
        const { streamingConversationIds, loadingConversationIds } = useChatStore.getState();
        const working = new Set([...streamingConversationIds, ...loadingConversationIds]);
        const own = new Set([
          ...abortControllersRef.current.keys(),
          ...[...activeRunsRef.current.keys()].filter((id) => working.has(id)),
        ]);
        for (const conversationId of own) stopGeneration(conversationId);
      }),
    [stopGeneration],
  );

  const steerActiveTurn = useCallback(
    async (conversationId: string, message: string): Promise<string | null> => {
      const activeRun = activeRunsRef.current.get(conversationId);
      const authority = activeRun?.authority ?? requestAuthoritiesRef.current.get(conversationId);
      if (!authority?.isCurrent()) return null;
      if (!activeRun) return null;
      const client = createManagedCloudAgentRunClient({
        getAuthToken: authority.getToken,
        fetchImpl: authority.fetch,
        decorateMutationHeaders: addCsrfHeaders,
      });
      const { steer } = await client.steerRun(activeRun.runId, message);
      authority.assertCurrent();
      return steer.id;
    },
    [],
  );

  return {
    sendMessage,
    stopGeneration,
    continueGeneration,
    resumeInteractiveCardTurn,
    respondToInteractiveCard,
    isInteractiveCardResponsePending,
    requestAnswerUiMessage,
    resolveToolApproval,
    resolveToolInput,
    steerActiveTurn,
    isStreaming,
  };
}

export function useResolveToolApproval(
  sharedAbortControllers: MutableRefObject<Map<string, AbortController>>,
  sharedRequests?: ChatRequestSettlements,
  trackRun?: TrackResumedRun,
  renewAuthority?: RenewAuthority,
): UseChatStreamReturn['resolveToolApproval'] {
  const captureSessionSnapshot = useSessionSnapshot();
  const abortControllers = sharedAbortControllers;
  const ownRequests = useRef<ChatRequestSettlements | null>(null);
  if (!sharedRequests && !ownRequests.current) {
    ownRequests.current = createChatRequestSettlements(abortControllers.current);
  }
  const requests = sharedRequests ?? ownRequests.current!;
  useEffect(
    () => () => {
      if (!sharedRequests) requests.dispose();
    },
    [requests, sharedRequests],
  );

  return useCallback(
    async function resolveToolApproval(
      assistantMessageId: string,
      toolCallId: string,
      decision: ToolApprovalDecision,
      guidance?: string,
    ): Promise<void> {
      const store = useChatStore.getState();
      const {
        startStreaming,
        stopStreaming,
        setLoading,
        setError,
        updateMessage,
        updateToolEntry,
      } = store;

      if (expiredPausedTurnIds.has(assistantMessageId)) return;
      const turn = pendingTurns.get(assistantMessageId) ?? restorePendingTurn(assistantMessageId);
      if (!turn || turn.resolving) return;
      if (!turn.calls.some((c) => c.toolCallId === toolCallId)) return;
      if (expireIfSuperseded(turn, assistantMessageId, requests)) return;
      const authority = bindPendingTurnAuthority(turn, captureSessionSnapshot);
      if (!authority) return;

      const request = requests.begin(turn.conversationId, assistantMessageId);
      const abortController = request.controller;
      try {
        markPausedAnswerUnsent(assistantMessageId, false);
        turn.decisions.set(toolCallId, decision);
        const trimmedGuidance = guidance?.trim();
        if (trimmedGuidance) {
          turn.guidance = turn.guidance
            ? `${turn.guidance}\n\n${trimmedGuidance}`
            : trimmedGuidance;
        }

        updateToolEntry(
          assistantMessageId,
          toolCallId,
          { approved: isApprovingToolDecision(decision), requiresApproval: true },
          turn.conversationId,
        );

        const selectedMessage = findConversationMessage(turn.conversationId, assistantMessageId);
        const selectedMetadata: MessageMetadata = {
          ...selectedMessage?.metadata,
          cloudApproval: projectPendingTurn(turn),
        };
        updateMessage(assistantMessageId, { metadata: selectedMetadata }, turn.conversationId);

        const accountToken = authorityToken(authority, requests);
        let getAuthToken = settlementToken(accountToken, request, requests);
        if (
          turn.decisions.size < turn.calls.length &&
          !turn.isTemporaryConversation &&
          selectedMessage
        ) {
          await saveMessageToDb(
            turn.conversationId,
            {
              id: assistantMessageId,
              role: selectedMessage.role,
              content: selectedMessage.content || EMPTY_KEPT_ASSISTANT_CONTENT,
              model: selectedMessage.model ?? turn.model,
              metadata: selectedMetadata,
            },
            getAuthToken,
          ).catch((error) => notifyPersistenceFailure('assistant', error));
        }

        if (!tokenOwnerCurrent(getAuthToken)) return;
        if (turn.decisions.size < turn.calls.length) {
          followRemoteApproval(assistantMessageId, getAuthToken);
          return;
        }
        if (turn.resolving) return;
        turn.resolving = true;

        for (const call of turn.calls) {
          const callDecision = turn.decisions.get(call.toolCallId) ?? 'rejected';
          updateToolEntry(
            assistantMessageId,
            call.toolCallId,
            {
              approved: isApprovingToolDecision(callDecision),
              status: isApprovingToolDecision(callDecision) ? 'running' : 'failed',
              requiresApproval: false,
              ...(callDecision === 'rejected'
                ? {
                    error: 'You denied this tool.',
                    result: 'The user denied permission to run this tool.',
                  }
                : {}),
            },
            turn.conversationId,
          );
        }

        const restoreApprovalControls = async () => {
          if (!tokenOwnerCurrent(getAuthToken)) return;
          turn.resolving = false;
          turn.decisions.clear();
          delete turn.guidance;
          markPausedAnswerUnsent(assistantMessageId, true);
          for (const call of turn.calls) {
            updateToolEntry(
              assistantMessageId,
              call.toolCallId,
              {
                approved: undefined,
                status: 'awaiting_approval',
                requiresApproval: true,
                error: undefined,
                result: undefined,
              },
              turn.conversationId,
            );
          }
          const message = findConversationMessage(turn.conversationId, assistantMessageId);
          const metadata: MessageMetadata = {
            ...message?.metadata,
            cloudApproval: projectPendingTurn(turn),
          };
          updateMessage(assistantMessageId, { metadata, isStreaming: false }, turn.conversationId);
          if (!turn.isTemporaryConversation && message) {
            await saveMessageToDb(
              turn.conversationId,
              {
                id: assistantMessageId,
                role: message.role,
                content: message.content || EMPTY_KEPT_ASSISTANT_CONTENT,
                model: message.model ?? turn.model,
                metadata,
              },
              getAuthToken,
            ).catch((error) => notifyPersistenceFailure('assistant', error));
          }
          if (tokenOwnerCurrent(getAuthToken))
            followRemoteApproval(assistantMessageId, getAuthToken);
        };

        const closeAnsweredApprovalTurn = async (reason: string) => {
          if (!tokenOwnerCurrent(getAuthToken)) return;
          pendingTurns.delete(assistantMessageId);
          for (const call of turn.calls) {
            updateToolEntry(
              assistantMessageId,
              call.toolCallId,
              { status: 'failed', requiresApproval: false, error: reason },
              turn.conversationId,
            );
          }
          const message = findConversationMessage(turn.conversationId, assistantMessageId);
          const { cloudApproval: _answered, ...metadata } = message?.metadata ?? {};
          updateMessage(assistantMessageId, { metadata, isStreaming: false }, turn.conversationId);
          if (turn.isTemporaryConversation || !message) return;
          await saveMessageToDb(
            turn.conversationId,
            {
              id: assistantMessageId,
              role: message.role,
              content: message.content || EMPTY_KEPT_ASSISTANT_CONTENT,
              model: message.model ?? turn.model,
              metadata,
            },
            getAuthToken,
          ).catch((error) => notifyPersistenceFailure('assistant', error));
        };

        let authToken: string;
        try {
          authToken = await getAuthToken();
        } catch {
          if (!tokenOwnerCurrent(getAuthToken)) return;
          await restoreApprovalControls();
          if (!tokenOwnerCurrent(getAuthToken)) return;
          if (!abortController.signal.aborted)
            setError('Your session has expired. Please sign in again.', turn.conversationId);
          return;
        }

        if (!tokenOwnerCurrent(getAuthToken)) return;
        if (abortController.signal.aborted) {
          await restoreApprovalControls();
          return;
        }

        const assistantMessage = findConversationMessage(turn.conversationId, assistantMessageId);
        const assistantContent = assistantMessage?.content ?? '';
        const seedTools = assistantMessage?.metadata?.tools;
        const toolApprovals = turn.calls.map((c) => {
          const mailHash = seedTools?.find((tool) => tool.toolCallId === c.toolCallId)
            ?.approvalRequest?.mail?.hash;
          return {
            tool_call_id: c.toolCallId,
            decision: turn.decisions.get(c.toolCallId) ?? 'rejected',
            ...(c.actionHash ? { action_hash: c.actionHash } : {}),
            ...(mailHash ? { mail_hash: mailHash } : {}),
          };
        });

        startStreaming(assistantMessageId, turn.conversationId);
        setLoading(true, turn.conversationId);
        setError(null, turn.conversationId);

        let answered = false;
        const endRun = trackRun?.(turn.conversationId, {
          runId: turn.runId,
          assistantMessageId,
          authority,
          settlement: request,
        });
        try {
          const resumeOperationId = crypto.randomUUID();
          const hostContext = await readChatHostContext(turn.conversationId);
          const headers = await addCsrfHeaders({
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
            'X-AGI-Surface': hostContext.surface,
            'Idempotency-Key': createManagedChatIdempotencyKey({
              surface: hostContext.surface,
              purpose: 'tool-resume',
              operationId: resumeOperationId,
            }),
            ...hostContext.headers,
          });
          const response = await ownerFetch(getAuthToken)(TOOL_APPROVAL_RESUME_PATH, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              run_id: turn.runId,
              tool_approvals: toolApprovals,
              ...(turn.guidance ? { guidance: turn.guidance } : {}),
            }),
            signal: abortController.signal,
          });
          answered = true;

          if (!response.ok) {
            throw await chatApiErrorFromResponse(response, `Resume failed: ${response.status}`);
          }

          const outcome = await consumeAssistantStream({
            response,
            signal: abortController.signal,
            assistantMessageId,
            model: response.headers.get('X-AGI-Resolved-Model')?.trim() || turn.model,
            conversationId: turn.conversationId,
            isTemporaryConversation: turn.isTemporaryConversation,
            getAuthToken,
            seedContent: assistantContent,
            seedMetadata: assistantMessage?.metadata ?? {},
            seedTools: seedTools ? seedTools.map((t) => ({ ...t })) : undefined,
            renewFollowAuthority: (stale) => {
              const renewed = renewRequestOwner(stale, request, requests, renewAuthority);
              if (renewed) getAuthToken = renewed;
              return renewed;
            },
          });

          assertTokenOwner(getAuthToken);
          if (outcome.suspended && outcome.pendingCalls.length > 0) {
            if (!outcome.runHandle) {
              throw new Error('The managed agent continuation lost its durable run handle.');
            }
            pendingTurns.set(assistantMessageId, {
              authority: getAuthToken.authority,
              runId: outcome.runHandle.runId,
              model: turn.model,
              conversationId: turn.conversationId,
              isTemporaryConversation: turn.isTemporaryConversation,
              calls: outcome.pendingCalls,
              decisions: new Map(),
              resolving: false,
            });
            followRemoteApproval(assistantMessageId, getAuthToken);
          } else {
            pendingTurns.delete(assistantMessageId);
          }
          if (outcome.suspended && outcome.pendingInputs.length > 0) {
            if (!outcome.runHandle) {
              throw new Error('The managed agent continuation lost its durable run handle.');
            }
            pendingInputTurns.set(assistantMessageId, {
              authority: getAuthToken.authority,
              runId: outcome.runHandle.runId,
              model: turn.model,
              conversationId: turn.conversationId,
              isTemporaryConversation: turn.isTemporaryConversation,
              calls: outcome.pendingInputs,
              responses: new Map(),
              resolving: false,
            });
          }
        } catch (error) {
          if (!tokenOwnerCurrent(getAuthToken)) return;
          if (error instanceof ChatApiError) {
            const answeredElsewhere =
              error.status !== undefined && ANSWERED_APPROVAL_STATUSES.has(error.status);
            // The refusal may be about this turn's own earlier answer, sent on a
            // connection that dropped before the reply. The run says which it was.
            const refusedOwnAnswer = answeredElsewhere && turn.answerUnconfirmed === true;
            delete turn.answerUnconfirmed;
            if (answeredElsewhere && !refusedOwnAnswer) {
              await closeAnsweredApprovalTurn(getVisibleErrorMessage(error));
            } else {
              await restoreApprovalControls();
            }
            if (!tokenOwnerCurrent(getAuthToken)) return;
            setError(getVisibleErrorMessage(error), turn.conversationId);
            stopStreaming(turn.conversationId);
            setLoading(false, turn.conversationId);
            return;
          }
          if (!answered && !abortController.signal.aborted) {
            turn.answerUnconfirmed = true;
            await restoreApprovalControls();
            if (!tokenOwnerCurrent(getAuthToken)) return;
            stopStreaming(turn.conversationId);
            setLoading(false, turn.conversationId);
            return;
          }
          pendingTurns.delete(assistantMessageId);
          await handleStreamError(error, {
            assistantMessageId,
            model: turn.model,
            conversationId: turn.conversationId,
            isTemporaryConversation: turn.isTemporaryConversation,
            getAuthToken,
            setError,
            stopStreaming,
            setLoading,
            updateMessage,
          });
        } finally {
          endRun?.();
          if (abortControllers.current.get(turn.conversationId) === abortController) {
            abortControllers.current.delete(turn.conversationId);
          }
        }
      } finally {
        request.finish();
      }
    },
    [abortControllers, captureSessionSnapshot, renewAuthority, requests, trackRun],
  );
}

const INACTIVE_INPUT_STATUSES = new Set([404, 410]);
const ANSWERED_APPROVAL_STATUSES = new Set([404, 409, 410]);

function useResolveToolInput(
  sharedAbortControllers: MutableRefObject<Map<string, AbortController>>,
  requests: ChatRequestSettlements,
  trackRun: TrackResumedRun,
  renewAuthority: RenewAuthority,
): UseChatStreamReturn['resolveToolInput'] {
  const captureSessionSnapshot = useSessionSnapshot();
  const abortControllers = sharedAbortControllers;

  return useCallback(
    async function resolveToolInput(
      assistantMessageId: string,
      toolCallId: string,
      inputResponses: Record<string, unknown>,
    ): Promise<boolean> {
      const store = useChatStore.getState();
      const {
        startStreaming,
        stopStreaming,
        setLoading,
        setError,
        updateMessage,
        updateToolEntry,
      } = store;

      if (expiredPausedTurnIds.has(assistantMessageId)) return false;
      const turn =
        pendingInputTurns.get(assistantMessageId) ?? restorePendingInputTurn(assistantMessageId);
      if (!turn || turn.resolving) return false;
      if (!turn.calls.some((call) => call.toolCallId === toolCallId)) return false;
      if (expireIfSuperseded(turn, assistantMessageId, requests)) return false;
      const authority = bindPendingTurnAuthority(turn, captureSessionSnapshot);
      if (!authority) return false;

      turn.responses.set(toolCallId, inputResponses);
      if (turn.responses.size < turn.calls.length) return true;
      const request = requests.begin(turn.conversationId, assistantMessageId);
      const abortController = request.controller;
      try {
        markPausedAnswerUnsent(assistantMessageId, false);
        turn.resolving = true;

        for (const call of turn.calls) {
          updateToolEntry(
            assistantMessageId,
            call.toolCallId,
            { status: 'running', inputRequests: undefined },
            turn.conversationId,
          );
        }

        const accountToken = authorityToken(authority, requests);
        let getAuthToken = settlementToken(accountToken, request, requests);

        const restoreInputControls = () => {
          if (!tokenOwnerCurrent(getAuthToken)) return;
          turn.resolving = false;
          turn.responses.clear();
          markPausedAnswerUnsent(assistantMessageId, true);
          for (const call of turn.calls) {
            updateToolEntry(
              assistantMessageId,
              call.toolCallId,
              { status: 'awaiting_input', inputRequests: call.inputRequests },
              turn.conversationId,
            );
          }
          updateMessage(assistantMessageId, { isStreaming: false }, turn.conversationId);
        };

        const closeInactiveTurn = async (reason: string) => {
          if (!tokenOwnerCurrent(getAuthToken)) return;
          pendingInputTurns.delete(assistantMessageId);
          for (const call of turn.calls) {
            updateToolEntry(
              assistantMessageId,
              call.toolCallId,
              { status: 'failed', error: reason, inputRequests: undefined },
              turn.conversationId,
            );
          }
          updateMessage(assistantMessageId, { isStreaming: false }, turn.conversationId);
          const message = findConversationMessage(turn.conversationId, assistantMessageId);
          if (turn.isTemporaryConversation || !message) return;
          await saveMessageToDb(
            turn.conversationId,
            {
              id: assistantMessageId,
              role: message.role,
              content: message.content || EMPTY_KEPT_ASSISTANT_CONTENT,
              model: message.model ?? turn.model,
              ...(message.metadata ? { metadata: message.metadata } : {}),
            },
            getAuthToken,
          ).catch((error) => notifyPersistenceFailure('assistant', error));
        };

        let authToken: string;
        try {
          authToken = await getAuthToken();
        } catch {
          if (!tokenOwnerCurrent(getAuthToken)) return false;
          restoreInputControls();
          if (!abortController.signal.aborted)
            setError('Your session has expired. Please sign in again.', turn.conversationId);
          return false;
        }

        if (!tokenOwnerCurrent(getAuthToken)) return false;
        if (abortController.signal.aborted) {
          restoreInputControls();
          return false;
        }

        const assistantMessage = findConversationMessage(turn.conversationId, assistantMessageId);
        const seedTools = assistantMessage?.metadata?.tools;
        const resumeRequest: ToolInputResumeRequest = {
          run_id: turn.runId,
          tool_inputs: turn.calls.map((call) => ({
            tool_call_id: call.toolCallId,
            input_responses: turn.responses.get(call.toolCallId) ?? {},
          })),
        };

        startStreaming(assistantMessageId, turn.conversationId);
        setLoading(true, turn.conversationId);
        setError(null, turn.conversationId);

        let answered = false;
        const endRun = trackRun(turn.conversationId, {
          runId: turn.runId,
          assistantMessageId,
          authority,
          settlement: request,
        });
        try {
          const hostContext = await readChatHostContext(turn.conversationId);
          const headers = await addCsrfHeaders({
            'Content-Type': 'application/json',
            Authorization: `Bearer ${authToken}`,
            'X-AGI-Surface': hostContext.surface,
            'Idempotency-Key': createManagedChatIdempotencyKey({
              surface: hostContext.surface,
              purpose: 'tool-resume',
              operationId: crypto.randomUUID(),
            }),
            ...hostContext.headers,
          });
          const response = await ownerFetch(getAuthToken)(TOOL_INPUT_RESUME_PATH, {
            method: 'POST',
            headers,
            body: JSON.stringify(resumeRequest),
            signal: abortController.signal,
          });
          answered = true;

          if (!response.ok) {
            throw await chatApiErrorFromResponse(response, `Resume failed: ${response.status}`);
          }

          const settled = await consumeAssistantStream({
            response,
            signal: abortController.signal,
            assistantMessageId,
            model: response.headers.get('X-AGI-Resolved-Model')?.trim() || turn.model,
            conversationId: turn.conversationId,
            isTemporaryConversation: turn.isTemporaryConversation,
            getAuthToken,
            seedContent: assistantMessage?.content ?? '',
            seedMetadata: assistantMessage?.metadata ?? {},
            ...(seedTools ? { seedTools: seedTools.map((tool) => ({ ...tool })) } : {}),
            renewFollowAuthority: (stale) => {
              const renewed = renewRequestOwner(stale, request, requests, renewAuthority);
              if (renewed) getAuthToken = renewed;
              return renewed;
            },
          });

          assertTokenOwner(getAuthToken);
          const pendingCalls = settled.suspended ? settled.pendingCalls : [];
          const pendingInputs = settled.suspended ? settled.pendingInputs : [];
          const runId = settled.runHandle?.runId;
          if (!runId && (pendingCalls.length > 0 || pendingInputs.length > 0)) {
            throw new Error('The managed agent continuation lost its durable run handle.');
          }
          if (runId && pendingCalls.length > 0) {
            pendingTurns.set(assistantMessageId, {
              authority: getAuthToken.authority,
              runId,
              model: turn.model,
              conversationId: turn.conversationId,
              isTemporaryConversation: turn.isTemporaryConversation,
              calls: pendingCalls,
              decisions: new Map(),
              resolving: false,
            });
            followRemoteApproval(assistantMessageId, getAuthToken);
          }
          if (runId && pendingInputs.length > 0) {
            pendingInputTurns.set(assistantMessageId, {
              authority: getAuthToken.authority,
              runId,
              model: turn.model,
              conversationId: turn.conversationId,
              isTemporaryConversation: turn.isTemporaryConversation,
              calls: pendingInputs,
              responses: new Map(),
              resolving: false,
            });
          } else {
            pendingInputTurns.delete(assistantMessageId);
          }
          return true;
        } catch (error) {
          if (!tokenOwnerCurrent(getAuthToken)) return false;
          if (error instanceof ChatApiError) {
            if (error.status !== undefined && INACTIVE_INPUT_STATUSES.has(error.status)) {
              await closeInactiveTurn(getVisibleErrorMessage(error));
            } else {
              restoreInputControls();
            }
            if (!tokenOwnerCurrent(getAuthToken)) return false;
            setError(getVisibleErrorMessage(error), turn.conversationId);
            stopStreaming(turn.conversationId);
            setLoading(false, turn.conversationId);
            return false;
          }
          if (!answered && !abortController.signal.aborted) {
            restoreInputControls();
            stopStreaming(turn.conversationId);
            setLoading(false, turn.conversationId);
            return false;
          }
          pendingInputTurns.delete(assistantMessageId);
          await handleStreamError(error, {
            assistantMessageId,
            model: turn.model,
            conversationId: turn.conversationId,
            isTemporaryConversation: turn.isTemporaryConversation,
            getAuthToken,
            setError,
            stopStreaming,
            setLoading,
            updateMessage,
          });
          return false;
        } finally {
          endRun();
          if (abortControllers.current.get(turn.conversationId) === abortController) {
            abortControllers.current.delete(turn.conversationId);
          }
        }
      } finally {
        request.finish();
      }
    },
    [abortControllers, captureSessionSnapshot, renewAuthority, requests, trackRun],
  );
}

/**
 * A new chat whose first create failed keeps that question on screen, and the
 * model reads it as history, but no conversation existed to save it in. Once a
 * later send creates the conversation, those rows are written ahead of the turn
 * so the saved chat is the one the reader saw and the model answered.
 */
async function saveUnsentQuestions(
  conversationId: string,
  turnMessageIds: readonly string[],
  getAuthToken: AuthTokenProvider,
): Promise<void> {
  const unsent = readConversationMessages(conversationId).filter(
    (message) =>
      !turnMessageIds.includes(message.id) &&
      (message.role === 'user' || message.role === 'assistant'),
  );
  for (const message of unsent) {
    try {
      await saveMessageToDb(
        conversationId,
        {
          id: message.id,
          role: message.role,
          content: message.content,
          ...(message.model ? { model: message.model } : {}),
          ...(message.metadata ? { metadata: message.metadata } : {}),
        },
        getAuthToken,
      );
    } catch (error) {
      // The question being sent now is still the reader's to have answered.
      notifyPersistenceFailure(message.role === 'user' ? 'user' : 'assistant', error);
      return;
    }
  }
}

interface StreamErrorContext {
  assistantMessageId: string;
  model: string;
  conversationId: string;
  isTemporaryConversation: boolean;
  userMessage?: {
    id: string;
    content: string;
    metadata?: MessageMetadata;
    parentId?: string | null;
    continues?: boolean;
  };
  /** The completions route answered, so it has already saved the user message. */
  userMessageAccepted?: boolean;
  /** The saved question a Retry sent again, when nothing had answered it yet. */
  retriedQuestionId?: string;
  getAuthToken: AuthTokenProvider;
  setError: (message: string | null, conversationId?: string) => void;
  stopStreaming: (conversationId?: string) => void;
  setLoading: (loading: boolean, conversationId?: string) => void;
  updateMessage: (id: string, updates: Partial<Message>, conversationId?: string) => void;
  /**
   * Present only for a turn that created a sibling. A variant that produced
   * nothing has no reason to exist: the answer it was going to sit beside is
   * still there, so the placeholder goes and the path returns to the leaf named
   * here rather than leaving "Error: …" behind a pager. Partial content is kept
   *, a half-written variant is still something the reader can page back to.
   */
  variantRestore?: { previousLeafId: string | null };
  /** The turn this one was to replace stays, so nothing of this one is kept or saved. */
  replacedTurnStands?: boolean;
}

function readRetriedQuestion(
  conversationId: string,
  questionId: string | undefined,
): StreamErrorContext['userMessage'] {
  if (!questionId) return undefined;
  return readConversationRows(conversationId).find(
    (row) => row.id === questionId && row.role === 'user',
  );
}

async function handleStreamError(error: unknown, ctx: StreamErrorContext): Promise<void> {
  if (!tokenOwnerCurrent(ctx.getAuthToken)) return;
  if (error instanceof DeviceStepTurnError) return handleStreamError(error.cause, ctx);
  const {
    assistantMessageId,
    model,
    conversationId,
    isTemporaryConversation,
    getAuthToken,
    setError,
    stopStreaming,
    setLoading,
    updateMessage,
  } = ctx;

  const isAbort =
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError';
  const currentMessage = findConversationMessage(conversationId, assistantMessageId);
  const currentActivity = currentMessage?.metadata?.agentActivity;
  if (isAbort && ctx.replacedTurnStands) {
    stopStreaming(conversationId);
    setLoading(false, conversationId);
    return;
  }
  if (isAbort) {
    const cancelledMetadata: MessageMetadata = {
      ...currentMessage?.metadata,
      ...disclosedFallbackReason(currentMessage),
      finishReason: 'stopped',
      ...(currentActivity
        ? {
            agentActivity: finishAgentActivityLocally(
              {
                ...currentActivity,
                entries: withoutGenerationProgress(currentActivity.entries),
              },
              { status: 'cancelled', completedAtMs: Date.now() },
            ),
          }
        : {}),
    };
    updateMessage(
      assistantMessageId,
      { isStreaming: false, metadata: cancelledMetadata },
      conversationId,
    );
    // A Stop that lands before the route answers can cancel the request before
    // the route saved the question, and the stopped answer would then reopen
    // under no question at all.
    let questionSaved = true;
    if (!isTemporaryConversation && ctx.userMessage && !ctx.userMessageAccepted) {
      questionSaved = await saveMessageToDb(
        conversationId,
        {
          id: ctx.userMessage.id,
          role: 'user',
          content: ctx.userMessage.content,
          metadata: ctx.userMessage.metadata,
          ...(ctx.userMessage.parentId !== undefined ? { parentId: ctx.userMessage.parentId } : {}),
          ...(ctx.userMessage.continues ? { continues: true } : {}),
        },
        getAuthToken,
      ).then(
        () => true,
        (err) => {
          notifyPersistenceFailure('user', err);
          return false;
        },
      );
    }
    if (!isTemporaryConversation && currentMessage && questionSaved) {
      await saveMessageToDb(
        conversationId,
        {
          id: assistantMessageId,
          role: 'assistant',
          content: currentMessage.content || EMPTY_KEPT_ASSISTANT_CONTENT,
          model: currentMessage.model ?? model,
          metadata: cancelledMetadata,
          parentId: answeredQuestionId(conversationId, assistantMessageId),
        },
        getAuthToken,
      ).catch((err) => notifyPersistenceFailure('assistant', err));
    }
    if (!tokenOwnerCurrent(getAuthToken)) return;
    stopStreaming(conversationId);
    setLoading(false, conversationId);
    return;
  }

  const errorMessage = getVisibleErrorMessage(error);
  const errorCode = error instanceof ChatApiError ? error.code : undefined;

  const subscription = useBillingStore.getState().subscription;
  const paywall = resolveQuotaPaywallSlot({
    code: errorCode,
    message: errorMessage,
    planTier: subscription?.tier,
    subscriptionSource: subscription?.subscription_source,
    requestedModel: model,
    ...(error instanceof ChatApiError && error.recovery.length > 0
      ? { recovery: error.recovery }
      : {}),
    ...(error instanceof ChatApiError && error.resetAt ? { resetAt: error.resetAt } : {}),
    ...(error instanceof ChatApiError && error.retryAt ? { retryAt: error.retryAt } : {}),
    ...(error instanceof ChatApiError && error.freeLimit ? { freeLimit: error.freeLimit } : {}),
    ...(error instanceof ChatApiError && error.alternativeModel
      ? { alternativeModel: error.alternativeModel }
      : {}),
  });
  // A refusal the account cannot send its way out of outlives this turn and
  // this conversation, so it is raised to the composer instead of being left
  // behind as one card in one transcript. Anything a different request could
  // satisfy stays inline.
  const accountWide = paywall !== null && isAccountWideUsageBlock(paywall);
  if (ctx.replacedTurnStands) {
    if (error instanceof ChatApiError && isOwnFreeLimit(error)) {
      useFreeTrialStore.getState().markLimitReached();
    }
    if (accountWide) useChatStore.getState().setAccountUsageBlock(paywall);
    else setError(errorMessage, conversationId);
    stopStreaming(conversationId);
    setLoading(false, conversationId);
    return;
  }
  const question = ctx.userMessage ?? readRetriedQuestion(conversationId, ctx.retriedQuestionId);
  // The refused reply is never saved, so the question is the one row that can
  // still say after a reload why it has no answer.
  const usageRefusal = accountWide && !paywall.freeLimit ? { usageRefusal: paywall } : null;
  if (question && usageRefusal) {
    updateMessage(
      question.id,
      {
        metadata: {
          ...findConversationMessage(conversationId, question.id)?.metadata,
          ...usageRefusal,
        },
      },
      conversationId,
    );
  }

  let userMessagePersisted = true;
  if (!isTemporaryConversation && question && (ctx.userMessage || usageRefusal)) {
    try {
      await saveMessageToDb(
        conversationId,
        {
          id: question.id,
          role: 'user',
          content: question.content,
          metadata: usageRefusal ? { ...question.metadata, ...usageRefusal } : question.metadata,
          ...(question.parentId !== undefined ? { parentId: question.parentId } : {}),
          ...(ctx.userMessage?.continues ? { continues: true } : {}),
        },
        getAuthToken,
      );
    } catch (saveError) {
      userMessagePersisted = false;
      notifyPersistenceFailure('user', saveError);
    }
  }

  // Nothing streamed, so consumeAssistantStream persisted nothing and the row
  // only exists on screen. Dropping it here keeps both sides agreeing that the
  // variant was never created.
  if (!tokenOwnerCurrent(getAuthToken)) return;
  const restoredLeaf = readConversationRows(conversationId).find(
    (row) => row.id === ctx.variantRestore?.previousLeafId,
  );
  if (
    ctx.variantRestore &&
    !currentMessage?.content &&
    !restoredLeaf?.error &&
    restoredLeaf?.metadata?.agentActivity?.status !== 'failed'
  ) {
    const store = useChatStore.getState();
    store.deleteMessage(assistantMessageId, conversationId);
    store.setActiveLeaf(conversationId, ctx.variantRestore.previousLeafId);
    setError(errorMessage, conversationId);
    stopStreaming(conversationId);
    setLoading(false, conversationId);
    return;
  }

  const failing = findConversationMessage(conversationId, assistantMessageId)?.metadata?.tools;
  const unfinished = (tool: MessageToolEntry) =>
    tool.status === 'pending' || tool.status === 'running' || tool.status === 'awaiting_device';
  if (failing?.some(unfinished)) {
    useChatStore.getState().setToolTimeline(
      assistantMessageId,
      failing.map((t) =>
        unfinished(t) ? { ...t, status: 'failed' as const, error: errorMessage } : { ...t },
      ),
      conversationId,
    );
  }

  if (paywall) {
    if (error instanceof ChatApiError && isOwnFreeLimit(error)) {
      useFreeTrialStore.getState().markLimitReached();
    }
    if (accountWide) {
      useChatStore.getState().setAccountUsageBlock(paywall);
    }
    const refusalMetadata: MessageMetadata =
      paywall.freeLimit && errorCode ? { paywall, errorCode } : { paywall };
    // The composer carries an account-wide block, so an empty reply row would
    // only sit under it with Regenerate, Branch and More actions for a turn
    // that never ran.
    // A refused Continue lands on a reply that already has an answer. That
    // answer stays, with the limit card under it, rather than being blanked.
    const keptAnswer = hasVisibleContent(currentMessage?.content);
    if (accountWide && !keptAnswer && !paywall.freeLimit) {
      useChatStore.getState().deleteMessage(assistantMessageId, conversationId);
    } else if (keptAnswer) {
      updateMessage(
        assistantMessageId,
        {
          isStreaming: false,
          error: false,
          metadata: {
            ...currentMessage?.metadata,
            ...refusalMetadata,
            paywall: { ...paywall, keepsPartialAnswer: true },
          },
        },
        conversationId,
      );
    } else {
      updateMessage(
        assistantMessageId,
        { isStreaming: false, content: '', error: false, metadata: refusalMetadata },
        conversationId,
      );
    }
    if (paywall.freeLimit && !isTemporaryConversation && userMessagePersisted) {
      trackMessageSave(
        assistantMessageId,
        trackSettlement(
          getAuthToken,
          saveMessageToDb(
            conversationId,
            {
              id: assistantMessageId,
              role: 'assistant',
              content: errorMessage,
              model,
              metadata: refusalMetadata,
              parentId: answeredQuestionId(conversationId, assistantMessageId),
            },
            getAuthToken,
          )
            .then((saved) => {
              if (!tokenOwnerCurrent(getAuthToken)) return saved;
              if (saved?.id && saved.id !== assistantMessageId) {
                updateMessage(assistantMessageId, { id: saved.id }, conversationId);
              }
              return saved;
            })
            .catch((err) => {
              notifyPersistenceFailure('assistant', err);
              return null;
            }),
        ),
      );
    }
    // The composer already names an account-wide block with its reset and
    // upgrade; a second error row with Retry would only resend into it.
    if (!accountWide) setError(errorMessage, conversationId);
    stopStreaming(conversationId);
    setLoading(false, conversationId);
    return;
  }

  const priorContent = currentMessage?.content;
  const errorContent = priorContent
    ? `${priorContent}\n\n${assistantErrorContent(errorMessage, errorCode)}`
    : assistantErrorContent(errorMessage, errorCode);
  const freshMetadata = findConversationMessage(conversationId, assistantMessageId)?.metadata;
  updateMessage(
    assistantMessageId,
    {
      isStreaming: false,
      content: errorContent,
      error: true,
      metadata: {
        ...freshMetadata,
        ...disclosedFallbackReason(currentMessage),
        isExecutingCode: false,
        isSearching: false,
        ...(errorCode ? { errorCode } : {}),
        ...(error instanceof ChatApiError && error.runningChat
          ? { runningChat: error.runningChat }
          : {}),
        ...(currentActivity
          ? {
              agentActivity: finishAgentActivityLocally(currentActivity, {
                status: 'failed',
                completedAtMs: Date.now(),
                error: errorMessage,
              }),
            }
          : {}),
      },
    },
    conversationId,
  );
  setError(errorMessage, conversationId);

  if (!isTemporaryConversation && userMessagePersisted) {
    const metadata = findConversationMessage(conversationId, assistantMessageId)?.metadata;
    void trackSettlement(
      getAuthToken,
      saveMessageToDb(
        conversationId,
        {
          id: assistantMessageId,
          role: 'assistant',
          content: errorContent,
          model: currentMessage?.model ?? model,
          metadata,
          parentId: answeredQuestionId(conversationId, assistantMessageId),
        },
        getAuthToken,
      )
        .then((saved) => {
          if (!tokenOwnerCurrent(getAuthToken)) return;
          if (saved?.id && saved.id !== assistantMessageId) {
            updateMessage(assistantMessageId, { id: saved.id }, conversationId);
          }
        })
        .catch((err) => {
          if (tokenOwnerCurrent(getAuthToken)) notifyPersistenceFailure('assistant', err);
        }),
    );
  }

  stopStreaming(conversationId);
  setLoading(false, conversationId);
}
