import { createAccountBoundary } from './background/account-boundary';
import { ACCOUNT_MEMORY_CACHE_KEY } from './features/cloud-bridge/memoryClient';
import { clearAutofillProfile } from './features/content/autofill/profile-storage';
import {
  ACTIVE_PROJECT_KEY,
  PROJECT_NAME_CACHE_KEY,
  SCHEDULE_DRAFT_STORAGE_KEY,
} from './features/side-panel/accountStorageKeys';
import { replayRecordedPages } from './features/shortcuts/recordedPages';
import { parseTaskTabScope, type TaskTabScope } from './features/browser-tools/taskTabScope';
import {
  isPageDocumentId,
  admitFormObservation,
  readPageDocument,
} from './features/browser-tools/documentBridge';
import { MAX_CALLER_TOOL_STEPS, TOOL_CALL_ID_MAX_LENGTH } from '@agiworkforce/cloud-contracts';
import { recordingRefusalFor } from './features/computer-use/recordingGate';
import { recoverCallerToolCheckpoint } from './features/cloud-bridge/callerToolExecution';
import {
  captureCallerConversationContext,
  assertCallerConversationAuthority,
  assertCallerConversationLink,
} from './features/cloud-bridge/callerConversationAuthority';
import {
  captureCallerBrowserContext,
  parseCallerBrowserContext,
  readCallerBrowserContext,
  type CallerBrowserContext,
} from './features/cloud-bridge/callerBrowserContext';
import {
  replayScheduledShortcut,
  ScheduledShortcutReplayDeferredError,
  ScheduledShortcutReplayCancelledError,
} from './features/background/scheduled-shortcut-replay';
import { platformRequestHeaders } from './platformHeaders';
import { createManagedCloudAgentRunClient } from '@agiworkforce/cloud-contracts';
import {
  createScheduledTaskTransport,
  ScheduledTaskTransportControl,
  type ScheduledTaskTransport,
  type ScheduledTaskFetch,
} from './features/background/scheduled-task-transport';
import { renderShortcutPrompt } from './features/side-panel/pageCommands';
import { streamFailureText } from './features/side-panel/chat-state';
import { IN_PAGE_PROMPT_PORT_PREFIX } from './features/content/in-page-panel/promptPort';
import type {
  BrowserContextTabReference,
  ChatChunkMessage,
  ChatToolHandoffMessage,
  WebMCPToolInfo,
} from './types';
import type {
  ConnectionStatus,
  ExtensionMessage,
  ExtensionResponse,
  InPagePromptMessage,
  InPagePromptOutcome,
  InPagePromptResponse,
  ScheduledTask,
} from './types';
import { logger, originOfUrl, RateLimiter, withTimeout, sleep } from './utils';
import { storageUtils } from './features/background/storageUtils';
import { t } from './i18n';
import {
  BLOCKED_FRAME_MESSAGE,
  FRAMES_UNCHECKED_MESSAGE,
  anySiteBlocked,
  blockedFrameAmong,
  everyFrameAddress,
} from './features/computer-use/blockedFrames';
import { agentCausedNavigation } from './features/computer-use/navigationEvidence';
import {
  approvalWording,
  isolatedQuote,
  labelFromSignature,
} from './features/computer-use/approvalWording';
import type { DownloadAnswer, DownloadReply } from './features/computer-use/clickDownloadWatch';
import { downloadHoldOf } from './features/computer-use/downloadHold';
import { openAssistantPanel, sidePanelAvailable } from './features/surface/assistantPanel';
import {
  FOCUS_COMPOSER_MESSAGE,
  FOCUS_COMPOSER_STORAGE_KEY,
  FOCUS_SIDE_PANEL_COMMAND,
  STOP_ACTIVE_TURN_MESSAGE,
  STOP_AGENT_COMMAND,
} from './features/surface/panelCommands';
import {
  classifySensitiveSite,
  describeApprovalReason,
  type ActionApprovalRequirement,
} from './features/computer-use/approvalPolicy';
import { timingSafeEqual } from '@agiworkforce/utils/crypto';
import {
  loadShortcuts,
  handleSaveShortcut,
  handleListShortcuts,
  claimUnownedRecordings,
  recordingIdsHiddenFrom,
  isRecording,
  handleDeleteShortcut,
  handleUpdateShortcut,
  planShortcutReplay,
} from './features/background/shortcuts';
import {
  normalizeShortcutStartUrl,
  validateShortcutReplayTarget,
} from './features/shortcuts/origin';
import {
  appendRecordedAction,
  beginRecordingSession,
  resumeRecordingOrigin,
  discardAllRecordingSessions,
  discardRecordingSession,
  endRecordingSession,
  readRecordingSession,
} from './features/background/recordingSessions';
import { initializeSyncedPreferences } from './features/background/synced-preferences';
import {
  loadScheduledTasks,
  handleCreateScheduledTask,
  handleListScheduledTasks,
  handleUpdateScheduledTask,
  handleDeleteScheduledTask,
  dispatchScheduledPrompt,
  assertScheduledExecutionSucceeded,
  recordScheduledTaskRun,
  restoreScheduledTaskAlarms,
  TASK_ALARM_PREFIX,
  TASK_PROMPT_MAX_CHARS,
} from './features/background/tasks';
import {
  createBackgroundChatDelivery,
  linkNotificationToConversation,
  notificationSnippet,
  recordBackgroundChatResult,
  setPendingResultConversation,
  takeNotificationConversation,
  OPEN_BROWSER_CONVERSATION_MESSAGE,
  SCHEDULED_TASK_CLIENT_ID,
  SHORTCUT_REPLAY_CLIENT_ID,
  type BackgroundChatDelivery,
} from './features/background/background-results';
import {
  appendDetachedBrowserRunEvents,
  settleDetachedAssistantTurn,
} from './features/background/conversation-history';
import { BrowserRunActivityTranslator } from './features/computer-use/browserTurnActivity';
import type { AgentEvent } from '@agiworkforce/types/protocol';
import { createMaintenanceAlarmController } from './features/background/maintenance-alarm';
import {
  captureAdmittedTab,
  deliverPageCapture,
  pageCaptureFailureMessage,
  PAGE_CAPTURE_SITE_NOT_APPROVED_MESSAGE,
  PAGE_CAPTURE_TAB_CHANGED_MESSAGE,
  PAGE_CAPTURE_DESKTOP_SILENT_MESSAGE,
  PAGE_CAPTURE_UNAVAILABLE_MESSAGE,
  PAGE_CAPTURE_UNDELIVERED_TITLE,
} from './features/background/page-capture';
import {
  beginScheduledTaskRunJournal,
  canResumeScheduledTaskRunJournal,
  loadScheduledTaskRunJournals,
  removeScheduledTaskRunJournal,
  updateScheduledTaskRunJournal,
  restoreDeferredScheduledRecoveryAttempt,
  type ScheduledTaskRunJournal,
} from './features/background/scheduled-task-runs';
import {
  ScheduledTaskExecutionCoordinator,
  type ScheduledTaskExecutionLease,
} from './features/background/scheduled-task-authority';
import {
  isScheduledCancellationRetryDue,
  requestScheduledTaskCancellation,
  ScheduledTaskCancellationAttemptCoordinator,
  selectScheduledTaskCancellationCredential,
} from './features/background/scheduled-task-cancellation';
import { readEnabledPreference } from './features/background/enabled-preference';
import { TaskProgressReport } from './features/background/taskProgressReport';
import { offerSidePanelOnInstall } from './features/onboarding/installOffer';
import { ServedAddressLedger } from './features/site-policy/servedAddresses';
import {
  resolveTaskSiteAddress,
  type TaskSiteAddress,
} from './features/site-policy/servedAddressProbe';
import {
  publishAuthorizedScheduledTaskNotification,
  scheduledTaskNotificationAuthority,
} from './features/background/scheduled-task-notifications';
import { getPlatformPrompt } from './features/content/platform-prompts';
import {
  memoryList,
  memoryAdd,
  memoryUpdate,
  memoryDelete,
  type MemoryWriteResult,
} from './background/memory-bridge';
import {
  APPROVAL_TIMEOUT_MS,
  APPROVED_ON_CARD,
  MAX_RUN_GUIDANCE_CHARS,
  runAgentLoop,
  type AgentLoopStep,
} from './features/computer-use/agentLoop';
import {
  ASK_BEFORE_ACTING_KEY,
  decideBeforeAction,
  downloadsAskedFor,
  readBrowserPermissionMode,
  trackBrowserPermissionMode,
} from './features/computer-use/askBeforeActing';
import { restrictStorageToTrustedContexts } from './features/background/storageAccess';
import { desktopTabSummary } from './features/native-bridge/tabListing';
import {
  ACCOUNT_ORIGIN_REFUSAL,
  isExtensionAccountOrigin,
} from './features/computer-use/accountOrigins';
import { TaskTabs, admitSelectedContextTabs } from './features/browser-tools/taskTabs';
import {
  forgetCreatedTabs,
  forgetOpenedTabs,
  noteTabCreated,
} from './features/browser-tools/openedTabs';
import {
  browserTaskOutcomeText,
  buildBrowserTaskToolResult,
} from './features/computer-use/browserTaskResult';
import { BrowserAgentSiteTools } from './features/tools/browserAgentSiteTools';
import {
  ensureOnDetachListener,
  getFocusedFieldSignature,
  getSelectorMatchSignatures,
  getTargetSignature,
  resolveIndexedElement,
  servedAddressOfMainDocument,
} from './features/computer-use/cdpDriver';
import {
  parseBrowserUploadBinding,
  parseBrowserUploadedFilesMetadata,
  resolveUploadedUserFiles,
  sameBrowserUploadBinding,
  type BrowserUploadBinding,
  type BrowserUploadedFileMetadata,
} from './features/computer-use/userFileUpload';
import { createRunInputWatch } from './features/computer-use/inputWatch';
import {
  COMPUTER_USE_RUN_ID_PATTERN,
  ComputerUseRunCancelledError,
  ComputerUseRunCoordinator,
  ComputerUseSlotQueue,
  ComputerUseStartCoordinator,
  ComputerUseTabBusyError,
  MAX_PARALLEL_BROWSER_TASKS,
  USER_TAKEOVER_MAX_MINUTES,
  USER_TAKEOVER_MAX_MS,
  type ComputerUseCancellationReason,
  type ComputerUseRunLease,
  type ComputerUseTakeover,
} from './features/computer-use/runOwnership';
import {
  ALL_SITES_APPROVAL_STORAGE_KEY,
  ALL_SITES_ORIGIN_PATTERNS,
  writeAllSitesApproval,
  allSitesApprovalCovers,
  BROWSER_CONTROL_CONSENT_STORAGE_KEY,
  isOrdinaryWebsite,
  readAllSitesApproval,
  browserControlConsentRequiredMessage,
  hasBrowserControlConsent,
  grantBrowserControlConsent,
  originApprovedForSensitiveRead,
  hasBrowserControlHostPermission,
  originApprovedForTask,
  readBrowserControlConsent,
  removeBrowserControlHostPermission,
  sanitizeBrowserControlConsent,
  writeSensitiveReadApproval,
} from './features/computer-use/browserControlConsent';
import { normalizeApprovedSiteOrigin } from './features/options/site-allowlist';
import { USER_SITE_BLOCKLIST_STORAGE_KEY } from './features/site-policy/blocklistKey';
import { callerSiteAccessOutcome, type SiteAccessScope } from './features/computer-use/siteAccess';
import {
  classifyNavigation,
  hostOfUrl,
  navigationCause,
  sameSite,
  siteOfUrl,
  type NavigationStopRule,
} from './features/computer-use/taskNavigation';
import { planSiteAccessForUrl } from './features/computer-use/siteAccessFacts';
import {
  assertCallerActionPage,
  assertCallerReadPage,
  callerCallScope,
  callerGateFailure,
} from './features/cloud-bridge/callerGate';
import {
  DISCOVERY_MESSAGE_TYPES,
  DOM_MUTATION_MESSAGE_TYPES,
  ORIGIN_EXTENSION_PAGE,
  getMessagePolicy,
  SITE_ALLOWLIST_STORAGE_KEY,
  isTrustedExtensionPageSender,
  normalizeWebMCPToolsUpdate,
  resolveMessageTargetTabId,
  sanitizePageText,
  type NormalizedWebMCPToolsUpdate,
} from './background/policy';
import {
  BrowserSitePermissionRequired,
  ADMIN_SITE_POLICY_STORAGE_KEY,
  readAdminSitePolicy,
  readUserSiteAllowlist,
  loadScheduledSitePolicyInput,
} from './features/site-policy/store';
import { createSitePolicyPublicationOwner } from './background/site-policy-publication';
import { scheduledSourceAuthority } from './features/background/scheduled-task-source-authority';
import {
  CONTEXT_HANDOFF_CLI_DESTINATION,
  CONTEXT_HANDOFF_DESTINATION,
  CONTEXT_HANDOFF_STORAGE_KEY,
  CONTEXT_HANDOFF_VSCODE_DESTINATION,
  createSelectionContextHandoff,
  isPendingContextHandoff,
  toApprovedNativeSelectionMessage,
} from './features/context-handoff';
import {
  createChromeManagedStreamKey,
  createChromeManagedChatDependencies,
  createChromeManagedApprovalDependencies,
  createChromeManagedToolInputDependencies,
  executeChromeManagedChat,
  executeChromeManagedCallerResume,
  createChromeManagedCallerResumeDependencies,
  executeChromeManagedApproval,
  executeChromeManagedToolInput,
  normalizeChromeManagedRoutingMetadata,
  unattendedRunFailure,
  type ChromeManagedChatResult,
  type ChromeManagedResumeCallbacks,
  type ChromeManagedToolHandoffOutcome,
} from './features/cloud-bridge/managedChatHandler';
import {
  CHAT_BROWSER_TASK_TOOL,
  chatBrowserToolDefinitions,
  isChatBrowserToolTier,
  CHAT_TOOL_HANDOFF_TIMEOUT_MS,
  MAX_CHAT_TOOL_CALLS_PER_HANDOFF,
  userAuthoredGoalText,
} from './features/computer-use/chatBrowserTools';
import type { ToolCall } from './features/computer-use/toolHandoff';
import {
  siteTaskOf,
  taskSiteGrants,
  type TaskSiteGrant,
} from './features/computer-use/taskSiteGrants';
import {
  forgetTransientHostPermissions,
  recordTransientHostPermission,
  listTransientHostPermissions,
  planTransientSweep,
} from './features/computer-use/transientHostPermissions';
import {
  chromeHostPermissionReconcileDeps,
  releaseUnapprovedHostPermissions,
} from './features/computer-use/hostPermissionReconcile';
import {
  markComputerUseRunEnded,
  markComputerUseRunStarted,
  markComputerUseRunTab,
  recoverLostComputerUseRun,
  WORKER_RESTARTED_REASON,
} from './features/computer-use/runMarker';
import { purgeLegacyProviderCredentials } from './features/security/legacyProviderCredentials';
import {
  isPermanentNativeDisconnect,
  isWaitingForDesktop,
  nativeReconnectDelayMs,
  NATIVE_RECONNECT_MAX_ATTEMPTS,
  NATIVE_RECONNECT_START,
  parseNativeReconnectProgress,
  planWaitingAttempt,
  type NativeReconnectProgress,
} from './features/native-bridge/reconnect';
import { parseBlocklistStrict, urlBlockedBy } from './features/site-policy/blockMatch';
import { isUserBlockedSite } from './features/site-policy/userBlocklist';
import { parseManagedChatPortName } from './features/cloud-bridge/managedChatPort';
import {
  createChromeCallerToolCustody,
  readChromeCallerToolCustody,
  acknowledgeCompletedCallerRun,
  CallerToolCustodyError,
} from './features/cloud-bridge/callerToolCustody';
import { validChatToolResults, type ChatToolCursor } from './features/computer-use/chatToolResults';
import {
  BROWSER_COMMAND_POLL_WINDOW_MS,
  BROWSER_COMMAND_PROTOCOL_VERSION,
  MAX_LISTED_BROWSER_TABS,
  NATIVE_BROWSER_POLL_MESSAGE,
  NATIVE_BROWSER_COMMAND_WATCH_MESSAGE,
  NATIVE_BROWSER_RESULT_MESSAGE,
  NATIVE_BROWSER_UNPAIR_MESSAGE,
  NATIVE_PAGE_CAPTURE_MESSAGE,
  SITE_POLICY_ADMIN_UNAVAILABLE,
  evaluateSitePolicy,
  getPlanMaxConcurrentTurns,
  isBrowserCommandRequest,
  type BrowserCommand,
  type BrowserTabSummary,
  type SitePolicyAdminState,
} from '@agiworkforce/types';
import { runDesktopBrowserCommand } from './features/native-bridge/desktopCommands';
import { NativeBrowserDriver } from './features/native-bridge/nativeBrowserDriver';
import { awaitCdpOperation, throwIfCdpCancelled } from './features/computer-use/debuggerSession';
import {
  cancelChromeManagedRun,
  cancelAndConfirmChromeManagedRun,
  findChromeManagedRunByRequestId,
  MANAGED_RUN_CANCELLATION_TIMEOUT_MS,
  resumeChromeManagedRun,
  assertChromeManagedCallerRun,
} from './features/cloud-bridge/managedRunControl';
import {
  getFreshClerkAuthContext,
  guardAccountReads,
  isClerkExtensionAuthConfigured,
  syncHostSessionCookieState,
  watchSyncHostSession,
} from './features/cloud-bridge/clerkAuth';
import {
  getManagedCloudAuthContext,
  getManagedCloudAuthContextOrThrow,
  getManagedModelAccess,
  ManagedCloudAuthUnavailableError,
  streamFreeChat,
  FREE_TRIAL_GATEWAY,
  MANAGED_CHAT_MAX_INPUT_CHARS,
  type ManagedCloudAuthContext,
} from './features/cloud-bridge/freeTrialClient';
import {
  abortConversationSyncForOwnerChange,
  ensureCloudConversation,
  flushQuestionBeforeTurn,
  queueCloudConversationDeletion,
  saveConversationNow,
  scheduleConversationSync,
  sweepConversationSync,
  CONVERSATION_SYNC_RETRY_ALARM,
  SYNC_SWEEP_ALARM,
} from './features/cloud-bridge/conversationSync';
import {
  readCloudMirroringEnabled,
  watchCloudMirroringEnabled,
} from './features/privacy/cloudMirroring';
import { installBackgroundErrorReporting } from './features/observability/errorReporting';
import {
  browserModelFallback,
  resolveManagedComputerUseModel,
} from './features/computer-use/cloudAgentClient';
import {
  forgetSessionDownloads,
  initDownloadLedger,
  listSessionDownloads,
  revealDownload,
  startBrowserToolDownload,
} from './features/browser-tools/downloads';
import {
  forgetPageWatchTab,
  getPageWatch,
  resumePageWatchAfterNavigation,
  startPageWatch,
  stopPageWatch,
  suspendPageWatchForNavigation,
} from './features/browser-tools/pageWatch';
import { readConsoleEntries } from './features/browser-tools/consoleCapture';
import {
  authorizeBrowserReadTab,
  authorizeBrowserToolTab,
  authorizeBrowserToolUrl,
  readAuthorizedBrowserTab,
} from './features/browser-tools/tabAuthority';
import {
  AUTOFILL_NOT_APPROVED_ERROR,
  AUTOFILL_PROFILE_UNREADABLE_ERROR,
  AUTOFILL_UNSUPPORTED_PAGE_ERROR,
  CONTENT_SENDER_REFUSAL,
  contentScriptPageUrl,
} from './features/background/contentAccess';
import { loadAutofillProfile } from './features/content/autofill/profile-storage';
import { isJobApplicationHostUrl } from './features/content/autofill/detector';
import { changedOrigins, notifyPageAccessChanged } from './features/background/pageAccessNotifier';
import { IN_PAGE_PANEL_ENABLED_STORAGE_KEY } from './features/options/preference-rows';
import { parseContactAutofillProfile } from './features/content/autofill/contactProfile';
import { parseFormFillPlan } from './features/content/formFillPlan';
import { UUID_PATTERN } from './lib/uuid';
import { MAX_VALUE_LENGTH } from './background/policy';
import {
  captureEditableTarget,
  executeEditableTarget,
} from './features/background/editable-selection';
import { readNetworkEntries } from './features/browser-tools/networkCapture';
import { sendChromeHeartbeatIfDue } from './features/cloud-bridge/deviceHeartbeat';
import { createTaskNotifier, isSidePanelInFocus } from './background/task-notifications';
import {
  discardAutomationAuditOutbox,
  flushAutomationAuditOutbox,
} from './features/observability/automationAudit';
import { FEEDBACK_OUTBOX_ALARM, flushFeedbackOutbox } from './features/feedback/outbox';
import {
  SIDE_PANEL_PORT_NAME,
  SIDE_PANEL_PRESENCE_MESSAGE,
  SIDE_PANEL_STILL_OPEN_MESSAGE,
  type SidePanelPresenceMessage,
  type SidePanelStillOpenMessage,
} from './features/side-panel/panelPresence';
import {
  isCurrentManagedCloudOperation,
  managedCloudOwnerKey,
  normalizeManagedCloudOwner,
  selectManagedCloudCancellationCredential,
  sameManagedCloudOwner,
  type ManagedCloudOwner,
} from './features/cloud-bridge/managedCloudAuthority';
import {
  bindUnboundDesktopPairing,
  desktopPairingRejectsAccount,
  readPairedDesktopRecord,
  oweDesktopRevocation,
  isDesktopBridgeAnswering,
  readDesktopPairToken,
  readPendingDesktopRevocation,
  releaseStoredDesktopPairing,
  releaseStoredDesktopPairingOf,
  settlePendingDesktopRevocation,
  type PendingDesktopRevocation,
} from './features/native-bridge/pairing';
import type {
  AdoptChatTurnMessage,
  DetachChatTurnMessage,
  AdoptedChatToolHandoff,
  ApproveContextHandoffMessage,
  CancelComputerUseMessage,
  ComputerUseApprovalResponseMessage,
  SidePanelClosedMessage,
  CancelContextHandoffMessage,
  CancelStreamMessage,
  ChatMessageMessage,
  ComputerUseGuidanceMessage,
  ComputerUseTakeoverMessage,
  CreateScheduledTaskMessage,
  DeleteCloudConversationMessage,
  DeleteScheduledTaskMessage,
  DeleteShortcutMessage,
  EnsureCloudConversationMessage,
  GrantSiteOnceMessage,
  CheckTaskSiteAddressMessage,
  ListScheduledTasksMessage,
  ManagedCloudAuthChangedMessage,
  ReadPageConsoleMessage,
  ReadPageNetworkMessage,
  ReplayShortcutMessage,
  ResolveChatApprovalMessage,
  ResolveChatInputMessage,
  ResolveChatToolsMessage,
  ResumeChatRunMessage,
  RevealDownloadMessage,
  RevokeSiteOnceMessage,
  RecordingActionMessage,
  SaveShortcutMessage,
  SetPageWatchMessage,
  SetQuickModeMessage,
  StartComputerUseMessage,
  StartDownloadMessage,
  SyncConversationMessage,
  SaveConversationNowMessage,
  SaveConversationNowResponse,
  UpdateScheduledTaskMessage,
  UpdateShortcutMessage,
  WebMCPDiscoverToolsMessage,
  WebMCPToolsChangedMessage,
} from './types';
import type { CallerToolContinuation } from './features/computer-use/toolHandoff';
import type {
  CallerToolResumeRequest,
  ManagedCloudAgentRunReference,
  WebDomainRules,
} from '@agiworkforce/cloud-contracts';
import type { PageDocumentReference } from './features/browser-tools/documentBridge';

interface BackgroundState {
  isNativeConnected: boolean;
  nativePort: chrome.runtime.Port | null;
  connectionStatus: ConnectionStatus;
  lastNativeError: string | null;
  rateLimiter: RateLimiter;
}

interface NativeMessageEnvelope {
  id: string;
  type: string;
  success?: boolean;
  error?: string;
  code?: unknown;
  data?: unknown;
}

const NATIVE_PAIRING_REJECTED_CODE = 'pairing-rejected';

class NativeRequestRefused extends Error {
  constructor(
    message: string,
    readonly code: string | null,
  ) {
    super(message);
  }
}

function nativeRefusal(message: NativeMessageEnvelope): NativeRequestRefused {
  return new NativeRequestRefused(
    message.error ?? 'Native request failed',
    typeof message.code === 'string' ? message.code : null,
  );
}

interface NativeResponseEnvelope {
  success?: boolean;
  data?: unknown;
  error?: string;
}

const state: BackgroundState = {
  isNativeConnected: false,
  nativePort: null,
  connectionStatus: 'disconnected',
  lastNativeError: null,
  rateLimiter: new RateLimiter(120, 500),
};

interface ActiveChatStream {
  clientInstanceId: string;
  owner: ManagedCloudOwner;
  token: string;
  controller: AbortController;
  cancelRequested: boolean;
  cancelNotified: boolean;
  cancellation?: Promise<ExtensionResponse>;
  requestId?: string;
  cloudRun?: ManagedCloudAgentRunReference;
  streamId?: string;
  historyConversationId?: string;
  assistantMessageId?: string;
  visibleText?: string;
  /** No panel shows or stores this reply now: the worker writes its final turn. */
  panelDetached?: boolean;
  /** The panel that ran this reply has closed, so no panel can run its browser steps until one adopts it. */
  panelGone?: boolean;
  /** Why a reply no panel shows was stopped (a sign-out, an account change), written as its ending. */
  endingText?: string;
  settlement?: Promise<void>;
  inPageTabId?: number;
  inPageOrigin?: string;
  inPageRequestId?: string;
}

const activeChatStreams = new Map<string, ActiveChatStream>();
const adoptedChatStreamKeys = new Map<string, string>();
let stopDetachedChatHeartbeat: (() => void) | null = null;

function syncDetachedChatHeartbeat(): void {
  const detached = [...activeChatStreams.values()].some((active) => active.panelDetached);
  if (detached && !stopDetachedChatHeartbeat) {
    stopDetachedChatHeartbeat = beginScheduledTaskHeartbeat();
  } else if (!detached && stopDetachedChatHeartbeat) {
    stopDetachedChatHeartbeat();
    stopDetachedChatHeartbeat = null;
  }
}

const MAX_ENDING_TEXT_CHARS = 300;

/**
 * Writes the ending of a reply that no panel shows when it is stopped, so the stored turn says why
 * it stopped instead of staying "in progress". A reply a panel shows gets its ending from the panel.
 */
function settleStoppedDetachedTurn(active: ActiveChatStream, fallback?: string): void {
  const conversationId = active.historyConversationId;
  const errorText = active.endingText ?? fallback;
  if (!active.panelDetached || !conversationId || !errorText || active.settlement) return;
  active.settlement = settleDetachedAssistantTurn(active.owner, conversationId, {
    content: active.visibleText ?? '',
    errorText,
    ...(active.assistantMessageId ? { cloudMessageId: active.assistantMessageId } : {}),
  })
    .then(() => undefined)
    .catch((error) => {
      logger.warn('The ending of a stopped reply could not be saved', error);
    });
}

function releaseChatStream(streamKey: string, activeStream: ActiveChatStream): void {
  if (activeChatStreams.get(streamKey) === activeStream) activeChatStreams.delete(streamKey);
  syncBrowserStepWaitingBadge();
  for (const [alias, original] of adoptedChatStreamKeys) {
    if (original === streamKey && !activeChatStreams.has(original)) {
      adoptedChatStreamKeys.delete(alias);
    }
  }
  syncDetachedChatHeartbeat();
}

function resolveChatStreamKey(streamKey: string): string {
  return adoptedChatStreamKeys.get(streamKey) ?? streamKey;
}

interface PendingChatToolHandoff {
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  streamId: string;
  handoff: AdoptedChatToolHandoff;
  callIds: readonly string[];
  callNames: readonly string[];
  signal: AbortSignal;
  nativeTask?: {
    runId: string;
    toolCallId: string;
    /** The panel instance that started the run; another instance cannot have its result. */
    linkedClientInstanceId: string;
    context?: CallerBrowserContext;
    taskTabs?: TaskTabScope;
    terminal: boolean;
    /** How the run ended, kept so a closed or reopened panel gets the real result, never a re-run. */
    outcome?: LinkedBrowserRunOutcome;
    /** The run's steps as the turn shows them, for a panel that was closed while they happened. */
    events: AgentEvent[];
    cancel?: (reason?: ComputerUseCancellationReason) => void;
  };
  callerCheckpoint?: ChatToolCursor;
  finish: (outcome: ChromeManagedToolHandoffOutcome) => void;
}

interface LinkedBrowserRunOutcome {
  status: 'completed' | 'stopped' | 'error';
  finalMessage?: string;
  reason?: string;
  progress?: string;
}

const pendingChatToolHandoffs = new Map<string, PendingChatToolHandoff>();

function bindCallerBrowserTask(value: unknown, owner: ManagedCloudOwner, runId: string) {
  if (value === undefined) return undefined;
  if (!value || typeof value !== 'object' || Array.isArray(value))
    throw new Error('The caller task link is invalid.');
  const link = value as Record<string, unknown>;
  const keys = ['handoffId', 'toolCallId', 'clientInstanceId', 'streamId'];
  if (
    Object.keys(link).length !== keys.length ||
    keys.some(
      (key) =>
        typeof link[key] !== 'string' ||
        (link[key] as string).length === 0 ||
        (link[key] as string).length > TOOL_CALL_ID_MAX_LENGTH,
    )
  )
    throw new Error('The caller task link is invalid.');
  const pending = pendingChatToolHandoffs.get(link['handoffId'] as string);
  const index = pending?.callIds.indexOf(link['toolCallId'] as string) ?? -1;
  if (
    !pending ||
    pending.signal.aborted ||
    pending.nativeTask ||
    index < 0 ||
    pending.callNames[index] !== CHAT_BROWSER_TASK_TOOL ||
    !sameManagedCloudOwner(pending.owner, owner) ||
    pending.clientInstanceId !== link['clientInstanceId'] ||
    pending.streamId !== link['streamId']
  )
    throw new Error('The browser task does not belong to the pending caller action.');
  const task: NonNullable<PendingChatToolHandoff['nativeTask']> = {
    runId,
    toolCallId: link['toolCallId'] as string,
    linkedClientInstanceId: link['clientInstanceId'] as string,
    terminal: false,
    events: [],
  };
  const translator = new BrowserRunActivityTranslator(runId);
  pending.nativeTask = task;
  // A durable caller run has saved custody to check every step against; a plain reply has only the
  // pending step itself, which is what links the run to it.
  const custody = Boolean(pending.callerCheckpoint);
  const isCurrent = () =>
    pendingChatToolHandoffs.get(link['handoffId'] as string) === pending &&
    pending.nativeTask === task &&
    !pending.signal.aborted;
  const assertCurrent = () => {
    if (!isCurrent()) throw new Error('The parent caller action stopped.');
  };
  const readAdmission = async () => {
    assertCurrent();
    const saved = await readChromeCallerToolCustody(
      owner,
      pending.callerCheckpoint!.run_id,
      assertCurrent,
    );
    const cursor = saved?.step?.cursor;
    const action = saved?.step?.actions?.find((entry) => entry.callId === task.toolCallId);
    const call = saved?.step?.calls.find((entry) => entry.id === task.toolCallId);
    if (
      !saved ||
      !cursor ||
      cursor.schema_version !== pending.callerCheckpoint!.schema_version ||
      cursor.next_event_sequence !== pending.callerCheckpoint!.next_event_sequence ||
      cursor.turn_id !== pending.callerCheckpoint!.turn_id ||
      action?.state !== 'in_flight' ||
      call?.function.name !== CHAT_BROWSER_TASK_TOOL
    )
      throw new Error('The native task does not match its owned caller action.');
    await assertCallerConversationAuthority(
      saved.binding,
      saved.binding.historyConversationId,
      isCurrent,
      pending.signal,
    );
    assertCurrent();
    return saved;
  };
  return {
    signal: pending.signal,
    isCurrent,
    custody,
    async assertAuthority() {
      if (!custody) {
        assertCurrent();
        return;
      }
      await readAdmission();
    },
    async readTaskTabs() {
      if (!custody) {
        assertCurrent();
        return undefined;
      }
      return (await readAdmission()).taskTabs;
    },
    async assertPage(tabId: number) {
      if (!custody) {
        assertCurrent();
        return;
      }
      const saved = await readAdmission();
      const page = saved.currentBrowserContext ?? saved.binding.browserContext;
      if (!page?.documentId || page.tabId !== tabId)
        throw new Error('The native task does not match its owned caller page.');
      // The task starts from the page the tab is on now, so the document the model last read is not
      // a precondition; the tab only has to be the task's own, in the task's window. Which site it is
      // on is authorized separately, from the browser, by the caller of this check.
      const tab = await chrome.tabs.get(tabId).catch(() => undefined);
      assertCurrent();
      if (!tab || tab.windowId !== page.windowId)
        throw new Error('The native task does not match its owned caller page.');
    },
    attachCancellation(cancel: (reason?: ComputerUseCancellationReason) => void) {
      if (!isCurrent()) {
        cancel();
        return;
      }
      task.cancel = cancel;
    },
    fail() {
      if (isCurrent() && !task.terminal) task.terminal = true;
    },
    complete(value: CallerBrowserContext, scope: TaskTabScope | undefined) {
      if (!isCurrent()) throw new Error('The parent caller action stopped before task completion.');
      const context = parseCallerBrowserContext(value);
      if (!context.documentId)
        throw new Error('The completed caller task has no document identity.');
      if (task.terminal) throw new Error('The caller task already completed.');
      if (scope) task.taskTabs = parseTaskTabScope(scope, context);
      task.context = context;
      task.terminal = true;
    },
    /** Notes one step of the run as the turn's activity shows it. */
    noteStep(step: AgentLoopStep) {
      if (!isCurrent()) return;
      task.events.push(...translator.step(step));
      if (task.events.length > MAX_LINKED_RUN_EVENTS)
        task.events.splice(0, task.events.length - MAX_LINKED_RUN_EVENTS);
    },
    /** Records how the run ended and answers the step if its panel can no longer. */
    settle(outcome: LinkedBrowserRunOutcome) {
      if (!isCurrent() || task.outcome) return;
      task.terminal = true;
      task.outcome = outcome;
      task.events.push(
        translator.state(
          outcome.status === 'completed'
            ? 'completed'
            : outcome.status === 'stopped'
              ? 'cancelled'
              : 'failed',
        ),
      );
      settleLinkedBrowserRun(link['handoffId'] as string);
    },
  };
}

/**
 * Answers a browser step from the run it started, when the panel that started the run cannot: it
 * closed, or another panel adopted the reply. The reopened panel then reads the real outcome; the
 * task is never run a second time. A panel that only moved to another chat is still open: it runs
 * the whole step, the step's other calls included, and answers it with their real results.
 */
function settleLinkedBrowserRun(handoffId: string): void {
  const pending = pendingChatToolHandoffs.get(handoffId);
  const task = pending?.nativeTask;
  if (!pending || !task?.outcome || pending.signal.aborted) return;
  const active = [...activeChatStreams.values()].find(
    (stream) =>
      stream.streamId === pending.streamId && sameManagedCloudOwner(stream.owner, pending.owner),
  );
  const panelCanAnswer =
    active !== undefined &&
    !active.panelGone &&
    active.clientInstanceId === task.linkedClientInstanceId;
  if (panelCanAnswer) return;
  const content = buildBrowserTaskToolResult({
    status: task.outcome.status,
    message: browserTaskOutcomeText(task.outcome),
  });
  const notRun = 'The side panel was closed, so this browser step did not run.';
  const results = pending.callIds.map((toolCallId) => ({
    toolCallId,
    content: toolCallId === task.toolCallId ? content : notRun,
  }));
  if (!validChatToolResults(results, pending.callerCheckpoint)) {
    pending.finish({ status: 'cancelled' });
    return;
  }
  pending.finish({
    status: 'resolved',
    results: results.map((result) =>
      result.toolCallId === task.toolCallId && pending.callerCheckpoint && task.context
        ? { ...result, browserContext: task.context, taskTabs: task.taskTabs }
        : result,
    ),
  });
  // The turn on disk gets the steps the closed panel never saw, so the reopened chat shows them.
  if (active?.historyConversationId)
    void appendDetachedBrowserRunEvents(
      pending.owner,
      active.historyConversationId,
      task.runId,
      task.events,
    ).catch((error) => logger.warn('The steps of a browser task could not be saved', error));
  void chrome.runtime
    .sendMessage({
      type: 'CHAT_TOOLS_RESOLVED',
      owner: pending.owner,
      clientInstanceId: active?.clientInstanceId ?? pending.clientInstanceId,
      id: pending.streamId,
      handoffId,
    })
    .catch(() => undefined);
}

/**
 * Failures after which a durable AGI Cloud run may still be going because only the connection
 * broke: with its panel closed, the worker leaves the stored turn for the reopened panel to resume.
 */
const DURABLE_RUN_UNSETTLED_FAILURES: ReadonlySet<string> = new Set([
  'server_error',
  'protocol_error',
  'timeout',
]);

/** The most steps a linked run keeps for a panel that was closed while they happened. */
const MAX_LINKED_RUN_EVENTS = 200;

/** Whether the user agreed to AGI working on websites: the one approval, or this site's own. */
async function sitesApprovedForTools(task: string, pageUrl?: string): Promise<boolean> {
  if (await readAllSitesApproval().catch(() => false)) return true;
  if (!pageUrl) return false;
  try {
    return await originApprovedForTask(new URL(pageUrl).origin, task);
  } catch {
    return false;
  }
}

function unansweredToolResults(calls: readonly ToolCall[], content: string) {
  return calls.map((call) => ({ toolCallId: call.id, content }));
}

function requestChatToolHandoff(
  active: ActiveChatStream,
  streamId: string,
  calls: ToolCall[],
  checkpoint?: CallerToolContinuation,
  recoveryContext?: ChatToolHandoffMessage['recoveryContext'],
): Promise<ChromeManagedToolHandoffOutcome> {
  const callerCheckpoint = checkpoint
    ? {
        schema_version: checkpoint.schema_version,
        run_id: checkpoint.run_id,
        turn_id: checkpoint.turn_id,
        next_event_sequence: checkpoint.next_event_sequence,
      }
    : undefined;
  const handoffId = `handoff_${crypto.randomUUID()}`;
  const signal = active.controller.signal;
  if (calls.length > MAX_CHAT_TOOL_CALLS_PER_HANDOFF) {
    return Promise.resolve({
      status: 'resolved',
      results: unansweredToolResults(calls, 'Too many browser tool calls in one step; none ran.'),
    });
  }
  return new Promise((resolve) => {
    let settled = false;
    const finish = (
      outcome: ChromeManagedToolHandoffOutcome,
      reason?: ComputerUseCancellationReason,
    ): void => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      signal.removeEventListener('abort', onAbort);
      const pendingTask = pendingChatToolHandoffs.get(handoffId)?.nativeTask;
      pendingChatToolHandoffs.delete(handoffId);
      if (!pendingTask?.terminal) pendingTask?.cancel?.(reason);
      syncBrowserStepWaitingBadge();
      resolve(outcome);
    };
    const onAbort = (): void => finish({ status: 'cancelled' });
    // A browser task at work has its own bounds (its step limit, its approvals, its model requests, a
    // pause nobody answers), so the wait for an answer starts again while one is getting on.
    const expire = (): void => {
      const task = pendingChatToolHandoffs.get(handoffId)?.nativeTask;
      const silent = task !== undefined && !task.terminal;
      if (silent && browserTaskGoesOn(task.runId)) {
        timeout = setTimeout(expire, CHAT_TOOL_HANDOFF_TIMEOUT_MS);
        return;
      }
      finish(
        callerCheckpoint
          ? { status: 'cancelled' }
          : {
              status: 'resolved',
              results: unansweredToolResults(
                calls,
                silent
                  ? browserTaskOutcomeText({ status: 'stopped', reason: 'task_silent' })
                  : 'The browser tool did not answer in time.',
              ),
            },
        'task_silent',
      );
    };
    let timeout = setTimeout(expire, CHAT_TOOL_HANDOFF_TIMEOUT_MS);
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) {
      onAbort();
      return;
    }
    const handoff: ChatToolHandoffMessage = {
      type: 'CHAT_TOOL_HANDOFF',
      owner: active.owner,
      clientInstanceId: active.clientInstanceId,
      id: streamId,
      handoffId,
      calls,
      ...(callerCheckpoint ? { callerCheckpoint } : {}),
      ...(recoveryContext ? { recoveryContext } : {}),
    };
    pendingChatToolHandoffs.set(handoffId, {
      owner: active.owner,
      clientInstanceId: active.clientInstanceId,
      streamId,
      handoff: {
        handoffId,
        calls,
        ...(callerCheckpoint ? { callerCheckpoint } : {}),
        ...(recoveryContext ? { recoveryContext } : {}),
      },
      callIds: calls.map((call) => call.id),
      callNames: calls.map((call) => call.function.name),
      signal,
      ...(callerCheckpoint ? { callerCheckpoint } : {}),
      finish,
    });
    // The panel that ran this reply is closed: the step waits for it to be reopened, which adopts the
    // reply and runs the step (ADOPT_CHAT_TURN), bounded by the handoff timeout above.
    if (active.panelGone) {
      void notifyWaitingBrowserStep(active);
      return;
    }
    void chrome.runtime.sendMessage(handoff).catch(() => {
      if (active.panelGone) {
        void notifyWaitingBrowserStep(active);
        return;
      }
      finish(
        callerCheckpoint
          ? { status: 'cancelled' }
          : {
              status: 'resolved',
              results: unansweredToolResults(
                calls,
                'The side panel closed, so the browser tool could not run.',
              ),
            },
      );
    });
  });
}

function waitingChatToolHandoffs(active: ActiveChatStream, streamId: string) {
  return [...pendingChatToolHandoffs.values()].filter(
    (pending) =>
      pending.streamId === streamId &&
      pending.clientInstanceId === active.clientInstanceId &&
      !pending.nativeTask &&
      !pending.signal.aborted &&
      sameManagedCloudOwner(pending.owner, active.owner),
  );
}

/** The steps of this reply whose browser task has started, whichever panel instance started it. */
function linkedBrowserRunsFor(active: ActiveChatStream): Array<[string, PendingChatToolHandoff]> {
  return [...pendingChatToolHandoffs.entries()].filter(
    ([, pending]) =>
      pending.streamId === active.streamId &&
      pending.nativeTask !== undefined &&
      !pending.signal.aborted &&
      sameManagedCloudOwner(pending.owner, active.owner),
  );
}

function adoptPendingChatToolHandoffs(
  active: ActiveChatStream,
  streamId: string,
  clientInstanceId: string,
): AdoptedChatToolHandoff[] {
  return waitingChatToolHandoffs(active, streamId).map((pending) => {
    pending.clientInstanceId = clientInstanceId;
    return structuredClone(pending.handoff);
  });
}

/**
 * While no side panel is open for them, the toolbar button counts the replies waiting on a browser
 * step that only the panel can run, and its tooltip says to open the panel; both clear once a panel
 * adopts them or they end.
 */
function syncBrowserStepWaitingBadge(): void {
  let waiting = 0;
  for (const active of activeChatStreams.values()) {
    if (
      active.panelGone &&
      active.streamId &&
      waitingChatToolHandoffs(active, active.streamId).length > 0
    )
      waiting += 1;
  }
  try {
    void Promise.resolve(
      chrome.action.setBadgeText({ text: waiting > 0 ? String(waiting) : '' }),
    ).catch(() => undefined);
    void Promise.resolve(
      chrome.action.setTitle({
        title:
          waiting > 0
            ? t('notifyBrowserStepWaiting')
            : (chrome.runtime.getManifest().action?.default_title ?? ''),
      }),
    ).catch(() => undefined);
  } catch {
    // The toolbar button is a hint; the notification and the reopened panel carry the state.
  }
}

async function notifyWaitingBrowserStep(active: ActiveChatStream): Promise<void> {
  if (!active.streamId || waitingChatToolHandoffs(active, active.streamId).length === 0) return;
  syncBrowserStepWaitingBadge();
  if (!(await taskNotificationsEnabled())) return;
  showNotification(
    t('notifyTaskInputTitle'),
    t('notifyBrowserStepWaiting'),
    active.historyConversationId,
    active.owner,
  );
}

function resolveChatToolHandoff(message: ResolveChatToolsMessage): boolean {
  const pending = pendingChatToolHandoffs.get(message.handoffId);
  const owner = normalizeManagedCloudOwner(message.owner);
  if (
    !pending ||
    !owner ||
    !sameManagedCloudOwner(owner, pending.owner) ||
    message.clientInstanceId !== pending.clientInstanceId ||
    message.id !== pending.streamId
  )
    return false;
  if (message.cancelled === true) {
    pending.finish({ status: 'cancelled' });
    return true;
  }
  const results = message.results;
  if (
    !Array.isArray(results) ||
    results.length !== pending.callIds.length ||
    results.some(
      (result, index) =>
        !result ||
        result.toolCallId !== pending.callIds[index] ||
        typeof result.content !== 'string',
    ) ||
    !validChatToolResults(results, pending.callerCheckpoint) ||
    (message.browserToolTier !== undefined && !isChatBrowserToolTier(message.browserToolTier)) ||
    (message.browserHistory !== undefined && message.browserHistory !== true)
  )
    return false;
  if (pending.nativeTask && !pending.nativeTask.terminal) return false;
  const tools = chatBrowserToolDefinitions(
    message.browserToolTier,
    message.browserHistory === true,
  );
  pending.finish({
    status: 'resolved',
    results: results.map((result) => ({
      toolCallId: result.toolCallId,
      content: result.content,
      ...(pending.callerCheckpoint &&
      pending.nativeTask?.context &&
      pending.nativeTask.toolCallId === result.toolCallId
        ? { browserContext: pending.nativeTask.context, taskTabs: pending.nativeTask.taskTabs }
        : result.pageRebase
          ? { browserContext: result.pageRebase }
          : {}),
      ...(result.observation !== undefined ? { observation: result.observation } : {}),
    })),
    ...(tools.length ? { tools } : {}),
  });
  return true;
}

async function isHostPermissionKeptForever(origin: string): Promise<boolean> {
  await siteAllowlistReady;
  return (
    siteAllowlistCache.has(origin) &&
    (await readBrowserControlConsent().catch(() => [] as string[])).includes(origin)
  );
}

/** A run gets on: it is at work, paused for the person, or waiting in line for a free slot. */
function browserTaskGoesOn(runId: string): boolean {
  return computerUseRuns.isAtWork(runId) || computerUseSlots.position(runId) > 0;
}

/**
 * A grant ended (`taskSiteGrants` holds the rules). Only its owner's runs lose it, and Chrome's own
 * access to the site goes when it came with a grant and no other grant or lasting approval needs it.
 */
async function siteGrantEnded(grant: TaskSiteGrant, heir: TaskSiteGrant | null): Promise<void> {
  cancelActiveRunUnlessOriginStillApproved(
    (origin, lease) =>
      lease.siteTask !== grant.task || isOriginApprovedForBrowserTasks(origin, lease.siteTask),
    'site_task_approval_ended',
  );
  if (heir && grant.hostPermissionAdded)
    await recordTransientHostPermission(heir.grantId, heir.origin).catch(() => undefined);
  await forgetTransientHostPermissions([grant.grantId]).catch(() => []);
  if (!grant.hostPermissionAdded || heir) return;
  if (
    (await isHostPermissionKeptForever(grant.origin)) ||
    (await originApprovedForSensitiveRead(grant.origin).catch(() => false)) ||
    taskSiteGrants.sitesHeld().includes(grant.origin)
  )
    return;
  await removeBrowserControlHostPermission(grant.origin);
}

async function endAllTaskSiteGrants(): Promise<void> {
  await taskSiteGrants.endAll();
  await sweepTransientHostPermissions(false);
}

async function sweepTransientHostPermissions(expiredOnly: boolean): Promise<void> {
  const entries = await listTransientHostPermissions().catch(() => []);
  if (entries.length === 0) return;
  await siteAllowlistReady;
  const plan = planTransientSweep({
    entries,
    keptOrigins: new Set(
      entries.map((entry) => entry.origin).filter((origin) => siteAllowlistCache.has(origin)),
    ),
    heldOrigins: new Set(taskSiteGrants.sitesHeld()),
    nowMs: Date.now(),
    expiredOnly,
  });
  await forgetTransientHostPermissions(plan.forgetIds).catch(() => []);
  for (const origin of plan.removeOrigins) await removeBrowserControlHostPermission(origin);
}

const scheduledTaskExecutions = new ScheduledTaskExecutionCoordinator();
interface ActiveScheduledRecovery {
  taskId: string;
  requestId: string;
  owner: ManagedCloudOwner;
  token: string;
  controller: AbortController;
  cloudRun?: ManagedCloudAgentRunReference;
}
const activeScheduledRecoveries = new Map<string, ActiveScheduledRecovery>();
const scheduledTaskCancellationAttempts = new ScheduledTaskCancellationAttemptCoordinator();
const abandonedScheduledTaskRequestIds = new Set<string>();
const retiredManagedCloudOwners = new Set<string>();
const AMBIENT_CREDENTIAL_TIMEOUT_MS = 5_000;
const SCHEDULED_RECOVERY_MAX_ATTEMPTS = 3;
const SCHEDULED_HEARTBEAT_INTERVAL_MS = 20_000;

const computerUseRuns = new ComputerUseRunCoordinator();
interface OpenDownloadQuestion {
  readonly lease: ComputerUseRunLease;
  readonly endUnanswered: () => void;
}
/** Questions about a download a page started. A task that completed can still have one open. */
const openDownloadQuestions = new Set<OpenDownloadQuestion>();

function endDownloadQuestions(of: (lease: ComputerUseRunLease) => boolean): void {
  for (const question of [...openDownloadQuestions])
    if (of(question.lease)) question.endUnanswered();
}

const pendingComputerUseApprovals = new Map<
  string,
  (message: unknown, sender: chrome.runtime.MessageSender) => void
>();
const APPROVAL_NO_LONGER_PENDING =
  'This request is no longer waiting for an answer, so nothing was done.';
interface PendingRunGuidance {
  text: string;
  settle: (applied: boolean) => void;
}
const computerUseGuidance = new Map<string, PendingRunGuidance[]>();
const computerUseStarts = new ComputerUseStartCoordinator();
/** Hands out a fresh generation to each start; a start is current while its own intent is pending. */
let computerUseStartGeneration = 0;

function isCurrentComputerUseStart(runId: string, generation: number): boolean {
  return computerUseStarts.isCurrent(runId, generation);
}

/**
 * How many tasks may run at once: the device bound, lowered by the plan's own concurrent-turn limit
 * (each running task holds an open turn on the server). The plan tier comes with the account's model
 * access, read at every task admission; an unknown tier allows one task.
 */
let currentTaskSlotLimit = MAX_PARALLEL_BROWSER_TASKS;

function applyTaskSlotLimit(planTier: string | null | undefined): void {
  const planLimit = planTier ? getPlanMaxConcurrentTurns(planTier) : 1;
  currentTaskSlotLimit =
    planLimit === null
      ? MAX_PARALLEL_BROWSER_TASKS
      : Math.max(1, Math.min(MAX_PARALLEL_BROWSER_TASKS, planLimit));
  computerUseSlots.pump();
}

const computerUseSlots = new ComputerUseSlotQueue(() => currentTaskSlotLimit);

taskSiteGrants.connect({
  goesOn: (task) =>
    [...computerUseRuns.all(), ...computerUseStarts.all()].some(
      (run) => run.siteTask === task && browserTaskGoesOn(run.runId),
    ),
  ended: siteGrantEnded,
});

/** Releases a run's slot and tells each run that was waiting for one that it is starting. */
function releaseComputerUseSlot(runId: string): void {
  computerUseSlots.release(runId);
  broadcastQueuePositions();
}

function broadcastQueuePositions(): void {
  for (const runId of computerUseSlots.queued()) {
    sendComputerUseLifecycle({
      type: 'AGI_CU_STATE',
      status: 'queued',
      runId,
      position: computerUseSlots.position(runId),
    });
  }
}

function clearPendingComputerUseStart(runId?: string): boolean {
  return computerUseStarts.cancel(runId) !== null;
}

/** Tasks a chat reply's step started: their events say so, so no other view takes them over. */
const chatLinkedRunIds = new Set<string>();
/** The chat each task was started from, by run id, while it runs. */
const runConversationIds = new Map<string, string>();

function forgetRunLinks(runId: string): void {
  chatLinkedRunIds.delete(runId);
  runConversationIds.delete(runId);
}

function sendComputerUseLifecycle(message: Record<string, unknown>): void {
  const runId = message['runId'];
  const tagged =
    typeof runId === 'string' && chatLinkedRunIds.has(runId)
      ? { ...message, chatLinked: true }
      : message;
  void chrome.runtime.sendMessage(tagged).catch(() => {
    // The owning panel may have closed; cancellation still remains authoritative.
  });
}

initDownloadLedger();
if (chrome.downloads) downloadHoldOf(chrome.downloads).dropLeftover();

function broadcastComputerUseForCurrentRun(
  lease: ComputerUseRunLease,
  message: Record<string, unknown>,
): void {
  if (!computerUseRuns.isCurrent(lease)) return;
  sendComputerUseLifecycle({
    ...message,
    runId: lease.runId,
    runGeneration: lease.generation,
    tabId: lease.tabId,
    ...(lease.windowId === undefined ? {} : { windowId: lease.windowId }),
  });
}

const AGENT_INPUT_ECHO_MS = 750;

function watchComputerUseUserInput(tabId: number, watching: boolean): void {
  const lease = computerUseRuns.forTab(tabId);
  void chrome.tabs
    .sendMessage(tabId, {
      type: 'AGI_CU_WATCH_INPUT',
      watching,
      ...(watching && lease?.tabId === tabId
        ? { runId: lease.runId, paused: Boolean(lease.takeover) }
        : {}),
    })
    .catch(() => undefined);
}

function untilHandedBack(lease: ComputerUseRunLease, takeover: ComputerUseTakeover): Promise<void> {
  const signal = lease.controller.signal;
  return new Promise<void>((resolve, reject) => {
    const onAbort = (): void => {
      reject(
        signal.reason instanceof Error
          ? signal.reason
          : new DOMException('Computer-use run was cancelled', 'AbortError'),
      );
    };
    if (signal.aborted) {
      onAbort();
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    void takeover.handedBack.then(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    });
  });
}

const takeoverDeadlines = new WeakSet<ComputerUseTakeover>();

function endTakeoverAfterLimit(lease: ComputerUseRunLease, takeover: ComputerUseTakeover): void {
  if (takeoverDeadlines.has(takeover)) return;
  takeoverDeadlines.add(takeover);
  const timer = setTimeout(() => {
    if (lease.takeover !== takeover || computerUseRuns.get(lease.runId) !== lease) return;
    cancelActiveComputerUseRun('takeover_expired', lease.runId);
  }, USER_TAKEOVER_MAX_MS);
  const clear = (): void => clearTimeout(timer);
  void takeover.handedBack.then(clear);
  lease.controller.signal.addEventListener('abort', clear, { once: true });
}

// Pages the user was already asked to act on, per conversation, so a second
// browser task the model starts for the same request does not ask again.
const HANDED_BACK_PAGES_TTL_MS = 10 * 60_000;
const handedBackPagesByConversation = new Map<string, { pages: Set<string>; expiresAt: number }>();

function handedBackPagesFor(message: StartComputerUseMessage): Set<string> | undefined {
  const key = message.callerHandoff?.streamId ?? message.historyConversationId;
  if (!key) return undefined;
  const now = Date.now();
  for (const [entryKey, entry] of handedBackPagesByConversation) {
    if (entry.expiresAt <= now) handedBackPagesByConversation.delete(entryKey);
  }
  const entry = handedBackPagesByConversation.get(key) ?? {
    pages: new Set<string>(),
    expiresAt: 0,
  };
  entry.expiresAt = now + HANDED_BACK_PAGES_TTL_MS;
  handedBackPagesByConversation.set(key, entry);
  return entry.pages;
}

function handComputerUseTabToUser(
  lease: ComputerUseRunLease,
  reason: string,
  options: { continueSite?: string } = {},
): Promise<void> {
  // A pause about a move to another site is one line with one button; the takeover limit
  // still applies, it is just not spelled out there.
  const takeover = computerUseRuns.beginTakeover(
    lease,
    options.continueSite
      ? reason.trim()
      : `${reason.trim()} ${t('cuTakeoverLimit', [USER_TAKEOVER_MAX_MINUTES])}`,
  );
  endTakeoverAfterLimit(lease, takeover);
  watchComputerUseUserInput(lease.tabId, true);
  broadcastComputerUseForCurrentRun(lease, {
    type: 'AGI_CU_STATE',
    status: 'paused',
    reason: takeover.reason,
    ...(options.continueSite ? { continueSite: options.continueSite } : {}),
  });
  return untilHandedBack(lease, takeover);
}

/** What each running browser task has already done to its pages, for the report when it stops. */
const computerUseProgressReports = new WeakMap<ComputerUseRunLease, TaskProgressReport>();

function computerUseProgressFields(lease: ComputerUseRunLease): { progress?: string } {
  const progress = computerUseProgressReports.get(lease)?.text();
  return progress ? { progress } : {};
}

function cancelActiveComputerUseRun(
  reason: ComputerUseCancellationReason,
  runId: string,
  broadcast = true,
): ComputerUseRunLease | null {
  const lease = computerUseRuns.cancel(reason, runId);
  // A stopped task gives its slot back at once; its loop may still be unwinding a browser command.
  if (lease) releaseComputerUseSlot(lease.runId);
  if (lease && broadcast) {
    sendComputerUseLifecycle({
      type: 'AGI_CU_STATE',
      status: 'stopped',
      reason,
      runId: lease.runId,
      runGeneration: lease.generation,
      tabId: lease.tabId,
      ...computerUseProgressFields(lease),
    });
  }
  return lease;
}

/** Ends every task (and start) that belongs to an account other than the one now signed in. */
function cancelComputerUseIfAuthChanged(owner: ManagedCloudOwner | null): void {
  if (!owner) computerUseStarts.cancel();
  endDownloadQuestions((lease) => !owner || !sameManagedCloudOwner(lease.authOwner, owner));
  for (const lease of computerUseRuns.all()) {
    if (!owner || !sameManagedCloudOwner(lease.authOwner, owner))
      cancelActiveComputerUseRun('account_changed', lease.runId);
  }
}

function broadcastManagedChatChunk(
  owner: ManagedCloudOwner,
  clientInstanceId: string,
  id: string,
  input: Omit<ChatChunkMessage, 'type' | 'owner' | 'clientInstanceId' | 'id'>,
): Promise<void> {
  const chunk: ChatChunkMessage = {
    type: 'CHAT_CHUNK',
    owner,
    clientInstanceId,
    id,
    ...input,
  };
  return chrome.runtime
    .sendMessage(chunk)
    .then(() => undefined)
    .catch(() => {
      // The extension view may have closed while the server-owned run continues.
    });
}

function publishManagedChatChunk(
  streamKey: string,
  active: ActiveChatStream,
  id: string,
  input: Omit<ChatChunkMessage, 'type' | 'owner' | 'clientInstanceId' | 'id'>,
): void {
  if (!isCurrentManagedCloudOperation(activeChatStreams.get(streamKey), active)) return;
  broadcastManagedChatChunk(active.owner, active.clientInstanceId, id, input);
}

async function cancelManagedCloudRunWithCapturedCredential(
  active: Pick<ActiveChatStream, 'token' | 'cloudRun'>,
): Promise<boolean> {
  if (!active.cloudRun) return true;
  const controller = new AbortController();
  try {
    const cancellation = await withTimeout(
      cancelChromeManagedRun(
        active.cloudRun,
        {
          getAuthToken: async () => active.token,
        },
        controller.signal,
      ),
      MANAGED_RUN_CANCELLATION_TIMEOUT_MS,
    );
    if (cancellation.status === 'success') return true;
    logger.warn('Managed Cloud run cancellation failed', {
      runId: active.cloudRun.runId,
      error: cancellation.message,
    });
    return false;
  } catch (error) {
    logger.warn('Managed Cloud run cancellation failed', {
      runId: active.cloudRun.runId,
      error,
    });
    return false;
  } finally {
    controller.abort();
  }
}

async function loadScheduledTaskRunJournalsForTeardown(): Promise<ScheduledTaskRunJournal[]> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    try {
      return await loadScheduledTaskRunJournals();
    } catch (error) {
      lastError = error;
      logger.warn('Failed to read scheduled cancellation journals during owner teardown', {
        attempt,
        error,
      });
      if (attempt < 3) await sleep(100 * attempt);
    }
  }
  throw lastError instanceof Error
    ? lastError
    : new Error('Scheduled cancellation journals could not be read.');
}

async function invalidateManagedCloudOwner(
  owner: ManagedCloudOwner,
  includeInactiveJournals = false,
): Promise<void> {
  const admittedStreams: ActiveChatStream[] = [];
  for (const [streamKey, active] of activeChatStreams) {
    if (!sameManagedCloudOwner(active.owner, owner)) continue;
    active.cancelRequested = true;
    active.controller.abort();
    activeChatStreams.delete(streamKey);
    settleStoppedDetachedTurn(active, t('spTurnStoppedAccountChanged'));
    admittedStreams.push(active);
  }
  const admittedRecoveries: ActiveScheduledRecovery[] = [];
  for (const [requestId, recovery] of activeScheduledRecoveries) {
    if (!sameManagedCloudOwner(recovery.owner, owner)) continue;
    recovery.controller.abort();
    activeScheduledRecoveries.delete(requestId);
    admittedRecoveries.push(recovery);
  }

  const immediateCancellations: Array<{
    requestId?: string;
    runId: string;
    result: Promise<boolean>;
  }> = [];
  const queuedRunIds = new Set<string>();
  const queueImmediateCancellation = (
    active: Pick<ActiveChatStream, 'token' | 'cloudRun' | 'requestId'>,
  ): void => {
    if (!active.cloudRun || queuedRunIds.has(active.cloudRun.runId)) return;
    queuedRunIds.add(active.cloudRun.runId);
    immediateCancellations.push({
      ...(active.requestId ? { requestId: active.requestId } : {}),
      runId: active.cloudRun.runId,
      result: cancelManagedCloudRunWithCapturedCredential(active),
    });
  };
  // The token of a long reply has expired by now; the worker may still hold a newer one.
  const ambientCredential = includeInactiveJournals
    ? await withTimeout(getManagedCloudAuthContext(), AMBIENT_CREDENTIAL_TIMEOUT_MS).catch(
        () => null,
      )
    : null;
  const journalCredential =
    ambientCredential && sameManagedCloudOwner(ambientCredential.owner, owner)
      ? ambientCredential
      : null;
  if (journalCredential)
    for (const admitted of [...admittedStreams, ...admittedRecoveries])
      admitted.token = journalCredential.token;
  for (const active of admittedStreams) queueImmediateCancellation(active);
  for (const recovery of admittedRecoveries) queueImmediateCancellation(recovery);

  const cancellations: Promise<void>[] = [];
  let journals: ScheduledTaskRunJournal[];
  try {
    journals = await loadScheduledTaskRunJournalsForTeardown();
  } catch (error) {
    await Promise.allSettled(immediateCancellations.map((entry) => entry.result));
    throw error;
  }
  const journalsByRequestId = new Map(journals.map((journal) => [journal.requestId, journal]));
  const scheduledRequests = new Set<string>();
  for (const active of admittedStreams) {
    const journal = active.requestId ? journalsByRequestId.get(active.requestId) : undefined;
    if (journal) {
      scheduledRequests.add(journal.requestId);
      cancellations.push(
        abandonScheduledTaskRun(
          journal,
          { token: active.token, owner: active.owner },
          active.cloudRun,
        ).then(() => undefined),
      );
    }
  }
  for (const recovery of admittedRecoveries) {
    if (scheduledRequests.has(recovery.requestId)) continue;
    const journal = journalsByRequestId.get(recovery.requestId);
    if (!journal) continue;
    scheduledRequests.add(recovery.requestId);
    cancellations.push(
      abandonScheduledTaskRun(
        journal,
        { token: recovery.token, owner: recovery.owner },
        recovery.cloudRun,
      ).then(() => undefined),
    );
  }
  if (includeInactiveJournals) {
    for (const journal of journals) {
      if (!sameManagedCloudOwner(journal.owner, owner)) continue;
      if (scheduledRequests.has(journal.requestId)) continue;
      scheduledRequests.add(journal.requestId);
      cancellations.push(
        abandonScheduledTaskRun(journal, journalCredential, journal.cloudRun).then(() => undefined),
      );
    }
  }
  const journalResults = await Promise.allSettled(cancellations);
  const journalFailures = journalResults.filter(
    (result): result is PromiseRejectedResult => result.status === 'rejected',
  );
  const immediateResults = await Promise.allSettled(
    immediateCancellations.map((entry) => entry.result),
  );
  const uncancelledWithoutJournal = immediateResults.flatMap((result, index) => {
    const entry = immediateCancellations[index];
    if (!entry || result.status === 'rejected') return entry ? [entry.runId] : [];
    return !result.value && (!entry.requestId || !scheduledRequests.has(entry.requestId))
      ? [entry.runId]
      : [];
  });
  if (journalFailures.length > 0 || uncancelledWithoutJournal.length > 0) {
    logger.error('Managed Cloud owner teardown did not durably cover every run', {
      journalFailures: journalFailures.map((result) => result.reason),
      uncancelledWithoutJournal,
    });
    throw new Error('Managed Cloud owner teardown could not durably cancel every admitted run.');
  }
}

function retireManagedCloudOwner(owner: ManagedCloudOwner): void {
  abortConversationSyncForOwnerChange();
  retiredManagedCloudOwners.add(managedCloudOwnerKey(owner));
  while (retiredManagedCloudOwners.size > 100) {
    const oldest = retiredManagedCloudOwners.values().next().value;
    if (typeof oldest !== 'string') break;
    retiredManagedCloudOwners.delete(oldest);
  }
}

function isRetiredManagedCloudOwner(owner: ManagedCloudOwner): boolean {
  return retiredManagedCloudOwners.has(managedCloudOwnerKey(owner));
}

async function invalidateRejectedManagedCloudCredential(
  rejected: Pick<ActiveChatStream, 'owner' | 'token'>,
): Promise<void> {
  endDownloadQuestions((lease) => sameManagedCloudOwner(lease.authOwner, rejected.owner));
  for (const computerUseLease of computerUseRuns.all()) {
    if (sameManagedCloudOwner(computerUseLease.authOwner, rejected.owner))
      cancelActiveComputerUseRun('account_changed', computerUseLease.runId);
  }
  const teardownErrors: unknown[] = [];
  try {
    await invalidateManagedCloudOwner(rejected.owner);
  } catch (error) {
    teardownErrors.push(error);
  }
  let current: ManagedCloudAuthContext | null = null;
  let refreshed = false;
  try {
    current = await getManagedCloudAuthContext(true);
    refreshed = true;
  } catch (error) {
    logger.warn('Failed to refresh the rejected Managed Cloud credential', error);
    teardownErrors.push(error);
  }
  if (refreshed && (!current || !sameManagedCloudOwner(current.owner, rejected.owner))) {
    retireManagedCloudOwner(rejected.owner);
    try {
      await invalidateManagedCloudOwner(rejected.owner, true);
    } catch (error) {
      teardownErrors.push(error);
    }
  }
  if (teardownErrors.length > 0) {
    logger.error('Rejected Managed Cloud credential teardown was incomplete', teardownErrors);
    throw new Error('Rejected Managed Cloud credential teardown was incomplete.');
  }
}

// Pending requests waiting for responses
const pendingRequests = new Map<
  string,
  {
    resolve: (value: ExtensionResponse) => void;
    reject: (reason: unknown) => void;
    timeout: ReturnType<typeof setTimeout>;
    allowUnsignedResponse: boolean;
    port: chrome.runtime.Port;
    removeAbort?: () => void;
  }
>();
const pendingContextHandoffApprovals = new Set<string>();

const webmcpToolsByTab = new Map<
  number,
  {
    tools: WebMCPToolInfo[];
    url: string;
    timestamp: number;
    navigationGeneration: number;
  }
>();
const webmcpNavigationGenerationByTab = new Map<number, number>();

const NATIVE_HOST_NAME = 'com.agiworkforce.browser';
const NATIVE_REQUEST_TIMEOUT_MS = 10000;
const CONTENT_SCRIPT_FORWARD_TIMEOUT_MS = 30000;
const NATIVE_CONNECT_MAX_WAIT_MS = 2000;
const NATIVE_CONNECT_POLL_INTERVAL_MS = 100;
const TAB_GROUP_NAME = 'AGI';

const _bgCtx = {
  nativeReconnectTimer: null as ReturnType<typeof setTimeout> | null,
  nativeReconnect: NATIVE_RECONNECT_START,
  nativeConnectAttempt: 0,
  nativeHandshakeInFlight: false,
  nativeReconnectGaveUp: false,
  nativeSuspendInProgress: false,
  revocationRetryAt: 0,
};

const DESKTOP_NOT_PAIRED =
  'This browser profile is not paired with Desktop. Pair it in the extension settings.';
const DESKTOP_PAIRED_ELSEWHERE =
  'Desktop no longer recognizes this browser profile, so the pairing was removed here. Pair it again in the extension settings.';
const DESKTOP_REVOCATION_RETRY_MS = 5 * 60_000;

let nativeSessionSecret: ArrayBuffer | null = null;

async function importHmacKey(rawSecret: ArrayBuffer): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', rawSecret, { name: 'HMAC', hash: 'SHA-256' }, false, [
    'sign',
    'verify',
  ]);
}

async function computeEnvelopeMac(
  id: string,
  timestamp: number,
  body: unknown,
  sessionSecret: ArrayBuffer | null = nativeSessionSecret,
): Promise<string | null> {
  if (!sessionSecret) return null;
  const payload = `${id}|${timestamp}|${JSON.stringify(body)}`;
  const key = await importHmacKey(sessionSecret);
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payload));
  return Array.from(new Uint8Array(sig))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function setNativeSessionSecret(hex: string | undefined): void {
  const isWellFormed =
    typeof hex === 'string' && hex.length === 64 && /^[0-9a-fA-F]{64}$/.test(hex);
  if (!isWellFormed) {
    logger.warn(
      '[native-mac] Native host did not return a well-formed session_secret; ' +
        'the connection will be rejected before privileged requests are sent.',
    );
    nativeSessionSecret = null;
    return;
  }
  const bytes = new Uint8Array(32);
  for (let i = 0; i < 32; i++) {
    bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  nativeSessionSecret = bytes.buffer;
}

const NATIVE_RECONNECT_GAVE_UP_KEY = 'agi_native_reconnect_gave_up';
const NATIVE_RECONNECT_PROGRESS_KEY = 'agi_native_reconnect';
const DESKTOP_PAIRED_KEY = 'connectedToDesktop';

/**
 * Held in session storage rather than a worker-local flag: MV3 restarts the
 * worker freely, and a fresh one used to retry a host that had already been
 * declared permanently unavailable earlier in the same browser session.
 * The progress is kept beside it: a Desktop that is only closed is waited for,
 * and a new worker must not start its quick attempts again.
 */
const nativeReconnectRestored: Promise<void> = chrome.storage.session
  .get([NATIVE_RECONNECT_GAVE_UP_KEY, NATIVE_RECONNECT_PROGRESS_KEY])
  .then((stored) => {
    if (stored[NATIVE_RECONNECT_GAVE_UP_KEY] === true) _bgCtx.nativeReconnectGaveUp = true;
    _bgCtx.nativeReconnect = parseNativeReconnectProgress(stored[NATIVE_RECONNECT_PROGRESS_KEY]);
  })
  .catch((error: unknown) => {
    logger.warn('Failed to restore the native reconnect state', error);
  });

function setNativeReconnectGaveUp(gaveUp: boolean): void {
  _bgCtx.nativeReconnectGaveUp = gaveUp;
  void chrome.storage.session
    .set({ [NATIVE_RECONNECT_GAVE_UP_KEY]: gaveUp })
    .catch((error: unknown) => {
      logger.warn('Failed to persist the native reconnect state', error);
    });
}

function setNativeReconnectProgress(progress: NativeReconnectProgress): void {
  _bgCtx.nativeReconnect = progress;
  void chrome.storage.session
    .set({ [NATIVE_RECONNECT_PROGRESS_KEY]: progress })
    .catch((error: unknown) => {
      logger.warn('Failed to persist the native reconnect progress', error);
    });
}

/**
 * `connectedToDesktop` says how the stored pairing stands, never that Desktop
 * is connected right now. True once Desktop has answered on this profile, and
 * absent while a new pairing has not had an answer yet: both are waited for.
 * False ends that, and only a permanently unavailable host, an unpair, Desktop
 * refusing this profile's pair token, or a Managed Cloud account change sets
 * it. A new pairing and a reconnect the person asks for lift it again.
 */
function setDesktopPaired(paired: boolean): void {
  void storageUtils.setItem(DESKTOP_PAIRED_KEY, paired);
}

/**
 * A pairing is a credential of one account. Drop it when this worker can
 * read a different signed-in account, or a real sign-out. A Clerk read that
 * throws is not a sign-out: the native session stays until the account is known.
 * Returns true when the pairing was released.
 */
async function definitiveSignedInAccount(
  clerkRead?: Promise<ManagedCloudAuthContext | null>,
): Promise<string | null | undefined> {
  if (!isClerkExtensionAuthConfigured()) return undefined;
  try {
    const context = await (clerkRead ?? getFreshClerkAuthContext());
    return context?.owner.accountId ?? null;
  } catch {
    return undefined;
  }
}

async function releaseDesktopPairingOfOtherAccount(
  signedInAccountId: string | null,
): Promise<boolean> {
  if (!(await desktopPairingRejectsAccount(signedInAccountId))) {
    if (signedInAccountId !== null) await bindUnboundDesktopPairing(signedInAccountId);
    return false;
  }
  await releaseDesktopPairing('The signed-in account changed.', false);
  return true;
}

async function revokeMismatchedDesktopPairing(
  clerkRead?: Promise<ManagedCloudAuthContext | null>,
): Promise<boolean> {
  const signedInAccountId = await definitiveSignedInAccount(clerkRead);
  if (signedInAccountId === undefined) return false;
  return releaseDesktopPairingOfOtherAccount(signedInAccountId);
}

function shortcutAccount(): Promise<string | null | undefined> {
  return isClerkExtensionAuthConfigured() ? definitiveSignedInAccount() : Promise.resolve(null);
}

/** Tasks, permissions and pairing first: they are what could still act for the account. */
const accountBoundary = createAccountBoundary({
  retire: retireManagedCloudOwner,
  isRetired: isRetiredManagedCloudOwner,
  steps: {
    // The tasks end before the permissions: once a permission they run on is gone they would stop
    // for that instead, and say so to the person.
    permissions: async (left) => {
      clearPendingComputerUseStart();
      for (const queuedRunId of computerUseSlots.queued())
        computerUseSlots.withdraw(queuedRunId, new ComputerUseRunCancelledError('account_changed'));
      endDownloadQuestions((lease) => !left || lease.authOwner.accountId === left.accountId);
      for (const lease of computerUseRuns.all())
        if (!left || lease.authOwner.accountId === left.accountId)
          cancelActiveComputerUseRun('account_changed', lease.runId);
      // The approval to work on websites belongs to the person who gave it: the next is asked.
      allSitesApprovalCache = false;
      await writeAllSitesApproval(false);
      await endAllTaskSiteGrants();
    },
    pairing: (left, next) =>
      left
        ? releaseDesktopPairing('The signed-in account changed.', false)
        : releaseDesktopPairingOfOtherAccount(next?.accountId ?? null),
    recordings: discardAllRecordingSessions,
    downloads: forgetSessionDownloads,
    actionReceipts: discardAutomationAuditOutbox,
    autofillProfile: clearAutofillProfile,
    savedData: () =>
      Promise.all([
        chrome.storage.local.remove([
          ACCOUNT_MEMORY_CACHE_KEY,
          ACTIVE_PROJECT_KEY,
          PROJECT_NAME_CACHE_KEY,
        ]),
        chrome.storage.session.remove([
          SCHEDULE_DRAFT_STORAGE_KEY,
          CONTEXT_HANDOFF_STORAGE_KEY,
          'agi_pending_chat',
        ]),
      ]),
    notifications: clearOwnNotifications,
  },
  namedAccounts: accountsNamedByStoredItems,
  onLeftUnannounced: (owner) =>
    void invalidateManagedCloudOwner(owner, true).catch((error: unknown) =>
      logger.warn('Not every reply of the earlier account could be stopped', error),
    ),
});

/** The approval, the autofill profile and the project names carry no owner; these do. */
async function accountsNamedByStoredItems(): Promise<string[]> {
  const stored = await chrome.storage.local.get([ACCOUNT_MEMORY_CACHE_KEY, ACTIVE_PROJECT_KEY]);
  const owners = Object.values(stored).map(
    (item) => normalizeManagedCloudOwner((item as { owner?: unknown } | null)?.owner)?.accountId,
  );
  return [...owners, (await readPairedDesktopRecord())?.accountId].filter(
    (accountId): accountId is string => Boolean(accountId),
  );
}

/** A notification already on screen can quote an answer or name a task. */
async function clearOwnNotifications(): Promise<void> {
  const shown = await chrome.notifications?.getAll?.();
  await Promise.all(Object.keys(shown ?? {}).map((id) => chrome.notifications.clear(id)));
}

/** The website can log out while the worker is not running, and then no event says so. */
async function leaveAccountThatEndedUnseen(): Promise<void> {
  if (!(await accountBoundary.mayHoldAccount())) return;
  if ((await syncHostSessionCookieState()) === 'absent') await reconcileAccountOwnedTools();
}

/** The client in use can still hold the session that ended, so it is asked again when it does. */
async function readAccountAfter(left: ManagedCloudOwner): Promise<ManagedCloudAuthContext | null> {
  const context = await getFreshClerkAuthContext();
  return sameManagedCloudOwner(context?.owner, left) ? getFreshClerkAuthContext(true) : context;
}

async function reconcileAccountOwnedTools(
  clerkRead?: Promise<ManagedCloudAuthContext | null>,
): Promise<void> {
  const signedInAccountId = await definitiveSignedInAccount(clerkRead);
  if (signedInAccountId === undefined) return;
  await releaseDesktopPairingOfOtherAccount(signedInAccountId);
  if (signedInAccountId !== null) await claimUnownedRecordings(signedInAccountId);
}

/**
 * Unpairs this profile. When Desktop cannot be told now, the unpair is owed
 * and retried on later worker starts with the token Desktop needs to accept it.
 * `keepUnlessOwed` keeps the pairing when that debt cannot be recorded, so a
 * user unpair is never silently half done; an account change releases anyway.
 */
async function releaseDesktopPairing(
  reason: string,
  keepUnlessOwed: boolean,
): Promise<{ acknowledged: boolean; owed: boolean; kept: boolean }> {
  const token = await readDesktopPairToken();
  const acknowledged = await disconnectPairedNativeHost(reason);
  const owed = !acknowledged && token !== null && (await oweDesktopRevocation(token));
  if (!acknowledged && token !== null && !owed && keepUnlessOwed) {
    return { acknowledged, owed, kept: true };
  }
  await releaseStoredDesktopPairing();
  if (owed) {
    _bgCtx.revocationRetryAt = 0;
    void settleOwedDesktopRevocation();
  }
  return { acknowledged, owed, kept: false };
}

/** Tries to deliver an owed unpair, at most once per retry window. True while one is owed. */
async function settleOwedDesktopRevocation(): Promise<boolean> {
  if (!(await readPendingDesktopRevocation())) return false;
  if (state.nativePort || _bgCtx.nativeHandshakeInFlight) return true;
  if (Date.now() < _bgCtx.revocationRetryAt) return true;
  _bgCtx.revocationRetryAt = Date.now() + DESKTOP_REVOCATION_RETRY_MS;
  resetNativeReconnectState();
  connectToNativeHost();
  return true;
}

async function readDesktopConnectCredential(): Promise<{
  token: string;
  revocation: PendingDesktopRevocation | null;
} | null> {
  try {
    const revocation = await readPendingDesktopRevocation();
    if (revocation) return { token: revocation.token, revocation };
    const token = await readDesktopPairToken();
    return token ? { token, revocation: null } : null;
  } catch {
    return null;
  }
}

/**
 * A user who has never paired AGI Desktop has no native host to reach, so an
 * automatic connectNative on every worker start only produced a failed connect
 * and a warning. Pairing, manual reconnect and any request that needs the host
 * still connect directly.
 */
async function shouldAutoConnectToDesktop(): Promise<boolean> {
  await nativeReconnectRestored;
  if (_bgCtx.nativeReconnectGaveUp) return false;
  if (await revokeMismatchedDesktopPairing()) return false;
  return holdsDesktopPairing();
}

/**
 * Takes the automatic attempt that is due, if one is. Returns whether a paired
 * Desktop is still being waited for, which is what keeps the alarm set.
 */
async function resumeDesktopConnection(): Promise<boolean> {
  await nativeReconnectRestored;
  if (state.nativePort || _bgCtx.nativeHandshakeInFlight) return holdsDesktopPairing();
  let answeredAttempts = 0;
  if (isWaitingForDesktop(_bgCtx.nativeReconnect)) {
    if (!(await holdsDesktopPairing())) return false;
    const plan = await planWaitingAttempt(
      _bgCtx.nativeReconnect,
      Date.now(),
      isDesktopBridgeAnswering,
    );
    if (!plan.due) {
      noteAnsweredAttempts(plan.answeredAttempts);
      return holdsDesktopPairing();
    }
    answeredAttempts = plan.answeredAttempts;
  }
  if (!(await shouldAutoConnectToDesktop())) return false;
  if (!state.nativePort && !_bgCtx.nativeHandshakeInFlight) noteAnsweredAttempts(answeredAttempts);
  connectToNativeHost();
  return true;
}

function noteAnsweredAttempts(answeredAttempts: number): void {
  if (_bgCtx.nativeReconnect.answeredAttempts === answeredAttempts) return;
  setNativeReconnectProgress({ ..._bgCtx.nativeReconnect, answeredAttempts });
}

/** Whether a pairing is stored that nothing has ended, also before Desktop first answered on it. */
async function holdsDesktopPairing(): Promise<boolean> {
  return (
    !_bgCtx.nativeReconnectGaveUp &&
    (await storageUtils.getItem<boolean>(DESKTOP_PAIRED_KEY)) !== false &&
    (await readDesktopPairToken()) !== null
  );
}

/**
 * Work that needs Desktop tries it now: the next automatic attempt can be a
 * minute away. It waits while the handshake is under way, because a host can
 * take seconds to start, and stops as soon as that attempt has failed.
 */
async function reachDesktopNow(): Promise<boolean> {
  if (state.nativePort && state.isNativeConnected) return true;
  await nativeReconnectRestored;
  if (_bgCtx.nativeReconnectGaveUp || (await revokeMismatchedDesktopPairing())) return false;
  if ((await readDesktopPairToken()) === null) return false;
  connectToNativeHost();
  return waitForNativeConnection(
    NATIVE_REQUEST_TIMEOUT_MS,
    () => state.nativePort !== null || _bgCtx.nativeHandshakeInFlight,
  );
}

function clearNativeReconnectTimer(): void {
  if (_bgCtx.nativeReconnectTimer) {
    clearTimeout(_bgCtx.nativeReconnectTimer);
    _bgCtx.nativeReconnectTimer = null;
  }
}

async function disconnectPairedNativeHost(reason: string): Promise<boolean> {
  activePairedBrowserCommand?.driver?.cancel(reason);
  const port = state.nativePort;
  const sessionSecret = nativeSessionSecret;
  clearNativeReconnectTimer();
  setNativeReconnectGaveUp(true);
  setDesktopPaired(false);
  const unpaired = (
    port && sessionSecret && state.isNativeConnected
      ? await sendNativeRequest(
          {
            type: NATIVE_BROWSER_UNPAIR_MESSAGE,
          },
          { requireAuthenticatedSession: true, connection: { port, sessionSecret } },
        ).catch(() => null)
      : null
  ) as { success?: boolean } | null;
  if (state.nativePort === port) dropNativeConnection(port, reason);
  return unpaired?.success === true;
}

function dropNativeConnection(port: chrome.runtime.Port | null, reason: string): void {
  if (port) rejectPendingNativeRequests(port, reason);
  state.nativePort = null;
  nativeSessionSecret = null;
  state.isNativeConnected = false;
  state.connectionStatus = 'disconnected';
  _bgCtx.nativeHandshakeInFlight = false;
  clearNativeReconnectTimer();
  setNativeReconnectGaveUp(true);
  setDesktopPaired(false);
  try {
    port?.disconnect();
  } catch (error) {
    logger.debug('Native disconnect after unpair failed', error);
  }
  void notifyConnectionStatusChange();
}

async function deliverOwedDesktopRevocation(
  port: chrome.runtime.Port,
  revocationId: string,
): Promise<void> {
  const receipt = (await sendNativeRequest(
    { type: NATIVE_BROWSER_UNPAIR_MESSAGE },
    { handshakePort: port },
  )) as unknown as { success?: boolean } | null;
  if (state.nativePort !== port) return;
  if (receipt?.success !== true) throw new Error('Desktop did not remove the pairing.');
  await settlePendingDesktopRevocation(revocationId);
  dropNativeConnection(port, 'The browser was unpaired from Desktop.');
}

/**
 * Leaves a connection Desktop no longer answers on. The host process goes with
 * the port, and so does what kept this worker awake.
 */
function leaveNativeConnection(port: chrome.runtime.Port | null, error: string): void {
  if (port) rejectPendingNativeRequests(port, 'The original AGI Desktop connection failed.');
  state.isNativeConnected = false;
  state.connectionStatus = 'disconnected';
  state.nativePort = null;
  nativeSessionSecret = null;
  _bgCtx.nativeHandshakeInFlight = false;
  try {
    port?.disconnect();
  } catch (disconnectError) {
    logger.debug('Native port disconnect after a failed connection failed', disconnectError);
  }
  state.lastNativeError = error;
  void notifyConnectionStatusChange();
}

function resetNativeReconnectState(): void {
  setNativeReconnectProgress(NATIVE_RECONNECT_START);
  setNativeReconnectGaveUp(false);
  clearNativeReconnectTimer();
}

async function triggerManualReconnect(): Promise<ExtensionResponse> {
  activePairedBrowserCommand?.driver?.cancel('The AGI Desktop connection was replaced.');
  resetNativeReconnectState();
  void storageUtils.removeItem(DESKTOP_PAIRED_KEY);
  const previousPort = state.nativePort;
  state.nativePort = null;
  nativeSessionSecret = null;
  _bgCtx.nativeHandshakeInFlight = false;
  if (previousPort) {
    rejectPendingNativeRequests(previousPort, 'The AGI Desktop connection was replaced.');
    try {
      previousPort.disconnect();
    } catch (error) {
      logger.debug('Manual reconnect disconnect failed', error);
    }
  }

  state.nativePort = null;
  state.isNativeConnected = false;
  state.lastNativeError = null;
  state.connectionStatus = 'connecting';
  void notifyConnectionStatusChange();

  connectToNativeHost();
  const connected = await waitForNativeConnection(NATIVE_CONNECT_MAX_WAIT_MS);

  return {
    success: true,
    nativeConnected: connected,
    connectionStatus: connected ? 'connected' : state.connectionStatus,
  } as ExtensionResponse;
}

function scheduleNativeReconnect(trigger: string): void {
  // The timers below end with the worker, so the alarm is set from the first attempt on.
  armMaintenanceAlarm();
  if (_bgCtx.nativeReconnectTimer) {
    return;
  }

  setNativeReconnectProgress({
    ..._bgCtx.nativeReconnect,
    attempt: Math.min(_bgCtx.nativeReconnect.attempt + 1, NATIVE_RECONNECT_MAX_ATTEMPTS),
  });

  const delay = nativeReconnectDelayMs(_bgCtx.nativeReconnect.attempt);
  if (delay === null) {
    logger.info('AGI Desktop is still away; the maintenance alarm waits for it', { trigger });
    state.connectionStatus = 'disconnected';
    void notifyConnectionStatusChange();
    return;
  }

  logger.info('Scheduling native reconnect', {
    trigger,
    attempt: _bgCtx.nativeReconnect.attempt,
    delayMs: delay,
  });

  if (state.connectionStatus !== 'connecting') {
    state.connectionStatus = 'connecting';
    void notifyConnectionStatusChange();
  }

  _bgCtx.nativeReconnectTimer = setTimeout(() => {
    _bgCtx.nativeReconnectTimer = null;
    connectToNativeHost();
  }, delay);
}

async function waitForNativeConnection(
  timeoutMs: number,
  isUnderWay: () => boolean = () => true,
): Promise<boolean> {
  const startedAt = Date.now();
  while (Date.now() - startedAt < timeoutMs) {
    if (state.nativePort && state.isNativeConnected) {
      return true;
    }
    if (!isUnderWay()) return false;
    await sleep(NATIVE_CONNECT_POLL_INTERVAL_MS);
  }
  return false;
}

function initialize(): void {
  guardAccountReads(accountBoundary.enter);
  void restrictStorageToTrustedContexts(chrome.storage, (area, error) => {
    logger.error('Failed to restrict Chrome storage to extension pages', { area, error });
  });
  chrome.runtime.onMessage.addListener(handleMessage);
  chrome.runtime.onConnect.addListener(handleManagedChatKeepalivePort);
  chrome.runtime.onConnect.addListener(handleSidePanelPresencePort);
  chrome.runtime.onConnect.addListener(handleInPagePromptPort);
  void sweepTransientHostPermissions(false);
  void initializeSyncedPreferences(chrome.storage, (error) => {
    logger.warn('Failed to mirror a cross-device preference', error);
  }).catch((error) => {
    logger.warn('Failed to initialize cross-device preferences', error);
  });
  void purgeLegacyProviderCredentials(chrome.storage).then((failures) => {
    if (failures.length > 0) {
      logger.warn('Failed to purge the obsolete provider credential from Chrome storage', {
        storageAreas: failures,
      });
    }
  });
  if (sidePanelAvailable()) {
    chrome.sidePanel.setPanelBehavior?.({ openPanelOnActionClick: false }).catch((err) => {
      logger.warn('setPanelBehavior(openPanelOnActionClick) failed', err);
    });
  }
  watchSyncHostSession(() => {
    void reconcileAccountOwnedTools();
  });
  void leaveAccountThatEndedUnseen().catch((error: unknown) =>
    logger.warn('The account of the last worker could not be checked', error),
  );
  void resumeDesktopConnection();
  void restoreScheduledTaskAlarms()
    .then(recoverScheduledTaskRuns)
    .catch((error) => logger.warn('Failed to restore scheduled Managed Cloud work', error));
}

const openSidePanelWindows = new Map<number, number>();

function publishSidePanelPresence(
  windowId: number,
  open: boolean = openSidePanelWindows.has(windowId),
): void {
  const message: SidePanelPresenceMessage = {
    type: SIDE_PANEL_PRESENCE_MESSAGE,
    open,
  };
  void chrome.tabs
    .query({ windowId })
    .then((tabs) => {
      for (const tab of tabs) {
        if (tab.id !== undefined) void chrome.tabs.sendMessage(tab.id, message).catch(() => {});
      }
    })
    .catch(() => {});
}

function handleSidePanelPresencePort(port: chrome.runtime.Port): void {
  if (port.name !== SIDE_PANEL_PORT_NAME) return;
  if (
    !isTrustedExtensionPageSender(
      {
        id: port.sender?.id,
        url: port.sender?.url,
        origin: port.sender?.origin,
        tabUrl: port.sender?.tab?.url,
        hasTab: port.sender?.tab != null,
      },
      chrome.runtime.id,
      chrome.runtime.getURL('/').replace(/\/+$/, ''),
    )
  ) {
    port.disconnect();
    return;
  }
  let registeredWindow: number | null = null;
  let panelId: string | null = null;
  port.onMessage.addListener((message: unknown) => {
    const { windowId, clientInstanceId } = (message ?? {}) as {
      windowId?: unknown;
      clientInstanceId?: unknown;
    };
    if (typeof clientInstanceId === 'string' && panelId === null) {
      panelId = clientInstanceId;
      sidePanelPorts.set(panelId, (sidePanelPorts.get(panelId) ?? 0) + 1);
    }
    if (typeof windowId !== 'number' || registeredWindow !== null) return;
    registeredWindow = windowId;
    openSidePanelWindows.set(windowId, (openSidePanelWindows.get(windowId) ?? 0) + 1);
    publishSidePanelPresence(windowId);
  });
  port.onDisconnect.addListener(() => {
    if (panelId !== null) {
      const left = (sidePanelPorts.get(panelId) ?? 1) - 1;
      if (left > 0) sidePanelPorts.set(panelId, left);
      else sidePanelPorts.delete(panelId);
      void endSitesOfClosedPanel(panelId);
    }
    if (registeredWindow === null) return;
    const remaining = (openSidePanelWindows.get(registeredWindow) ?? 1) - 1;
    if (remaining > 0) openSidePanelWindows.set(registeredWindow, remaining);
    else openSidePanelWindows.delete(registeredWindow);
    void settleClosedSidePanel(registeredWindow, port.sender?.documentId);
  });
}

/** The open ports of each side panel, by the id the panel gives itself. */
const sidePanelPorts = new Map<string, number>();
const OPEN_PANEL_ANSWER_MS = 1_000;

/**
 * A closed panel ends what was allowed in it, whichever other panels are open. The dropped port is all
 * Chrome reliably tells the worker: a message sent while the page goes away does not arrive. A panel
 * that only lost its port is still there to say so, and keeps what it was given.
 */
async function endSitesOfClosedPanel(panelId: string): Promise<void> {
  if (sidePanelPorts.has(panelId)) return;
  const question: SidePanelStillOpenMessage = {
    type: SIDE_PANEL_STILL_OPEN_MESSAGE,
    clientInstanceId: panelId,
  };
  const answer: unknown = await Promise.race([
    chrome.runtime.sendMessage(question).catch(() => undefined),
    sleep(OPEN_PANEL_ANSWER_MS),
  ]);
  if (answer === true || sidePanelPorts.has(panelId)) return;
  await taskSiteGrants.endPanel(panelId);
}

async function settleClosedSidePanel(
  windowId: number,
  closingDocumentId: string | undefined,
): Promise<void> {
  const remaining = (
    await chrome.runtime
      .getContexts({ contextTypes: ['SIDE_PANEL' as chrome.runtime.ContextType] })
      .catch(() => [])
  ).filter((panel) => panel.documentId === undefined || panel.documentId !== closingDocumentId);
  publishSidePanelPresence(
    windowId,
    openSidePanelWindows.has(windowId) || remaining.some((panel) => panel.windowId === windowId),
  );
  if (remaining.length === 0 && openSidePanelWindows.size === 0) {
    // Nobody can see the card of a finished task any more.
    endDownloadQuestions((lease) => !computerUseRuns.isCurrent(lease));
    await endAllTaskSiteGrants();
  }
}

function handleManagedChatKeepalivePort(port: chrome.runtime.Port): void {
  const clientInstanceId = parseManagedChatPortName(port.name);
  if (!clientInstanceId) return;
  if (
    !isTrustedExtensionPageSender(
      {
        id: port.sender?.id,
        url: port.sender?.url,
        origin: port.sender?.origin,
        tabUrl: port.sender?.tab?.url,
        hasTab: port.sender?.tab != null,
      },
      chrome.runtime.id,
      chrome.runtime.getURL('/').replace(/\/+$/, ''),
    )
  ) {
    port.disconnect();
    return;
  }

  port.onMessage.addListener((message: unknown) => {
    if (
      !message ||
      typeof message !== 'object' ||
      (message as Record<string, unknown>)['type'] !== 'MANAGED_CHAT_KEEPALIVE'
    ) {
      port.disconnect();
    }
  });
  port.onDisconnect.addListener(() => {
    for (const active of activeChatStreams.values()) {
      if (active.clientInstanceId !== clientInstanceId) continue;
      active.panelDetached = true;
      active.panelGone = true;
      void notifyWaitingBrowserStep(active);
      // A task that ended just before the panel closed has no one left to report it.
      for (const [handoffId] of linkedBrowserRunsFor(active)) settleLinkedBrowserRun(handoffId);
    }
    syncDetachedChatHeartbeat();
  });
}

function connectToNativeHost(): void {
  if (state.nativePort || _bgCtx.nativeHandshakeInFlight || _bgCtx.nativeReconnectGaveUp) {
    return;
  }
  const attempt = ++_bgCtx.nativeConnectAttempt;
  _bgCtx.nativeHandshakeInFlight = true;
  void readDesktopConnectCredential().then((credential) => {
    if (
      attempt !== _bgCtx.nativeConnectAttempt ||
      !_bgCtx.nativeHandshakeInFlight ||
      state.nativePort
    )
      return;
    if (!credential || _bgCtx.nativeReconnectGaveUp) {
      _bgCtx.nativeHandshakeInFlight = false;
      if (!credential) state.lastNativeError = DESKTOP_NOT_PAIRED;
      return;
    }
    openNativeConnection(credential);
  });
}

/**
 * Handles a refused handshake. Desktop refuses a token it does not hold when
 * it was unpaired or paired with another profile: an owed unpair is then
 * already done, and a pairing that only this side still remembers is dropped
 * so the settings page stops showing it.
 */
async function handleRefusedDesktopHandshake(
  error: unknown,
  credential: { token: string; revocation: PendingDesktopRevocation | null },
): Promise<boolean> {
  if (!(error instanceof NativeRequestRefused) || error.code !== NATIVE_PAIRING_REJECTED_CODE)
    return false;
  if (credential.revocation) {
    await settlePendingDesktopRevocation(credential.revocation.id);
    return true;
  }
  if (!(await releaseStoredDesktopPairingOf(credential.token))) return false;
  state.lastNativeError = DESKTOP_PAIRED_ELSEWHERE;
  return true;
}

const nativePortPairTokens = new WeakMap<chrome.runtime.Port, string>();

async function releaseRevokedDesktopConnection(
  port: chrome.runtime.Port,
  error: unknown,
): Promise<boolean> {
  if (!(error instanceof NativeRequestRefused) || error.code !== NATIVE_PAIRING_REJECTED_CODE)
    return false;
  if (state.nativePort !== port) return true;
  const portToken = nativePortPairTokens.get(port);
  const released = portToken !== undefined && (await releaseStoredDesktopPairingOf(portToken));
  if (state.nativePort !== port) return true;
  const reason = released
    ? DESKTOP_PAIRED_ELSEWHERE
    : 'This browser was paired with Desktop again, so the earlier connection was closed.';
  logger.warn(
    released
      ? 'Desktop no longer holds this pairing; releasing it here'
      : 'Desktop refused an earlier pairing; keeping the newer one',
  );
  activePairedBrowserCommand?.driver?.cancel(reason);
  rejectPendingNativeRequests(port, reason);
  state.nativePort = null;
  nativeSessionSecret = null;
  _bgCtx.nativeHandshakeInFlight = false;
  state.isNativeConnected = false;
  state.connectionStatus = 'disconnected';
  state.lastNativeError = released ? DESKTOP_PAIRED_ELSEWHERE : null;
  try {
    port.disconnect();
  } catch (disconnectError) {
    logger.debug('Native port disconnect after a refused pairing failed', disconnectError);
  }
  clearNativeReconnectTimer();
  if (released) {
    setNativeReconnectGaveUp(true);
    setDesktopPaired(false);
  } else {
    connectToNativeHost();
  }
  void notifyConnectionStatusChange();
  return true;
}

function openNativeConnection(credential: {
  token: string;
  revocation: PendingDesktopRevocation | null;
}): void {
  try {
    state.connectionStatus = 'connecting';
    void notifyConnectionStatusChange();

    logger.info('Connecting to native host', { host: NATIVE_HOST_NAME });
    setNativeReconnectProgress({ ..._bgCtx.nativeReconnect, lastAttemptAt: Date.now() });
    const port = chrome.runtime.connectNative(NATIVE_HOST_NAME);
    nativePortPairTokens.set(port, credential.token);
    state.nativePort = port;
    nativeSessionSecret = null;
    state.isNativeConnected = false;
    state.lastNativeError = null;
    _bgCtx.nativeHandshakeInFlight = true;
    port.onMessage.addListener((message: NativeMessageEnvelope) => {
      if (state.nativePort === port) handleNativeMessage(message, port);
    });
    port.onDisconnect.addListener(() => {
      if (state.nativePort === port) handleNativeDisconnect();
    });

    void (async () => {
      try {
        const connectResult = (await sendNativeRequest(
          {
            type: 'connect',
            extension_id: chrome.runtime.id,
            pair_token: credential.token,
          },
          { handshakePort: port },
        )) as unknown as NativeResponseEnvelope;
        if (state.nativePort !== port) return;
        if (!connectResult?.success) {
          throw new Error(connectResult?.error ?? 'Native connect handshake failed');
        }
        if (!nativeSessionSecret) {
          throw new Error('Native host did not negotiate an authenticated session');
        }

        const pingResult = (await sendNativeRequest(
          { type: 'ping' },
          { handshakePort: port },
        )) as unknown as NativeResponseEnvelope;
        if (state.nativePort !== port) return;
        if (!pingResult?.success) {
          throw new Error(pingResult?.error ?? 'Native ping failed');
        }

        if (credential.revocation) {
          await deliverOwedDesktopRevocation(port, credential.revocation.id);
          return;
        }

        state.isNativeConnected = true;
        void pollDesktopBrowserCommands();
        resetNativeReconnectState();
        setDesktopPaired(true);
        state.connectionStatus = 'connected';
        void notifyConnectionStatusChange();
      } catch (error) {
        if (state.nativePort !== port) return;
        logger.warn('Native host handshake failed', error);
        rejectPendingNativeRequests(port, 'The AGI Desktop handshake failed.');
        state.nativePort = null;
        nativeSessionSecret = null;
        _bgCtx.nativeHandshakeInFlight = false;
        try {
          port.disconnect();
        } catch (disconnectError) {
          logger.debug('Native port disconnect after handshake failure failed', disconnectError);
        }
        state.isNativeConnected = false;
        state.connectionStatus = 'disconnected';
        state.nativePort = null;
        state.lastNativeError = error instanceof Error ? error.message : 'Native handshake failed';
        if (await handleRefusedDesktopHandshake(error, credential)) {
          clearNativeReconnectTimer();
          setNativeReconnectGaveUp(true);
          setDesktopPaired(false);
        } else if (credential.revocation) {
          setNativeReconnectGaveUp(true);
        } else {
          scheduleNativeReconnect('handshake_failed');
        }
        void notifyConnectionStatusChange();
      } finally {
        if (state.nativePort === port) _bgCtx.nativeHandshakeInFlight = false;
      }
    })();
  } catch (error) {
    logger.error('Failed to connect to native host', error);
    _bgCtx.nativeHandshakeInFlight = false;
    state.isNativeConnected = false;
    state.nativePort = null;
    state.connectionStatus = 'disconnected';
    state.lastNativeError = error instanceof Error ? error.message : 'Unknown error';
    void notifyConnectionStatusChange();
    if (credential.revocation) setNativeReconnectGaveUp(true);
    else scheduleNativeReconnect('connect_failed');
  }
}

function createRequestId(): string {
  return `${Date.now()}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
}

interface NativeRequestOptions {
  timeoutMs?: number;
  requireAuthenticatedSession?: boolean;
  connection?: { port: chrome.runtime.Port; sessionSecret: ArrayBuffer };
  /** Set by the handshake alone: everything else waits until the port is connected. */
  handshakePort?: chrome.runtime.Port;
  signal?: AbortSignal;
}

function sendNativeRequest(
  message: Record<string, unknown>,
  timeoutOrOptions: number | NativeRequestOptions = NATIVE_REQUEST_TIMEOUT_MS,
): Promise<ExtensionResponse> {
  const options: NativeRequestOptions =
    typeof timeoutOrOptions === 'number' ? { timeoutMs: timeoutOrOptions } : timeoutOrOptions;
  const timeoutMs = options.timeoutMs ?? NATIVE_REQUEST_TIMEOUT_MS;
  return new Promise((resolve, reject) => {
    void (async () => {
      if (options.signal?.aborted) {
        reject(
          options.signal.reason instanceof Error
            ? options.signal.reason
            : new Error('The native request was cancelled.'),
        );
        return;
      }
      if (
        options.connection &&
        (state.nativePort !== options.connection.port ||
          nativeSessionSecret !== options.connection.sessionSecret ||
          !state.isNativeConnected)
      ) {
        resolve({
          success: false,
          error: 'The original AGI Desktop connection is no longer active.',
        });
        return;
      }
      const reached = options.handshakePort
        ? state.nativePort === options.handshakePort
        : (await reachDesktopNow()) && !!state.nativePort && state.isNativeConnected;
      if (!reached) {
        resolve({ success: false, error: 'Not connected to native host' });
        return;
      }

      const activePort = state.nativePort;
      const activeSessionSecret = nativeSessionSecret;
      const isConnectRequest = message['type'] === 'connect';
      if (!isConnectRequest && !activeSessionSecret) {
        resolve({
          success: false,
          error: options.requireAuthenticatedSession
            ? 'A secure AGI Desktop connection is required before selected context can leave Chrome.'
            : 'Native host did not negotiate an authenticated session',
        });
        return;
      }

      const id = createRequestId();
      const timestamp = Date.now();
      try {
        const mac = await computeEnvelopeMac(id, timestamp, message, activeSessionSecret);
        if (options.signal?.aborted)
          throw options.signal.reason instanceof Error
            ? options.signal.reason
            : new Error('The native request was cancelled.');
        if (
          !activePort ||
          state.nativePort !== activePort ||
          (options.connection &&
            (activePort !== options.connection.port ||
              activeSessionSecret !== options.connection.sessionSecret ||
              !state.isNativeConnected)) ||
          (options.requireAuthenticatedSession &&
            (!state.isNativeConnected || nativeSessionSecret !== activeSessionSecret || !mac))
        ) {
          resolve({
            success: false,
            error: 'The secure AGI Desktop connection changed before the context was sent.',
          });
          return;
        }

        const timeout = setTimeout(() => {
          pendingRequests.get(id)?.removeAbort?.();
          pendingRequests.delete(id);
          reject(new Error(`Native request timeout after ${timeoutMs}ms`));
        }, timeoutMs);
        const abort = (): void => {
          const pending = pendingRequests.get(id);
          if (!pending || pending.port !== activePort) return;
          clearTimeout(pending.timeout);
          pending.removeAbort?.();
          pendingRequests.delete(id);
          reject(
            options.signal?.reason instanceof Error
              ? options.signal.reason
              : new Error('The native request was cancelled.'),
          );
        };
        pendingRequests.set(id, {
          resolve,
          reject,
          timeout,
          allowUnsignedResponse: isConnectRequest && !activeSessionSecret,
          port: activePort,
          ...(options.signal
            ? { removeAbort: () => options.signal!.removeEventListener('abort', abort) }
            : {}),
        });
        options.signal?.addEventListener('abort', abort, { once: true });
        if (options.signal?.aborted) {
          abort();
          return;
        }

        activePort.postMessage({
          id,
          timestamp,
          mac,
          message,
        });
      } catch (error) {
        const pending = pendingRequests.get(id);
        if (pending) {
          clearTimeout(pending.timeout);
          pending.removeAbort?.();
          pendingRequests.delete(id);
        }
        reject(error);
      }
    })();
  });
}

function currentWebMCPNavigationGeneration(tabId: number): number {
  return webmcpNavigationGenerationByTab.get(tabId) ?? 0;
}

/**
 * Records the tab as watched so the navigation listeners keep invalidating it
 * while a discovery is in flight. Without the entry the tab-event early-out
 * would skip the generation bump that makes a stale discovery detectable.
 */
function watchWebMCPNavigation(tabId: number): number {
  const generation = currentWebMCPNavigationGeneration(tabId);
  webmcpNavigationGenerationByTab.set(tabId, generation);
  return generation;
}

function hasWatchedTabWork(): boolean {
  return (
    computerUseRuns.size > 0 ||
    webmcpToolsByTab.size > 0 ||
    webmcpNavigationGenerationByTab.size > 0
  );
}

function sendAuthenticatedWebMCPNativeUpdate(
  tabId: number,
  normalized: NormalizedWebMCPToolsUpdate,
): void {
  if (!state.isNativeConnected || !state.nativePort) return;
  void sendNativeRequest(
    {
      type: 'webmcp_tools_update',
      tab_id: tabId,
      ...normalized,
    },
    {
      timeoutMs: NATIVE_REQUEST_TIMEOUT_MS,
      requireAuthenticatedSession: true,
    },
  )
    .then((response) => {
      if (response.success === false) {
        logger.warn(
          'WebMCP authenticated native update was rejected',
          'error' in response ? response.error : undefined,
        );
      }
    })
    .catch((error) => {
      logger.debug('WebMCP authenticated native update failed', error);
    });
}

function publishNormalizedWebMCPToolsUpdate(
  tabId: number,
  normalized: NormalizedWebMCPToolsUpdate,
  navigationGeneration = currentWebMCPNavigationGeneration(tabId),
): boolean {
  if (navigationGeneration !== currentWebMCPNavigationGeneration(tabId)) return false;
  webmcpToolsByTab.set(tabId, {
    ...normalized,
    timestamp: Date.now(),
    navigationGeneration,
  });
  logger.info(`WebMCP: ${normalized.tools.length} tool(s) on tab ${tabId}`, {
    tools: normalized.tools.map((tool) => tool.name),
  });
  chrome.runtime
    .sendMessage({ type: 'WEBMCP_TOOLS_CHANGED', tabId, navigationGeneration, ...normalized })
    .catch(() => {
      // Side panel may not be open; ignore.
    });
  sendAuthenticatedWebMCPNativeUpdate(tabId, normalized);
  return true;
}

function invalidateWebMCPToolsForNavigation(tabId: number): number {
  const navigationGeneration = currentWebMCPNavigationGeneration(tabId) + 1;
  webmcpNavigationGenerationByTab.set(tabId, navigationGeneration);
  const previous = webmcpToolsByTab.get(tabId);
  webmcpToolsByTab.delete(tabId);
  if (previous) {
    const cleared: NormalizedWebMCPToolsUpdate = { tools: [], url: previous.url };
    chrome.runtime
      .sendMessage({ type: 'WEBMCP_TOOLS_CHANGED', tabId, navigationGeneration, ...cleared })
      .catch(() => {
        // Side panel may not be open; ignore.
      });
    sendAuthenticatedWebMCPNativeUpdate(tabId, cleared);
  }
  return navigationGeneration;
}

function handleNativeMessage(message: NativeMessageEnvelope, port: chrome.runtime.Port): void {
  if (state.nativePort !== port) return;
  // The connect handshake carries session_secret (the raw HMAC key); never log the envelope.
  logger.debug('Received native message', {
    id: message?.id,
    type: message?.type,
    success: message?.success,
  });

  if (message && message.id && pendingRequests.has(message.id)) {
    const request = pendingRequests.get(message.id);
    if (request) {
      if (request.port !== port) return;
      const maybeSecret = (message as unknown as Record<string, unknown>)['session_secret'];
      if (
        request.allowUnsignedResponse &&
        typeof maybeSecret === 'string' &&
        !nativeSessionSecret
      ) {
        setNativeSessionSecret(maybeSecret);
      }
      const { resolve, reject, timeout } = request;
      clearTimeout(timeout);
      request.removeAbort?.();
      pendingRequests.delete(message.id);

      const respMac = (message as unknown as Record<string, unknown>)['mac'];
      const respTs = (message as unknown as Record<string, unknown>)['timestamp'];
      const responseSessionSecret = nativeSessionSecret;
      if (responseSessionSecret) {
        if (typeof respMac !== 'string' || typeof respTs !== 'number') {
          logger.warn(
            '[native-mac] Strict mode, rejecting response with missing mac/timestamp ' +
              '(downgrade attack guard)',
            { id: message.id },
          );
          reject(new Error('Native response missing required MAC envelope'));
          return;
        }
        const body: Record<string, unknown> = {
          ...(message as unknown as Record<string, unknown>),
        };
        delete body['id'];
        delete body['mac'];
        delete body['timestamp'];
        delete body['session_secret'];
        void computeEnvelopeMac(message.id, respTs, body, responseSessionSecret)
          .then((expected) => {
            if (state.nativePort !== port || nativeSessionSecret !== responseSessionSecret) {
              reject(
                new Error('The AGI Desktop connection changed while its response was verified.'),
              );
              return;
            }
            if (expected === null || !timingSafeEqual(expected, respMac)) {
              logger.warn(
                '[native-mac] Response MAC mismatch, rejecting (potential shuffle attack)',
                { id: message.id },
              );
              reject(new Error('Native response MAC mismatch'));
              return;
            }
            if (message.success === false) {
              reject(nativeRefusal(message));
            } else {
              resolve(message as unknown as ExtensionResponse);
            }
          })
          .catch(reject);
        return;
      }

      if (!request.allowUnsignedResponse) {
        reject(new Error('Native response arrived without an authenticated session'));
        return;
      }
      if (message.success === false) {
        reject(nativeRefusal(message));
      } else {
        resolve(message as unknown as ExtensionResponse);
      }
    }
  }
}

function rejectPendingNativeRequests(port: chrome.runtime.Port, error: string): void {
  for (const [requestId, pending] of pendingRequests.entries()) {
    if (pending.port !== port) continue;
    clearTimeout(pending.timeout);
    pending.removeAbort?.();
    pending.reject(new Error(error));
    pendingRequests.delete(requestId);
  }
}

function handleNativeDisconnect(): void {
  nativeSessionSecret = null;
  const error = chrome.runtime.lastError?.message || 'Native host disconnected';
  logger.warn('Native host disconnected', { error });

  if (state.nativePort) rejectPendingNativeRequests(state.nativePort, error);

  state.nativePort = null;
  _bgCtx.nativeHandshakeInFlight = false;
  state.isNativeConnected = false;
  state.connectionStatus = 'disconnected';
  state.lastNativeError = error;

  void notifyConnectionStatusChange();

  if (_bgCtx.nativeSuspendInProgress) {
    return;
  }

  if (isPermanentNativeDisconnect(error)) {
    logger.warn('Native host permanently unavailable; halting reconnect', { error });
    setNativeReconnectGaveUp(true);
    setDesktopPaired(false);
    void releaseUnreachableDesktopPairing();
    return;
  }

  scheduleNativeReconnect('native_disconnect');
}

/**
 * Desktop removes its host registration when it unpairs or is uninstalled, and
 * Chrome then reports the host as missing. No pairing is left on the other
 * side, so neither the record here nor an owed unpair can mean anything.
 */
async function releaseUnreachableDesktopPairing(): Promise<void> {
  const owed = await readPendingDesktopRevocation();
  if (owed) await settlePendingDesktopRevocation(owed.id);
  await releaseStoredDesktopPairing();
}

function showNotification(
  title: string,
  message: string,
  conversationId?: string,
  conversationOwner?: ManagedCloudOwner,
): void {
  if (!chrome.notifications?.create) return;
  const notifId = `agi_${crypto.randomUUID().replace(/-/g, '').slice(0, 12)}`;
  chrome.notifications.create(
    notifId,
    {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('icons/icon128.png'),
      title,
      message,
    },
    () => {
      if (chrome.runtime.lastError) {
        logger.debug('Notification create failed', chrome.runtime.lastError.message);
      }
    },
  );
  if (conversationId && conversationOwner) {
    void linkNotificationToConversation(notifId, conversationOwner, conversationId);
  }
}

async function taskNotificationsEnabled(): Promise<boolean> {
  return readEnabledPreference({
    read: async () => {
      const { agi_task_notifications: enabled } = await chrome.storage.local.get({
        agi_task_notifications: true,
      });
      return enabled;
    },
    onUnreadable: (error) =>
      logger.warn('Task notification setting could not be read; staying quiet', error),
  });
}

const notifyBrowserTask = createTaskNotifier<ManagedCloudOwner>({
  isEnabled: taskNotificationsEnabled,
  isUserLooking: () => isSidePanelInFocus(),
  show: showNotification,
});

async function notifyScheduledTaskRunning(
  taskName: string,
  signal: AbortSignal,
  owner?: ManagedCloudOwner,
): Promise<void> {
  await publishAuthorizedScheduledTaskNotification(
    { signal, ...(owner ? { owner } : {}) },
    {
      isEnabled: taskNotificationsEnabled,
      isOwnerRetired: isRetiredManagedCloudOwner,
      publish: () => {
        chrome.notifications.create(`agi_task_notif_${crypto.randomUUID()}`, {
          type: 'basic',
          iconUrl: chrome.runtime.getURL('icons/icon48.png'),
          title: t('notifyScheduledTaskRunningTitle'),
          message: taskName,
          priority: 0,
        });
      },
    },
  );
}

chrome.notifications?.onClicked?.addListener((notifId: string) => {
  void getManagedCloudAuthContext().then(async (credential) => {
    if (!credential || isRetiredManagedCloudOwner(credential.owner)) return;
    const conversationId = await takeNotificationConversation(notifId, credential.owner);
    if (!conversationId) return;
    await setPendingResultConversation(credential.owner, conversationId);
    chrome.runtime
      .sendMessage({
        type: OPEN_BROWSER_CONVERSATION_MESSAGE,
        owner: credential.owner,
        conversationId,
      })
      .catch(() => {
        // No extension view is open yet; the parked pointer covers that case.
      });
  });
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs[0];
    if (tab?.id) openAssistantPanel({ tabId: tab.id, windowId: tab.windowId }).catch(() => {});
  });
  chrome.notifications.clear(notifId, () => {});
});

async function ensureTabGroup(tabId: number): Promise<boolean> {
  if (!chrome.tabGroups) return false;
  try {
    // Only a group in the tab's own window: grouping a tab into another window's group moves the tab
    // there, and a window left with no tab closes, side panel and all.
    const { windowId } = await chrome.tabs.get(tabId);
    const groups = await chrome.tabGroups.query({ title: TAB_GROUP_NAME, windowId });
    if (groups.length > 0 && groups[0]?.id !== undefined) {
      await chrome.tabs.group({ tabIds: [tabId], groupId: groups[0].id });
    } else {
      // A new group is made in the tab's window; left out, Chrome makes it in the focused window and
      // moves the tab there.
      const groupId = await chrome.tabs.group({ tabIds: [tabId], createProperties: { windowId } });
      await chrome.tabGroups.update(groupId, { title: TAB_GROUP_NAME, color: 'blue' });
    }
    return true;
  } catch (err) {
    logger.debug('Tab group operation failed (non-fatal)', err);
    return false;
  }
}

async function markComputerUseTab(tabId: number): Promise<(() => Promise<void>) | null> {
  if (!chrome.tabGroups) return null;
  try {
    const tab = await chrome.tabs.get(tabId);
    if (typeof tab.groupId === 'number' && tab.groupId >= 0) return null;
    if (!(await ensureTabGroup(tabId))) return null;
    return () => chrome.tabs.ungroup(tabId).catch(() => undefined);
  } catch {
    return null;
  }
}

async function ungroupLostComputerUseTab(tabId: number): Promise<void> {
  if (!chrome.tabGroups) return;
  const tab = await chrome.tabs.get(tabId);
  if (typeof tab.groupId !== 'number' || tab.groupId < 0) return;
  const group = await chrome.tabGroups.get(tab.groupId);
  if (group.title === TAB_GROUP_NAME) await chrome.tabs.ungroup(tabId);
}

async function hiddenRecordingIds(): Promise<ReadonlySet<string>> {
  return recordingIdsHiddenFrom(await shortcutAccount());
}

/** A schedule for a recording of another account carries that account's words in its name. */
async function withoutHiddenSchedules(response: ExtensionResponse): Promise<ExtensionResponse> {
  const { tasks } = response as { tasks?: ScheduledTask[] };
  if (!tasks) return response;
  const hidden = await hiddenRecordingIds();
  return {
    ...response,
    tasks: tasks.filter(({ shortcutId }) => !shortcutId || !hidden.has(shortcutId)),
  } as ExtensionResponse;
}

async function isHiddenSchedule(task: ScheduledTask | undefined): Promise<boolean> {
  return Boolean(task?.shortcutId && (await hiddenRecordingIds()).has(task.shortcutId));
}

async function handleReplayShortcut(
  message: ReplayShortcutMessage,
  expectedOwner?: ManagedCloudOwner,
  notify = true,
): Promise<ExtensionResponse> {
  if (
    message.modelSelection !== undefined &&
    (typeof message.modelSelection !== 'string' || !message.modelSelection.trim())
  ) {
    return {
      success: false,
      error: 'The shortcut model selection is invalid.',
    } as ExtensionResponse;
  }
  const accountId = await shortcutAccount();
  if (accountId) await claimUnownedRecordings(accountId);
  const shortcuts = await loadShortcuts(accountId);
  const shortcut = shortcuts.find((s) => s.id === message.shortcutId);
  if (!shortcut) {
    return { success: false, error: 'Shortcut not found' } as ExtensionResponse;
  }
  if (
    shortcut.createdByOrigin &&
    shortcut.createdByOrigin !== ORIGIN_EXTENSION_PAGE &&
    !isOriginApprovedForAutomation(shortcut.createdByOrigin, undefined)
  ) {
    return {
      success: false,
      error: 'The original site is no longer approved. The shortcut is still saved.',
    } as ExtensionResponse;
  }
  const plan = planShortcutReplay(shortcut);
  if (plan.kind === 'empty') {
    return {
      success: false,
      error: 'This shortcut has no recorded actions or prompt to run.',
    } as ExtensionResponse;
  }
  if (plan.kind === 'prompt') {
    const safePrompt = renderShortcutPrompt(plan.prompt).slice(0, TASK_PROMPT_MAX_CHARS);
    const chatMsg: Omit<ChatMessageMessage, 'owner'> & {
      owner?: ManagedCloudOwner;
    } = {
      type: 'CHAT_MESSAGE',
      clientInstanceId: SHORTCUT_REPLAY_CLIENT_ID,
      id: `shortcut_${shortcut.id}_${crypto.randomUUID()}`,
      text: safePrompt,
      timestamp: Date.now(),
      modelSelection: message.modelSelection ?? 'auto',
      ...(expectedOwner ? { owner: expectedOwner } : {}),
    };
    let deliveredAnswer = '';
    let deliveredOwner: ManagedCloudOwner | undefined;
    const delivery = createBackgroundChatDelivery(
      'shortcut',
      shortcut.id,
      shortcut.name,
      safePrompt,
    );
    if (delivery) {
      delivery.onDelivered = (answer, owner) => {
        deliveredAnswer = answer;
        deliveredOwner = owner;
      };
    }
    const chatResult = await handleChatMessage(chatMsg, { id: chrome.runtime.id }, delivery);
    if (chatResult.status === 'success') {
      if (notify) {
        const snippet = notificationSnippet(deliveredAnswer);
        showNotification(
          t('notifyShortcutReplayedTitle'),
          snippet
            ? t('notifyShortcutAnswer', [shortcut.name, snippet])
            : t('notifyShortcutFinished', [shortcut.name]),
          deliveredAnswer ? delivery?.conversationId : undefined,
          deliveredOwner,
        );
      }
      return { success: true } as ExtensionResponse;
    }
    return {
      success: false,
      error: chatResult.message || 'Shortcut prompt failed to run.',
    } as ExtensionResponse;
  }
  if (message.tabId !== undefined && (!Number.isSafeInteger(message.tabId) || message.tabId < 0))
    return { success: false, error: 'The replay tab is invalid.' } as ExtensionResponse;
  let targetTab: chrome.tabs.Tab | undefined;
  try {
    targetTab =
      message.tabId === undefined
        ? (await chrome.tabs.query({ active: true, currentWindow: true }))[0]
        : await chrome.tabs.get(message.tabId);
  } catch {
    return {
      success: false,
      error: 'The recorded website tab is no longer open.',
    } as ExtensionResponse;
  }
  if (!targetTab?.id) {
    return { success: false, error: 'No replay tab' } as ExtensionResponse;
  }
  const replayTarget = validateShortcutReplayTarget(shortcut, targetTab.url);
  if (!replayTarget.ok) {
    return { success: false, error: replayTarget.error } as ExtensionResponse;
  }
  const replayOrigin = normalizeShortcutStartUrl(shortcut.startUrl)!;
  await siteAllowlistReady;
  if (!isOriginApprovedForAutomation(replayOrigin, undefined)) {
    return {
      success: false,
      error: `${new URL(replayOrigin).host} is not approved for browser automation. Approve the site, then run this workflow again.`,
    } as ExtensionResponse;
  }
  if (isRecording(shortcut) && (await shortcutAccount()) !== accountId) {
    return { success: false, error: 'The account changed before the recording could run.' };
  }
  const taskId = `replay_${Date.now()}`;
  const result = await forwardShortcutSteps(targetTab.id, {
    type: 'RUN_PAGE_ACTIONS',
    tabId: targetTab.id,
    taskId,
    actions: shortcut.actions,
    expectedOrigin: replayOrigin,
  } as ExtensionMessage);
  if (result.success && notify) {
    showNotification(
      t('notifyShortcutReplayedTitle'),
      t('notifyShortcutCompleted', [shortcut.name]),
    );
  }
  return result;
}

async function scheduledTaskManagedPrompt(
  task: Pick<ScheduledTask, 'prompt' | 'shortcutId'>,
): Promise<string | undefined> {
  const directPrompt =
    typeof task.prompt === 'string'
      ? task.prompt.slice(0, TASK_PROMPT_MAX_CHARS).trim()
      : undefined;
  if (directPrompt) return directPrompt;
  if (!task.shortcutId) return undefined;
  const shortcut = (await loadShortcuts()).find((candidate) => candidate.id === task.shortcutId);
  if (!shortcut) return undefined;
  const plan = planShortcutReplay(shortcut);
  if (plan.kind !== 'prompt') return undefined;
  const shortcutPrompt = plan.prompt.slice(0, TASK_PROMPT_MAX_CHARS).trim();
  return shortcutPrompt || undefined;
}

async function scheduledTaskUsesManagedCloud(
  task: Pick<ScheduledTask, 'prompt' | 'shortcutId'>,
): Promise<boolean> {
  return (await scheduledTaskManagedPrompt(task)) !== undefined;
}

class ScheduledTaskSourceUnavailableError extends Error {}
class ScheduledTaskSourceDeniedError extends Error {
  constructor(
    message: string,
    readonly taskOriginDenied = false,
  ) {
    super(message);
  }
}

async function assertScheduledTaskSourceAuthority(
  task: ScheduledTask,
): Promise<string | undefined> {
  if (task.prompt !== undefined && typeof task.prompt !== 'string') {
    throw new ScheduledTaskSourceUnavailableError('The scheduled prompt is unreadable.');
  }
  const directPrompt = task.prompt?.slice(0, TASK_PROMPT_MAX_CHARS).trim();
  let shortcut: Awaited<ReturnType<typeof loadShortcuts>>[number] | undefined;
  try {
    // A direct prompt takes precedence over a shortcut, as in scheduledTaskManagedPrompt.
    if (!directPrompt && task.shortcutId) {
      shortcut = (await loadShortcuts(await shortcutAccount())).find(
        (candidate) => candidate.id === task.shortcutId,
      );
    }
  } catch {
    throw new ScheduledTaskSourceUnavailableError('The scheduled shortcut could not be read.');
  }
  const policy = await loadScheduledSitePolicyInput();
  const taskAuthority = scheduledSourceAuthority([task.createdByOrigin], policy);
  const authority = scheduledSourceAuthority(
    [task.createdByOrigin, shortcut?.createdByOrigin],
    policy,
  );
  if (authority === 'unavailable') {
    throw new ScheduledTaskSourceUnavailableError(
      'Scheduled source policy is temporarily unavailable.',
    );
  }
  if (authority === 'denied') {
    throw new ScheduledTaskSourceDeniedError(
      'A scheduled source is no longer approved.',
      taskAuthority === 'denied',
    );
  }
  if (directPrompt) return directPrompt;
  if (!shortcut) return undefined;
  try {
    const plan = planShortcutReplay(shortcut);
    return plan.kind === 'prompt'
      ? plan.prompt.slice(0, TASK_PROMPT_MAX_CHARS).trim() || undefined
      : undefined;
  } catch {
    throw new ScheduledTaskSourceUnavailableError('The scheduled shortcut is unreadable.');
  }
}

async function assertScheduledJournalSourceAuthority(
  journal: ScheduledTaskRunJournal,
): Promise<void> {
  let task: ScheduledTask | undefined;
  try {
    task = (await loadScheduledTasks()).find((candidate) => candidate.id === journal.taskId);
  } catch {
    throw new ScheduledTaskSourceUnavailableError(
      'Scheduled task storage is temporarily unavailable.',
    );
  }
  if (!task?.enabled || task.managedCloudAccountId !== journal.owner.accountId) {
    throw new ScheduledTaskSourceDeniedError('The scheduled task lost its authority.');
  }
  const prompt = await assertScheduledTaskSourceAuthority(task);
  if (prompt !== journal.prompt) {
    throw new ScheduledTaskSourceDeniedError('The scheduled prompt changed.');
  }
}

class ScheduledTaskRecoveryPendingError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ScheduledTaskRecoveryPendingError';
  }
}

class ScheduledTaskAuthorityError extends Error {
  constructor(
    message: string,
    readonly notifyCurrentUser = true,
  ) {
    super(message);
    this.name = 'ScheduledTaskAuthorityError';
  }
}

class ScheduledTaskCancelledError extends Error {
  constructor() {
    super('The scheduled task was disabled, deleted, or lost its account authority.');
    this.name = 'ScheduledTaskCancelledError';
  }
}

async function requireScheduledTaskCredential(
  task: ScheduledTask,
): Promise<NonNullable<Awaited<ReturnType<typeof getManagedCloudAuthContext>>>> {
  const credential = await getManagedCloudAuthContext();
  if (!credential) {
    throw new ScheduledTaskAuthorityError('No Managed Cloud account is signed in.');
  }
  if (isRetiredManagedCloudOwner(credential.owner)) {
    throw new ScheduledTaskAuthorityError('The Managed Cloud session changed before this run.');
  }
  if (!task.managedCloudAccountId) {
    throw new ScheduledTaskAuthorityError(
      'This legacy schedule is not bound to an account. Recreate it while signed in.',
    );
  }
  if (task.managedCloudAccountId !== credential.owner.accountId) {
    throw new ScheduledTaskAuthorityError(
      'This Managed Cloud schedule belongs to a different account.',
      false,
    );
  }
  return credential;
}

async function getExactManagedMutationCredential(
  requestedOwnerValue: unknown,
): Promise<NonNullable<Awaited<ReturnType<typeof getManagedCloudAuthContext>>> | null> {
  const requestedOwner = normalizeManagedCloudOwner(requestedOwnerValue);
  if (!requestedOwner || isRetiredManagedCloudOwner(requestedOwner)) return null;
  const credential = await getManagedCloudAuthContext();
  if (
    !credential ||
    isRetiredManagedCloudOwner(requestedOwner) ||
    isRetiredManagedCloudOwner(credential.owner) ||
    !sameManagedCloudOwner(requestedOwner, credential.owner)
  ) {
    return null;
  }
  return credential;
}

interface ScheduledTaskExecutionOutcome {
  result: unknown;
  answer: string;
  conversationId?: string;
  conversationOwner?: ManagedCloudOwner;
  journal: ScheduledTaskRunJournal;
}

function beginScheduledTaskHeartbeat(): () => void {
  const ping = (): void => {
    try {
      chrome.runtime.getPlatformInfo(() => {
        void chrome.runtime.lastError;
      });
    } catch {
      // A terminating worker will be recovered from its persisted journal.
    }
  };
  ping();
  const timer = setInterval(ping, SCHEDULED_HEARTBEAT_INTERVAL_MS);
  return () => clearInterval(timer);
}

function createScheduledTaskRequestId(): string {
  return `agi.chrome.task.${crypto.randomUUID()}`;
}

function markScheduledTaskRequestAbandoned(requestId: string): void {
  abandonedScheduledTaskRequestIds.add(requestId);
  while (abandonedScheduledTaskRequestIds.size > 100) {
    const oldest = abandonedScheduledTaskRequestIds.values().next().value;
    if (typeof oldest !== 'string') break;
    abandonedScheduledTaskRequestIds.delete(oldest);
  }
}

function scheduledTaskError(
  code: Extract<ChromeManagedChatResult, { status: 'error' }>['code'],
  message: string,
): ChromeManagedChatResult {
  return { status: 'error', code, message };
}

function createJournalDelivery(
  initialJournal: ScheduledTaskRunJournal,
  state: { journal: ScheduledTaskRunJournal; answer: string },
): BackgroundChatDelivery | undefined {
  const delivery = createBackgroundChatDelivery(
    'task',
    initialJournal.taskId,
    initialJournal.taskName,
    initialJournal.prompt,
  );
  if (!delivery) return undefined;
  delivery.requestId = initialJournal.requestId;
  delivery.deliveryId = initialJournal.requestId;
  delivery.onDelivered = (answer) => {
    state.answer = answer;
  };
  delivery.onRouting = async (routing) => {
    const updated = await updateScheduledTaskRunJournal(
      state.journal.taskId,
      state.journal.requestId,
      { routing },
    );
    if (updated) state.journal = updated;
  };
  delivery.onRunReference = async (cloudRun) => {
    const updated = await updateScheduledTaskRunJournal(
      state.journal.taskId,
      state.journal.requestId,
      { cloudRun },
    );
    if (updated) state.journal = updated;
    const recovery = activeScheduledRecoveries.get(state.journal.requestId);
    if (recovery) recovery.cloudRun = { ...cloudRun };
  };
  return delivery;
}

async function resumeScheduledTaskJournal(
  state: { journal: ScheduledTaskRunJournal; answer: string },
  delivery: BackgroundChatDelivery,
  credential: { token: string; owner: ManagedCloudOwner },
  signal: AbortSignal,
  fetchImpl: ScheduledTaskFetch,
): Promise<unknown> {
  const cloudRun = state.journal.cloudRun;
  if (!cloudRun) return scheduledTaskError('server_error', 'The durable Cloud run is missing.');

  const transcript: string[] = [];
  const result = await resumeChromeManagedRun(
    { run: cloudRun, alreadyVisibleText: '', signal },
    {
      getAuthToken: async () => credential.token,
      fetchImpl,
      createClient: (token, capturingFetch) =>
        createManagedCloudAgentRunClient({
          baseUrl: FREE_TRIAL_GATEWAY,
          getAuthToken: async () => token,
          fetchImpl: capturingFetch ?? fetchImpl,
          decorateMutationHeaders: (headers) => ({
            ...headers,
            'X-Requested-With': 'XMLHttpRequest',
            ...platformRequestHeaders(),
          }),
        }),
      onText: (text) => {
        transcript.push(text);
      },
      onRunReference: delivery.onRunReference,
    },
  );
  const answer = transcript.join('');
  state.answer = answer;
  let deliveryFailure = false;
  if (answer.trim()) {
    const stored = await recordBackgroundChatResult(
      delivery,
      credential.owner,
      answer,
      state.journal.routing
        ? {
            selectedModel: 'auto',
            currentModelKey: state.journal.routing.modelKey,
            previousTaskType: state.journal.routing.taskType,
            ...(state.journal.routing.effort ? { effort: state.journal.routing.effort } : {}),
          }
        : undefined,
      state.journal.routing?.answeredModel,
    );
    deliveryFailure = !stored;
  }
  if (result.status === 'error' && result.code === 'auth_required') {
    await invalidateRejectedManagedCloudCredential(credential);
  }
  if (deliveryFailure) {
    return scheduledTaskError('server_error', 'The recovered answer could not be proven durable.');
  }
  const unfinished =
    result.status === 'success' ? unattendedRunFailure(state.journal.cloudRun?.state) : undefined;
  if (unfinished) return scheduledTaskError(unfinished.code, unfinished.message);
  return result;
}

function cancelledScheduledTaskOutcome(
  journal: ScheduledTaskRunJournal,
  message: string,
): ScheduledTaskExecutionOutcome {
  return {
    result: scheduledTaskError('cancelled', message),
    answer: '',
    journal,
  };
}

async function executeScheduledTaskJournal(
  initialJournal: ScheduledTaskRunJournal,
  credential: { token: string; owner: ManagedCloudOwner },
  recover: boolean,
  admissionSignal?: AbortSignal,
): Promise<ScheduledTaskExecutionOutcome> {
  if (!recover) {
    return executeScheduledTaskJournalWithAuthority(
      initialJournal,
      credential,
      false,
      admissionSignal,
    );
  }
  if (isRetiredManagedCloudOwner(credential.owner)) {
    return cancelledScheduledTaskOutcome(
      initialJournal,
      'The scheduled task lost account authority.',
    );
  }

  const registeredRecovery = activeScheduledRecoveries.get(initialJournal.requestId);
  if (
    registeredRecovery &&
    (!sameManagedCloudOwner(registeredRecovery.owner, credential.owner) ||
      registeredRecovery.token !== credential.token)
  ) {
    return cancelledScheduledTaskOutcome(
      initialJournal,
      'The scheduled task recovery credential changed.',
    );
  }
  const recoveryGate: ActiveScheduledRecovery = registeredRecovery ?? {
    taskId: initialJournal.taskId,
    requestId: initialJournal.requestId,
    owner: credential.owner,
    token: credential.token,
    controller: new AbortController(),
    ...(initialJournal.cloudRun ? { cloudRun: initialJournal.cloudRun } : {}),
  };
  const abortForAdmission = (): void => recoveryGate.controller.abort();
  const linkAdmission = admissionSignal && admissionSignal !== recoveryGate.controller.signal;
  if (linkAdmission) admissionSignal.addEventListener('abort', abortForAdmission, { once: true });
  if (admissionSignal?.aborted) recoveryGate.controller.abort();
  if (!registeredRecovery) {
    activeScheduledRecoveries.set(initialJournal.requestId, recoveryGate);
  }

  try {
    if (recoveryGate.controller.signal.aborted || isRetiredManagedCloudOwner(credential.owner)) {
      return cancelledScheduledTaskOutcome(
        initialJournal,
        'The scheduled task lost account authority.',
      );
    }
    return await executeScheduledTaskJournalWithAuthority(
      initialJournal,
      credential,
      true,
      recoveryGate.controller.signal,
    );
  } finally {
    if (linkAdmission) admissionSignal.removeEventListener('abort', abortForAdmission);
    if (
      !registeredRecovery &&
      activeScheduledRecoveries.get(initialJournal.requestId) === recoveryGate
    ) {
      activeScheduledRecoveries.delete(initialJournal.requestId);
    }
  }
}

async function executeScheduledTaskJournalWithAuthority(
  initialJournal: ScheduledTaskRunJournal,
  credential: { token: string; owner: ManagedCloudOwner },
  recover: boolean,
  admissionSignal?: AbortSignal,
): Promise<ScheduledTaskExecutionOutcome> {
  let recoveryAttemptRecorded = false;
  let executionStarted = false;
  try {
    return await executeScheduledTaskJournalWithSourceAuthority(
      initialJournal,
      credential,
      recover,
      admissionSignal,
      () => {
        recoveryAttemptRecorded = true;
      },
      () => {
        executionStarted = true;
      },
    );
  } catch (caught) {
    const error = caught instanceof ScheduledTaskTransportControl ? caught.original : caught;
    if (
      error instanceof ScheduledTaskSourceUnavailableError &&
      recoveryAttemptRecorded &&
      !executionStarted
    ) {
      // Never restore a newer attempt, cancellation, or an execution already started.
      await restoreDeferredScheduledRecoveryAttempt(
        initialJournal,
        () => !admissionSignal?.aborted,
      ).catch((restoreError) => {
        logger.warn('Could not restore deferred scheduled recovery budget', restoreError);
      });
    }
    throw error;
  }
}

async function executeScheduledTaskJournalWithSourceAuthority(
  initialJournal: ScheduledTaskRunJournal,
  credential: { token: string; owner: ManagedCloudOwner },
  recover: boolean,
  admissionSignal: AbortSignal | undefined,
  onRecoveryAttempt: () => void,
  onExecutionStarted: () => void,
): Promise<ScheduledTaskExecutionOutcome> {
  await assertScheduledJournalSourceAuthority(initialJournal);
  const state = { journal: initialJournal, answer: '' };
  const assertCurrent = (): void => {
    if (
      admissionSignal?.aborted ||
      isRetiredManagedCloudOwner(credential.owner) ||
      state.journal.cancellationPending ||
      abandonedScheduledTaskRequestIds.has(state.journal.requestId)
    ) {
      throw new ScheduledTaskCancelledError();
    }
  };
  const transport = createScheduledTaskTransport(
    async () => {
      assertCurrent();
      await assertScheduledJournalSourceAuthority(state.journal);
      const current = await getManagedCloudAuthContext();
      assertCurrent();
      if (!current) {
        throw new ScheduledTaskSourceUnavailableError(
          'The scheduled account could not be verified.',
        );
      }
      if (!sameManagedCloudOwner(current.owner, credential.owner)) {
        throw new ScheduledTaskSourceDeniedError('The scheduled account changed before transport.');
      }
    },
    onExecutionStarted,
    assertCurrent,
  );
  const delivery = createJournalDelivery(initialJournal, state);
  if (!delivery) {
    return {
      result: scheduledTaskError('invalid_request', 'The scheduled task identity is invalid.'),
      answer: '',
      journal: state.journal,
    };
  }
  if (abandonedScheduledTaskRequestIds.has(state.journal.requestId)) {
    return {
      result: scheduledTaskError('cancelled', 'The scheduled task was disabled or deleted.'),
      answer: '',
      journal: state.journal,
    };
  }
  if (admissionSignal?.aborted || state.journal.cancellationPending) {
    return {
      result: scheduledTaskError('cancelled', 'The scheduled task was disabled or deleted.'),
      answer: '',
      journal: state.journal,
    };
  }

  if (recover) {
    const updated = await updateScheduledTaskRunJournal(
      state.journal.taskId,
      state.journal.requestId,
      { recoveryAttempts: state.journal.recoveryAttempts + 1 },
    );
    if (updated) {
      state.journal = updated;
      onRecoveryAttempt();
    }
    if (admissionSignal?.aborted) {
      return {
        result: scheduledTaskError('cancelled', 'The scheduled task lost account authority.'),
        answer: '',
        journal: state.journal,
      };
    }
    if (!state.journal.cloudRun) {
      await assertScheduledJournalSourceAuthority(state.journal);
      if (admissionSignal?.aborted) throw new ScheduledTaskCancelledError();
      const recoveredRun = await findChromeManagedRunByRequestId(
        state.journal.requestId,
        {
          getAuthToken: async () => credential.token,
          createClient: (token) =>
            createManagedCloudAgentRunClient({
              baseUrl: FREE_TRIAL_GATEWAY,
              getAuthToken: async () => token,
              fetchImpl: transport.fetch,
              decorateMutationHeaders: (headers) => ({
                ...headers,
                'X-Requested-With': 'XMLHttpRequest',
                ...platformRequestHeaders(),
              }),
            }),
        },
        admissionSignal,
      );
      if (admissionSignal?.aborted) {
        return {
          result: scheduledTaskError('cancelled', 'The scheduled task lost account authority.'),
          answer: '',
          journal: state.journal,
        };
      }
      if (recoveredRun) await delivery.onRunReference?.(recoveredRun);
      if (admissionSignal?.aborted) {
        return {
          result: scheduledTaskError('cancelled', 'The scheduled task lost account authority.'),
          answer: '',
          journal: state.journal,
        };
      }
    }
  }

  const resumeDurableRun = async (): Promise<unknown> => {
    const registeredRecovery = activeScheduledRecoveries.get(state.journal.requestId);
    const controller = registeredRecovery?.controller ?? new AbortController();
    const recovery: ActiveScheduledRecovery =
      registeredRecovery ??
      ({
        taskId: state.journal.taskId,
        requestId: state.journal.requestId,
        owner: state.journal.owner,
        token: credential.token,
        controller,
        ...(state.journal.cloudRun ? { cloudRun: state.journal.cloudRun } : {}),
      } satisfies ActiveScheduledRecovery);
    const abortForAdmission = (): void => controller.abort();
    const linkAdmission = admissionSignal && admissionSignal !== controller.signal;
    if (linkAdmission) admissionSignal.addEventListener('abort', abortForAdmission, { once: true });
    if (admissionSignal?.aborted) controller.abort();
    if (!registeredRecovery) activeScheduledRecoveries.set(state.journal.requestId, recovery);
    try {
      await assertScheduledJournalSourceAuthority(state.journal);
      if (controller.signal.aborted) throw new ScheduledTaskCancelledError();
      return await resumeScheduledTaskJournal(
        state,
        delivery,
        credential,
        controller.signal,
        transport.fetch,
      );
    } finally {
      if (linkAdmission) admissionSignal.removeEventListener('abort', abortForAdmission);
      if (
        !registeredRecovery &&
        activeScheduledRecoveries.get(state.journal.requestId) === recovery
      ) {
        activeScheduledRecoveries.delete(state.journal.requestId);
      }
    }
  };

  let result: unknown;
  if (state.journal.cloudRun) {
    result = await resumeDurableRun();
  } else {
    if (abandonedScheduledTaskRequestIds.has(state.journal.requestId)) {
      result = scheduledTaskError('cancelled', 'The scheduled task was disabled or deleted.');
      return {
        result,
        answer: state.answer,
        conversationId: delivery.conversationId,
        conversationOwner: credential.owner,
        journal: state.journal,
      };
    }
    if (state.journal.dispatchStartedAt === undefined) {
      const updated = await updateScheduledTaskRunJournal(
        state.journal.taskId,
        state.journal.requestId,
        { dispatchStartedAt: Date.now() },
      );
      if (!updated) {
        return {
          result: scheduledTaskError('cancelled', 'The scheduled task journal was retired.'),
          answer: state.answer,
          journal: state.journal,
        };
      }
      state.journal = updated;
    }
    if (
      admissionSignal?.aborted ||
      isRetiredManagedCloudOwner(credential.owner) ||
      state.journal.cancellationPending ||
      abandonedScheduledTaskRequestIds.has(state.journal.requestId)
    ) {
      return {
        result: scheduledTaskError('cancelled', 'The scheduled task lost account authority.'),
        answer: state.answer,
        conversationId: delivery.conversationId,
        conversationOwner: credential.owner,
        journal: state.journal,
      };
    }
    await assertScheduledJournalSourceAuthority(state.journal);
    if (admissionSignal?.aborted) throw new ScheduledTaskCancelledError();
    result = await handleChatMessage(
      {
        type: 'CHAT_MESSAGE',
        clientInstanceId: SCHEDULED_TASK_CLIENT_ID,
        id: `task_${crypto.randomUUID()}`,
        text: state.journal.prompt,
        timestamp: Date.now(),
        modelSelection: state.journal.routing?.modelKey ?? 'auto',
        effort: state.journal.routing?.effort,
        currentModelKey: state.journal.routing?.modelKey,
        previousTaskType: state.journal.routing?.taskType,
        owner: state.journal.owner,
      },
      { id: chrome.runtime.id },
      delivery,
      admissionSignal,
      transport,
    );
    if (
      result &&
      typeof result === 'object' &&
      (result as { status?: unknown }).status !== 'success' &&
      isRetryableScheduledResult(result) &&
      state.journal.cloudRun &&
      !abandonedScheduledTaskRequestIds.has(state.journal.requestId)
    ) {
      result = await resumeDurableRun();
    }
  }

  return {
    result,
    answer: state.answer,
    conversationId: delivery.conversationId,
    conversationOwner: credential.owner,
    journal: state.journal,
  };
}

function isRetryableScheduledResult(result: unknown): boolean {
  if (!result || typeof result !== 'object') return true;
  const record = result as Record<string, unknown>;
  return (
    record['status'] !== 'success' &&
    (record['code'] === 'server_error' || record['code'] === 'auth_required')
  );
}

interface ScheduledTaskCompletionNotice {
  taskName: string;
  answer?: string;
  conversationId?: string;
  conversationOwner?: ManagedCloudOwner;
  runOwner?: ManagedCloudOwner;
  signal?: AbortSignal;
}

async function notifyScheduledTaskCompleted(notice: ScheduledTaskCompletionNotice): Promise<void> {
  const { taskName, answer = '', conversationId, conversationOwner } = notice;
  const fenceOwner = notice.runOwner ?? conversationOwner;
  await publishAuthorizedScheduledTaskNotification(
    {
      ...(fenceOwner ? { owner: fenceOwner } : {}),
      ...(notice.signal ? { signal: notice.signal } : {}),
    },
    {
      isEnabled: taskNotificationsEnabled,
      isOwnerRetired: isRetiredManagedCloudOwner,
      publish: () => {
        const snippet = notificationSnippet(answer);
        showNotification(
          'Task Completed',
          snippet ? `"${taskName}": ${snippet}` : `Scheduled task "${taskName}" finished`,
          answer ? conversationId : undefined,
          answer ? conversationOwner : undefined,
        );
      },
    },
  );
}

async function notifyScheduledTaskFailed(
  taskName: string,
  detail: string,
  owner: ManagedCloudOwner | undefined,
  signal: AbortSignal | undefined,
  schedule: { managedCloudAccountId?: string },
): Promise<void> {
  await publishAuthorizedScheduledTaskNotification(
    scheduledTaskNotificationAuthority({ schedule, resolvedOwner: owner, signal }),
    {
      isEnabled: taskNotificationsEnabled,
      isOwnerRetired: isRetiredManagedCloudOwner,
      publish: () =>
        showNotification('Task Failed', `Scheduled task "${taskName}" failed: ${detail}`),
    },
  );
}

async function completeScheduledTaskRun(
  taskId: string,
  taskName: string,
  outcome: ScheduledTaskExecutionOutcome,
  signal?: AbortSignal,
): Promise<void> {
  const lostAuthority = (): boolean =>
    Boolean(signal?.aborted) ||
    isRetiredManagedCloudOwner(outcome.journal.owner) ||
    abandonedScheduledTaskRequestIds.has(outcome.journal.requestId);
  if (lostAuthority()) return;
  const recorded = await recordScheduledTaskRun(taskId, Date.now(), () => !lostAuthority());
  if (!recorded) return;
  if (lostAuthority()) return;
  const latest = (await loadScheduledTaskRunJournals()).find(
    (journal) => journal.taskId === taskId && journal.requestId === outcome.journal.requestId,
  );
  if (lostAuthority() || latest?.cancellationPending) return;
  await removeScheduledTaskRunJournal(taskId, outcome.journal.requestId);
  if (lostAuthority()) return;
  await notifyScheduledTaskCompleted({
    taskName,
    answer: outcome.answer,
    ...(outcome.conversationId !== undefined ? { conversationId: outcome.conversationId } : {}),
    ...(outcome.conversationOwner ? { conversationOwner: outcome.conversationOwner } : {}),
    runOwner: outcome.journal.owner,
    ...(signal ? { signal } : {}),
  });
}

function abandonScheduledTaskRun(
  journal: ScheduledTaskRunJournal,
  currentCredential?: { token: string; owner: ManagedCloudOwner } | null,
  knownRun?: ManagedCloudAgentRunReference,
): Promise<boolean> {
  markScheduledTaskRequestAbandoned(journal.requestId);
  let cancellationCredential = selectScheduledTaskCancellationCredential(
    journal.owner,
    null,
    currentCredential,
  );
  const recovery = activeScheduledRecoveries.get(journal.requestId);
  recovery?.controller.abort();
  if (recovery) {
    activeScheduledRecoveries.delete(journal.requestId);
    cancellationCredential = selectScheduledTaskCancellationCredential(
      journal.owner,
      { token: recovery.token, owner: recovery.owner },
      cancellationCredential,
    );
    knownRun ??= recovery.cloudRun;
  }
  for (const [streamKey, active] of activeChatStreams) {
    if (active.requestId !== journal.requestId) continue;
    active.cancelRequested = true;
    active.controller.abort();
    activeChatStreams.delete(streamKey);
    cancellationCredential = selectScheduledTaskCancellationCredential(
      journal.owner,
      { token: active.token, owner: active.owner },
      cancellationCredential,
    );
    knownRun ??= active.cloudRun;
  }
  return scheduledTaskCancellationAttempts.run(
    journal.requestId,
    { hasCredential: Boolean(cancellationCredential), hasKnownRun: Boolean(knownRun) },
    () => requestScheduledTaskCancellation(journal, cancellationCredential, knownRun),
  );
}

async function recoverScheduledTaskRun(
  journal: ScheduledTaskRunJournal,
  expectedGeneration: number,
): Promise<void> {
  if (journal.cancellationPending) {
    const credential = await getManagedCloudAuthContext();
    if (
      credential?.owner.accountId === journal.owner.accountId &&
      isScheduledCancellationRetryDue(journal)
    ) {
      await abandonScheduledTaskRun(journal, credential);
    }
    return;
  }
  const lease = scheduledTaskExecutions.begin(journal.taskId, expectedGeneration);
  if (!lease) return;
  const credential = await getManagedCloudAuthContext();
  if (!credential) {
    scheduledTaskExecutions.end(lease);
    return;
  }
  if (isRetiredManagedCloudOwner(credential.owner)) {
    await abandonScheduledTaskRun(journal, credential);
    scheduledTaskExecutions.end(lease);
    return;
  }
  if (!sameManagedCloudOwner(journal.owner, credential.owner)) {
    await abandonScheduledTaskRun(
      journal,
      journal.owner.accountId === credential.owner.accountId ? credential : null,
    );
    scheduledTaskExecutions.end(lease);
    return;
  }

  const recoveryGate: ActiveScheduledRecovery = {
    taskId: journal.taskId,
    requestId: journal.requestId,
    owner: journal.owner,
    token: credential.token,
    controller: new AbortController(),
    ...(journal.cloudRun ? { cloudRun: journal.cloudRun } : {}),
  };
  const abortForTaskMutation = (): void => recoveryGate.controller.abort();
  lease.controller.signal.addEventListener('abort', abortForTaskMutation, { once: true });
  if (lease.controller.signal.aborted) recoveryGate.controller.abort();
  activeScheduledRecoveries.set(journal.requestId, recoveryGate);
  const endHeartbeat = beginScheduledTaskHeartbeat();
  try {
    const outcome = await executeScheduledTaskJournal(
      journal,
      credential,
      true,
      recoveryGate.controller.signal,
    );
    if (
      recoveryGate.controller.signal.aborted ||
      isRetiredManagedCloudOwner(credential.owner) ||
      abandonedScheduledTaskRequestIds.has(outcome.journal.requestId)
    ) {
      return;
    }
    if (
      outcome.result &&
      typeof outcome.result === 'object' &&
      (outcome.result as { status?: unknown }).status === 'success'
    ) {
      await completeScheduledTaskRun(
        journal.taskId,
        journal.taskName,
        outcome,
        recoveryGate.controller.signal,
      );
      return;
    }
    if (
      isRetryableScheduledResult(outcome.result) &&
      outcome.journal.recoveryAttempts < SCHEDULED_RECOVERY_MAX_ATTEMPTS
    ) {
      logger.warn('Scheduled Managed Cloud run remains pending recovery', {
        taskId: journal.taskId,
        attempt: outcome.journal.recoveryAttempts,
      });
      return;
    }
    await abandonScheduledTaskRun(outcome.journal, credential);
    assertScheduledExecutionSucceeded(outcome.result);
  } catch (error) {
    if (error instanceof ScheduledTaskSourceUnavailableError) return;
    if (error instanceof ScheduledTaskSourceDeniedError) {
      await abandonScheduledTaskRun(journal, credential);
      return;
    }
    if (
      recoveryGate.controller.signal.aborted ||
      abandonedScheduledTaskRequestIds.has(journal.requestId)
    ) {
      return;
    }
    const latest = (await loadScheduledTaskRunJournals()).find(
      (candidate) =>
        candidate.taskId === journal.taskId && candidate.requestId === journal.requestId,
    );
    if (latest && latest.recoveryAttempts < SCHEDULED_RECOVERY_MAX_ATTEMPTS) {
      logger.warn('Scheduled Managed Cloud recovery attempt failed', {
        taskId: journal.taskId,
        attempt: latest.recoveryAttempts,
        error,
      });
      return;
    }
    await abandonScheduledTaskRun(latest ?? journal, credential);
    const detail = error instanceof Error ? error.message.slice(0, 160) : 'Unknown error';
    await notifyScheduledTaskFailed(
      journal.taskName,
      `could not be recovered: ${detail}`,
      journal.owner,
      lease.controller.signal,
      {},
    );
  } finally {
    endHeartbeat();
    lease.controller.signal.removeEventListener('abort', abortForTaskMutation);
    if (activeScheduledRecoveries.get(journal.requestId) === recoveryGate) {
      activeScheduledRecoveries.delete(journal.requestId);
    }
    scheduledTaskExecutions.end(lease);
  }
}

const MAINTENANCE_ALARM = 'agi-maintenance';
const MAINTENANCE_PERIOD_MINUTES = 1;

/**
 * Alarms earlier versions registered unconditionally. Chrome keeps an alarm
 * across worker restarts and browser restarts, so an upgraded install would go
 * on firing them at a handler that no longer exists unless they are cleared.
 */
const RETIRED_ALARM_NAMES = ['keep-alive', SYNC_SWEEP_ALARM];

const maintenanceAlarm = createMaintenanceAlarmController({
  periodInMinutes: MAINTENANCE_PERIOD_MINUTES,
  read: () => chrome.alarms.get(MAINTENANCE_ALARM),
  create: () =>
    new Promise<void>((resolve, reject) => {
      chrome.alarms.create(
        MAINTENANCE_ALARM,
        { periodInMinutes: MAINTENANCE_PERIOD_MINUTES },
        () => {
          const error = chrome.runtime.lastError;
          if (error) reject(new Error(error.message ?? 'Failed to create maintenance alarm'));
          else resolve();
        },
      );
    }),
  clear: async () => {
    await chrome.alarms.clear(MAINTENANCE_ALARM);
  },
  runPass: runMaintenancePass,
  onError: (error) => logger.warn('Maintenance alarm reconciliation failed', error),
});

function armMaintenanceAlarm(): void {
  maintenanceAlarm.requestWork();
}

let maintenanceObservedOwner: ManagedCloudOwner | null = null;

function observeMaintenanceOwner(owner: ManagedCloudOwner | null): void {
  const changed = owner !== null && !sameManagedCloudOwner(maintenanceObservedOwner, owner);
  maintenanceObservedOwner = owner ? { ...owner } : null;
  if (changed) armMaintenanceAlarm();
}

/**
 * One maintenance pass: retry interrupted scheduled runs, mirror any
 * conversation still owing a sync, and resume native reconnection.
 *
 * @returns whether anything is still outstanding. This is what decides if the
 *   worker gets woken again, the two unconditional one-minute alarms this
 *   replaced woke it every minute for the life of the browser, with no panel
 *   open, no run active, and usually nothing to do.
 */
async function runMaintenancePass(): Promise<boolean> {
  let outstanding = false;

  try {
    await recoverScheduledTaskRuns();
    outstanding = (await loadScheduledTaskRunJournals()).length > 0;
  } catch (error) {
    logger.warn('Failed to retry scheduled Managed Cloud recovery', error);
    outstanding = true;
  }

  try {
    if (
      await sweepConversationSync(() => {
        // Auth can be temporarily unavailable without a sign-out event. Let a
        // later successful token read wake the same owner again, without polling.
        maintenanceObservedOwner = null;
      })
    )
      outstanding = true;
  } catch (error) {
    logger.debug('Conversation sync sweep failed', error);
    outstanding = true;
  }

  if (!state.isNativeConnected && (await resumeDesktopConnection())) outstanding = true;
  await settleOwedDesktopRevocation();

  return outstanding;
}

async function settleMaintenanceAlarm(): Promise<void> {
  await maintenanceAlarm.settle();
}

async function recoverScheduledTaskRuns(): Promise<void> {
  const journals = await loadScheduledTaskRunJournals();
  if (journals.length === 0) return;
  const expectedGenerations = new Map(
    journals.map((journal) => [journal.taskId, scheduledTaskExecutions.generation(journal.taskId)]),
  );
  const tasks = await loadScheduledTasks();
  const credential = await getManagedCloudAuthContext();
  for (const journal of journals) {
    if (journal.cancellationPending) {
      if (
        credential?.owner.accountId === journal.owner.accountId &&
        isScheduledCancellationRetryDue(journal)
      ) {
        await abandonScheduledTaskRun(journal, credential);
      }
      continue;
    }
    const task = tasks.find((candidate) => candidate.id === journal.taskId);
    let managedPrompt: string | undefined;
    try {
      if (task) managedPrompt = await assertScheduledTaskSourceAuthority(task);
    } catch (error) {
      if (error instanceof ScheduledTaskSourceDeniedError) {
        await abandonScheduledTaskRun(journal, credential);
      } else if (!(error instanceof ScheduledTaskSourceUnavailableError)) {
        throw error;
      }
      continue;
    }
    const expectedPrompt = managedPrompt?.slice(0, TASK_PROMPT_MAX_CHARS).trim();
    if (
      !task?.enabled ||
      task.managedCloudAccountId !== journal.owner.accountId ||
      !expectedPrompt ||
      expectedPrompt !== journal.prompt
    ) {
      await abandonScheduledTaskRun(journal, credential);
      continue;
    }
    await recoverScheduledTaskRun(
      journal,
      expectedGenerations.get(journal.taskId) ?? scheduledTaskExecutions.generation(journal.taskId),
    );
  }
}

async function runScheduledManagedPrompt(
  task: ScheduledTask,
  safePrompt: string,
  signal: AbortSignal,
  credential: NonNullable<Awaited<ReturnType<typeof getManagedCloudAuthContext>>>,
): Promise<ScheduledTaskExecutionOutcome> {
  if (signal.aborted) throw new ScheduledTaskCancelledError();
  if (isRetiredManagedCloudOwner(credential.owner)) throw new ScheduledTaskCancelledError();
  const existing = (await loadScheduledTaskRunJournals()).find(
    (candidate) => candidate.taskId === task.id,
  );
  let journal: ScheduledTaskRunJournal;
  let recover = false;
  let journalWasCreated = false;
  if (existing && canResumeScheduledTaskRunJournal(existing, credential.owner, safePrompt)) {
    journal = existing;
    recover = true;
  } else {
    if (existing) {
      if (existing.owner.accountId !== credential.owner.accountId) {
        throw new ScheduledTaskAuthorityError(
          'A different account owns the interrupted scheduled run.',
          false,
        );
      }
      const cancelled = await abandonScheduledTaskRun(existing, credential);
      if (!cancelled) {
        throw new ScheduledTaskRecoveryPendingError(
          'The prior Managed Cloud run is still being cancelled.',
        );
      }
    }
    const started = await beginScheduledTaskRunJournal({
      taskId: task.id,
      taskName: task.name,
      prompt: safePrompt,
      requestId: createScheduledTaskRequestId(),
      owner: credential.owner,
    });
    journal = started.journal;
    journalWasCreated = started.created;
    if (!started.created) {
      if (signal.aborted) throw new ScheduledTaskCancelledError();
      if (canResumeScheduledTaskRunJournal(journal, credential.owner, safePrompt)) {
        recover = true;
      } else {
        if (journal.owner.accountId !== credential.owner.accountId) {
          throw new ScheduledTaskAuthorityError(
            'A different account owns the interrupted scheduled run.',
            false,
          );
        }
        await abandonScheduledTaskRun(journal, credential);
        throw new ScheduledTaskRecoveryPendingError(
          'A superseded Managed Cloud run is being cancelled before this schedule can continue.',
        );
      }
    }
  }
  if (signal.aborted) {
    if (journalWasCreated) await abandonScheduledTaskRun(journal, credential);
    throw new ScheduledTaskCancelledError();
  }
  return executeScheduledTaskJournal(journal, credential, recover, signal);
}

async function finishScheduledManagedPrompt(
  task: ScheduledTask,
  outcome: ScheduledTaskExecutionOutcome,
  lease: ScheduledTaskExecutionLease,
): Promise<void> {
  if (
    lease.controller.signal.aborted ||
    !scheduledTaskExecutions.isCurrent(lease) ||
    abandonedScheduledTaskRequestIds.has(outcome.journal.requestId) ||
    outcome.journal.cancellationPending
  ) {
    throw new ScheduledTaskCancelledError();
  }
  if (
    isRetryableScheduledResult(outcome.result) &&
    outcome.journal.recoveryAttempts < SCHEDULED_RECOVERY_MAX_ATTEMPTS
  ) {
    throw new ScheduledTaskRecoveryPendingError(
      'The Managed Cloud run was interrupted and will resume automatically.',
    );
  }
  if (
    !outcome.result ||
    typeof outcome.result !== 'object' ||
    (outcome.result as { status?: unknown }).status !== 'success'
  ) {
    await abandonScheduledTaskRun(outcome.journal, await getManagedCloudAuthContext());
  }
  assertScheduledExecutionSucceeded(outcome.result);
  if (lease.controller.signal.aborted || !scheduledTaskExecutions.isCurrent(lease)) {
    throw new ScheduledTaskCancelledError();
  }
  await completeScheduledTaskRun(task.id, task.name, outcome, lease.controller.signal);
}

async function executeScheduledTask(
  task: ScheduledTask,
  expectedGeneration: number,
): Promise<void> {
  const lease = scheduledTaskExecutions.begin(task.id, expectedGeneration);
  if (!lease) {
    logger.info('Skipping overlapping scheduled task invocation', { taskId: task.id });
    return;
  }
  const endHeartbeat = beginScheduledTaskHeartbeat();
  let managedExecutionOwner: ManagedCloudOwner | undefined;

  logger.info('Executing scheduled task', { id: task.id, name: task.name });

  try {
    try {
      await assertScheduledTaskSourceAuthority(task);
    } catch (error) {
      if (!(error instanceof ScheduledTaskSourceDeniedError) || !error.taskOriginDenied)
        throw error;
      if (lease.controller.signal.aborted || !scheduledTaskExecutions.isCurrent(lease)) return;
      logger.warn('Auto-deleting scheduled task whose origin is no longer allowlisted', {
        taskId: task.id,
        createdByOrigin: task.createdByOrigin,
      });
      let deletionGeneration: number | undefined;
      const deletion = await handleDeleteScheduledTask(
        {
          type: 'DELETE_SCHEDULED_TASK',
          taskId: task.id,
        } as DeleteScheduledTaskMessage,
        task.managedCloudAccountId,
        () => {
          deletionGeneration = scheduledTaskExecutions.invalidate(task.id);
        },
        (current) =>
          current.createdByOrigin === task.createdByOrigin &&
          current.prompt === task.prompt &&
          current.shortcutId === task.shortcutId &&
          (deletionGeneration === undefined
            ? scheduledTaskExecutions.isCurrent(lease)
            : scheduledTaskExecutions.generation(task.id) === deletionGeneration),
      );
      if (!deletion.success || deletionGeneration === undefined) return;
      const journal = (await loadScheduledTaskRunJournals()).find(
        (candidate) => candidate.taskId === task.id,
      );
      const credential = await getManagedCloudAuthContext();
      if (scheduledTaskExecutions.generation(task.id) !== deletionGeneration) return;
      if (journal) await abandonScheduledTaskRun(journal, credential);
      return;
    }

    if (lease.controller.signal.aborted || !scheduledTaskExecutions.isCurrent(lease)) {
      throw new ScheduledTaskCancelledError();
    }
    let managedCredential:
      NonNullable<Awaited<ReturnType<typeof getManagedCloudAuthContext>>> | undefined;
    if (task.managedCloudAccountId !== undefined) {
      managedCredential = await requireScheduledTaskCredential(task);
      managedExecutionOwner = managedCredential.owner;
    }
    const managedPrompt = await scheduledTaskManagedPrompt(task);
    const hasManagedBoundary =
      task.managedCloudAccountId !== undefined || managedPrompt !== undefined;
    if (hasManagedBoundary) {
      const credential = managedCredential ?? (await requireScheduledTaskCredential(task));
      managedExecutionOwner = credential.owner;
      if (!managedPrompt) {
        throw new Error('The Managed Cloud prompt is unavailable.');
      }
      if (
        lease.controller.signal.aborted ||
        !scheduledTaskExecutions.isCurrent(lease) ||
        isRetiredManagedCloudOwner(credential.owner)
      ) {
        throw new ScheduledTaskCancelledError();
      }
      await notifyScheduledTaskRunning(task.name, lease.controller.signal, credential.owner);
      if (
        lease.controller.signal.aborted ||
        !scheduledTaskExecutions.isCurrent(lease) ||
        isRetiredManagedCloudOwner(credential.owner)
      ) {
        throw new ScheduledTaskCancelledError();
      }
      const outcome = await dispatchScheduledPrompt(
        { ...task, prompt: managedPrompt },
        (safePrompt) =>
          runScheduledManagedPrompt(task, safePrompt, lease.controller.signal, credential),
      );
      if (!outcome) throw new Error('The scheduled prompt is empty.');
      await finishScheduledManagedPrompt(task, outcome, lease);
      return;
    }

    // Its name can be private, so nobody but its account is told that it was due.
    if (await isHiddenSchedule(task)) return;
    await notifyScheduledTaskRunning(task.name, lease.controller.signal);
    if (lease.controller.signal.aborted || !scheduledTaskExecutions.isCurrent(lease)) {
      throw new ScheduledTaskCancelledError();
    }
    let result: unknown;
    if (task.shortcutId) {
      const accountId = await shortcutAccount();
      result = await replayScheduledShortcut(task, {
        isCurrent: () => scheduledTaskExecutions.isCurrent(lease),
        loadShortcuts: () => loadShortcuts(accountId),
        queryActiveTab: async () =>
          (await chrome.tabs.query({ active: true, currentWindow: true }))[0],
        getTab: (tabId) => chrome.tabs.get(tabId),
        loadPolicy: loadScheduledSitePolicyInput,
        forward: async (tabId, message) => {
          if ((await shortcutAccount()) !== accountId)
            throw new ScheduledShortcutReplayCancelledError();
          return forwardShortcutSteps(tabId, message, () => {
            if (!scheduledTaskExecutions.isCurrent(lease)) throw new ScheduledTaskCancelledError();
          });
        },
      });
    }

    assertScheduledExecutionSucceeded(result);
    const recorded = await recordScheduledTaskRun(task.id, Date.now(), () =>
      scheduledTaskExecutions.isCurrent(lease),
    );
    if (!recorded) throw new ScheduledTaskCancelledError();
    await notifyScheduledTaskCompleted({
      taskName: task.name,
      signal: lease.controller.signal,
    });
  } catch (error) {
    if (
      error instanceof ScheduledTaskSourceUnavailableError ||
      error instanceof ScheduledShortcutReplayDeferredError
    ) {
      logger.warn('Scheduled source authority could not be read; preserving work', {
        taskId: task.id,
      });
      return;
    }
    if (error instanceof ScheduledTaskSourceDeniedError) {
      if (lease.controller.signal.aborted || !scheduledTaskExecutions.isCurrent(lease)) return;
      const journal = (await loadScheduledTaskRunJournals()).find((run) => run.taskId === task.id);
      const credential = await getManagedCloudAuthContext();
      if (lease.controller.signal.aborted || !scheduledTaskExecutions.isCurrent(lease)) return;
      if (journal) await abandonScheduledTaskRun(journal, credential);
      return;
    }
    if (
      error instanceof ScheduledTaskCancelledError ||
      error instanceof ScheduledShortcutReplayCancelledError ||
      lease.controller.signal.aborted
    ) {
      logger.info('Scheduled task execution lost authority', { taskId: task.id });
      return;
    }
    if (error instanceof ScheduledTaskAuthorityError) {
      logger.warn(error.message, { taskId: task.id });
      if (error.notifyCurrentUser) {
        await publishAuthorizedScheduledTaskNotification(
          scheduledTaskNotificationAuthority({
            schedule: task,
            resolvedOwner: managedExecutionOwner,
            signal: lease.controller.signal,
          }),
          {
            isEnabled: taskNotificationsEnabled,
            isOwnerRetired: isRetiredManagedCloudOwner,
            publish: () =>
              showNotification(
                'Task Paused',
                'A Managed Cloud schedule needs its authorizing account before it can run.',
              ),
          },
        );
      }
      return;
    }
    if (error instanceof ScheduledTaskRecoveryPendingError) {
      logger.warn(error.message, { taskId: task.id });
      await publishAuthorizedScheduledTaskNotification(
        scheduledTaskNotificationAuthority({
          schedule: task,
          resolvedOwner: managedExecutionOwner,
          signal: lease.controller.signal,
        }),
        {
          isEnabled: taskNotificationsEnabled,
          isOwnerRetired: isRetiredManagedCloudOwner,
          publish: () =>
            showNotification(
              'Task Continuing',
              `Scheduled task "${task.name}" will resume shortly.`,
            ),
        },
      );
      return;
    }
    const detail = error instanceof Error ? error.message.slice(0, 160) : 'Unknown error';
    await notifyScheduledTaskFailed(
      task.name,
      detail,
      managedExecutionOwner,
      lease.controller.signal,
      task,
    );
    throw error;
  } finally {
    endHeartbeat();
    scheduledTaskExecutions.end(lease);
  }
}

// A tab-originated message is trusted only when its origin is on the user-managed
// allowlist in chrome.storage.local (agi_site_allowlist). The content script
// matches <all_urls>, so trusting any tab would hand every visited page the
// privileged commands. Extension pages stay trusted via the `!sender.tab` branch
// of isAllowlistedSender(). PING and GET_AGI_BRIDGE_URL are not discovery-bypass
// types: content scripts on arbitrary pages must not receive fingerprinting replies.
const SITE_NOT_APPROVED_MESSAGE =
  'This site is not on your AGI approved-sites list. ' +
  'Open the extension options and use the "Approved sites" section to add this origin, then reload.';

let siteAllowlistCache = new Set<string>();
let adminSitePolicyCache: SitePolicyAdminState = null;
let siteAllowlistLoaded = false;
const siteAllowlistPublication = createSitePolicyPublicationOwner();
const adminSitePolicyPublication = createSitePolicyPublicationOwner();
const startupSiteAllowlistOwner = siteAllowlistPublication.claim();
const startupAdminSitePolicyOwner = adminSitePolicyPublication.claim();
// Held rather than dropped: the message that wakes a dormant MV3 worker arrives
// before this read resolves, and a floating promise left that first message
// deciding against an empty set.
/** The user's blocked sites, kept current so the approval question can stay synchronous. */
let userBlocklistCache: readonly string[] | null = null;

// The one approval to work on websites, read with the lists below: a dormant worker woken by a
// browser-task start must not decide against a value it has not read yet, or the first task after
// every idle period is refused as "not on the approved-sites list".
let allSitesApprovalCache = false;

/**
 * Where each tab's documents were loaded from, from Chrome's own response events. A public-looking
 * name served from a private, loopback or link-local address is a local page: the one approval to
 * work on websites does not cover it, and that is decided before a task's first action there.
 */
const servedAddresses = new ServedAddressLedger();
chrome.webRequest?.onResponseStarted.addListener(
  (details) => {
    void servedAddresses.record(details);
  },
  { urls: ['http://*/*', 'https://*/*'], types: ['main_frame', 'sub_frame'] },
);

const taskSiteAddressChecks = new Map<string, Promise<TaskSiteAddress>>();

/** One check per tab page at a time; the probe itself runs at most once per origin per session. */
function taskSiteAddressOf(tabId: number, url: string): Promise<TaskSiteAddress> {
  const key = `${tabId} ${url}`;
  const running = taskSiteAddressChecks.get(key);
  if (running) return running;
  const check = resolveTaskSiteAddress(servedAddresses, tabId, url).finally(() => {
    if (taskSiteAddressChecks.get(key) === check) taskSiteAddressChecks.delete(key);
  });
  taskSiteAddressChecks.set(key, check);
  return check;
}

const siteAllowlistReady: Promise<void> = Promise.all([
  // The synchronous "served from a private address" check reads this copy; until it is read it
  // reports nothing local, so a page served locally could pass as an ordinary website.
  servedAddresses.ready(),
  readAllSitesApproval()
    .then((approved) => {
      allSitesApprovalCache = approved;
    })
    .catch(() => {}),
  chrome.storage.local
    .get(USER_SITE_BLOCKLIST_STORAGE_KEY)
    .then((stored) => {
      // Read strictly, like every other reader: a damaged value is `null`, which approves nothing.
      userBlocklistCache = parseBlocklistStrict(stored[USER_SITE_BLOCKLIST_STORAGE_KEY]);
    })
    .catch(() => {
      userBlocklistCache = null;
    }),
  chrome.storage.local
    .get(SITE_ALLOWLIST_STORAGE_KEY)
    .then((res) => {
      const list = res[SITE_ALLOWLIST_STORAGE_KEY];
      if (Array.isArray(list)) {
        siteAllowlistPublication.publish(startupSiteAllowlistOwner, () => {
          siteAllowlistCache = new Set(list as string[]);
        });
      }
    })
    .catch(() => {}),
  readAdminSitePolicy()
    .then((policy) => {
      adminSitePolicyPublication.publish(startupAdminSitePolicyOwner, () => {
        adminSitePolicyCache = policy;
      });
    })
    .catch(() => {
      adminSitePolicyPublication.publish(startupAdminSitePolicyOwner, () => {
        adminSitePolicyCache = SITE_POLICY_ADMIN_UNAVAILABLE;
      });
    }),
])
  .then(() => undefined)
  .finally(() => {
    siteAllowlistLoaded = true;
  });

/**
 * The one approval question the worker asks. The user's allowlist grants, the
 * org's site policy can withhold, and a policy that cannot be read withholds
 * everything until it can.
 */
let userBlocklistRefreshAt = 0;

/**
 * Reads the blocklist again when the last read failed. A read that failed at start approves nothing
 * until it succeeds, and it is tried again on the next question (at most once a second), so one bad
 * moment does not leave the worker denying everything until the list happens to change.
 */
function refreshUserBlocklistCache(): void {
  const now = Date.now();
  if (now - userBlocklistRefreshAt < 1000) return;
  userBlocklistRefreshAt = now;
  void chrome.storage.local
    .get(USER_SITE_BLOCKLIST_STORAGE_KEY)
    .then((stored) => {
      userBlocklistCache = parseBlocklistStrict(stored[USER_SITE_BLOCKLIST_STORAGE_KEY]);
    })
    .catch(() => {
      userBlocklistCache = null;
    });
}

function isOriginApprovedForAutomation(origin: string, task: string | undefined): boolean {
  // The user's block outranks every approval, on every path that asks this question: the in-page
  // assistant, page access, the autofill profile and shortcut replay among them. Until the list has
  // been read nothing is approved.
  if (userBlocklistCache === null) {
    refreshUserBlocklistCache();
    return false;
  }
  if (urlBlockedBy(origin, userBlocklistCache)) return false;
  return evaluateSitePolicy(
    {
      admin: adminSitePolicyCache,
      userAllowlist: [...siteAllowlistCache, ...taskSiteGrants.sitesOf(task)],
    },
    origin,
    'automation',
  ).allowed;
}

/**
 * Whether a browser task, or the in-page assistant, may work on this origin: the allowlist, or the
 * one approval to work on websites. That approval covers ordinary sites only: never a sensitive
 * site (banking, health, sign-in, password manager), a page served from a private, loopback or
 * link-local address, an AGI account page, a site the user blocked or one the organization denies;
 * each of those needs its own approval or none applies. Recorded shortcuts replay without anyone
 * watching, so they keep asking the allowlist alone. A site the person allowed for one task counts
 * only when that task is named.
 */
function isOriginApprovedForBrowserTasks(origin: string, task: string | undefined): boolean {
  // Until the blocklist has been read, nothing is approved: it outranks every approval.
  const normalized = normalizeApprovedSiteOrigin(origin);
  if (userBlocklistCache === null) refreshUserBlocklistCache();
  if (!normalized || userBlocklistCache === null || urlBlockedBy(normalized, userBlocklistCache))
    return false;
  if (isOriginApprovedForAutomation(origin, task)) return true;
  if (
    !allSitesApprovalCache ||
    !isOrdinaryWebsite(origin) ||
    servedAddresses.originServedLocallyNow(origin)
  )
    return false;
  return evaluateSitePolicy(
    { admin: adminSitePolicyCache, userAllowlist: [origin] },
    origin,
    'automation',
  ).allowed;
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[USER_SITE_BLOCKLIST_STORAGE_KEY]) return;
  userBlocklistCache = parseBlocklistStrict(changes[USER_SITE_BLOCKLIST_STORAGE_KEY].newValue);
  // A site blocked while a task runs on it ends that task, and its in-page assistant goes.
  cancelRunsOnUnapprovedOrigins();
  // A site allowed for one task does not outlive a block on its host.
  void taskSiteGrants.endSites((origin) => urlBlockedBy(origin, userBlocklistCache ?? []));
  cancelInPagePromptsOnUnapprovedOrigins();
  void notifyPageAccessChanged(() => true);
});

// When Chrome's own access is taken back, the approval goes with it, so granting Chrome access
// again later does not silently bring the old approval back.
chrome.permissions?.onRemoved?.addListener((removed) => {
  const origins = removed.origins ?? [];
  if (ALL_SITES_ORIGIN_PATTERNS.some((pattern) => origins.includes(pattern)))
    void writeAllSitesApproval(false).catch(() => undefined);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[ALL_SITES_APPROVAL_STORAGE_KEY]) return;
  allSitesApprovalCache = changes[ALL_SITES_APPROVAL_STORAGE_KEY].newValue === true;
  cancelRunsOnUnapprovedOrigins();
  // The approval also decides where the in-page assistant shows.
  cancelInPagePromptsOnUnapprovedOrigins();
  void notifyPageAccessChanged(() => true);
});

function cancelActiveRunUnlessOriginStillApproved(
  isStillApproved: (origin: string, lease: ComputerUseRunLease) => boolean,
  reason: ComputerUseCancellationReason = 'site_access_withdrawn',
): void {
  for (const lease of computerUseRuns.all()) {
    try {
      if (isStillApproved(new URL(lease.tabIntentUrl).origin, lease)) continue;
    } catch {
      // Invalid stored intent is handled by the same fail-closed cancellation.
    }
    cancelActiveComputerUseRun(reason, lease.runId);
  }
}

function cancelRunsOnUnapprovedOrigins(): void {
  cancelActiveRunUnlessOriginStillApproved((origin, lease) =>
    isOriginApprovedForBrowserTasks(origin, lease.siteTask),
  );
}

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[SITE_ALLOWLIST_STORAGE_KEY]) return;
  siteAllowlistPublication.claim();
  const next = changes[SITE_ALLOWLIST_STORAGE_KEY].newValue;
  const previous = changes[SITE_ALLOWLIST_STORAGE_KEY].oldValue;
  siteAllowlistCache = new Set(Array.isArray(next) ? (next as string[]) : []);
  cancelRunsOnUnapprovedOrigins();
  const changed = changedOrigins(
    new Set(Array.isArray(previous) ? (previous as string[]) : []),
    siteAllowlistCache,
  );
  cancelInPagePromptsOnUnapprovedOrigins();
  void notifyPageAccessChanged((origin) => changed.has(origin));
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[IN_PAGE_PANEL_ENABLED_STORAGE_KEY]) return;
  void siteAllowlistReady.then(() =>
    notifyPageAccessChanged((origin) => isOriginApprovedForBrowserTasks(origin, undefined)),
  );
});

chrome.storage.onChanged.addListener((changes, area) => {
  if ((area !== 'local' && area !== 'managed') || !changes[ADMIN_SITE_POLICY_STORAGE_KEY]) return;
  const owner = adminSitePolicyPublication.claim();
  void readAdminSitePolicy()
    .catch(() => SITE_POLICY_ADMIN_UNAVAILABLE as SitePolicyAdminState)
    .then((policy) => {
      adminSitePolicyPublication.publish(owner, () => {
        adminSitePolicyCache = policy;
        cancelRunsOnUnapprovedOrigins();
        cancelInPagePromptsOnUnapprovedOrigins();
        void notifyPageAccessChanged(() => true);
      });
    });
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes[BROWSER_CONTROL_CONSENT_STORAGE_KEY]) return;
  const consented = new Set(
    sanitizeBrowserControlConsent(changes[BROWSER_CONTROL_CONSENT_STORAGE_KEY].newValue),
  );
  // A run's site stays approved by the record, by the one approval to work on ordinary sites, or by
  // the person's "Allow for this task" (held in memory, never in this record). So a
  // record written for another site (a navigation's card, "Always allow") does not end a run whose
  // site was approved for this task only; a record that lost the run's own site does.
  cancelActiveRunUnlessOriginStillApproved((origin, lease) => {
    const site = normalizeApprovedSiteOrigin(origin);
    if (site === null) return false;
    return (
      consented.has(site) ||
      taskSiteGrants.covers(lease.siteTask, site) ||
      (allSitesApprovalCache &&
        isOrdinaryWebsite(site) &&
        !servedAddresses.originServedLocallyNow(site))
    );
  });
});

let quickModeCache = false;
chrome.storage.local
  .get({ agi_quick_mode: false })
  .then((res) => {
    quickModeCache = res['agi_quick_mode'] === true;
  })
  .catch(() => {});
chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local' || !changes['agi_quick_mode']) return;
  quickModeCache = changes['agi_quick_mode'].newValue === true;
});

function rejectComputerUseOwnership(
  lease: ComputerUseRunLease,
  reason: ComputerUseCancellationReason,
): never {
  cancelActiveComputerUseRun(reason, lease.runId);
  const abortReason = lease.controller.signal.reason;
  if (abortReason instanceof Error) throw abortReason;
  throw new Error(`Computer-use ownership lost: ${reason}`);
}

async function readComputerUseAuthContext(lease: ComputerUseRunLease) {
  computerUseRuns.assertCurrent(lease);

  let context: Awaited<ReturnType<typeof getManagedCloudAuthContextOrThrow>>;
  try {
    context = await getManagedCloudAuthContextOrThrow();
  } catch (error) {
    computerUseRuns.assertCurrent(lease);
    if (error instanceof ManagedCloudAuthUnavailableError) {
      rejectComputerUseOwnership(lease, 'auth_unavailable');
    }
    throw error;
  }
  computerUseRuns.assertCurrent(lease);
  if (
    !context ||
    isRetiredManagedCloudOwner(context.owner) ||
    !sameManagedCloudOwner(lease.authOwner, context.owner)
  ) {
    rejectComputerUseOwnership(lease, 'account_changed');
  }

  return context;
}

const NAVIGATION_STOP_REASON: Record<NavigationStopRule, ComputerUseCancellationReason> = {
  'blocked-by-user': 'site_blocked_by_user',
  policy: 'site_blocked_by_policy',
  'local-page': 'site_local_page',
  'not-approved': 'site_not_approved',
};

/** One card for a sensitive-class or local site the task moved onto; the answer is remembered. */
async function askLeaseSiteApproval(
  lease: ComputerUseRunLease,
  url: string,
  wording: {
    readonly title: string;
    readonly description: string;
    readonly allowLabel?: string;
  } = {
    title: t('cuNavigationSiteTitle', [hostOfUrl(url)]),
    description: t('cuNavigationSiteAsk', [hostOfUrl(url)]),
    allowLabel: t('spBrowserAccessAlways'),
  },
): Promise<boolean> {
  const signal = lease.controller.signal;
  const requestId = `cu_approve_${crypto.randomUUID()}`;
  broadcastComputerUseForCurrentRun(lease, {
    type: 'AGI_CU_APPROVE_REQUEST',
    requestId,
    toolName: 'site_access',
    title: wording.title,
    description: wording.description,
    ...(wording.allowLabel ? { allowLabel: wording.allowLabel } : {}),
    canAllowForTask: false,
  });
  return new Promise<boolean>((resolve, reject) => {
    let settled = false;
    const cleanup = (): void => {
      clearTimeout(timeout);
      signal.removeEventListener('abort', onAbort);
      if (pendingComputerUseApprovals.get(requestId) === listener)
        pendingComputerUseApprovals.delete(requestId);
    };
    const onAbort = (): void => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(
        signal.reason instanceof Error
          ? signal.reason
          : new DOMException('Computer-use approval was cancelled', 'AbortError'),
      );
    };
    const timeout = setTimeout(() => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(false);
    }, APPROVAL_TIMEOUT_MS);
    function listener(msg: unknown, sender: chrome.runtime.MessageSender): void {
      if (
        !isTrustedExtensionPageSender(
          {
            id: sender.id,
            url: sender.url,
            origin: sender.origin,
            tabUrl: sender.tab?.url,
            hasTab: sender.tab != null,
          },
          chrome.runtime.id,
          chrome.runtime.getURL('/').replace(/\/+$/, ''),
        )
      )
        return;
      const record = msg as Record<string, unknown> | null;
      if (
        !record ||
        typeof record !== 'object' ||
        record['type'] !== 'AGI_CU_APPROVE_RESPONSE' ||
        record['requestId'] !== requestId ||
        settled
      )
        return;
      settled = true;
      cleanup();
      resolve(record['allowed'] === true);
    }
    pendingComputerUseApprovals.set(requestId, listener);
    signal.addEventListener('abort', onAbort, { once: true });
    if (signal.aborted) onAbort();
  });
}

/** Remembers the one approval a sensitive-class or local site gets, so it is not asked again. */
async function rememberLeaseSiteApproval(url: string): Promise<void> {
  const origin = normalizeApprovedSiteOrigin(new URL(url).origin);
  if (!origin) throw new Error('Only http and https sites can be approved.');
  const stored = await chrome.storage.local.get(SITE_ALLOWLIST_STORAGE_KEY);
  const list = Array.isArray(stored[SITE_ALLOWLIST_STORAGE_KEY])
    ? (stored[SITE_ALLOWLIST_STORAGE_KEY] as string[])
    : [];
  if (!list.includes(origin))
    await chrome.storage.local.set({ [SITE_ALLOWLIST_STORAGE_KEY]: [...list, origin] });
  siteAllowlistCache.add(origin);
  await grantBrowserControlConsent(origin);
  if (classifySensitiveSite(url) !== null) await writeSensitiveReadApproval(origin);
}

/**
 * An address the agent is about to open itself. Before the tab moves, the destination is held to
 * the rules that govern any site: an ordinary site under the one approval opens with no prompt,
 * a sensitive-class or local site asks its one remembered question, and a refused site names the
 * rule and leaves the tab where it is.
 */
/**
 * What the per-task memory of an approved site is keyed by: the origin (scheme, host and port). A
 * name approved over https is not approved over plain http, and `www.x` and `x` are different origins;
 * each asks once.
 */
function originKeyOf(url: string): string | null {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:' ? parsed.origin : null;
  } catch {
    return null;
  }
}

const leaseSiteDeclines = new WeakMap<ComputerUseRunLease, Set<string>>();

async function resolveLeaseDestination(lease: ComputerUseRunLease, url: string): Promise<void> {
  computerUseRuns.assertCurrent(lease);
  const plan = await planSiteAccessForUrl(url, 'act', { task: lease.siteTask });
  computerUseRuns.assertCurrent(lease);
  const verdict = classifyNavigation({
    from: lease.tabIntentUrl,
    to: url,
    cause: 'agent',
    plan,
  });
  const host = hostOfUrl(url);
  switch (verdict.kind) {
    case 'continue':
      return;
    case 'ask-site': {
      // A site the person declined in this task is not asked about again in it.
      const site = originKeyOf(url) ?? url;
      const declined = leaseSiteDeclines.get(lease) ?? new Set<string>();
      if (declined.has(site) || !(await askLeaseSiteApproval(lease, url))) {
        leaseSiteDeclines.set(lease, declined.add(site));
        throw new Error(t('cuNavigationDeclined', [host]));
      }
      await rememberLeaseSiteApproval(url);
      computerUseRuns.assertCurrent(lease);
      noteWorkedSite(lease, url);
      return;
    }
    case 'stop':
      throw new Error(
        verdict.rule === 'blocked-by-user'
          ? t('spSiteBlockedByYou', [host])
          : (verdict.message ??
              (verdict.rule === 'policy'
                ? t('cuNavigationPolicy', [host])
                : verdict.rule === 'local-page'
                  ? t('spSiteAccessLocalPageNext', [host])
                  : t('spAllSitesNeededNext'))),
      );
    case 'hand-to-user':
      throw new Error(ACCOUNT_ORIGIN_REFUSAL);
    case 'pause':
      return;
  }
}

/**
 * Admits a frame from another site inside the task's page (an embedded form) under the rules a page
 * itself meets: the person's block list, the organization's policy, the sensitive class and the
 * address it was served from decide through the same plan. A site that needs its own approval
 * (sensitive class, local) is asked before it is read; any other site the task has not used is read
 * under the one approval to work on websites and gets its own card at the first action there. Either
 * answer holds for this task only and is not remembered. Every origin is its own site: there is
 * no public-suffix list to say two names belong together.
 */
async function admitLeaseFrame(
  lease: ComputerUseRunLease,
  url: string,
  use: 'read' | 'act',
): Promise<void> {
  computerUseRuns.assertCurrent(lease);
  const site = originKeyOf(url);
  const host = hostOfUrl(url);
  if (!site) throw new Error(BLOCKED_FRAME_MESSAGE);
  if (await isUserBlockedSite(url)) throw new Error(BLOCKED_FRAME_MESSAGE);
  const plan = await planSiteAccessForUrl(url, 'act', { task: lease.siteTask });
  computerUseRuns.assertCurrent(lease);
  if (plan.action === 'deny')
    throw new Error(
      plan.denial === 'blocked-by-user'
        ? BLOCKED_FRAME_MESSAGE
        : plan.denial === 'account'
          ? ACCOUNT_ORIGIN_REFUSAL
          : (plan.message ??
            (plan.denial === 'policy'
              ? t('cuNavigationPolicy', [host])
              : t('spSiteAccessLocalPageNext', [host]))),
    );
  if (plan.action === 'needs-approval') throw new Error(t('spAllSitesNeededNext'));
  if (lease.frameSites.has(site)) return;
  // A frame the person declined in this task is not asked about again in it.
  const declined = leaseFrameDeclines.get(lease)?.get(site);
  if (declined) throw new Error(declined);
  const taskSite = lease.tabIntentUrl ? originKeyOf(lease.tabIntentUrl) : null;
  if (plan.action === 'grant') {
    if (use === 'read' || site === taskSite) return;
    const stillApproved = lease.workedSites.has(site) && (await siteApprovedOnItsOwn(lease, site));
    computerUseRuns.assertCurrent(lease);
    if (stillApproved) return;
  }
  const allowed = await askLeaseSiteApproval(lease, url, {
    title: t('cuFrameSiteTitle', [host]),
    description: t('cuFrameSiteAsk', [host]),
  });
  computerUseRuns.assertCurrent(lease);
  if (!allowed) {
    const refusal = t('cuFrameDeclined', [host]);
    const declines = leaseFrameDeclines.get(lease) ?? new Map<string, string>();
    declines.set(site, refusal);
    leaseFrameDeclines.set(lease, declines);
    throw new Error(refusal);
  }
  // For this task only: kept on the task itself, never in the shared grants that other tasks, the
  // in-page assistant, autofill and scheduled work read.
  lease.frameSites.add(site);
}

/** Notes a site the person approved for the task's own page: its frames are then not asked about. */
function noteWorkedSite(lease: ComputerUseRunLease, url: string): void {
  const site = originKeyOf(url);
  if (site) lease.workedSites.add(site);
}

/**
 * Whether a site's own approval, or a grant for this task, holds now. It is read each time and never
 * remembered on the task, so what the person took back or what ended counts no longer.
 */
function siteApprovedOnItsOwn(lease: ComputerUseRunLease, site: string): Promise<boolean> {
  return taskSiteGrants.covers(lease.siteTask, site)
    ? hasBrowserControlHostPermission(site).catch(() => false)
    : originApprovedForTask(site, lease.siteTask, async () => false).catch(() => false);
}

const leaseFrameDeclines = new WeakMap<ComputerUseRunLease, Map<string, string>>();
/** Whether the person allowed this task a site on a frame's card; false once the task has ended. */
function leaseApprovedSite(lease: ComputerUseRunLease, origin: string): boolean {
  if (!computerUseRuns.isCurrent(lease)) return false;
  const site = originKeyOf(origin);
  return site !== null && lease.frameSites.has(site);
}

const leaseNavigationResolutions = new WeakMap<ComputerUseRunLease, Promise<void>>();

/**
 * Decides what a task does when its tab is on an address the task did not last commit to. The
 * address is read from the browser now; the answer comes from the same site rules that decide
 * where a task may start, plus who moved the tab: the agent's own click or form (keep going on
 * an ordinary site, ask once on a sensitive or local one, stop on a blocked one) or the user
 * (same site: keep going; another site: wait for one confirmation).
 */
function resolveLeaseNavigation(lease: ComputerUseRunLease): Promise<void> {
  const running = leaseNavigationResolutions.get(lease);
  if (running) return running;
  const work = resolveLeaseNavigationOnce(lease).finally(() => {
    if (leaseNavigationResolutions.get(lease) === work) leaseNavigationResolutions.delete(lease);
  });
  leaseNavigationResolutions.set(lease, work);
  return work;
}

async function resolveLeaseNavigationOnce(lease: ComputerUseRunLease): Promise<void> {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    computerUseRuns.assertCurrent(lease);
    // While the user holds the page the agent is not acting; the hand-back commits where it is.
    if (lease.takeover) return;
    const tab = await chrome.tabs.get(lease.tabId).catch(() => undefined);
    computerUseRuns.assertCurrent(lease);
    const url = tab?.url;
    if (!url || url === lease.tabIntentUrl) return;
    if (siteOfUrl(url) === null) rejectComputerUseOwnership(lease, 'tab_intent_changed');
    const cause = navigationCause(
      lease,
      Date.now(),
      agentCausedNavigation(lease.tabId, lease.actionStartedAt, url),
    );
    // Where the document came from decides whether a public-looking name is a local page. After the
    // agent's own move the address must be known: it is looked for briefly, and a page on another
    // site whose address was observable but never seen is treated as local for acting, so it asks.
    let served = await servedAddressOfMainDocument(lease.tabId, url);
    // A page still loading has not answered yet: it is waited for, up to ten seconds, and a page that
    // has finished gets half a second for its response to be recorded.
    for (let beat = 0; beat < 100 && served === 'unseen' && cause === 'agent'; beat += 1) {
      if (
        beat >= 5 &&
        (await chrome.tabs.get(lease.tabId).catch(() => undefined))?.status !== 'loading'
      )
        break;
      await sleep(100);
      computerUseRuns.assertCurrent(lease);
      served = await servedAddressOfMainDocument(lease.tabId, url);
    }
    // Chrome's own response record covers a load the debugger did not see.
    if (served === 'unseen' || served === 'unobservable') {
      const recorded = await servedAddresses.pageAddress(lease.tabId, url);
      computerUseRuns.assertCurrent(lease);
      if (recorded === 'local' || recorded === 'public') served = recorded;
    }
    const unverified =
      served === 'unseen' && cause === 'agent' && !sameSite(lease.tabIntentUrl, url);
    const plan = await planSiteAccessForUrl(url, 'act', {
      servedFromLocalAddress: served === 'local' || unverified,
      task: lease.siteTask,
    });
    computerUseRuns.assertCurrent(lease);
    const verdict = classifyNavigation({ from: lease.tabIntentUrl, to: url, cause, plan });
    const settled = await chrome.tabs.get(lease.tabId).catch(() => undefined);
    computerUseRuns.assertCurrent(lease);
    // The verdict belongs to the address it was made for; a tab that moved again is read again.
    if (settled?.url !== url) continue;
    // The task's own action moved the tab and the task may end here (a declined site, a stop, a hand
    // over): the move is what proves that action ran, so the stop report says so.
    const report = computerUseProgressReports.get(lease);
    if (cause === 'agent' && verdict.kind !== 'continue') report?.notePageMovedByTask(url);
    switch (verdict.kind) {
      case 'continue':
        computerUseRuns.commitTabIntent(lease, url);
        return;
      case 'ask-site': {
        const allowed = await askLeaseSiteApproval(lease, url);
        computerUseRuns.assertCurrent(lease);
        if (!allowed) rejectComputerUseOwnership(lease, 'site_declined');
        await rememberLeaseSiteApproval(url);
        computerUseRuns.assertCurrent(lease);
        noteWorkedSite(lease, url);
        report?.clearPageMove();
        computerUseRuns.commitTabIntent(lease, url);
        return;
      }
      case 'stop':
        return rejectComputerUseOwnership(lease, NAVIGATION_STOP_REASON[verdict.rule]);
      case 'hand-to-user':
        await handComputerUseTabToUser(lease, t('cuNavigationAccountReason'));
        report?.clearPageMove();
        return;
      case 'pause':
        await handComputerUseTabToUser(lease, t('cuNavigationMovedReason', [hostOfUrl(url)]), {
          continueSite: hostOfUrl(url),
        });
        report?.clearPageMove();
        return;
    }
  }
  rejectComputerUseOwnership(lease, 'tab_intent_changed');
}

async function assertComputerUseOwnership(lease: ComputerUseRunLease): Promise<string> {
  let context = await readComputerUseAuthContext(lease);
  await resolveLeaseNavigation(lease);
  const targetTabId = lease.tabId;
  let tab: chrome.tabs.Tab;
  try {
    const snapshot = await readAuthorizedBrowserTab(targetTabId, {
      assertCurrent: () => {
        computerUseRuns.assertCurrent(lease);
        if (lease.tabId !== targetTabId) rejectComputerUseOwnership(lease, 'tab_intent_changed');
      },
      reauthorizeNavigation: async () => {
        if (!lease.actionInFlight) return false;
        context = await readComputerUseAuthContext(lease);
        return true;
      },
      run: { task: lease.siteTask },
    });
    tab = snapshot.tab;
  } catch {
    computerUseRuns.assertCurrent(lease);
    rejectComputerUseOwnership(lease, 'tab_intent_changed');
  }
  computerUseRuns.assertCurrent(lease);

  if (!tab.url || (lease.windowId !== undefined && tab.windowId !== lease.windowId)) {
    rejectComputerUseOwnership(lease, 'tab_intent_changed');
  }
  let origin: string;
  try {
    origin = new URL(tab.url).origin;
  } catch {
    rejectComputerUseOwnership(lease, 'tab_intent_changed');
  }
  await siteAllowlistReady;
  if (!isOriginApprovedForBrowserTasks(origin, lease.siteTask)) {
    rejectComputerUseOwnership(lease, 'tab_intent_changed');
  }

  // The site allowlist only authorizes ordinary page automation. Full CDP control is a
  // separate, higher-bar consent that must hold for whatever origin the tab is on *now*.
  let browserControlGranted = false;
  try {
    browserControlGranted = await hasBrowserControlConsent(
      origin,
      undefined,
      undefined,
      lease.siteTask,
    );
  } catch {
    browserControlGranted = false;
  }
  computerUseRuns.assertCurrent(lease);
  if (!browserControlGranted) {
    rejectComputerUseOwnership(lease, 'tab_intent_changed');
  }

  // Freshness is not decided here: a tab that moved was resolved above, from where the browser
  // says it is now, and element numbers carry their own document identity.
  return context.token;
}

async function updateComputerUseActionState(
  lease: ComputerUseRunLease,
  active: boolean,
): Promise<void> {
  if (!computerUseRuns.isCurrent(lease)) return;
  if (active) {
    computerUseRuns.setActionInFlight(lease, true);
    return;
  }

  try {
    // Where the action left the tab is judged before it is remembered as approved: the agent's own
    // moves (the navigate tool, a link it clicked) are not exempt from the checks a user's are.
    await resolveLeaseNavigation(lease);
    if (!computerUseRuns.isCurrent(lease)) return;
    const tab = await chrome.tabs.get(lease.tabId);
    if (!computerUseRuns.isCurrent(lease) || !tab.url) return;
    computerUseRuns.commitTabIntent(lease, tab.url);
    computerUseRuns.setActionInFlight(lease, false);
  } catch {
    if (computerUseRuns.isCurrent(lease)) {
      cancelActiveComputerUseRun('tab_intent_changed', lease.runId);
    }
  }
}

async function assertComputerUseInputCleanupOwnership(lease: ComputerUseRunLease): Promise<void> {
  const assertGeneration = (): void => {
    const holder = computerUseRuns.forTab(lease.tabId);
    if ((holder && holder !== lease) || computerUseStarts.holdsTab(lease.tabId, lease.runId)) {
      throw new Error('A newer browser run or start owns this tab.');
    }
  };
  assertGeneration();
  const context = await getManagedCloudAuthContext(true);
  assertGeneration();
  if (
    !context ||
    isRetiredManagedCloudOwner(context.owner) ||
    !sameManagedCloudOwner(context.owner, lease.authOwner)
  )
    throw new Error('The original account no longer owns input cleanup.');
  const tab = await chrome.tabs.get(lease.tabId);
  assertGeneration();
  if (
    !tab.url ||
    tab.url !== lease.tabIntentUrl ||
    (lease.windowId !== undefined && tab.windowId !== lease.windowId)
  )
    throw new Error('The original browser page changed before input cleanup.');
  const authorized = await authorizeBrowserToolTab(lease.tabId, { task: lease.siteTask });
  assertGeneration();
  const currentTab = await chrome.tabs.get(lease.tabId);
  assertGeneration();
  if (
    authorized.url !== lease.tabIntentUrl ||
    currentTab.url !== authorized.url ||
    currentTab.windowId !== tab.windowId
  )
    throw new Error('The original browser page changed before input cleanup.');
  const origin = new URL(tab.url).origin;
  await siteAllowlistReady;
  if (
    !isOriginApprovedForBrowserTasks(origin, lease.siteTask) ||
    !(await hasBrowserControlConsent(origin, undefined, undefined, lease.siteTask))
  )
    throw new Error('Browser input cleanup no longer has site and control consent.');
  assertGeneration();
  const current = await getManagedCloudAuthContext(true);
  assertGeneration();
  if (
    !current ||
    !sameManagedCloudOwner(current.owner, lease.authOwner) ||
    isRetiredManagedCloudOwner(current.owner)
  )
    throw new Error('The original account changed during input cleanup.');
}

/**
 * Whether the in-page assistant may work on this tab's page: the site's own approval, or the one
 * approval to work on websites for an ordinary site whose page came from a public address. A page
 * whose address is not known is checked once per origin per session; until then it is not covered.
 */
async function inPageAssistantAllowed(
  tabId: number | undefined,
  pageUrl: string,
): Promise<boolean> {
  await siteAllowlistReady;
  let origin: string;
  try {
    origin = new URL(pageUrl).origin;
  } catch {
    return false;
  }
  if (isOriginApprovedForAutomation(origin, undefined)) return true;
  if (typeof tabId !== 'number' || !isOriginApprovedForBrowserTasks(origin, undefined))
    return false;
  return (await taskSiteAddressOf(tabId, pageUrl)) === 'public';
}

function isAllowlistedSender(
  sender: chrome.runtime.MessageSender,
  messageType: string | undefined,
): boolean {
  if (
    isTrustedExtensionPageSender(
      {
        id: sender.id,
        url: sender.url,
        origin: sender.origin,
        tabUrl: sender.tab?.url,
        hasTab: sender.tab != null,
      },
      chrome.runtime.id,
      chrome.runtime.getURL('/').replace(/\/+$/, ''),
    )
  ) {
    return true;
  }

  if (!sender.tab || !sender.tab.url) return false;

  if (messageType && DISCOVERY_MESSAGE_TYPES.has(messageType)) return true;

  let origin: string;
  try {
    origin = new URL(sender.tab.url).origin;
  } catch {
    return false;
  }
  // The in-page assistant shows wherever the page may be worked on, the one approval to work on
  // websites included; the page's own commands still need the allowlist. The page a run drives also
  // answers for that run (the person's input there, its site tools) under what that run was allowed.
  if (messageType && IN_PAGE_ASSISTANT_MESSAGE_TYPES.has(messageType))
    return isOriginApprovedForBrowserTasks(origin, undefined);
  return isOriginApprovedForAutomation(origin, siteTaskDriving(sender.tab.id));
}

/** The task whose run drives this tab now, if any. */
function siteTaskDriving(tabId: number | undefined): string | undefined {
  return tabId === undefined ? undefined : computerUseRuns.forTab(tabId)?.siteTask;
}

/** What the in-page launcher and panel send: open the side panel or settings, and ask about the page. */
const IN_PAGE_ASSISTANT_MESSAGE_TYPES: ReadonlySet<string> = new Set([
  'IN_PAGE_PROMPT',
  'CANCEL_IN_PAGE_PROMPT',
  'OPEN_SIDE_PANEL',
  'GET_SIDE_PANEL_OPEN',
  'OPEN_EXTENSION_SETTINGS',
]);

function senderTabAllowedToMutate(
  sender: chrome.runtime.MessageSender,
  targetTabId: number | undefined,
): boolean {
  if (typeof targetTabId !== 'number') return true;
  return sender?.tab?.id === targetTabId;
}

function memoryWriteResponse(result: MemoryWriteResult): ExtensionResponse {
  return {
    success: result.status === 'ready',
    status: result.status,
    memory: result.memory,
    error: result.error,
  } as ExtensionResponse;
}

function handleMessage(
  message: unknown,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: ExtensionResponse) => void,
): boolean {
  const msg = message as ExtensionMessage;

  if (!isValidMessage(msg)) {
    const rejectedType = (message as { type?: unknown } | null)?.type;
    logger.warn('Invalid message received', {
      type: typeof rejectedType === 'string' ? rejectedType : typeof message,
      origin: sender.origin,
    });
    sendResponse({ success: false, error: 'Invalid message format' } as ExtensionResponse);
    return false;
  }

  if (
    msg.type === 'OPEN_SIDE_PANEL' &&
    !siteAllowlistLoaded &&
    sender.id === chrome.runtime.id &&
    sender.tab?.id != null
  ) {
    // Chrome allows sidePanel.open only in the synchronous turn of the user's
    // click, and a dormant worker has not read the allowlist yet. Opening the
    // panel reveals nothing about any site, so the open comes first and the
    // allowlist decides the reply.
    openAssistantPanel({ tabId: sender.tab.id, windowId: sender.tab.windowId }).catch((err) => {
      logger.warn('OPEN_SIDE_PANEL synchronous open failed', err);
    });
    void siteAllowlistReady.then(() => {
      sendResponse(
        isAllowlistedSender(sender, msg.type)
          ? ({ success: true } as ExtensionResponse)
          : ({ success: false, error: SITE_NOT_APPROVED_MESSAGE } as ExtensionResponse),
      );
    });
    return true;
  }

  if (!isAllowlistedSender(sender, msg.type)) {
    if (!siteAllowlistLoaded) {
      // This message may be the one that woke a dormant worker, arriving before
      // the cached allowlist read landed. Decide again once it does, rather
      // than rejecting an approved origin on its first page load and making the
      // user reload to get a working extension.
      void siteAllowlistReady.then(() => {
        if (!isAllowlistedSender(sender, msg.type)) {
          logger.warn('Rejected message from non-allowlisted sender', {
            origin: originOfUrl(sender?.tab?.url),
            type: msg.type,
          });
          sendResponse({ success: false, error: SITE_NOT_APPROVED_MESSAGE } as ExtensionResponse);
          return;
        }
        dispatchAuthorizedMessage(msg, sender, sendResponse);
      });
      return true;
    }
    logger.warn('Rejected message from non-allowlisted sender', {
      origin: originOfUrl(sender?.tab?.url),
      type: msg.type,
    });
    sendResponse({
      success: false,
      error: SITE_NOT_APPROVED_MESSAGE,
    } as ExtensionResponse);
    return false;
  }

  return dispatchAuthorizedMessage(msg, sender, sendResponse);
}

/**
 * Every gate past the site allowlist, plus dispatch. Split out so the allowlist
 * decision can be retried asynchronously on a cold worker wake without pushing
 * the rest, notably OPEN_SIDE_PANEL, which must open inside the synchronous
 * turn of the user gesture, behind an await in the common case.
 */
function dispatchAuthorizedMessage(
  msg: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
  sendResponse: (response?: ExtensionResponse) => void,
): boolean {
  // Asked of the policy, not of the listed types: a type with no policy line is extension-page-only.
  if (getMessagePolicy(msg.type).senderClass === 'extension-page-only') {
    if (
      !isTrustedExtensionPageSender(
        {
          id: sender.id,
          url: sender.url,
          origin: sender.origin,
          tabUrl: sender.tab?.url,
          hasTab: sender.tab != null,
        },
        chrome.runtime.id,
        chrome.runtime.getURL('/').replace(/\/+$/, ''),
      )
    ) {
      logger.warn('Rejected extension-page-only message from non-UI sender', {
        origin: originOfUrl(sender?.tab?.url),
        type: msg.type,
      });
      sendResponse({
        success: false,
        error: 'This action requires the extension UI.',
      } as ExtensionResponse);
      return false;
    }
  }

  if (DOM_MUTATION_MESSAGE_TYPES.has(msg.type)) {
    if (!senderTabAllowedToMutate(sender, msg.tabId)) {
      logger.warn('Rejected cross-tab DOM mutation', {
        senderTab: sender?.tab?.id,
        targetTab: msg.tabId,
        type: msg.type,
      });
      sendResponse({
        success: false,
        error: 'Cross-tab DOM mutation is not allowed.',
      } as ExtensionResponse);
      return false;
    }
  }

  if (msg.type === 'OPEN_SIDE_PANEL' && sender.tab?.id != null) {
    openAssistantPanel({ tabId: sender.tab.id, windowId: sender.tab.windowId }).catch((err) => {
      logger.warn('OPEN_SIDE_PANEL synchronous open failed', err);
    });
    sendResponse({ success: true } as ExtensionResponse);
    return false;
  }

  handleMessageAsync(msg, sender)
    .then((response) => {
      sendResponse(response);
    })
    .catch((error) => {
      logger.error('Error handling message', error);
      sendResponse({
        success: false,
        error: error instanceof Error ? error.message : 'Unknown error',
      } as ExtensionResponse);
    });

  return true;
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : 'Unknown error';
}

function isWebTab(tab: chrome.tabs.Tab): boolean {
  return (
    typeof tab.id === 'number' &&
    typeof tab.url === 'string' &&
    (tab.url.startsWith('http://') || tab.url.startsWith('https://'))
  );
}

/**
 * The tab a page tool acts on.
 *
 * A page tool can never act on a chrome-extension: page, and an extension page
 * that sends a message carries its own tab id whether or not it meant to name a
 * target. Taking that id literally pointed every page tool from the options
 * page at the extension itself. An id that is not a web tab is therefore read
 * as "no target given" and the nearest active web tab is used; the origin is
 * re-authorized afterwards either way.
 */
async function resolveBrowserToolTabId(explicitTabId: number | undefined): Promise<number | null> {
  try {
    if (typeof explicitTabId === 'number') {
      const explicitTab = await chrome.tabs.get(explicitTabId).catch(() => undefined);
      if (explicitTab && isWebTab(explicitTab)) return explicitTabId;
    }
    const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (activeTab && isWebTab(activeTab)) return activeTab.id ?? null;
    const activeTabs = await chrome.tabs.query({ active: true });
    return activeTabs.find(isWebTab)?.id ?? null;
  } catch {
    return null;
  }
}

/**
 * The tabs, with `active` marking the one a page tool with no tab named acts
 * on. That is resolveBrowserToolTabId's choice, not simply the focused window's
 * tab, or the desktop would check one tab while the command acted on another.
 */
async function listDesktopBrowserTabs(): Promise<BrowserTabSummary[]> {
  await siteAllowlistReady;
  const [focused] = await chrome.tabs.query({ active: true, currentWindow: true });
  const target = await resolveBrowserToolTabId(undefined);
  const tabs = await chrome.tabs.query({});
  return tabs
    .filter((tab) => isWebTab(tab) && !tab.incognito)
    .sort(
      (a, b) =>
        Number(b.windowId === focused?.windowId) - Number(a.windowId === focused?.windowId) ||
        a.index - b.index,
    )
    .slice(0, MAX_LISTED_BROWSER_TABS)
    .map((tab) =>
      desktopTabSummary(
        { id: tab.id as number, url: tab.url as string, title: tab.title },
        tab.id === target,
        (origin) =>
          isOriginApprovedForAutomation(origin, undefined) && !isExtensionAccountOrigin(origin),
      ),
    );
}

const DESKTOP_POLL_TIMEOUT_MS = BROWSER_COMMAND_POLL_WINDOW_MS + 10_000;
const DESKTOP_POLL_RETRY_BASE_MS = 5_000;
const DESKTOP_POLL_RETRY_MAX_MS = 60_000;
const DESKTOP_POLL_FAILURES_BEFORE_LEAVING = 6;

/**
 * Reads that may name a tab other than the foreground one, as the desktop's
 * tab picker does. They send the page no input, so they hold that tab to its
 * site grant and address instead of the foreground lease. Every command that
 * acts stays on the leased foreground tab.
 */
const PAIRED_NAMED_TAB_READS: ReadonlySet<BrowserCommand> = new Set([
  'browser_read_page',
  'browser_find',
]);

let desktopPollRunning = false;
let activePairedBrowserCommand: {
  controller: AbortController;
  driver: NativeBrowserDriver | null;
} | null = null;

/** Another program can hold the bridge's port. The host passes a ping on, and only Desktop answers it. */
async function isDesktopAnsweringOn(
  connection: NonNullable<NativeRequestOptions['connection']>,
): Promise<boolean> {
  const answer = await sendNativeRequest(
    { type: 'ping' },
    { requireAuthenticatedSession: true, connection },
  ).catch(() => null);
  return answer?.success === true;
}

/**
 * Desktop-issued page work, pulled rather than pushed.
 *
 * The native client only resolves responses to its own requests, so a host that
 * pushed a command would be talking to nobody. The native host belongs to
 * Chrome and outlives a Desktop restart, so a failed poll backs off and asks
 * again. An open port keeps this worker and that host running, so when Desktop
 * stays closed the port is let go and the maintenance alarm waits for it.
 */
async function pollDesktopBrowserCommands(): Promise<void> {
  if (desktopPollRunning) return;
  const port = state.nativePort;
  const sessionSecret = nativeSessionSecret;
  if (!port || !sessionSecret || !state.isNativeConnected) return;
  const connection = { port, sessionSecret };
  const isCurrentConnection = (): boolean =>
    state.nativePort === port && nativeSessionSecret === sessionSecret && state.isNativeConnected;
  const assertConnection = (): void => {
    if (!isCurrentConnection()) throw new Error('The original AGI Desktop connection changed.');
  };
  desktopPollRunning = true;
  let failures = 0;

  try {
    while (isCurrentConnection()) {
      let command: unknown = null;
      try {
        const response = (await sendNativeRequest(
          { type: NATIVE_BROWSER_POLL_MESSAGE, version: BROWSER_COMMAND_PROTOCOL_VERSION },
          { timeoutMs: DESKTOP_POLL_TIMEOUT_MS, requireAuthenticatedSession: true, connection },
        )) as unknown as { success?: boolean; command?: unknown };
        assertConnection();
        if (response?.success !== true) throw new Error('Desktop refused the command poll');
        failures = 0;
        command = response.command ?? null;
      } catch (error) {
        if (!isCurrentConnection()) return;
        if (await releaseRevokedDesktopConnection(port, error)) return;
        failures += 1;
        logger.debug('Desktop browser command poll failed', error);
        if (
          failures >= DESKTOP_POLL_FAILURES_BEFORE_LEAVING &&
          !((await isDesktopBridgeAnswering()) && (await isDesktopAnsweringOn(connection)))
        ) {
          if (!isCurrentConnection()) return;
          leaveNativeConnection(port, error instanceof Error ? error.message : 'Desktop is away');
          setNativeReconnectProgress({
            attempt: NATIVE_RECONNECT_MAX_ATTEMPTS,
            lastAttemptAt: Date.now(),
            answeredAttempts: 0,
          });
          scheduleNativeReconnect('desktop_away');
          return;
        }
        const retryAt =
          Date.now() +
          Math.min(DESKTOP_POLL_RETRY_BASE_MS * 2 ** (failures - 1), DESKTOP_POLL_RETRY_MAX_MS);
        while (isCurrentConnection() && Date.now() < retryAt) await sleep(1_000);
        continue;
      }

      if (!command) continue;

      const paired = {
        controller: new AbortController(),
        driver: null as NativeBrowserDriver | null,
      };
      activePairedBrowserCommand = paired;
      const disconnectPaired = (): void =>
        paired.driver?.cancel('The original AGI Desktop connection disconnected.');
      const commandId =
        command &&
        typeof command === 'object' &&
        typeof (command as { id?: unknown }).id === 'string'
          ? (command as { id: string }).id
          : '';
      let result: Awaited<ReturnType<typeof runDesktopBrowserCommand>>;
      try {
        const assertPairedWork = (): void => {
          assertConnection();
          if (activePairedBrowserCommand !== paired)
            throw new Error('The original paired browser command lease changed.');
          if (computerUseStarts.getPending() || computerUseRuns.size > 0)
            throw new Error(
              'Chrome is already running or starting a browser task. Finish or stop it before paired work.',
            );
        };
        const driver = new NativeBrowserDriver(paired.controller, assertPairedWork);
        paired.driver = driver;
        port.onDisconnect.addListener(disconnectPaired);
        const confirmation = await sendNativeRequest(
          {
            type: NATIVE_BROWSER_COMMAND_WATCH_MESSAGE,
            version: BROWSER_COMMAND_PROTOCOL_VERSION,
            id: commandId,
            wait: false,
          },
          { requireAuthenticatedSession: true, connection, signal: driver.signal },
        );
        if ((confirmation as { state?: unknown }).state !== 'active')
          throw new Error(
            'The paired command is no longer active, or the desktop browser host needs an update.',
          );
        void (async () => {
          while (activePairedBrowserCommand === paired && !driver.signal.aborted) {
            try {
              const status = await sendNativeRequest(
                {
                  type: NATIVE_BROWSER_COMMAND_WATCH_MESSAGE,
                  version: BROWSER_COMMAND_PROTOCOL_VERSION,
                  id: commandId,
                  wait: true,
                },
                {
                  timeoutMs: DESKTOP_POLL_TIMEOUT_MS,
                  requireAuthenticatedSession: true,
                  connection,
                  signal: driver.signal,
                },
              );
              if ((status as { state?: unknown }).state !== 'active') {
                driver.cancel('The desktop requester cancelled or finished this browser command.');
                return;
              }
            } catch (error) {
              if (!driver.signal.aborted) driver.cancel(errorText(error));
              void releaseRevokedDesktopConnection(port, error);
              return;
            }
          }
        })();
        const readsNamedTab =
          isBrowserCommandRequest(command) && PAIRED_NAMED_TAB_READS.has(command.command);
        let namedTab: { tabId: number; url: string } | null = null;
        const assertTabOwnership = async (tabId: number): Promise<void> => {
          if (!namedTab) return driver.assertOwnership(tabId);
          throwIfCdpCancelled(driver.signal);
          assertPairedWork();
          const current = await authorizeBrowserToolTab(tabId, { task: undefined });
          if (tabId !== namedTab.tabId || current.url !== namedTab.url)
            throw new Error('The chosen browser tab changed during paired work.');
          assertPairedWork();
          throwIfCdpCancelled(driver.signal);
        };
        result = await runDesktopBrowserCommand(command, {
          resolveTabId: async (explicitTabId) => {
            if (!readsNamedTab || explicitTabId === undefined)
              return driver.resolveTabId(explicitTabId);
            throwIfCdpCancelled(driver.signal);
            assertPairedWork();
            const tabId = await resolveBrowserToolTabId(explicitTabId);
            if (tabId === explicitTabId)
              namedTab = { tabId, url: (await chrome.tabs.get(tabId)).url ?? '' };
            return tabId;
          },
          listTabs: listDesktopBrowserTabs,
          openTab: (url) => driver.openTab(url),
          tabUrl: async (tabId) => {
            await assertTabOwnership(tabId);
            return (await chrome.tabs.get(tabId)).url ?? '';
          },
          history: (tabId, direction) => driver.history(tabId, direction),
          send: async (tabId, message) => {
            await assertTabOwnership(tabId);
            if (message['type'] === 'START_DOWNLOAD') {
              if (typeof message['url'] !== 'string')
                throw new Error('A download URL is required.');
              const download = await startBrowserToolDownload(
                tabId,
                message['url'],
                message['siteRules'] as WebDomainRules | undefined,
                {
                  signal: driver.signal,
                  assertCurrent: () => assertTabOwnership(tabId),
                  run: { task: undefined },
                },
              );
              await assertTabOwnership(tabId);
              return { success: true, download };
            }
            const response = await awaitCdpOperation(
              handleMessageAsync({ ...message, tabId } as unknown as ExtensionMessage, {
                id: chrome.runtime.id,
                url: chrome.runtime.getURL('side_panel.html'),
                origin: chrome.runtime.getURL('/').replace(/\/+$/, ''),
              }),
              driver.signal,
            );
            await assertTabOwnership(tabId);
            return response as unknown as Record<string, unknown>;
          },
          navigate: (tabId, url) => driver.navigate(tabId, url),
          stop: (tabId) => driver.stop(tabId),
          capture: (tabId) => driver.capture(tabId),
          click: (tabId, selector) => driver.click(tabId, selector),
          type: (tabId, selector, text, clear) => driver.type(tabId, selector, text, clear),
        });
      } catch (error) {
        result = {
          version: BROWSER_COMMAND_PROTOCOL_VERSION,
          id: commandId,
          ok: false,
          error: errorText(error),
        };
      } finally {
        paired.controller.abort(new Error('The paired browser command finished.'));
        port.onDisconnect.removeListener(disconnectPaired);
        try {
          await paired.driver?.dispose();
        } finally {
          if (activePairedBrowserCommand === paired) activePairedBrowserCommand = null;
        }
      }

      try {
        await sendNativeRequest(
          {
            type: NATIVE_BROWSER_RESULT_MESSAGE,
            version: BROWSER_COMMAND_PROTOCOL_VERSION,
            result,
          },
          { requireAuthenticatedSession: true, connection },
        );
      } catch (error) {
        if (await releaseRevokedDesktopConnection(port, error)) return;
        logger.debug('Desktop browser command result was not delivered', error);
      }
    }
  } finally {
    desktopPollRunning = false;
    if (!isCurrentConnection() && state.nativePort && state.isNativeConnected)
      void pollDesktopBrowserCommands();
  }
}

/**
 * Requests from the extension's own pages that only stop something. The per-sender rate limit guards
 * against a page flooding the worker; it must never be the reason a person's Stop does not stop. A
 * web page's messages, stop requests included, stay limited.
 */
const UNLIMITED_STOP_MESSAGE_TYPES: ReadonlySet<string> = new Set([
  'CANCEL_COMPUTER_USE',
  'CANCEL_STREAM',
  'CANCEL_CONTEXT_HANDOFF',
  'REVOKE_SITE_ONCE',
  'STOP_RECORDING',
]);

async function handleMessageAsync(
  message: ExtensionMessage,
  sender: chrome.runtime.MessageSender,
): Promise<ExtensionResponse> {
  logger.debug('Processing message', { type: message.type, sender: originOfUrl(sender.url) });

  const tabId = resolveMessageTargetTabId(
    {
      id: sender.id,
      url: sender.url,
      origin: sender.origin,
      tabId: sender.tab?.id,
      tabUrl: sender.tab?.url,
      hasTab: sender.tab != null,
    },
    message.tabId,
    chrome.runtime.id,
    chrome.runtime.getURL('/').replace(/\/+$/, ''),
  );
  const windowId = sender.tab?.windowId;

  const unlimitedStop =
    UNLIMITED_STOP_MESSAGE_TYPES.has(message.type) &&
    isTrustedExtensionPageSender(
      {
        id: sender.id,
        url: sender.url,
        origin: sender.origin,
        tabUrl: sender.tab?.url,
        hasTab: sender.tab != null,
      },
      chrome.runtime.id,
      chrome.runtime.getURL('/').replace(/\/+$/, ''),
    );
  if (!unlimitedStop && state.rateLimiter.isLimited(tabId || 0, message.type)) {
    return {
      success: false,
      error: 'Rate limit exceeded',
    } as ExtensionResponse;
  }

  switch (message.type) {
    case 'APPLY_EDITABLE_SELECTION':
    case 'UNDO_EDITABLE_SELECTION': {
      const credential = await getExactManagedMutationCredential(message.owner);
      if (!credential) return { success: false, error: 'The selected-text account changed.' };
      return executeEditableTarget(
        { ...message, owner: credential.owner },
        () => !isRetiredManagedCloudOwner(credential.owner),
      );
    }
    case 'FILL_APPLICATION_CONTACT':
    case 'FILL_OBSERVED_FORM': {
      const profile =
        message.type === 'FILL_APPLICATION_CONTACT'
          ? parseContactAutofillProfile(message.profile)
          : null;
      const plan = message.type === 'FILL_OBSERVED_FORM' ? parseFormFillPlan(message.plan) : null;
      const owner = normalizeManagedCloudOwner(message.owner);
      if (
        (message.type === 'FILL_APPLICATION_CONTACT' &&
          message.replaceExisting !== undefined &&
          typeof message.replaceExisting !== 'boolean') ||
        (message.type === 'FILL_OBSERVED_FORM' && !isPageDocumentId(message.documentId)) ||
        (message.type === 'FILL_OBSERVED_FORM' &&
          ((message.confirmedIdentifiers !== undefined &&
            (!Array.isArray(message.confirmedIdentifiers) ||
              message.confirmedIdentifiers.length > 16 ||
              message.confirmedIdentifiers.some(
                (selector) => typeof selector !== 'string' || selector.length > 500,
              ))) ||
            (message.describeOnly !== undefined && typeof message.describeOnly !== 'boolean'))) ||
        (message.documentId !== undefined && !isPageDocumentId(message.documentId)) ||
        (!profile && !plan) ||
        !Number.isSafeInteger(message.tabId) ||
        message.tabId < 0
      )
        return { success: false, error: 'Invalid application autofill request.' };
      const credential = await getManagedCloudAuthContext();
      if (
        !owner ||
        !sameManagedCloudOwner(owner, credential?.owner) ||
        isRetiredManagedCloudOwner(owner)
      )
        return { success: false, error: 'The application autofill account changed.' };
      const target = await authorizeBrowserToolTab(message.tabId, { task: message.taskId });
      if (target.url !== message.pageUrl)
        return { success: false, error: 'The application page changed before autofill.' };
      if (isRetiredManagedCloudOwner(owner))
        return { success: false, error: 'The application autofill account changed.' };
      let document: PageDocumentReference;
      try {
        document = await readPageDocument(target.tabId, target.url, message.documentId);
      } catch {
        return {
          success: false,
          error:
            message.type === 'FILL_OBSERVED_FORM'
              ? 'The form document changed. Read the page again.'
              : 'The application page could not be verified before autofill.',
        };
      }
      if (message.type === 'FILL_OBSERVED_FORM') {
        if (
          typeof message.formSnapshotId !== 'string' ||
          !UUID_PATTERN.test(message.formSnapshotId)
        )
          return { success: false, error: 'The form document changed. Read the page again.' };
        if (isRetiredManagedCloudOwner(owner))
          return { success: false, error: 'The form filling account changed.' };
        const { taskId: _task, ...fill } = message;
        return chrome.tabs.sendMessage(
          target.tabId,
          { ...fill, plan, pageUrl: target.url },
          { documentId: document.documentId },
        );
      }
      if (isRetiredManagedCloudOwner(owner))
        return { success: false, error: 'The application autofill account changed.' };
      return chrome.tabs.sendMessage(
        target.tabId,
        {
          type: 'FILL_APPLICATION_CONTACT',
          tabId: target.tabId,
          pageUrl: target.url,
          profile,
          ...(message.replaceExisting !== undefined
            ? { replaceExisting: message.replaceExisting }
            : {}),
          owner,
        },
        { documentId: document.documentId },
      );
    }
    case 'GET_CLOUD_AUTH_TOKEN': {
      const clerkRead = getFreshClerkAuthContext(message.refresh);
      await reconcileAccountOwnedTools(clerkRead);
      let candidate: Awaited<ReturnType<typeof getManagedCloudAuthContextOrThrow>>;
      try {
        candidate = await getManagedCloudAuthContextOrThrow(message.refresh, clerkRead);
      } catch (error) {
        if (!(error instanceof ManagedCloudAuthUnavailableError)) throw error;
        return { success: false, error: error.message } as ExtensionResponse;
      }
      const context = candidate && !isRetiredManagedCloudOwner(candidate.owner) ? candidate : null;
      cancelComputerUseIfAuthChanged(context?.owner ?? null);
      observeMaintenanceOwner(context?.owner ?? null);
      return {
        success: true,
        ...(context ? { token: context.token, owner: context.owner } : {}),
      } as ExtensionResponse;
    }

    case 'MANAGED_CLOUD_AUTH_CHANGED': {
      const previousOwner = normalizeManagedCloudOwner(
        (message as ManagedCloudAuthChangedMessage).previousOwner,
      );
      if (!previousOwner) {
        return { success: false, error: 'Invalid Managed Cloud owner' } as ExtensionResponse;
      }
      if (sameManagedCloudOwner(maintenanceObservedOwner, previousOwner)) {
        observeMaintenanceOwner(null);
      }
      for (const computerUseLease of computerUseRuns.all())
        if (sameManagedCloudOwner(computerUseLease.authOwner, previousOwner))
          cancelActiveComputerUseRun('account_changed', computerUseLease.runId);
      const failed = await accountBoundary.leave(previousOwner);
      let stopped = true;
      try {
        await invalidateManagedCloudOwner(previousOwner, true);
      } catch (error) {
        logger.warn('Not every reply of the account that left could be stopped', error);
        stopped = false;
      }
      void reconcileAccountOwnedTools(readAccountAfter(previousOwner));
      return {
        success: stopped && failed.length === 0,
        profileCleared: !failed.includes('autofillProfile'),
        ...(stopped && failed.length === 0
          ? {}
          : { error: 'Not everything of the account that left could be ended.' }),
      } as ExtensionResponse;
    }

    case 'GET_CONNECTION_STATUS':
      if (
        !state.isNativeConnected &&
        !_bgCtx.nativeHandshakeInFlight &&
        !_bgCtx.nativeReconnectGaveUp
      ) {
        // Not awaited: asking a port that does not answer takes seconds, and the side panel starts
        // with this answer. CONNECTION_STATUS_CHANGED tells it when the connection is made.
        void resumeDesktopConnection().catch((error: unknown) =>
          logger.warn('AGI Desktop could not be tried again', error),
        );
      }
      if (state.isNativeConnected) {
        const port = state.nativePort;
        const sessionSecret = nativeSessionSecret;
        void sendNativeRequest({ type: 'ping' }).catch((error) => {
          if (state.nativePort !== port || nativeSessionSecret !== sessionSecret) return;
          logger.warn('Native ping failed during status check', error);
          leaveNativeConnection(
            port,
            error instanceof Error ? error.message : 'Native ping failed',
          );
          scheduleNativeReconnect('status_ping_failed');
        });
      }
      return {
        success: true,
        nativeConnected: state.isNativeConnected,
        connectionStatus: state.connectionStatus,
      } as ExtensionResponse;

    case 'RECONNECT_NATIVE':
      return triggerManualReconnect();

    case 'UNPAIR_NATIVE': {
      const outcome = await releaseDesktopPairing('The browser was unpaired from Desktop.', true);
      return (
        outcome.kept
          ? {
              success: false,
              error: 'Desktop has not removed the pairing, so it was kept. Try again.',
            }
          : { success: outcome.acknowledged, revocationOwed: outcome.owed }
      ) as ExtensionResponse;
    }

    case 'TAB_READY': {
      if (sender.tab?.id !== undefined && sender.frameId === 0 && sender.url && sender.documentId) {
        const id = sender.tab.id;
        const session = await readRecordingSession(id);
        if (
          session?.followPages &&
          session.state === 'recording' &&
          !(await recordingRefusal(sender.url))
        ) {
          const origin = new URL(sender.url).origin;
          const resumed = await resumeRecordingOrigin(id, origin);
          if (resumed)
            return {
              success: true,
              ready: true,
              recordingOrigin: origin,
              captureValues: resumed.captureValues === true,
            } as ExtensionResponse;
        }
      }
      return { success: true, ready: true } as ExtensionResponse;
    }

    case 'SYNC_PAGE_CONTEXT': {
      return {
        success: false,
        error: 'Implicit page-context transfer is disabled. Use the explicit context preview.',
      } as ExtensionResponse;
    }

    case 'APPROVE_CONTEXT_HANDOFF': {
      const approval = message as ApproveContextHandoffMessage;
      if (!/^ctx_[A-Za-z0-9_-]{8,80}$/.test(approval.handoffId)) {
        return {
          success: false,
          error: 'Invalid context handoff identifier.',
        } as ExtensionResponse;
      }
      if (pendingContextHandoffApprovals.has(approval.handoffId)) {
        return {
          success: false,
          error: 'This context handoff is already being sent.',
        } as ExtensionResponse;
      }

      const stored = await chrome.storage.session.get(CONTEXT_HANDOFF_STORAGE_KEY);
      const pending = stored[CONTEXT_HANDOFF_STORAGE_KEY];
      if (!isPendingContextHandoff(pending) || pending.id !== approval.handoffId) {
        await chrome.storage.session.remove(CONTEXT_HANDOFF_STORAGE_KEY);
        return {
          success: false,
          error: 'This context preview is invalid or expired. Select the context again.',
          consumed: true,
        } as ExtensionResponse;
      }

      if (
        approval.destination !== undefined &&
        approval.destination !== CONTEXT_HANDOFF_DESTINATION.id
      ) {
        const localDestination =
          approval.destination === CONTEXT_HANDOFF_VSCODE_DESTINATION.id
            ? CONTEXT_HANDOFF_VSCODE_DESTINATION
            : approval.destination === CONTEXT_HANDOFF_CLI_DESTINATION.id
              ? CONTEXT_HANDOFF_CLI_DESTINATION
              : undefined;
        if (localDestination === undefined) {
          return {
            success: false,
            error: 'Unknown context handoff destination.',
          } as ExtensionResponse;
        }
        await chrome.storage.session.remove(CONTEXT_HANDOFF_STORAGE_KEY);
        return {
          success: true,
          consumed: true,
          destination: localDestination.label,
        } as ExtensionResponse;
      }

      if (pendingContextHandoffApprovals.has(pending.id)) {
        return {
          success: false,
          error: 'This context handoff is already being sent.',
        } as ExtensionResponse;
      }
      pendingContextHandoffApprovals.add(pending.id);
      let approvedMessage: ReturnType<typeof toApprovedNativeSelectionMessage>;
      try {
        approvedMessage = toApprovedNativeSelectionMessage(
          pending,
          (await reachDesktopNow()) && nativeSessionSecret !== null,
        );
      } catch (error) {
        pendingContextHandoffApprovals.delete(pending.id);
        return {
          success: false,
          error:
            error instanceof Error
              ? error.message
              : 'A secure AGI Desktop connection is required before sending context.',
          consumed: false,
        } as ExtensionResponse;
      }

      await chrome.storage.session.remove(CONTEXT_HANDOFF_STORAGE_KEY);
      try {
        const nativeResponse = (await sendNativeRequest(
          { ...approvedMessage },
          {
            requireAuthenticatedSession: true,
          },
        )) as unknown as NativeResponseEnvelope;
        if (nativeResponse.success !== true) {
          const retryable = isPendingContextHandoff(pending);
          if (retryable) {
            await chrome.storage.session.set({ [CONTEXT_HANDOFF_STORAGE_KEY]: pending });
          }
          return {
            success: false,
            error: String(nativeResponse.error ?? 'AGI Desktop did not accept the context.'),
            consumed: !retryable,
          } as ExtensionResponse;
        }
        return {
          success: true,
          consumed: true,
          destination: CONTEXT_HANDOFF_DESTINATION.label,
        } as ExtensionResponse;
      } catch (error) {
        return {
          success: false,
          error: `${error instanceof Error ? error.message : 'Native handoff failed.'} The delivery state is unknown; select the context again before retrying.`,
          consumed: true,
        } as ExtensionResponse;
      } finally {
        pendingContextHandoffApprovals.delete(pending.id);
      }
    }

    case 'CANCEL_CONTEXT_HANDOFF': {
      const cancellation = message as CancelContextHandoffMessage;
      if (!/^ctx_[A-Za-z0-9_-]{8,80}$/.test(cancellation.handoffId)) {
        return {
          success: false,
          error: 'Invalid context handoff identifier.',
        } as ExtensionResponse;
      }
      if (pendingContextHandoffApprovals.has(cancellation.handoffId)) {
        return {
          success: false,
          error: 'The context handoff is already being sent and cannot be cancelled.',
        } as ExtensionResponse;
      }
      const stored = await chrome.storage.session.get(CONTEXT_HANDOFF_STORAGE_KEY);
      const pending = stored[CONTEXT_HANDOFF_STORAGE_KEY];
      if (!isPendingContextHandoff(pending) || pending.id !== cancellation.handoffId) {
        await chrome.storage.session.remove(CONTEXT_HANDOFF_STORAGE_KEY);
        return {
          success: false,
          error: 'This context preview is no longer pending.',
        } as ExtensionResponse;
      }
      await chrome.storage.session.remove(CONTEXT_HANDOFF_STORAGE_KEY);
      return { success: true, consumed: true } as ExtensionResponse;
    }

    case 'CHAT_MESSAGE': {
      const chatMsg = message as ChatMessageMessage;
      const owner = normalizeManagedCloudOwner(chatMsg.owner);
      if (!owner) return { success: false, error: 'Invalid Managed Cloud owner' };
      try {
        createChromeManagedStreamKey(chatMsg.clientInstanceId, chatMsg.id);
      } catch {
        return { success: false, error: 'Invalid chat stream identifier' } as ExtensionResponse;
      }
      void handleChatMessage({ ...chatMsg, owner }, sender);
      return { success: true } as ExtensionResponse;
    }

    case 'RESUME_CHAT_RUN': {
      const resumeMsg = message as ResumeChatRunMessage;
      const owner = normalizeManagedCloudOwner(resumeMsg.owner);
      if (!owner) return { success: false, error: 'Invalid Managed Cloud owner' };
      try {
        createChromeManagedStreamKey(resumeMsg.clientInstanceId, resumeMsg.id);
      } catch {
        return { success: false, error: 'Invalid chat stream identifier' } as ExtensionResponse;
      }
      const routing =
        resumeMsg.routing === undefined
          ? undefined
          : normalizeChromeManagedRoutingMetadata(resumeMsg.routing);
      if (resumeMsg.routing !== undefined && !routing) {
        return { success: false, error: 'Invalid Managed Cloud routing metadata' };
      }
      void handleResumeChatRun({ ...resumeMsg, owner, ...(routing ? { routing } : {}) });
      return { success: true } as ExtensionResponse;
    }

    case 'ADOPT_CHAT_TURN': {
      const adoptMsg = message as AdoptChatTurnMessage;
      const owner = normalizeManagedCloudOwner(adoptMsg.owner);
      if (!owner) return { success: false, error: 'Invalid Managed Cloud owner' };
      if (typeof adoptMsg.historyConversationId !== 'string') {
        return { success: false, error: 'Invalid conversation identifier' } as ExtensionResponse;
      }
      for (const [streamKey, active] of activeChatStreams) {
        if (
          !active.panelDetached ||
          !active.streamId ||
          active.historyConversationId !== adoptMsg.historyConversationId ||
          !sameManagedCloudOwner(active.owner, owner)
        )
          continue;
        let adoptedKey: string;
        try {
          adoptedKey = createChromeManagedStreamKey(adoptMsg.clientInstanceId, active.streamId);
        } catch {
          return { success: false, error: 'Invalid chat stream identifier' } as ExtensionResponse;
        }
        if (active.settlement) {
          await active.settlement;
          return { success: true } as ExtensionResponse;
        }
        const toolHandoffs = adoptPendingChatToolHandoffs(
          active,
          active.streamId,
          adoptMsg.clientInstanceId,
        );
        // Steps whose browser task already started are never handed out again: the worker answers
        // them from the task's own outcome (settleLinkedBrowserRun), and the panel only shows them.
        const linked = linkedBrowserRunsFor(active);
        const linkedBrowserRuns = linked.map(([handoffId, pending]) => ({
          handoffId,
          toolCallId: pending.nativeTask!.toolCallId,
          runId: pending.nativeTask!.runId,
          status: pending.nativeTask!.outcome?.status ?? 'running',
          ...(pending.nativeTask!.context ? { browserContext: pending.nativeTask!.context } : {}),
          events: [...pending.nativeTask!.events],
        }));
        active.clientInstanceId = adoptMsg.clientInstanceId;
        active.panelDetached = false;
        active.panelGone = false;
        adoptedChatStreamKeys.set(adoptedKey, streamKey);
        syncDetachedChatHeartbeat();
        syncBrowserStepWaitingBadge();
        for (const [handoffId] of linked) settleLinkedBrowserRun(handoffId);
        return {
          success: true,
          adopted: {
            id: active.streamId,
            text: active.visibleText ?? '',
            ...(active.cloudRun ? { cloudRun: { ...active.cloudRun } } : {}),
            ...(active.assistantMessageId ? { assistantMessageId: active.assistantMessageId } : {}),
            ...(toolHandoffs.length > 0 ? { toolHandoffs } : {}),
            ...(linkedBrowserRuns.length > 0 ? { linkedBrowserRuns } : {}),
          },
        } as ExtensionResponse;
      }
      return { success: true } as ExtensionResponse;
    }

    case 'RESOLVE_CHAT_APPROVAL': {
      const approvalMsg = message as ResolveChatApprovalMessage;
      const owner = normalizeManagedCloudOwner(approvalMsg.owner);
      if (!owner) return { success: false, error: 'Invalid Managed Cloud owner' };
      try {
        createChromeManagedStreamKey(approvalMsg.clientInstanceId, approvalMsg.id);
      } catch {
        return { success: false, error: 'Invalid chat stream identifier' } as ExtensionResponse;
      }
      void handleResolveChatApproval({ ...approvalMsg, owner });
      return { success: true } as ExtensionResponse;
    }

    case 'RESOLVE_CHAT_INPUT': {
      const inputMsg = message as ResolveChatInputMessage;
      const owner = normalizeManagedCloudOwner(inputMsg.owner);
      if (!owner) return { success: false, error: 'Invalid Managed Cloud owner' };
      try {
        createChromeManagedStreamKey(inputMsg.clientInstanceId, inputMsg.id);
      } catch {
        return { success: false, error: 'Invalid chat stream identifier' } as ExtensionResponse;
      }
      void handleResolveChatApproval({ ...inputMsg, owner });
      return { success: true } as ExtensionResponse;
    }

    case 'DETACH_CHAT_TURN': {
      // The panel moved to another conversation but keeps running: this reply goes on without a
      // view. The worker writes its final turn; the panel still runs its browser steps, so there is
      // no notice to open the panel. A step whose browser task has ended is answered from it now.
      const detachMsg = message as DetachChatTurnMessage;
      const owner = normalizeManagedCloudOwner(detachMsg.owner);
      if (!owner) return { success: false, error: 'Invalid Managed Cloud owner' };
      let streamKey: string;
      try {
        streamKey = resolveChatStreamKey(
          createChromeManagedStreamKey(detachMsg.clientInstanceId, detachMsg.id),
        );
      } catch {
        return { success: false, error: 'Invalid chat stream identifier' } as ExtensionResponse;
      }
      const active = activeChatStreams.get(streamKey);
      if (!active || !sameManagedCloudOwner(active.owner, owner) || active.settlement)
        return { success: true, detached: false } as ExtensionResponse;
      active.panelDetached = true;
      syncDetachedChatHeartbeat();
      for (const [handoffId] of linkedBrowserRunsFor(active)) settleLinkedBrowserRun(handoffId);
      return { success: true, detached: true } as ExtensionResponse;
    }

    case 'RESOLVE_CHAT_TOOLS': {
      const resolved = resolveChatToolHandoff(message as ResolveChatToolsMessage);
      return (
        resolved
          ? { success: true }
          : { success: false, error: 'This browser tool request is no longer active.' }
      ) as ExtensionResponse;
    }

    case 'GRANT_SITE_ONCE': {
      const answer = message as GrantSiteOnceMessage;
      const granted = taskSiteGrants.give({
        ...answer,
        task: answer.taskId,
        panelId: answer.clientInstanceId,
      });
      return (
        granted ? { success: true } : { success: false, error: 'Invalid one-time site grant.' }
      ) as ExtensionResponse;
    }

    case 'REVOKE_SITE_ONCE': {
      const ending = message as RevokeSiteOnceMessage;
      if (typeof ending.taskId === 'string') await taskSiteGrants.endTask(ending.taskId);
      else if (typeof ending.clientInstanceId === 'string')
        await taskSiteGrants.endPanel(ending.clientInstanceId);
      else return { success: false, error: 'Invalid one-time site grant.' } as ExtensionResponse;
      return { success: true } as ExtensionResponse;
    }

    case 'CHECK_TASK_SITE_ADDRESS': {
      // The side panel asks before a task: may the one approval to work on websites cover this tab's
      // page, given where it was loaded from? `probe: false` answers from what Chrome reported only.
      const checkMsg = message as CheckTaskSiteAddressMessage;
      if (!Number.isSafeInteger(checkMsg.tabId) || checkMsg.tabId < 0)
        return { success: false, error: 'Invalid tab.' } as ExtensionResponse;
      const checkTab = await chrome.tabs.get(checkMsg.tabId).catch(() => undefined);
      if (!checkTab?.url || siteOfUrl(checkTab.url) === null)
        return { success: false, error: 'The tab has no web page.' } as ExtensionResponse;
      if (checkMsg.probe === false) {
        const seen = await servedAddresses.pageAddress(checkMsg.tabId, checkTab.url);
        return {
          success: true,
          address: seen === 'local' || seen === 'public' ? seen : 'unverifiable',
          url: checkTab.url,
        } as ExtensionResponse;
      }
      return {
        success: true,
        address: await taskSiteAddressOf(checkMsg.tabId, checkTab.url),
        url: checkTab.url,
      } as ExtensionResponse;
    }

    case 'CHECK_SITE_ONCE': {
      await taskSiteGrants.settled();
      return taskSiteGrants.covers(message.taskId, message.origin, message.use)
        ? { success: true }
        : { success: false, error: 'The task site grant is no longer active.' };
    }

    case 'CANCEL_STREAM': {
      const cancelMsg = message as CancelStreamMessage;
      const owner = normalizeManagedCloudOwner(cancelMsg.owner);
      if (!owner) return { success: false, error: 'Invalid Managed Cloud owner' };
      let streamKey: string;
      try {
        streamKey = resolveChatStreamKey(
          createChromeManagedStreamKey(cancelMsg.clientInstanceId, cancelMsg.id),
        );
      } catch {
        return { success: false, error: 'Invalid chat stream identifier' } as ExtensionResponse;
      }
      const active = activeChatStreams.get(streamKey);
      if (active && !sameManagedCloudOwner(active.owner, owner)) {
        return { success: false, error: 'Managed Cloud stream owner changed' };
      }
      // Kept even if the cancellation itself cannot complete: a sign-out that follows still ends
      // the reply, and this is the reason its stored turn gives.
      if (active?.panelDetached && typeof cancelMsg.endingText === 'string') {
        const ending = cancelMsg.endingText.trim().slice(0, MAX_ENDING_TEXT_CHARS);
        if (ending) active.endingText = ending;
      }
      const cloudRun = active?.cloudRun ?? cancelMsg.cloudRun;
      if (!active && !cloudRun) {
        return { success: false, error: 'No active stream for id' } as ExtensionResponse;
      }
      if (active?.cancellation) return active.cancellation;
      if (!cloudRun) {
        return {
          success: false,
          error: 'Cancellation could not be confirmed before the cloud run was saved.',
        };
      }
      const cancellationAttempt = (async (): Promise<ExtensionResponse> => {
        const currentCredential = await getManagedCloudAuthContext().catch(() => null);
        const credential = selectManagedCloudCancellationCredential(
          owner,
          active ? { token: active.token, owner: active.owner } : null,
          currentCredential,
        );
        if (!credential || isRetiredManagedCloudOwner(owner)) {
          return { success: false, error: 'Managed Cloud stream owner changed' };
        }
        const controller = new AbortController();
        try {
          const cancellation = await withTimeout(
            cancelAndConfirmChromeManagedRun(
              cloudRun,
              {
                getAuthToken: async () => credential.token,
              },
              controller.signal,
            ),
            MANAGED_RUN_CANCELLATION_TIMEOUT_MS,
          );
          if (cancellation.status === 'error') {
            return { success: false, error: cancellation.message };
          }
          const current = activeChatStreams.get(streamKey);
          if (isRetiredManagedCloudOwner(owner) || (current !== undefined && current !== active)) {
            return { success: false, error: 'Managed Cloud stream owner changed' };
          }
          if (active) {
            active.cancelRequested = true;
            active.cancelNotified = true;
            active.controller.abort();
            settleStoppedDetachedTurn(active);
          }
          const cancelledRun = {
            ...cloudRun,
            state: cancellation.run.state,
            cancellationRequestedAt: cancellation.run.cancellationRequestedAt,
            lastSequence: Math.max(cloudRun.lastSequence, cancellation.run.lastEventSequence),
          };
          await broadcastManagedChatChunk(owner, cancelMsg.clientInstanceId, cancelMsg.id, {
            text: '',
            done: true,
            ...(cancellation.run.state === 'cancelled'
              ? { error: 'Cancelled.', errorCode: 'cancelled' }
              : {}),
            cloudRun: cancelledRun,
          });
          return {
            success: true,
            cancellationConfirmed: true,
            cloudRun: cancelledRun,
          } as ExtensionResponse;
        } catch {
          return {
            success: false,
            error: 'Cancellation has not been confirmed. The run may still be working.',
          };
        } finally {
          controller.abort();
        }
      })();
      if (active) active.cancellation = cancellationAttempt;
      try {
        return await cancellationAttempt;
      } finally {
        if (active?.cancellation === cancellationAttempt) active.cancellation = undefined;
      }
    }

    case 'OPEN_SIDE_PANEL': {
      let resolvedTabId = tabId;
      if (!resolvedTabId) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        resolvedTabId = activeTab?.id;
      }
      if (resolvedTabId) {
        openAssistantPanel({ tabId: resolvedTabId }).catch(() => {});
      } else {
        logger.warn('OPEN_SIDE_PANEL: no active tab');
      }
      return { success: true } as ExtensionResponse;
    }

    case 'SIDE_PANEL_CLOSED': {
      const windowId = (message as SidePanelClosedMessage).windowId;
      if (!Number.isSafeInteger(windowId)) {
        return {
          success: false,
          error: 'SIDE_PANEL_CLOSED: invalid windowId',
        } as ExtensionResponse;
      }
      if (openSidePanelWindows.has(windowId)) return { success: true } as ExtensionResponse;
      await settleClosedSidePanel(windowId, sender.documentId);
      return { success: true } as ExtensionResponse;
    }

    case 'GET_SIDE_PANEL_OPEN': {
      const windowId = sender.tab?.windowId;
      const panels = await chrome.runtime
        .getContexts({ contextTypes: ['SIDE_PANEL' as chrome.runtime.ContextType] })
        .catch(() => []);
      return {
        success: true,
        open: windowId !== undefined && panels.some((panel) => panel.windowId === windowId),
      } as ExtensionResponse;
    }

    case 'GET_PAGE_ACCESS': {
      const pageUrl = contentScriptPageUrl(sender, chrome.runtime.id);
      if (!pageUrl) return { success: false, error: CONTENT_SENDER_REFUSAL } as ExtensionResponse;
      await siteAllowlistReady;
      // `approved` is the site's own approval, which the page's own features (form fill, page tools)
      // need; the in-page assistant also shows under the one approval to work on websites.
      // A site allowed for one task counts here only for the run that drives this tab, whose site
      // tools ask; it never shows the assistant.
      const approved = isOriginApprovedForAutomation(
        new URL(pageUrl).origin,
        siteTaskDriving(sender.tab?.id),
      );
      const assistant = await inPageAssistantAllowed(sender.tab?.id, pageUrl);
      const preference = assistant
        ? await chrome.storage.local.get(IN_PAGE_PANEL_ENABLED_STORAGE_KEY)
        : {};
      return {
        success: true,
        approved,
        inPagePanel: assistant && preference[IN_PAGE_PANEL_ENABLED_STORAGE_KEY] !== false,
      } as ExtensionResponse;
    }

    case 'GET_AUTOFILL_PROFILE': {
      const pageUrl = contentScriptPageUrl(sender, chrome.runtime.id);
      if (!pageUrl) return { success: false, error: CONTENT_SENDER_REFUSAL } as ExtensionResponse;
      if (!isOriginApprovedForAutomation(new URL(pageUrl).origin, undefined))
        return { success: false, error: AUTOFILL_NOT_APPROVED_ERROR } as ExtensionResponse;
      if (!isJobApplicationHostUrl(pageUrl))
        return { success: false, error: AUTOFILL_UNSUPPORTED_PAGE_ERROR } as ExtensionResponse;
      try {
        return {
          success: true,
          profile: await loadAutofillProfile({ throwOnError: true }),
        } as ExtensionResponse;
      } catch (error) {
        logger.warn('Autofill profile could not be read', error);
        return { success: false, error: AUTOFILL_PROFILE_UNREADABLE_ERROR } as ExtensionResponse;
      }
    }

    case 'AUTHORIZE_SITE_TOOL_DESTINATION': {
      const pageUrl = contentScriptPageUrl(sender, chrome.runtime.id);
      const destination = (message as { url?: unknown }).url;
      const senderTabId = sender.tab?.id;
      if (!pageUrl || typeof senderTabId !== 'number' || typeof destination !== 'string')
        return { success: false, error: CONTENT_SENDER_REFUSAL } as ExtensionResponse;
      try {
        const run = { task: siteTaskDriving(senderTabId) };
        await authorizeBrowserToolTab(senderTabId, run);
        await authorizeBrowserToolUrl(destination, run);
        return { success: true } as ExtensionResponse;
      } catch (error) {
        return { success: false, error: errorText(error) } as ExtensionResponse;
      }
    }

    case 'CAPTURE_SCREENSHOT': {
      const requestedTab =
        sender.tab ?? (tabId ? await chrome.tabs.get(tabId).catch(() => undefined) : undefined);
      if (tabId && !requestedTab) {
        return {
          success: false,
          error: 'The tab to capture is no longer open.',
        } as ExtensionResponse;
      }
      const targetWindowId = requestedTab?.windowId ?? windowId;
      const visibleTabIn = async (): Promise<chrome.tabs.Tab | undefined> =>
        (
          await chrome.tabs.query(
            targetWindowId !== undefined
              ? { active: true, windowId: targetWindowId }
              : { active: true, currentWindow: true },
          )
        )[0];

      const visibleTab = await visibleTabIn();
      if (visibleTab?.id === undefined) {
        return {
          success: false,
          error: 'No active tab/window for screenshot',
        } as ExtensionResponse;
      }
      if (requestedTab && requestedTab.id !== visibleTab.id) {
        return {
          success: false,
          error: 'The tab is not the one showing in its window, so it cannot be captured.',
        } as ExtensionResponse;
      }

      // Pixels of a page are a read of it: the same refusals and the same agreement as its text,
      // decided here, where the capture is made, whoever asked (the panel, the in-page panel).
      let authorizedUrl: string;
      try {
        authorizedUrl = (await authorizeBrowserReadTab(visibleTab.id)).url;
        // A frame on a blocked site inside this allowed page is part of the picture. Every frame the
        // browser has in the tab is asked where it is now (a redirected frame, one a script navigated
        // and one in a shadow root included), not read from the page's own markup. A tab that shows
        // Chrome's own error page has no frames to ask and is captured as it is.
        const live = await everyFrameAddress(visibleTab.id);
        if (await blockedFrameAmong(live.addresses))
          return { success: false, error: BLOCKED_FRAME_MESSAGE } as ExtensionResponse;
        if (!live.complete && (await anySiteBlocked()))
          return { success: false, error: FRAMES_UNCHECKED_MESSAGE } as ExtensionResponse;
      } catch (error) {
        return { success: false, error: errorText(error) } as ExtensionResponse;
      }
      try {
        const screenshotMsg = message as ExtensionMessage & {
          format?: 'png' | 'jpeg';
          quality?: number;
        };
        const format = screenshotMsg.format ?? 'png';
        const options: { format: 'png' | 'jpeg'; quality?: number } = {
          format,
          ...(format === 'jpeg' ? { quality: screenshotMsg.quality ?? 90 } : {}),
        };
        const canvas = await chrome.tabs.captureVisibleTab(visibleTab.windowId, options);
        const after = await visibleTabIn();
        // A page that was left for another address while the frame was taken is not handed back.
        if (after?.id !== visibleTab.id || after.url !== authorizedUrl) {
          return {
            success: false,
            error: 'The tab changed while the screenshot was taken. Try again.',
          } as ExtensionResponse;
        }

        return {
          success: true,
          data: canvas,
          tabId: visibleTab.id,
          timestamp: Date.now(),
        } as ExtensionResponse;
      } catch (error) {
        const reason = error instanceof Error ? error.message : 'Screenshot failed';
        return {
          success: false,
          error: /(?:<all_urls>|activeTab).*permission/i.test(reason)
            ? t('spScreenshotTabAccessRequired')
            : reason,
        } as ExtensionResponse;
      }
    }

    case 'GET_ACCESSIBILITY_TREE': {
      let resolvedTabId = tabId;
      if (!resolvedTabId) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        resolvedTabId = activeTab?.id;
      }
      if (!resolvedTabId) {
        return { success: false, error: 'No tab ID for accessibility tree' } as ExtensionResponse;
      }
      return handleGetAccessibilityTree(resolvedTabId);
    }

    case 'START_RECORDING':
    case 'STOP_RECORDING':
    case 'GET_RECORDED_ACTIONS':
    case 'SET_RECORDING_VALUE_CAPTURE': {
      let resolvedTabId = tabId;
      if (!resolvedTabId) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        resolvedTabId = activeTab?.id;
      }
      if (!resolvedTabId) {
        return { success: false, error: 'No tab ID' } as ExtensionResponse;
      }
      return handleRecordingMessage(resolvedTabId, message);
    }

    case 'RECORDING_ACTION': {
      if (tabId === undefined || sender.tab?.id !== tabId)
        return { success: false, error: 'Only the recorded page reports its steps.' };
      const refusal = await recordingRefusal(sender.url);
      if (refusal) {
        await endRecordingSession(tabId, 'stopped');
        return { success: false, error: refusal };
      }
      const recording = await appendRecordedAction(
        tabId,
        sender.url,
        (message as RecordingActionMessage).action,
        (message as RecordingActionMessage).targetDescription,
      );
      return { success: true, recording } as ExtensionResponse;
    }

    case 'FIND_ELEMENTS':
    case 'FILL_FIELDS': {
      let resolvedTabId = tabId;
      if (!resolvedTabId) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        resolvedTabId = activeTab?.id;
      }
      if (!resolvedTabId) {
        return { success: false, error: 'No tab ID' } as ExtensionResponse;
      }
      return forwardToContentScript(resolvedTabId, message);
    }

    case 'WEBMCP_DISCOVER_TOOLS': {
      const discoveryRequest = message as WebMCPDiscoverToolsMessage;
      const pageGeneration = discoveryRequest.pageGeneration;
      if (
        pageGeneration !== undefined &&
        (typeof pageGeneration !== 'number' ||
          !Number.isSafeInteger(pageGeneration) ||
          pageGeneration < 0)
      ) {
        return { success: false, error: 'Invalid WebMCP page generation' };
      }
      let resolvedTabId = tabId;
      if (!resolvedTabId) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        resolvedTabId = activeTab?.id;
      }
      if (!resolvedTabId) {
        return { success: false, error: 'No tab ID' } as ExtensionResponse;
      }
      const navigationGeneration = watchWebMCPNavigation(resolvedTabId);
      const targetBefore = await chrome.tabs.get(resolvedTabId);
      const targetUrl = targetBefore.url;
      const response = await forwardToContentScript(resolvedTabId, message);
      const targetAfter = await chrome.tabs.get(resolvedTabId);
      if (
        navigationGeneration !== currentWebMCPNavigationGeneration(resolvedTabId) ||
        typeof targetUrl !== 'string' ||
        targetAfter.url !== targetUrl
      ) {
        return { success: false, error: 'WebMCP page changed during discovery' };
      }
      const discovery = response as unknown as {
        success?: boolean;
        supported?: boolean;
        tools?: unknown;
        url?: unknown;
        error?: string;
      };
      if (discovery.success !== true) return response;
      const normalized = normalizeWebMCPToolsUpdate(discovery.tools, discovery.url, targetUrl);
      if (!normalized) {
        return { success: false, error: 'Invalid WebMCP discovery response' };
      }
      webmcpToolsByTab.set(resolvedTabId, {
        ...normalized,
        timestamp: Date.now(),
        navigationGeneration,
      });
      return {
        success: true,
        supported: discovery.supported === true,
        tabId: resolvedTabId,
        ...(pageGeneration === undefined ? {} : { pageGeneration }),
        ...normalized,
      } as ExtensionResponse;
    }

    case 'WEBMCP_CALL_TOOL': {
      let resolvedTabId = tabId;
      if (!resolvedTabId) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        resolvedTabId = activeTab?.id;
      }
      if (!resolvedTabId) {
        return { success: false, error: 'No tab ID' } as ExtensionResponse;
      }
      return forwardToContentScript(resolvedTabId, message);
    }

    case 'WEBMCP_TOOLS_CHANGED': {
      const toolsMsg = message as WebMCPToolsChangedMessage;
      const toolsTabId = sender?.tab?.id;
      if (typeof toolsTabId !== 'number') {
        return { success: false, error: 'WebMCP discovery requires a sender tab' };
      }
      const senderTabUrl = sender.tab?.url;
      const navigationGeneration = currentWebMCPNavigationGeneration(toolsTabId);
      const currentTab = await chrome.tabs.get(toolsTabId);
      if (
        typeof senderTabUrl !== 'string' ||
        currentTab.url !== senderTabUrl ||
        navigationGeneration !== currentWebMCPNavigationGeneration(toolsTabId)
      ) {
        return { success: false, error: 'Stale WebMCP sender document' };
      }
      const normalized = normalizeWebMCPToolsUpdate(toolsMsg.tools, toolsMsg.url, senderTabUrl);
      if (!normalized) {
        return { success: false, error: 'Invalid WebMCP tool metadata' };
      }
      if (!publishNormalizedWebMCPToolsUpdate(toolsTabId, normalized, navigationGeneration)) {
        return { success: false, error: 'WebMCP page changed during publication' };
      }
      return { success: true } as ExtensionResponse;
    }

    case 'GET_TAB_GROUP_STATE': {
      let resolvedTabId = tabId;
      if (!resolvedTabId) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        resolvedTabId = activeTab?.id;
      }
      if (!resolvedTabId) {
        return { success: false, error: 'No active tab' } as ExtensionResponse;
      }
      const activeTab = await chrome.tabs.get(resolvedTabId);
      if (typeof activeTab.groupId !== 'number' || activeTab.groupId < 0) {
        return { success: true, grouped: false } as ExtensionResponse;
      }
      if (!chrome.tabGroups) {
        return { success: false, error: 'Tab groups are not available' } as ExtensionResponse;
      }
      const activeGroup = await chrome.tabGroups.get(activeTab.groupId);
      return {
        success: true,
        grouped: activeGroup.title === TAB_GROUP_NAME,
      } as ExtensionResponse;
    }

    case 'ADD_TAB_TO_GROUP': {
      let resolvedTabId = tabId;
      if (!resolvedTabId) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        resolvedTabId = activeTab?.id;
      }
      if (!resolvedTabId) {
        return { success: false, error: 'No active tab' } as ExtensionResponse;
      }
      const grouped = await ensureTabGroup(resolvedTabId);
      return grouped
        ? ({ success: true, grouped: true } as ExtensionResponse)
        : ({
            success: false,
            grouped: false,
            error: t('spTabGroupUpdateFailed'),
          } as ExtensionResponse);
    }

    case 'REMOVE_TAB_FROM_GROUP': {
      let resolvedTabId = tabId;
      if (!resolvedTabId) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        resolvedTabId = activeTab?.id;
      }
      if (!resolvedTabId) {
        return { success: false, error: 'No active tab' } as ExtensionResponse;
      }
      try {
        await chrome.tabs.ungroup(resolvedTabId);
      } catch {
        // Tab may not be in a group
      }
      return { success: true, grouped: false } as ExtensionResponse;
    }

    case 'SAVE_SHORTCUT':
      return handleSaveShortcut(message as SaveShortcutMessage, await shortcutAccount());

    case 'LIST_SHORTCUTS': {
      const accountId = await shortcutAccount();
      if (accountId) await claimUnownedRecordings(accountId);
      const result = await handleListShortcuts(accountId);
      return accountId !== undefined && (await shortcutAccount()) !== accountId
        ? handleListShortcuts()
        : result;
    }

    case 'DELETE_SHORTCUT':
      return handleDeleteShortcut(message as DeleteShortcutMessage, await shortcutAccount());

    case 'UPDATE_SHORTCUT':
      return handleUpdateShortcut(message as UpdateShortcutMessage, await shortcutAccount());

    case 'REPLAY_SHORTCUT':
      return handleReplayShortcut(message as ReplayShortcutMessage);

    case 'CREATE_SCHEDULED_TASK': {
      const createMessage = message as CreateScheduledTaskMessage;
      const requiresManagedCloud = await scheduledTaskUsesManagedCloud(createMessage.task);
      const requestedOwner = requiresManagedCloud
        ? normalizeManagedCloudOwner(createMessage.owner)
        : null;
      const credential = requiresManagedCloud
        ? await getExactManagedMutationCredential(requestedOwner)
        : null;
      if (requiresManagedCloud && (!requestedOwner || !credential)) {
        return {
          success: false,
          error: 'The Managed Cloud account changed before this schedule could be authorized.',
        } as ExtensionResponse;
      }
      return withoutHiddenSchedules(
        await handleCreateScheduledTask(
          createMessage,
          requestedOwner?.accountId,
          requiresManagedCloud,
          requestedOwner ? () => !isRetiredManagedCloudOwner(requestedOwner) : undefined,
        ),
      );
    }

    case 'LIST_SCHEDULED_TASKS': {
      const listMessage = message as ListScheduledTasksMessage;
      const requestedOwner = normalizeManagedCloudOwner(listMessage.owner);
      const credential = requestedOwner
        ? await getExactManagedMutationCredential(requestedOwner)
        : null;
      return withoutHiddenSchedules(
        await handleListScheduledTasks(
          credential && requestedOwner ? requestedOwner.accountId : undefined,
        ),
      );
    }

    case 'UPDATE_SCHEDULED_TASK': {
      const updateMessage = message as UpdateScheduledTaskMessage;
      const changesExecution =
        Object.prototype.hasOwnProperty.call(updateMessage.updates, 'prompt') ||
        Object.prototype.hasOwnProperty.call(updateMessage.updates, 'shortcutId');
      const invalidatesExecution =
        changesExecution || Object.prototype.hasOwnProperty.call(updateMessage.updates, 'enabled');
      let mutationGeneration: number | undefined;
      let committedTaskEnabled = false;
      const existing = (await loadScheduledTasks()).find(
        (task) => task.id === updateMessage.taskId,
      );
      if (await isHiddenSchedule(existing))
        return { success: false, error: 'Task not found for this account' } as ExtensionResponse;
      const requiresManagedCloud =
        changesExecution && existing
          ? await scheduledTaskUsesManagedCloud({ ...existing, ...updateMessage.updates })
          : undefined;
      const touchesManagedCloud =
        existing?.managedCloudAccountId !== undefined || requiresManagedCloud === true;
      const requestedOwner = touchesManagedCloud
        ? normalizeManagedCloudOwner(updateMessage.owner)
        : null;
      const credential = touchesManagedCloud
        ? await getExactManagedMutationCredential(requestedOwner)
        : null;
      if (touchesManagedCloud && (!requestedOwner || !credential)) {
        return {
          success: false,
          error: 'Task not found for the current Managed Cloud account.',
        } as ExtensionResponse;
      }
      let response: ExtensionResponse;
      try {
        response = await handleUpdateScheduledTask(
          updateMessage,
          requestedOwner?.accountId,
          requiresManagedCloud,
          invalidatesExecution
            ? () => {
                mutationGeneration = scheduledTaskExecutions.invalidate(updateMessage.taskId);
              }
            : undefined,
          invalidatesExecution
            ? (updatedTask) => {
                committedTaskEnabled = updatedTask.enabled;
              }
            : undefined,
          requestedOwner ? () => !isRetiredManagedCloudOwner(requestedOwner) : undefined,
        );
      } catch (error) {
        if (mutationGeneration !== undefined) {
          scheduledTaskExecutions.activate(updateMessage.taskId, mutationGeneration);
        }
        throw error;
      }
      if (!response.success && mutationGeneration !== undefined) {
        scheduledTaskExecutions.activate(updateMessage.taskId, mutationGeneration);
      }
      if (response.success && invalidatesExecution) {
        const journal = (await loadScheduledTaskRunJournals()).find(
          (candidate) => candidate.taskId === updateMessage.taskId,
        );
        if (journal) await abandonScheduledTaskRun(journal, credential);
        if (committedTaskEnabled && mutationGeneration !== undefined) {
          scheduledTaskExecutions.activate(updateMessage.taskId, mutationGeneration);
        }
      }
      return withoutHiddenSchedules(response);
    }

    case 'DELETE_SCHEDULED_TASK': {
      const deleteMessage = message as DeleteScheduledTaskMessage;
      const existing = (await loadScheduledTasks()).find(
        (task) => task.id === deleteMessage.taskId,
      );
      if (await isHiddenSchedule(existing))
        return { success: false, error: 'Task not found for this account' } as ExtensionResponse;
      const touchesManagedCloud = existing?.managedCloudAccountId !== undefined;
      const requestedOwner = touchesManagedCloud
        ? normalizeManagedCloudOwner(deleteMessage.owner)
        : null;
      const credential = touchesManagedCloud
        ? await getExactManagedMutationCredential(requestedOwner)
        : null;
      if (touchesManagedCloud && (!requestedOwner || !credential)) {
        return {
          success: false,
          error: 'Task not found for the current Managed Cloud account.',
        } as ExtensionResponse;
      }
      let mutationGeneration: number | undefined;
      let response: ExtensionResponse;
      try {
        response = await handleDeleteScheduledTask(
          deleteMessage,
          requestedOwner?.accountId,
          () => {
            mutationGeneration = scheduledTaskExecutions.invalidate(deleteMessage.taskId);
          },
          requestedOwner ? () => !isRetiredManagedCloudOwner(requestedOwner) : undefined,
        );
      } catch (error) {
        if (mutationGeneration !== undefined) {
          scheduledTaskExecutions.activate(deleteMessage.taskId, mutationGeneration);
        }
        throw error;
      }
      if (!response.success && mutationGeneration !== undefined) {
        scheduledTaskExecutions.activate(deleteMessage.taskId, mutationGeneration);
      }
      const journal = response.success
        ? (await loadScheduledTaskRunJournals()).find(
            (candidate) => candidate.taskId === deleteMessage.taskId,
          )
        : undefined;
      if (response.success && journal) await abandonScheduledTaskRun(journal, credential);
      return withoutHiddenSchedules(response);
    }

    case 'IN_PAGE_PROMPT': {
      const { prompt, pageContext } = message as InPagePromptMessage;
      // The content script may be compromised and need not have asked GET_PAGE_ACCESS first, so the
      // page's text goes to AGI only from a page the assistant may work on, its address included.
      if (sender.tab) {
        const pageUrl = contentScriptPageUrl(sender, chrome.runtime.id);
        const isAllowed = async (): Promise<boolean> =>
          pageUrl !== null && (await inPageAssistantAllowed(sender.tab?.id, pageUrl));
        let allowed = await isAllowed();
        if (allowed) {
          // Reading the account ends the approval of one that has left, so it is asked once more.
          await shortcutAccount();
          allowed = await isAllowed();
        }
        if (!allowed) return inPagePromptFailure('request_rejected', SITE_NOT_APPROVED_MESSAGE);
      }
      return handleInPagePrompt(
        typeof prompt === 'string' ? prompt : '',
        typeof pageContext === 'string' ? pageContext : undefined,
        sender.tab?.url ?? sender.url,
        sender.tab?.id,
        typeof (message as InPagePromptMessage).requestId === 'string'
          ? (message as InPagePromptMessage).requestId
          : undefined,
      );
    }

    case 'CANCEL_IN_PAGE_PROMPT': {
      if (typeof sender.tab?.id === 'number') cancelInPagePrompts(sender.tab.id);
      return { success: true } as ExtensionResponse;
    }

    case 'LIST_MEMORIES': {
      const owner = normalizeManagedCloudOwner(message.owner);
      if (!owner || isRetiredManagedCloudOwner(owner))
        return { success: false, status: 'signed-out' } as ExtensionResponse;
      const listOffset = message.offset;
      const listed = await memoryList(
        owner,
        typeof listOffset === 'number' && Number.isInteger(listOffset) && listOffset > 0
          ? listOffset
          : 0,
      );
      if (isRetiredManagedCloudOwner(owner))
        return { success: false, status: 'signed-out' } as ExtensionResponse;
      return {
        success: listed.status === 'ready',
        status: listed.status,
        memories: listed.memories,
        fromCache: listed.fromCache,
        hasMore: listed.hasMore === true,
        memoryEnabled: listed.memoryEnabled,
        error: listed.error,
      } as ExtensionResponse;
    }

    case 'ADD_MEMORY': {
      const owner = normalizeManagedCloudOwner(message.owner);
      if (!owner || isRetiredManagedCloudOwner(owner))
        return { success: false, status: 'signed-out' } as ExtensionResponse;
      const addContent = typeof message.content === 'string' ? message.content : '';
      if (!addContent.trim()) {
        return { success: false, error: 'Memory content is required' } as ExtensionResponse;
      }
      const result = await memoryAdd(owner, addContent);
      return memoryWriteResponse(
        isRetiredManagedCloudOwner(owner) ? { status: 'signed-out' } : result,
      );
    }

    case 'UPDATE_MEMORY': {
      const owner = normalizeManagedCloudOwner(message.owner);
      if (!owner || isRetiredManagedCloudOwner(owner))
        return { success: false, status: 'signed-out' } as ExtensionResponse;
      const upId = typeof message.id === 'string' ? message.id : '';
      const upContent = typeof message.content === 'string' ? message.content : '';
      if (!upId || !upContent.trim()) {
        return {
          success: false,
          error: 'Memory id and content are required',
        } as ExtensionResponse;
      }
      const result = await memoryUpdate(owner, upId, upContent);
      return memoryWriteResponse(
        isRetiredManagedCloudOwner(owner) ? { status: 'signed-out' } : result,
      );
    }

    case 'DELETE_MEMORY': {
      const owner = normalizeManagedCloudOwner(message.owner);
      if (!owner || isRetiredManagedCloudOwner(owner))
        return { success: false, status: 'signed-out' } as ExtensionResponse;
      const delId = typeof message.id === 'string' ? message.id : '';
      if (!delId) {
        return { success: false, error: 'Memory id is required' } as ExtensionResponse;
      }
      const result = await memoryDelete(owner, delId);
      return memoryWriteResponse(
        isRetiredManagedCloudOwner(owner) ? { status: 'signed-out' } : result,
      );
    }

    case 'GET_QUICK_MODE': {
      return { success: true, enabled: quickModeCache } as ExtensionResponse;
    }

    case 'SET_QUICK_MODE': {
      const qmMsg = message as SetQuickModeMessage;
      quickModeCache = qmMsg.enabled === true;
      await chrome.storage.local.set({ agi_quick_mode: quickModeCache });
      return { success: true, enabled: quickModeCache } as ExtensionResponse;
    }

    case 'SYNC_CONVERSATION': {
      const syncMsg = message as SyncConversationMessage;
      const syncOwner = normalizeManagedCloudOwner(syncMsg.owner);
      if (!syncOwner || isRetiredManagedCloudOwner(syncOwner)) {
        return { success: false, error: 'Invalid Managed Cloud owner' } as ExtensionResponse;
      }
      if (typeof syncMsg.conversationId !== 'string' || syncMsg.conversationId.length === 0) {
        return { success: false, error: 'conversationId is required' } as ExtensionResponse;
      }
      scheduleConversationSync(syncOwner, syncMsg.conversationId, syncMsg.streaming === true);
      // The debounced flush lives in this worker. If it is evicted first, the
      // alarm is what brings the mirror back around.
      armMaintenanceAlarm();
      return { success: true } as ExtensionResponse;
    }

    case 'SAVE_CONVERSATION_NOW': {
      const saveMsg = message as SaveConversationNowMessage;
      const saveOwner = normalizeManagedCloudOwner(saveMsg.owner);
      if (!saveOwner || isRetiredManagedCloudOwner(saveOwner)) {
        return { success: false, error: 'Invalid Managed Cloud owner' } as ExtensionResponse;
      }
      if (typeof saveMsg.conversationId !== 'string' || saveMsg.conversationId.length === 0) {
        return { success: false, error: 'conversationId is required' } as ExtensionResponse;
      }
      const answering = [...activeChatStreams.values()].some(
        (active) =>
          active.historyConversationId === saveMsg.conversationId &&
          sameManagedCloudOwner(active.owner, saveOwner),
      );
      const saved: SaveConversationNowResponse = answering
        ? { success: true, status: 'streaming' }
        : { success: true, ...(await saveConversationNow(saveOwner, saveMsg.conversationId)) };
      return saved as ExtensionResponse;
    }

    case 'ENSURE_CLOUD_CONVERSATION': {
      const ensureMsg = message as EnsureCloudConversationMessage;
      const ensureOwner = normalizeManagedCloudOwner(ensureMsg.owner);
      if (!ensureOwner || isRetiredManagedCloudOwner(ensureOwner)) {
        return { success: false, error: 'Invalid Managed Cloud owner' } as ExtensionResponse;
      }
      if (typeof ensureMsg.conversationId !== 'string' || ensureMsg.conversationId.length === 0) {
        return { success: false, error: 'conversationId is required' } as ExtensionResponse;
      }
      const cloudConversationId = await ensureCloudConversation(
        ensureOwner,
        ensureMsg.conversationId,
      );
      return cloudConversationId
        ? ({ success: true, cloudConversationId } as ExtensionResponse)
        : ({
            success: false,
            error: 'This chat is not saved to your account yet.',
          } as ExtensionResponse);
    }

    case 'DELETE_CLOUD_CONVERSATION': {
      const delCloudMsg = message as DeleteCloudConversationMessage;
      const delOwner = normalizeManagedCloudOwner(delCloudMsg.owner);
      if (!delOwner || isRetiredManagedCloudOwner(delOwner)) {
        return { success: false, error: 'Invalid Managed Cloud owner' } as ExtensionResponse;
      }
      const queued = await queueCloudConversationDeletion(
        delOwner,
        delCloudMsg.cloudConversationId,
        delCloudMsg.organizationId,
      );
      if (queued) armMaintenanceAlarm();
      return queued
        ? ({ success: true } as ExtensionResponse)
        : ({ success: false, error: 'Could not queue account chat deletion' } as ExtensionResponse);
    }

    case 'AGI_START_COMPUTER_USE': {
      const cuMsg = message as StartComputerUseMessage;
      const startedByModel = cuMsg.startedByModel === true || cuMsg.callerHandoff !== undefined;
      const cuTabId = cuMsg.tabId;
      const cuGoal = typeof cuMsg.goal === 'string' ? cuMsg.goal.trim() : '';
      const cuRunId =
        typeof cuMsg.runId === 'string' && COMPUTER_USE_RUN_ID_PATTERN.test(cuMsg.runId)
          ? cuMsg.runId
          : null;

      if (!cuGoal) {
        return {
          success: false,
          error: 'Say what the task should do.',
        } as ExtensionResponse;
      }
      if (cuGoal.length > 4096) {
        return {
          success: false,
          error: 'This task is too long. Keep it to 4096 characters or fewer.',
        } as ExtensionResponse;
      }
      if (
        cuMsg.pageContext !== undefined &&
        (typeof cuMsg.pageContext !== 'string' ||
          cuMsg.pageContext.length > MANAGED_CHAT_MAX_INPUT_CHARS)
      )
        return {
          success: false,
          error: 'Selected page context is invalid or exceeds its message budget.',
        } as ExtensionResponse;
      if (typeof cuTabId !== 'number') {
        return {
          success: false,
          error: 'The browser task could not start. Please try again.',
        } as ExtensionResponse;
      }
      if (!cuRunId) {
        return {
          success: false,
          error: 'The browser task could not start. Please try again.',
        } as ExtensionResponse;
      }

      if (activePairedBrowserCommand !== null)
        return {
          success: false,
          error:
            'A paired desktop browser action is still running. Wait for it to finish before starting a Chrome task.',
        } as ExtensionResponse;

      const startGeneration = ++computerUseStartGeneration;
      const siteTask = siteTaskOf(cuMsg);
      // One task per tab: a start on a tab that a task or another start already holds is refused; it
      // never stops the task that is there. Tasks on other tabs run alongside.
      const busyTab = computerUseRuns.forTab(cuTabId);
      if (busyTab && busyTab.runId !== cuRunId)
        return {
          success: false,
          tabBusy: true,
          error: new ComputerUseTabBusyError(cuTabId).message,
        } as ExtensionResponse;
      try {
        computerUseStarts.begin(cuRunId, startGeneration, cuTabId, siteTask);
      } catch (error) {
        return {
          success: false,
          tabBusy: error instanceof ComputerUseTabBusyError,
          error: error instanceof Error ? error.message : 'The browser task could not start.',
        } as ExtensionResponse;
      }

      let callerTask: ReturnType<typeof bindCallerBrowserTask>;
      const failStart = (error: string): ExtensionResponse => {
        callerTask?.fail();
        if (isCurrentComputerUseStart(cuRunId, startGeneration)) {
          clearPendingComputerUseStart(cuRunId);
        }
        if (!computerUseRuns.get(cuRunId)) releaseComputerUseSlot(cuRunId);
        return { success: false, error } as ExtensionResponse;
      };

      const startWasCancelled = (): boolean =>
        !isCurrentComputerUseStart(cuRunId, startGeneration) ||
        (callerTask !== undefined && !callerTask.isCurrent());

      let cuTab: chrome.tabs.Tab | undefined;
      try {
        cuTab = await chrome.tabs.get(cuTabId);
      } catch {
        return failStart(
          'The tab for this task was closed. Open the page and start the task again.',
        );
      }
      if (startWasCancelled()) {
        return failStart('This task was stopped or replaced before it started.');
      }
      if (!cuTab?.url) {
        return failStart('This page has no address AGI can work on. Open an ordinary website.');
      }
      let cuOrigin: string;
      try {
        cuOrigin = new URL(cuTab.url).origin;
      } catch {
        return failStart('This page has no address AGI can work on. Open an ordinary website.');
      }
      await siteAllowlistReady;
      if (userBlocklistCache && urlBlockedBy(cuOrigin, userBlocklistCache)) {
        return failStart(t('spSiteBlockedByYou', [hostOfUrl(cuTab.url)]));
      }
      // Covered only by the one approval to work on websites: where the page was loaded from decides
      // whether that approval reaches it, before the task's first action.
      if (
        !isOriginApprovedForAutomation(cuOrigin, siteTask) &&
        isOriginApprovedForBrowserTasks(cuOrigin, siteTask)
      ) {
        const address = await taskSiteAddressOf(cuTabId, cuTab.url);
        if (startWasCancelled()) {
          return failStart('This task was stopped or replaced before it started.');
        }
        if (address !== 'public') {
          const host = hostOfUrl(cuTab.url);
          return failStart(
            address === 'local'
              ? t('spSiteAddressLocalNext', [host])
              : t('spSiteAddressUnverifiedNext', [host]),
          );
        }
      }
      if (!isOriginApprovedForBrowserTasks(cuOrigin, siteTask)) {
        return failStart(
          `${cuOrigin} is not on the site allowlist. ` +
            `${SITE_NOT_APPROVED_MESSAGE} Then start the task again.`,
        );
      }

      let cuBrowserControlGranted: boolean;
      try {
        cuBrowserControlGranted = await hasBrowserControlConsent(
          cuOrigin,
          undefined,
          undefined,
          siteTask,
        );
      } catch {
        return failStart('Browser control consent could not be verified. Please try again.');
      }
      if (startWasCancelled()) {
        return failStart('This task was stopped or replaced before it started.');
      }
      if (!cuBrowserControlGranted) {
        return failStart(browserControlConsentRequiredMessage(cuOrigin));
      }

      // A task is bound to its own tab, not to the tab in front: it runs in the background through the
      // debugger, so the person can keep using another tab and nothing is brought forward for it.

      let authContext: Awaited<ReturnType<typeof getManagedCloudAuthContext>>;
      try {
        authContext = await getManagedCloudAuthContext();
      } catch {
        return failStart(
          'Your AGI Cloud sign-in could not be checked. Check your connection and try again.',
        );
      }
      if (startWasCancelled()) {
        return failStart('This task was stopped or replaced before it started.');
      }
      if (!authContext || isRetiredManagedCloudOwner(authContext.owner)) {
        return failStart('Sign in to AGI Cloud before starting a browser task.');
      }

      try {
        callerTask = bindCallerBrowserTask(cuMsg.callerHandoff, authContext.owner, cuRunId);
      } catch (error) {
        return failStart(
          error instanceof Error ? error.message : 'The caller task link is invalid.',
        );
      }

      let askPref: Record<string, unknown>;
      try {
        askPref = await chrome.storage.local.get(ASK_BEFORE_ACTING_KEY);
      } catch {
        return failStart('Your approval setting could not be loaded. Please try again.');
      }
      const initialPermissionMode = readBrowserPermissionMode(askPref[ASK_BEFORE_ACTING_KEY]);
      if (startWasCancelled()) {
        return failStart('This task was stopped or replaced before it started.');
      }

      let computerUseModel: string;
      let fallbackAfterProviderFailure: ReturnType<typeof browserModelFallback>;
      try {
        if (cuMsg.modelSelection !== undefined && typeof cuMsg.modelSelection !== 'string') {
          return failStart(
            'A valid model selection is required. Choose a model in the chat, then start again.',
          );
        }
        const modelAccess = await getManagedModelAccess(authContext.token);
        applyTaskSlotLimit(modelAccess.subscriptionTier);
        computerUseModel = resolveManagedComputerUseModel(modelAccess, cuMsg.modelSelection);
        fallbackAfterProviderFailure = browserModelFallback(modelAccess, cuMsg.modelSelection);
      } catch (error) {
        return failStart(
          error instanceof Error ? error.message : 'AGI Cloud model access could not be verified.',
        );
      }
      if (startWasCancelled()) {
        return failStart('This task was stopped or replaced before it started.');
      }

      let selectedTabs: readonly BrowserContextTabReference[];
      let restoredTaskTabs: TaskTabScope | undefined;
      const assertStartCurrent = async (): Promise<void> => {
        if (startWasCancelled())
          throw new Error('The browser task start was cancelled or superseded.');
        const current = await getManagedCloudAuthContext();
        if (
          startWasCancelled() ||
          !current ||
          isRetiredManagedCloudOwner(current.owner) ||
          !sameManagedCloudOwner(current.owner, authContext!.owner)
        )
          throw new Error('The account changed during browser task admission.');
        await callerTask?.assertPage(cuTabId);
        const currentTarget = await authorizeBrowserToolTab(cuTabId, { task: siteTask });
        if (startWasCancelled()) throw new Error('The browser task start was cancelled.');
        // The task stays bound to its own tab whether or not the person moved to another one; it is
        // never brought forward.
        const latest = await chrome.tabs.get(cuTabId);
        if (
          startWasCancelled() ||
          currentTarget.url !== cuTab!.url ||
          latest.url !== cuTab!.url ||
          latest.windowId !== cuTab!.windowId
        )
          throw new Error('The original browser task tab changed during admission.');
      };
      try {
        await assertStartCurrent();
        selectedTabs = await admitSelectedContextTabs(
          cuMsg.selectedTabs,
          cuTab.windowId,
          assertStartCurrent,
          { task: siteTask },
        );
        restoredTaskTabs = await callerTask?.readTaskTabs();
        await assertStartCurrent();
      } catch (error) {
        return failStart(
          error instanceof Error ? error.message : 'Selected tabs could not be admitted.',
        );
      }

      await lostComputerUseRunRecovery;
      if (startWasCancelled()) {
        return failStart('This task was stopped or replaced before it started.');
      }
      // A free task slot, or a visible place in line until one frees.
      const slot = computerUseSlots.acquire(cuRunId);
      if (computerUseSlots.position(cuRunId) > 0) {
        sendComputerUseLifecycle({
          type: 'AGI_CU_STATE',
          status: 'queued',
          runId: cuRunId,
          tabId: cuTabId,
          ...(cuTab.windowId === undefined ? {} : { windowId: cuTab.windowId }),
          position: computerUseSlots.position(cuRunId),
        });
      }
      try {
        await slot;
      } catch {
        return failStart('The queued browser task was stopped before it started.');
      }
      if (startWasCancelled()) {
        return failStart('This task was stopped or replaced before it started.');
      }
      try {
        // Waiting in line can take a while: the account, the page and the tab are read again.
        await assertStartCurrent();
      } catch (error) {
        return failStart(
          error instanceof Error ? error.message : 'The browser task page changed while it waited.',
        );
      }
      clearPendingComputerUseStart(cuRunId);
      const notificationTarget =
        typeof cuMsg.historyConversationId === 'string' &&
        cuMsg.historyConversationId.length > 0 &&
        cuMsg.historyConversationId.length <= 200
          ? { conversationId: cuMsg.historyConversationId, owner: authContext.owner }
          : undefined;
      let lease: ComputerUseRunLease;
      try {
        lease = computerUseRuns.begin({
          runId: cuRunId,
          generation: Date.now() * 1_000 + (startGeneration % 1_000),
          tabId: cuTabId,
          ...(cuTab.windowId === undefined ? {} : { windowId: cuTab.windowId }),
          tabIntentUrl: cuTab.url,
          authOwner: authContext.owner,
          credential: authContext.token,
          siteTask,
        });
      } catch (error) {
        return failStart(
          error instanceof Error ? error.message : 'The browser task could not start.',
        );
      }
      // The person already answered for the start page's site (its own approval or a grant for this
      // task): its frames on later pages are not asked about while that answer holds.
      if (isOriginApprovedForAutomation(cuOrigin, siteTask)) noteWorkedSite(lease, cuTab.url);
      if (callerTask) chatLinkedRunIds.add(lease.runId);
      if (notificationTarget)
        runConversationIds.set(lease.runId, notificationTarget.conversationId);
      const releaseWorker = beginScheduledTaskHeartbeat();
      void markComputerUseRunStarted({
        runId: lease.runId,
        runGeneration: lease.generation,
        tabIds: [cuTabId],
      }).catch(() => undefined);

      const cancelRun = (reason: ComputerUseCancellationReason = 'user_stopped') =>
        void cancelActiveComputerUseRun(reason, lease.runId);
      const onCallerAbort = () => cancelRun();
      callerTask?.attachCancellation(cancelRun);
      callerTask?.signal.addEventListener('abort', onCallerAbort, { once: true });
      if (callerTask?.signal.aborted) onCallerAbort();

      const liveMode = trackBrowserPermissionMode(initialPermissionMode, {
        get: (key) => chrome.storage.local.get(key),
        onChanged: chrome.storage.onChanged,
      });
      const allowedForTask = new Set<string>();
      const approvedUploadFiles = new WeakMap<
        Record<string, unknown>,
        {
          binding: BrowserUploadBinding;
          files: BrowserUploadedFileMetadata[];
        }
      >();
      const onBeforeAction = async (
        toolName: string,
        args: Record<string, unknown>,
        signal: AbortSignal | undefined,
        requirement: ActionApprovalRequirement,
      ): Promise<boolean | typeof APPROVED_ON_CARD> => {
        const permissionMode = await liveMode.refresh();
        // The person's own message can answer this step's question ("then submit it", "do it fully
        // autonomously"); otherwise the mode decides whether the card below is shown. One shared
        // decision (`decideBeforeAction`) so the tests run the same gate.
        return decideBeforeAction({
          toolName,
          requirement,
          mode: permissionMode,
          ownWords: () =>
            userAuthoredGoalText(
              cuGoal,
              startedByModel,
              typeof cuMsg.userRequest === 'string' ? cuMsg.userRequest.slice(0, 4000) : undefined,
            ),
          allowedForTask: allowedForTask.has(toolName),
          siteApproved: async () => {
            const origin = normalizeApprovedSiteOrigin((await chrome.tabs.get(lease.tabId)).url);
            return origin !== null && originApprovedForTask(origin, lease.siteTask);
          },
          askOnCard: async ({ identifierEntry }) => {
            const requestId = `cu_approve_${crypto.randomUUID()}`;
            let uploadBinding: BrowserUploadBinding | null = null;
            if (toolName === 'upload_file') {
              if (
                !args ||
                typeof args !== 'object' ||
                Array.isArray(args) ||
                Object.keys(args).length !== 1 ||
                typeof args['index'] !== 'number' ||
                !Number.isSafeInteger(args['index']) ||
                args['index'] < 0
              )
                return false;
              await assertComputerUseOwnership(lease);
              const tab = await chrome.tabs.get(lease.tabId);
              const signature = await getTargetSignature(
                lease.tabId,
                { index: args['index'] },
                signal,
              );
              const frameOfUpload = resolveIndexedElement(lease.tabId, args['index'])?.frame?.url;
              await assertComputerUseOwnership(lease);
              uploadBinding = parseBrowserUploadBinding({
                requestId,
                runId: lease.runId,
                runGeneration: lease.generation,
                tabId: lease.tabId,
                tabUrl: tab.url,
                // A file input in a frame from another site sends the files to that site.
                ...(frameOfUpload ? { destinationUrl: frameOfUpload } : {}),
                targetSignature: signature,
                owner: lease.authOwner,
              });
              if (!uploadBinding) return false;
              approvedUploadFiles.delete(args);
            }
            // The card names the control by the label the page shows and the site in plain words: no
            // element number, tool name or selector appears on it.
            let host = '';
            try {
              host = new URL((await chrome.tabs.get(lease.tabId)).url ?? '').host;
            } catch {
              host = '';
            }
            let controlLabel: string | null = null;
            const selector =
              typeof args['selector'] === 'string' && args['selector'].length > 0
                ? args['selector']
                : null;
            try {
              const index = args['index'];
              const pointer = toolName === 'click' || toolName === 'hover';
              const x = args['x'];
              const y = args['y'];
              // A pointer step names the element it lands on: by index, by selector or by point. Only a
              // key or typing step without one lands on whatever holds focus.
              controlLabel = labelFromSignature(
                typeof index === 'number'
                  ? await getTargetSignature(lease.tabId, { index }, signal)
                  : pointer && selector
                    ? await getTargetSignature(lease.tabId, selector, signal)
                    : pointer && typeof x === 'number' && typeof y === 'number'
                      ? await getTargetSignature(lease.tabId, { x, y }, signal)
                      : pointer
                        ? null
                        : await getFocusedFieldSignature(lease.tabId, signal),
              );
              // A selector that matches the same control more than once (a link repeated in an
              // article) is still named, but only when every match shows the same label.
              if (!controlLabel && pointer && selector) {
                const labels = new Set(
                  (await getSelectorMatchSignatures(lease.tabId, selector, signal))
                    .map((signature) => labelFromSignature(signature))
                    .filter((label): label is string => Boolean(label)),
                );
                if (labels.size === 1) controlLabel = [...labels][0]!;
              }
            } catch {
              controlLabel = null;
            }
            let wording = approvalWording({
              toolName,
              args,
              controlLabel,
              host,
              reason: describeApprovalReason(requirement),
              ...(requirement.reason ? { reasonCode: requirement.reason } : {}),
            });
            if (requirement.reason === 'sensitive_input' && toolName === 'type')
              wording = {
                ...wording,
                description: `${wording.description} The text is hidden here.`.trim(),
              };
            // The confirmation to type an identifier names the field and the site.
            const description = identifierEntry
              ? `${controlLabel ? `The ${isolatedQuote(controlLabel)} field` : 'A field'}${host ? ` on ${host}` : ''}. Only the identifier is typed; a password or code never is.`
              : wording.description;
            void notifyBrowserTask('needs-input', notificationTarget);
            broadcastComputerUseForCurrentRun(lease, {
              type: 'AGI_CU_APPROVE_REQUEST',
              requestId,
              toolName,
              title: identifierEntry
                ? `Type into the sign-in form on ${host || 'this site'}?`
                : wording.title,
              allowLabel: identifierEntry ? 'Type it' : wording.allowLabel,
              description,
              // The selector the step was given stays available under the card's details for anyone
              // who wants to check it; the card itself names the control in plain words.
              ...(selector ? { details: selector.slice(0, 300) } : {}),
              canAllowForTask: !requirement.alwaysAsk,
              ...(uploadBinding ? { uploadBinding } : {}),
            });
            const decision = await new Promise<boolean>((resolve, reject) => {
              let settled = false;
              const cleanup = (): void => {
                clearTimeout(timeout);
                signal?.removeEventListener('abort', onAbort);
                if (pendingComputerUseApprovals.get(requestId) === listener)
                  pendingComputerUseApprovals.delete(requestId);
              };
              const finish = (allowed: boolean, forTask = false): void => {
                if (settled) return;
                settled = true;
                cleanup();
                if (allowed && forTask && !requirement.alwaysAsk) allowedForTask.add(toolName);
                resolve(allowed);
              };
              const onAbort = (): void => {
                if (settled) return;
                settled = true;
                cleanup();
                reject(
                  signal?.reason instanceof Error
                    ? signal.reason
                    : new DOMException('Computer-use approval was cancelled', 'AbortError'),
                );
              };
              const timeout = setTimeout(() => {
                finish(false);
              }, APPROVAL_TIMEOUT_MS);
              function listener(msg: unknown, sender: chrome.runtime.MessageSender): void {
                if (
                  !isTrustedExtensionPageSender(
                    {
                      id: sender.id,
                      url: sender.url,
                      origin: sender.origin,
                      tabUrl: sender.tab?.url,
                      hasTab: sender.tab != null,
                    },
                    chrome.runtime.id,
                    chrome.runtime.getURL('/').replace(/\/+$/, ''),
                  )
                ) {
                  return;
                }
                if (
                  typeof msg === 'object' &&
                  msg !== null &&
                  (msg as Record<string, unknown>)['type'] === 'AGI_CU_APPROVE_RESPONSE' &&
                  (msg as Record<string, unknown>)['requestId'] === requestId
                ) {
                  if (settled) return;
                  if (uploadBinding) {
                    const response = msg as Record<string, unknown>;
                    const responseBinding = parseBrowserUploadBinding(response['uploadBinding']);
                    const files = parseBrowserUploadedFilesMetadata(response['upload']);
                    if (
                      response['allowed'] !== true ||
                      !responseBinding ||
                      !files ||
                      !sameBrowserUploadBinding(uploadBinding, responseBinding) ||
                      response['runId'] !== lease.runId ||
                      response['runGeneration'] !== lease.generation ||
                      response['tabId'] !== lease.tabId ||
                      !computerUseRuns.isCurrent(lease)
                    ) {
                      finish(false);
                      return;
                    }
                    approvedUploadFiles.set(args, { binding: uploadBinding, files });
                  }
                  finish(
                    (msg as Record<string, unknown>)['allowed'] === true,
                    !uploadBinding && (msg as Record<string, unknown>)['forTask'] === true,
                  );
                }
              }
              pendingComputerUseApprovals.set(requestId, listener);
              signal?.addEventListener('abort', onAbort, { once: true });
              if (signal?.aborted) onAbort();
            });
            return decision;
          },
        });
      };

      let completed = false;
      // One question about a download a page started that nobody asked for, or that is a program or a
      // script: a card that names the file and the site. The download is already paused when this is
      // asked. Yes resumes it, no cancels it, and no answer (the question times out, the task is stopped
      // or fails, or YOLO, which does not ask) saves nothing; the caller tells the person which. A task
      // that completes leaves its question open: the answer it gave says that a card is waiting.
      const askAboutDownload = async (
        question: { name: string; host: string; code: boolean },
        signal?: AbortSignal,
      ): Promise<DownloadReply> => {
        if ((await liveMode.refresh()) === 'yolo') return 'unanswered';
        if (!completed && !computerUseRuns.isCurrent(lease)) return 'unanswered';
        const requestId = `cu_approve_${crypto.randomUUID()}`;
        const sendToTurn = (message: Record<string, unknown>): void =>
          sendComputerUseLifecycle({
            ...message,
            requestId,
            runId: lease.runId,
            runGeneration: lease.generation,
            tabId: lease.tabId,
            ...(lease.windowId === undefined ? {} : { windowId: lease.windowId }),
            ...(callerTask ? { chatLinked: true } : {}),
          });
        void notifyBrowserTask('needs-input', notificationTarget);
        sendToTurn({
          type: 'AGI_CU_APPROVE_REQUEST',
          toolName: 'download_file',
          question: 'download',
          downloadName: isolatedQuote(question.name),
          title: `Download ${isolatedQuote(question.name)}${question.host ? ` from ${question.host}` : ''}?`,
          allowLabel: 'Download',
          description: question.code
            ? 'This file is a program or a script, so it can run code once it is opened. Nothing is saved until you say yes.'
            : 'A page started this download and nothing asked for it. Nothing is saved until you say yes.',
          canAllowForTask: false,
        });
        return new Promise<DownloadReply>((resolve) => {
          let settled = false;
          const sleepAgain = beginScheduledTaskHeartbeat();
          const finish = (answer: DownloadAnswer): void => {
            if (settled) return;
            settled = true;
            clearTimeout(timeout);
            sleepAgain();
            openDownloadQuestions.delete(openQuestion);
            signal?.removeEventListener('abort', onAbort);
            if (pendingComputerUseApprovals.get(requestId) === listener)
              pendingComputerUseApprovals.delete(requestId);
            resolve({
              answer,
              tell: (outcome) => sendToTurn({ type: 'AGI_CU_DOWNLOAD_OUTCOME', outcome }),
            });
          };
          const openQuestion = { lease, endUnanswered: () => finish('unanswered') };
          openDownloadQuestions.add(openQuestion);
          const onAbort = (): void => finish('unanswered');
          const timeout = setTimeout(() => finish('unanswered'), APPROVAL_TIMEOUT_MS);
          function listener(msg: unknown, sender: chrome.runtime.MessageSender): void {
            if (
              !isTrustedExtensionPageSender(
                {
                  id: sender.id,
                  url: sender.url,
                  origin: sender.origin,
                  tabUrl: sender.tab?.url,
                  hasTab: sender.tab != null,
                },
                chrome.runtime.id,
                chrome.runtime.getURL('/').replace(/\/+$/, ''),
              )
            )
              return;
            if (
              typeof msg === 'object' &&
              msg !== null &&
              (msg as Record<string, unknown>)['type'] === 'AGI_CU_APPROVE_RESPONSE' &&
              (msg as Record<string, unknown>)['requestId'] === requestId
            )
              // Only the deny button is a no. A card that was dismissed (the task ended, the panel closed)
              // or that expired answered nothing.
              finish(
                (msg as Record<string, unknown>)['allowed'] === true
                  ? 'allow'
                  : (msg as Record<string, unknown>)['denied'] === true
                    ? 'decline'
                    : 'unanswered',
              );
          }
          pendingComputerUseApprovals.set(requestId, listener);
          signal?.addEventListener('abort', onAbort, { once: true });
          if (signal?.aborted) onAbort();
        });
      };

      const resolveUploadFile = async (args: Record<string, unknown>) => {
        const approval = approvedUploadFiles.get(args);
        approvedUploadFiles.delete(args);
        if (!approval)
          throw new Error('No files were selected and approved for this exact action.');
        const assertCurrent = async (): Promise<void> => {
          await assertComputerUseOwnership(lease);
          const tab = await chrome.tabs.get(lease.tabId);
          if (
            tab.url !== approval.binding.tabUrl ||
            typeof args['index'] !== 'number' ||
            (await getTargetSignature(
              lease.tabId,
              { index: args['index'] },
              lease.controller.signal,
            )) !== approval.binding.targetSignature
          ) {
            throw new Error('The upload page or target changed after your approval.');
          }
          await assertComputerUseOwnership(lease);
        };
        return resolveUploadedUserFiles(approval.files, approval.binding, {
          signal: lease.controller.signal,
          assertCurrent,
        });
      };

      const inputWatch = createRunInputWatch({
        lease,
        activeRun: (watchedTabId) => computerUseRuns.forTab(watchedTabId),
        send: watchComputerUseUserInput,
      });
      const taskTabs =
        Number.isSafeInteger(lease.windowId) && lease.windowId !== undefined && lease.windowId >= 0
          ? new TaskTabs({
              initialTabId: cuTabId,
              selectedTabs,
              restoredTabs: restoredTaskTabs,
              windowId: lease.windowId,
              signal: lease.controller.signal,
              run: { task: lease.siteTask },
              currentTabId: () => lease.tabId,
              assertCurrent: () => assertComputerUseOwnership(lease).then(() => undefined),
              beginTransition: (targetTabId) =>
                computerUseRuns.beginTabTransition(lease, targetTabId),
              commitTransition: (transition, url) => {
                const previousTabId = lease.tabId;
                computerUseRuns.commitTabTransition(lease, transition, url);
                inputWatch.retarget(previousTabId);
                void markComputerUseRunTab(lease.runId, lease.tabId).catch(() => undefined);
              },
              abortTransition: (transition) =>
                computerUseRuns.abortTabTransition(lease, transition),
              transitionFailed: () => {
                if (!computerUseRuns.isCurrent(lease)) return;
                cancelActiveComputerUseRun('tab_intent_changed', lease.runId);
              },
              // Only into the task's own group in the task's window: grouping into a group in
              // another window would move the tab out of the task's window.
              groupCreatedTab: async (tabId) => {
                if (!chrome.tabGroups) return;
                const [group] = await chrome.tabGroups.query({
                  title: TAB_GROUP_NAME,
                  windowId: lease.windowId,
                });
                if (group) await chrome.tabs.group({ tabIds: [tabId], groupId: group.id });
              },
            })
          : undefined;
      const guidanceQueue: PendingRunGuidance[] = [];
      computerUseGuidance.set(lease.runId, guidanceQueue);
      const progressReport = new TaskProgressReport();
      let runFinalMessage: string | undefined;
      // A direct task (no chat step started it) keeps its steps here, so its chat turn gets them and
      // its ending even when no panel was open while it ran.
      const directRunActivity = callerTask ? null : new BrowserRunActivityTranslator(cuRunId);
      const directRunEvents: AgentEvent[] = [];
      const noteRunStep = (step: AgentLoopStep): void => {
        if (callerTask) {
          callerTask.noteStep(step);
          return;
        }
        if (!directRunActivity) return;
        directRunEvents.push(...directRunActivity.step(step));
        if (directRunEvents.length > MAX_LINKED_RUN_EVENTS)
          directRunEvents.splice(0, directRunEvents.length - MAX_LINKED_RUN_EVENTS);
      };
      const saveDirectRunEnding = (state: 'completed' | 'cancelled' | 'failed'): void => {
        const conversationId = runConversationIds.get(cuRunId);
        if (!directRunActivity || !conversationId || !authContext) return;
        void appendDetachedBrowserRunEvents(authContext.owner, conversationId, cuRunId, [
          ...directRunEvents,
          directRunActivity.state(state),
        ]).catch((error) => logger.warn('The steps of a browser task could not be saved', error));
      };
      computerUseProgressReports.set(lease, progressReport);
      const handedBackPages = handedBackPagesFor(cuMsg);
      const completion = runAgentLoop(cuGoal, cuTabId, {
        get unattended() {
          return liveMode.current === 'yolo';
        },
        captureReviewFrames: true,
        model: computerUseModel,
        fallbackAfterProviderFailure,
        ...(cuMsg.pageContext ? { pageContext: cuMsg.pageContext } : {}),
        runId: lease.runId,
        accountId: lease.authOwner.accountId,
        signal: lease.controller.signal,
        assertOwnership: async () => {
          await callerTask?.assertAuthority();
          await assertComputerUseOwnership(lease);
        },
        assertInputCleanupOwnership: () => assertComputerUseInputCleanupOwnership(lease),
        resolveOwnedCredential: async () => {
          await callerTask?.assertAuthority();
          return assertComputerUseOwnership(lease);
        },
        onActionStateChange: async (active) => {
          if (active) await callerTask?.assertAuthority();
          return updateComputerUseActionState(lease, active);
        },
        taskTabs,
        browserSiteTools: new BrowserAgentSiteTools({
          signal: lease.controller.signal,
          currentTabId: () => lease.tabId,
          siteTask: lease.siteTask,
          navigationGeneration: watchWebMCPNavigation,
          assertCurrent: () => assertComputerUseOwnership(lease).then(() => undefined),
          send: forwardToContentScript,
        }),
        currentTabId: () => lease.tabId,
        sensitivePageApproved: (pageUrl) => {
          const origin = normalizeApprovedSiteOrigin(pageUrl);
          return origin === null
            ? Promise.resolve(false)
            : originApprovedForTask(origin, lease.siteTask);
        },
        siteAllowed: async (url) => {
          const site = originKeyOf(url);
          return site !== null && siteApprovedOnItsOwn(lease, site);
        },
        onDebuggerDetachedByUser: () => {
          cancelActiveComputerUseRun('debugger_detached', lease.runId);
        },
        onActionPoint: (point) => {
          void chrome.tabs
            .sendMessage(lease.tabId, {
              type: 'AGI_CU_SHOW_ACTION',
              runId: lease.runId,
              x: point.x,
              y: point.y,
            })
            .catch(() => undefined);
        },
        requestTakeover: (reason) => {
          void notifyBrowserTask('needs-input', notificationTarget);
          return handComputerUseTabToUser(lease, reason);
        },
        onStepLimit: (stepsUsed) => {
          void notifyBrowserTask('needs-input', notificationTarget);
          return handComputerUseTabToUser(lease, t('cuStepLimitPaused', [String(stepsUsed)]), {
            continueSite: hostOfUrl(lease.tabIntentUrl ?? ''),
          });
        },
        ...(handedBackPages ? { handedBackPages } : {}),
        pendingTakeover: () => (lease.takeover ? untilHandedBack(lease, lease.takeover) : null),
        isTakenOver: () => lease.takeover !== null,
        takeUserGuidance: () =>
          guidanceQueue.splice(0, guidanceQueue.length).map((pending) => {
            pending.settle(true);
            return pending.text;
          }),
        onBeforeAction,
        askAboutDownload,
        stayAwake: beginScheduledTaskHeartbeat,
        downloadsAskedFor: () =>
          downloadsAskedFor(
            liveMode.current,
            userAuthoredGoalText(
              cuGoal,
              startedByModel,
              typeof cuMsg.userRequest === 'string' ? cuMsg.userRequest.slice(0, 4000) : undefined,
            ),
          ),
        resolveUploadFile,
        resolveDestination: (url) => resolveLeaseDestination(lease, url),
        admitFrame: (url, use) => admitLeaseFrame(lease, url, use),
        frameApprovedForRun: (origin) => leaseApprovedSite(lease, origin),
        siteTask: lease.siteTask,
        onProgress: (step) => {
          // Noted even once the run is no longer current: a step that ran belongs in the stop report.
          progressReport.note(step);
          computerUseRuns.noteReport(lease);
          noteRunStep(step);
          broadcastComputerUseForCurrentRun(lease, { type: 'AGI_CU_STEP', step });
        },
        onUsageUpdate: (usage) => {
          broadcastComputerUseForCurrentRun(lease, { type: 'AGI_CU_USAGE', usage });
        },
      }).then(async (result) => {
        if (result.cappedAtMaxSteps) throw new Error(result.finalMessage);
        // The task's durable record of key outcomes goes with its final report, so the answer the
        // person reads is written from what happened (a file chosen on the card, a form submitted).
        if (typeof result.finalMessage === 'string')
          runFinalMessage = result.keyOutcomes
            ? `${result.finalMessage}\n\n${result.keyOutcomes}`
            : result.finalMessage;
        await callerTask?.assertAuthority();
        await assertComputerUseOwnership(lease);
        if (!lease.tabIntentUrl) throw new Error('The completed task has no verified page.');
        const browserContext = await captureCallerBrowserContext(
          { tabId: lease.tabId, windowId: lease.windowId, url: lease.tabIntentUrl },
          undefined,
          () => computerUseRuns.assertCurrent(lease),
          true,
        );
        await assertComputerUseOwnership(lease);
        if (callerTask) {
          if (!taskTabs && callerTask.custody)
            throw new Error('The native task has no tab ownership broker.');
          const scope = taskTabs ? await taskTabs.snapshot() : undefined;
          callerTask.complete(browserContext, scope);
        }
        return browserContext;
      });
      computerUseRuns.trackCompletion(lease, completion);
      void completion
        .finally(() => {
          releaseComputerUseSlot(lease.runId);
          liveMode.stop();
          if (computerUseRuns.all().every((running) => running === lease)) forgetCreatedTabs();
          callerTask?.signal.removeEventListener('abort', onCallerAbort);
          if (computerUseGuidance.get(lease.runId) === guidanceQueue)
            computerUseGuidance.delete(lease.runId);
          for (const pending of guidanceQueue.splice(0, guidanceQueue.length))
            pending.settle(false);
        })
        .catch(() => undefined);
      inputWatch.start();
      const unmarkTab = markComputerUseTab(cuTabId);
      void unmarkTab
        .then((unmark) => (unmark ? markComputerUseRunTab(lease.runId, cuTabId, true) : undefined))
        .catch(() => undefined);
      const cleanupActions: Array<() => unknown> = [
        () => inputWatch.stop(cuTabId),
        () => flushAutomationAuditOutbox().catch(() => false),
        () => unmarkTab.then((unmark) => unmark?.()),
        () => markComputerUseRunEnded(lease.runId),
      ];
      void Promise.all(
        cleanupActions.map((cleanup) =>
          completion
            .then(cleanup, cleanup)
            .catch((error) => logger.warn('Browser task cleanup failed', error)),
        ),
      ).finally(releaseWorker);
      void completion.then(
        (browserContext) => {
          if (!computerUseRuns.finish(lease)) return;
          completed = true;
          callerTask?.settle({
            status: 'completed',
            ...(runFinalMessage !== undefined ? { finalMessage: runFinalMessage } : {}),
          });
          void notifyBrowserTask('finished', notificationTarget);
          sendComputerUseLifecycle({
            type: 'AGI_CU_STATE',
            status: 'completed',
            runId: lease.runId,
            runGeneration: lease.generation,
            tabId: lease.tabId,
            browserContext,
          });
          saveDirectRunEnding('completed');
          forgetRunLinks(lease.runId);
        },
        (err: unknown) => {
          callerTask?.fail();
          endDownloadQuestions((asked) => asked === lease);
          const progress = computerUseProgressFields(lease).progress;
          if (!computerUseRuns.finish(lease)) {
            // Stopped: by the person, a closed tab, a site rule. Its step is answered with why.
            const stopReason =
              lease.controller.signal.reason instanceof ComputerUseRunCancelledError
                ? lease.controller.signal.reason.reasonCode
                : err instanceof ComputerUseRunCancelledError
                  ? err.reasonCode
                  : undefined;
            callerTask?.settle({
              status: 'stopped',
              ...(stopReason ? { reason: stopReason } : {}),
              ...(progress ? { progress } : {}),
            });
            saveDirectRunEnding('cancelled');
            forgetRunLinks(lease.runId);
            return;
          }
          const errMsg = err instanceof Error ? err.message : String(err);
          callerTask?.settle({
            status: 'error',
            reason: errMsg,
            ...(progress ? { progress } : {}),
          });
          logger.error('Computer-use agent loop error', err);
          void notifyBrowserTask('failed', notificationTarget);
          sendComputerUseLifecycle({
            type: 'AGI_CU_ESCALATE',
            reason: errMsg,
            runId: lease.runId,
            runGeneration: lease.generation,
            tabId: lease.tabId,
          });
          sendComputerUseLifecycle({
            type: 'AGI_CU_STATE',
            status: 'error',
            reason: errMsg,
            runId: lease.runId,
            runGeneration: lease.generation,
            tabId: lease.tabId,
            ...computerUseProgressFields(lease),
          });
          saveDirectRunEnding('failed');
          forgetRunLinks(lease.runId);
        },
      );

      broadcastComputerUseForCurrentRun(lease, {
        type: 'AGI_CU_STATE',
        status: 'running',
      });

      return {
        success: true,
        running: true,
        runId: lease.runId,
        runGeneration: lease.generation,
      } as ExtensionResponse;
    }

    case 'START_DOWNLOAD': {
      const downloadMsg = message as StartDownloadMessage;
      const downloadTabId = await resolveBrowserToolTabId(tabId);
      if (downloadTabId === null) {
        return { success: false, error: 'No tab to download from' } as ExtensionResponse;
      }
      if (typeof downloadMsg.url !== 'string' || downloadMsg.url.length === 0) {
        return { success: false, error: 'START_DOWNLOAD: url is required' } as ExtensionResponse;
      }
      try {
        const record = await startBrowserToolDownload(
          downloadTabId,
          downloadMsg.url,
          (message as { siteRules?: { allow: string[]; deny: string[] } }).siteRules,
          { run: { task: undefined } },
        );
        return { success: true, download: record } as ExtensionResponse;
      } catch (error) {
        return { success: false, error: errorText(error) } as ExtensionResponse;
      }
    }

    case 'LIST_DOWNLOADS': {
      return { success: true, downloads: await listSessionDownloads() } as ExtensionResponse;
    }

    case 'REVEAL_DOWNLOAD': {
      const revealMsg = message as RevealDownloadMessage;
      if (typeof revealMsg.downloadId !== 'number') {
        return {
          success: false,
          error: 'REVEAL_DOWNLOAD: downloadId is required',
        } as ExtensionResponse;
      }
      try {
        await revealDownload(revealMsg.downloadId);
        return { success: true } as ExtensionResponse;
      } catch (error) {
        return { success: false, error: errorText(error) } as ExtensionResponse;
      }
    }

    case 'SET_PAGE_WATCH': {
      const watchMsg = message as SetPageWatchMessage;
      const watchTabId = await resolveBrowserToolTabId(tabId);
      if (watchTabId === null) {
        return { success: false, error: 'No tab to watch' } as ExtensionResponse;
      }
      try {
        if (watchMsg.watching === true) {
          const watch = await startPageWatch(watchTabId, 'user', { task: undefined });
          return { success: true, watching: true, origin: watch.origin } as ExtensionResponse;
        }
        await stopPageWatch(watchTabId, 'user');
        return { success: true, watching: false } as ExtensionResponse;
      } catch (error) {
        return { success: false, watching: false, error: errorText(error) } as ExtensionResponse;
      }
    }

    case 'READ_PAGE_CONSOLE': {
      const consoleMsg = message as ReadPageConsoleMessage;
      const consoleTabId = await resolveBrowserToolTabId(tabId);
      if (consoleTabId === null) {
        return { success: false, error: 'No tab to read the console of' } as ExtensionResponse;
      }
      try {
        const consoleTab = await authorizeBrowserToolTab(consoleTabId, { task: undefined });
        return {
          success: true,
          watching: getPageWatch(consoleTabId)?.suspended === false,
          origin: consoleTab.origin,
          console: readConsoleEntries(consoleTabId, {
            ...(consoleMsg.pattern ? { pattern: consoleMsg.pattern } : {}),
            ...(consoleMsg.level ? { level: consoleMsg.level } : {}),
            ...(typeof consoleMsg.limit === 'number' ? { limit: consoleMsg.limit } : {}),
          }),
        } as ExtensionResponse;
      } catch (error) {
        return { success: false, error: errorText(error) } as ExtensionResponse;
      }
    }

    case 'READ_PAGE_NETWORK': {
      const networkMsg = message as ReadPageNetworkMessage;
      const networkTabId = await resolveBrowserToolTabId(tabId);
      if (networkTabId === null) {
        return { success: false, error: 'No tab to read requests for' } as ExtensionResponse;
      }
      try {
        const networkTab = await authorizeBrowserToolTab(networkTabId, { task: undefined });
        return {
          success: true,
          watching: getPageWatch(networkTabId)?.suspended === false,
          origin: networkTab.origin,
          network: readNetworkEntries(networkTabId, {
            ...(networkMsg.pattern ? { pattern: networkMsg.pattern } : {}),
            ...(networkMsg.resourceType ? { resourceType: networkMsg.resourceType } : {}),
            ...(networkMsg.failedOnly === true ? { failedOnly: true } : {}),
            ...(typeof networkMsg.limit === 'number' ? { limit: networkMsg.limit } : {}),
          }),
        } as ExtensionResponse;
      } catch (error) {
        return { success: false, error: errorText(error) } as ExtensionResponse;
      }
    }

    case 'AGI_CU_APPROVE_RESPONSE': {
      const requestId = (message as ComputerUseApprovalResponseMessage).requestId;
      const deliver =
        typeof requestId === 'string' ? pendingComputerUseApprovals.get(requestId) : undefined;
      if (!deliver)
        return { success: false, error: APPROVAL_NO_LONGER_PENDING } as ExtensionResponse;
      deliver(message, sender);
      return { success: true } as ExtensionResponse;
    }

    case 'GET_COMPUTER_USE_STATE': {
      // Every task and queued start, plus the one this caller asked about (by run or tab), or the
      // most recently started task, in the single-run fields older panels read.
      const stateMessage = message as { runId?: unknown };
      const leases = computerUseRuns.all();
      const runs = leases.map((lease) => ({
        runId: lease.runId,
        runGeneration: lease.generation,
        tabId: lease.tabId,
        ...(lease.windowId === undefined ? {} : { windowId: lease.windowId }),
        status: lease.takeover ? 'paused' : 'running',
        ...(chatLinkedRunIds.has(lease.runId) ? { chatLinked: true } : {}),
        ...(runConversationIds.has(lease.runId)
          ? { historyConversationId: runConversationIds.get(lease.runId) }
          : {}),
      }));
      const queued = computerUseSlots
        .queued()
        .map((runId) => ({ runId, status: 'queued', position: computerUseSlots.position(runId) }));
      const activeLease =
        (typeof stateMessage.runId === 'string' ? computerUseRuns.get(stateMessage.runId) : null) ??
        (typeof tabId === 'number' && sender.tab === undefined
          ? computerUseRuns.forTab(tabId)
          : null) ??
        leases[leases.length - 1] ??
        null;
      if (!activeLease) {
        return { success: true, running: false, runs, queued } as ExtensionResponse;
      }
      return {
        success: true,
        runs,
        queued,
        running: true,
        runId: activeLease.runId,
        runGeneration: activeLease.generation,
        tabId: activeLease.tabId,
        ...(activeLease.windowId === undefined ? {} : { windowId: activeLease.windowId }),
        ...(activeLease.takeover ? { paused: true, pauseReason: activeLease.takeover.reason } : {}),
        ...(chatLinkedRunIds.has(activeLease.runId) ? { chatLinked: true } : {}),
      } as ExtensionResponse;
    }

    case 'AGI_CU_USER_INPUT': {
      const lease =
        typeof sender?.tab?.id === 'number' ? computerUseRuns.forTab(sender.tab.id) : null;
      if (message.command !== undefined) {
        if (
          !lease ||
          message.runId !== lease.runId ||
          sender?.frameId !== 0 ||
          sender.tab?.id !== lease.tabId
        )
          return {
            success: false,
            error: 'The page no longer owns this browser run.',
          } as ExtensionResponse;
        if (message.command === 'stop') {
          cancelActiveComputerUseRun('user_stopped', lease.runId);
          watchComputerUseUserInput(lease.tabId, false);
        } else if (message.command === 'takeover' && !lease.takeover) {
          void handComputerUseTabToUser(lease, t('cuTakeoverByUserReason')).catch(() => undefined);
        }
        return { success: true } as ExtensionResponse;
      }
      if (
        lease &&
        sender?.tab?.id === lease.tabId &&
        !lease.takeover &&
        !lease.actionInFlight &&
        Date.now() - lease.lastActionEndedAt > AGENT_INPUT_ECHO_MS
      ) {
        void handComputerUseTabToUser(lease, t('cuTakeoverByInputReason')).catch(() => undefined);
      }
      const inputTabId = sender?.tab?.id;
      if (typeof inputTabId === 'number' && lease?.tabId !== inputTabId)
        watchComputerUseUserInput(inputTabId, false);
      return { success: true } as ExtensionResponse;
    }

    case 'ADD_COMPUTER_USE_GUIDANCE': {
      if (
        !isTrustedExtensionPageSender(
          {
            id: sender.id,
            url: sender.url,
            origin: sender.origin,
            tabUrl: sender.tab?.url,
            hasTab: sender.tab != null,
          },
          chrome.runtime.id,
          chrome.runtime.getURL('/').replace(/\/+$/, ''),
        )
      ) {
        return {
          success: false,
          error: 'This action requires the extension UI.',
        } as ExtensionResponse;
      }
      const guidanceMessage = message as ComputerUseGuidanceMessage;
      const lease =
        typeof guidanceMessage.runId === 'string'
          ? computerUseRuns.get(guidanceMessage.runId)
          : null;
      const queue = lease ? computerUseGuidance.get(lease.runId) : undefined;
      if (!lease || lease.runId !== guidanceMessage.runId || !queue) {
        return { success: true, applied: false, running: lease !== null } as ExtensionResponse;
      }
      const text = typeof guidanceMessage.text === 'string' ? guidanceMessage.text.trim() : '';
      if (!text) {
        return {
          success: false,
          running: true,
          error: 'Type the details to add.',
        } as ExtensionResponse;
      }
      const queued = queue.reduce((total, pending) => total + pending.text.length, 0);
      if (queued + text.length > MAX_RUN_GUIDANCE_CHARS) {
        return {
          success: false,
          running: true,
          error: `Details are limited to ${MAX_RUN_GUIDANCE_CHARS.toLocaleString()} characters until AGI reads them.`,
        } as ExtensionResponse;
      }
      const applied = await new Promise<boolean>((settle) => {
        queue.push({ text, settle });
      });
      return {
        success: true,
        applied,
        running: computerUseRuns.isCurrent(lease),
        runId: lease.runId,
        runGeneration: lease.generation,
      } as ExtensionResponse;
    }

    case 'OPEN_EXTENSION_SETTINGS': {
      await chrome.runtime.openOptionsPage();
      return { success: true } as ExtensionResponse;
    }

    case 'PAUSE_COMPUTER_USE':
    case 'RESUME_COMPUTER_USE': {
      const takeoverMessage = message as ComputerUseTakeoverMessage;
      const lease =
        typeof takeoverMessage.runId === 'string'
          ? computerUseRuns.get(takeoverMessage.runId)
          : null;
      if (!lease || lease.runId !== takeoverMessage.runId) {
        return {
          success: false,
          running: lease !== null,
          error: `${takeoverMessage.type}: run ownership no longer matches`,
        } as ExtensionResponse;
      }
      if (takeoverMessage.type === 'PAUSE_COMPUTER_USE') {
        void handComputerUseTabToUser(lease, t('cuTakeoverByUserReason')).catch(() => undefined);
        return {
          success: true,
          running: true,
          runId: lease.runId,
          runGeneration: lease.generation,
        } as ExtensionResponse;
      }
      let handedBackUrl: string | undefined;
      try {
        handedBackUrl = (await chrome.tabs.get(lease.tabId)).url;
      } catch {
        handedBackUrl = undefined;
      }
      if (!computerUseRuns.isCurrent(lease)) {
        return { success: true, running: false } as ExtensionResponse;
      }
      const handedBackPlan = handedBackUrl
        ? await planSiteAccessForUrl(handedBackUrl, 'act', {
            servedFromLocalAddress:
              (await servedAddressOfMainDocument(lease.tabId, handedBackUrl)) === 'local',
            task: lease.siteTask,
          }).catch(() => null)
        : null;
      if (!computerUseRuns.isCurrent(lease)) {
        return { success: true, running: false } as ExtensionResponse;
      }
      // The user has the page back: where they left it is decided by the same site rules as
      // anywhere else, and a site that needs its one approval is asked about now.
      let stoppedFor: ComputerUseCancellationReason | null = null;
      if (!handedBackUrl || !handedBackPlan) stoppedFor = 'site_access_withdrawn';
      else if (handedBackPlan.action === 'deny')
        stoppedFor =
          handedBackPlan.denial === 'account'
            ? 'site_access_withdrawn'
            : handedBackPlan.denial === 'blocked-by-user'
              ? 'site_blocked_by_user'
              : handedBackPlan.denial === 'policy'
                ? 'site_blocked_by_policy'
                : 'site_local_page';
      else if (handedBackPlan.action === 'needs-approval') stoppedFor = 'site_not_approved';
      else if (handedBackPlan.action === 'ask') {
        try {
          if (await askLeaseSiteApproval(lease, handedBackUrl)) {
            await rememberLeaseSiteApproval(handedBackUrl);
          } else stoppedFor = 'site_declined';
        } catch {
          stoppedFor = 'site_declined';
        }
        if (!computerUseRuns.isCurrent(lease)) {
          return { success: true, running: false } as ExtensionResponse;
        }
      }
      if (stoppedFor !== null || !handedBackUrl) {
        cancelActiveComputerUseRun(stoppedFor ?? 'site_access_withdrawn', lease.runId);
        return { success: true, running: false } as ExtensionResponse;
      }
      computerUseRuns.commitTabIntent(lease, handedBackUrl);
      computerUseRuns.endTakeover(lease);
      watchComputerUseUserInput(lease.tabId, true);
      broadcastComputerUseForCurrentRun(lease, { type: 'AGI_CU_STATE', status: 'running' });
      return {
        success: true,
        running: true,
        runId: lease.runId,
        runGeneration: lease.generation,
      } as ExtensionResponse;
    }

    case 'CANCEL_COMPUTER_USE': {
      const cancelMessage = message as CancelComputerUseMessage;
      const rawExpectedRunId = cancelMessage.runId;
      if (
        rawExpectedRunId !== undefined &&
        (typeof rawExpectedRunId !== 'string' ||
          !COMPUTER_USE_RUN_ID_PATTERN.test(rawExpectedRunId))
      ) {
        return {
          success: false,
          running: computerUseRuns.size > 0 || computerUseStarts.getPending() !== null,
          error: 'CANCEL_COMPUTER_USE: invalid runId',
        } as ExtensionResponse;
      }
      const expectedRunId = rawExpectedRunId;
      if (!expectedRunId && activePairedBrowserCommand) {
        activePairedBrowserCommand.driver?.cancel(
          'The paired browser command was stopped by the user.',
        );
        activePairedBrowserCommand.controller.abort(
          new Error('The paired browser command was stopped by the user.'),
        );
      }
      const requestedReason = cancelMessage.reason;
      const reason: ComputerUseCancellationReason =
        requestedReason === 'account_changed' ||
        requestedReason === 'panel_closed' ||
        requestedReason === 'task_silent' ||
        requestedReason === 'user_cleared'
          ? requestedReason
          : 'user_stopped';

      // A named run (running, admitting or queued) stops alone; with no run named, a closed panel
      // stops the tasks of its window and any other caller stops every task.
      if (expectedRunId) {
        const run = computerUseRuns.get(expectedRunId);
        const pending = computerUseStarts.getPending(expectedRunId);
        const queuedPosition = computerUseSlots.position(expectedRunId);
        if (!run && !pending && queuedPosition === 0)
          return { success: true, running: false } as ExtensionResponse;
        if (
          reason === 'panel_closed' &&
          run?.windowId !== undefined &&
          cancelMessage.windowId !== run.windowId
        ) {
          return {
            success: false,
            running: true,
            error: 'CANCEL_COMPUTER_USE: the closed panel belongs to another window',
          } as ExtensionResponse;
        }
        computerUseSlots.withdraw(expectedRunId, new ComputerUseRunCancelledError(reason));
        const pendingCancelled = clearPendingComputerUseStart(expectedRunId);
        const cancelled = cancelActiveComputerUseRun(reason, expectedRunId);
        return {
          success: true,
          running: false,
          ...(cancelled || pendingCancelled || queuedPosition > 0 ? { runId: expectedRunId } : {}),
        } as ExtensionResponse;
      }
      const inWindow = (windowId: number | undefined): boolean =>
        reason !== 'panel_closed' ||
        cancelMessage.windowId === undefined ||
        windowId === undefined ||
        windowId === cancelMessage.windowId;
      if (reason !== 'panel_closed' || cancelMessage.windowId === undefined) {
        for (const queuedRunId of computerUseSlots.queued())
          computerUseSlots.withdraw(queuedRunId, new ComputerUseRunCancelledError(reason));
        clearPendingComputerUseStart();
      }
      const cancelledRuns = computerUseRuns
        .all()
        .filter((lease) => inWindow(lease.windowId))
        .map((lease) => cancelActiveComputerUseRun(reason, lease.runId)?.runId)
        .filter((runId): runId is string => typeof runId === 'string');
      return {
        success: true,
        running: computerUseRuns.size > 0,
        ...(cancelledRuns.length > 0 ? { runId: cancelledRuns[0], runIds: cancelledRuns } : {}),
      } as ExtensionResponse;
    }

    default: {
      let resolvedTabId = tabId;
      if (!resolvedTabId) {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        resolvedTabId = activeTab?.id;
      }

      if (!resolvedTabId) {
        return { success: false, error: 'No tab ID' } as ExtensionResponse;
      }

      return forwardToContentScript(resolvedTabId, message);
    }
  }
}

async function handleGetAccessibilityTree(tabId: number): Promise<ExtensionResponse> {
  try {
    const response = (await forwardToContentScript(tabId, {
      type: 'GET_ACCESSIBILITY_TREE',
    } as ExtensionMessage)) as unknown as { success?: boolean; data?: unknown };

    if (state.isNativeConnected && state.nativePort && response.success) {
      void sendNativeMessage({
        type: 'accessibility_tree',
        tab_id: tabId,
        tree: response.data,
      });
    }

    return response as ExtensionResponse;
  } catch (error) {
    logger.error('Failed to get accessibility tree', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to get accessibility tree',
    } as ExtensionResponse;
  }
}

/**
 * The worker owns the recording, so a page that loads a new document cannot
 * take the recorded steps with it. Options asks the worker, and the worker asks
 * the page whether it is still recording: a page that is not, or no longer
 * answers, has navigated, and the recording ends there with its steps kept.
 */
async function recordingRefusal(url: string | undefined): Promise<string | null> {
  await siteAllowlistReady;
  return recordingRefusalFor({
    origin: normalizeShortcutStartUrl(url),
    isAccountOrigin: isExtensionAccountOrigin,
    isBlocked: isUserBlockedSite,
    approvedByName: (origin) => isOriginApprovedForAutomation(origin, undefined),
    allSitesCovers: allSitesApprovalCovers,
  });
}

async function handleRecordingMessage(
  tabId: number,
  message: ExtensionMessage,
): Promise<ExtensionResponse> {
  if (message.type === 'SET_RECORDING_VALUE_CAPTURE') return forwardToContentScript(tabId, message);
  if (message.type === 'START_RECORDING') {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    const refusal = await recordingRefusal(tab?.url);
    if (refusal) return { success: false, error: refusal };
    const expectedOrigin = normalizeShortcutStartUrl(tab?.url);
    if (
      !expectedOrigin ||
      !(await beginRecordingSession(
        tabId,
        expectedOrigin,
        message.followPages === true,
        message.captureValues === true,
      ))
    )
      return { success: false, error: 'Only a web page can be recorded.' } as ExtensionResponse;
    const started = await forwardToContentScript(tabId, { ...message, expectedOrigin });
    if (!started?.success) await discardRecordingSession(tabId);
    return started;
  }
  const session = await readRecordingSession(tabId);
  if (message.type === 'STOP_RECORDING') {
    if (session?.state === 'recording') await forwardToContentScript(tabId, message);
    const ended = await endRecordingSession(tabId, 'stopped');
    return {
      success: true,
      recording: false,
      actions: ended?.actions ?? [],
      ...(ended?.state === 'navigated' ? { stoppedBy: 'navigation' } : {}),
    } as ExtensionResponse;
  }
  if (!session) return { success: true, recording: false, actions: [] } as ExtensionResponse;
  let current = session;
  if (session.state === 'recording') {
    const page = (await forwardToContentScript(tabId, message)) as { recording?: unknown };
    if (
      page?.recording !== true &&
      (!session.followPages ||
        (await recordingRefusal((await chrome.tabs.get(tabId).catch(() => null))?.url)))
    )
      current = (await endRecordingSession(tabId, 'navigated')) ?? session;
  }
  return {
    success: true,
    recording: current.state === 'recording',
    actions: current.actions,
    ...(current.state === 'navigated' ? { stoppedBy: 'navigation' } : {}),
  } as ExtensionResponse;
}

async function forwardShortcutSteps(
  tabId: number,
  message: ExtensionMessage,
  assertCurrent: () => void = () => undefined,
): Promise<ExtensionResponse> {
  if (message.type !== 'RUN_PAGE_ACTIONS' || !message.actions.some((action) => action.recordedPage))
    return forwardToContentScript(tabId, message);
  return replayRecordedPages(
    message,
    async () => (await chrome.tabs.get(tabId)).url,
    async (url) => !(await recordingRefusal(url)),
    (part) => forwardToContentScript(tabId, part),
    assertCurrent,
  );
}

async function forwardToContentScript(
  tabId: number,
  message: ExtensionMessage,
): Promise<ExtensionResponse> {
  try {
    const response = await withTimeout(
      chrome.tabs.sendMessage(tabId, message),
      CONTENT_SCRIPT_FORWARD_TIMEOUT_MS,
    );
    return response as ExtensionResponse;
  } catch (error) {
    logger.error('Failed to forward message to content script', error);
    return {
      success: false,
      error: error instanceof Error ? error.message : 'Failed to communicate with page',
    } as ExtensionResponse;
  }
}

async function notifyConnectionStatusChange(): Promise<void> {
  const statusPayload = {
    type: 'CONNECTION_STATUS_CHANGED',
    connected: state.isNativeConnected,
    status: state.connectionStatus,
  };

  chrome.runtime.sendMessage(statusPayload).catch(() => {});

  try {
    const tabs = await chrome.tabs.query({ discarded: false });

    for (const tab of tabs) {
      if (tab.id) {
        chrome.tabs.sendMessage(tab.id, statusPayload, () => {
          void chrome.runtime.lastError;
        });
      }
    }
  } catch (error) {
    logger.warn('Failed to notify tabs of connection change', error);
  }
}

const CONTEXT_MENU_ITEMS: ReadonlyArray<chrome.contextMenus.CreateProperties> = [
  { id: 'ask-agi-workforce', title: t('menuAskAgi'), contexts: ['selection'] },
  { id: 'send-selection-local', title: t('menuSendSelectionLocal'), contexts: ['selection'] },
  { id: 'explain-selection', title: t('menuExplainSelection'), contexts: ['selection'] },
  { id: 'translate-selection', title: t('menuTranslateSelection'), contexts: ['selection'] },
  { id: 'rewrite-selection', title: t('menuRewriteSelection'), contexts: ['editable'] },
  { id: 'ask-page', title: t('menuAskAboutPage'), contexts: ['page'] },
  { id: 'summarize-page', title: t('menuSummarizePage'), contexts: ['page'] },
  { id: 'add-to-tab-group', title: t('menuAddToTabGroup'), contexts: ['page'] },
];
const pendingChatWindowStamp = (tab: chrome.tabs.Tab) => ({
  tabId: tab.id,
  windowId: tab.windowId,
});

const pendingEditableCaptures = new Map<number, string>();

/**
 * Chrome keeps context menus across worker restarts, so rebuilding them on
 * every start duplicated the work and raced `create` against a `removeAll`
 * that had not settled. Install and update are the only times the set changes.
 */
async function rebuildContextMenus(): Promise<void> {
  if (!chrome.contextMenus?.removeAll || !chrome.contextMenus?.create) {
    logger.warn('contextMenus API unavailable; skipping context menu setup');
    return;
  }

  try {
    await chrome.contextMenus.removeAll();
  } catch (error) {
    logger.warn('contextMenus.removeAll failed', error);
    return;
  }

  for (const item of CONTEXT_MENU_ITEMS) {
    chrome.contextMenus.create(item, () => {
      if (chrome.runtime.lastError) {
        logger.warn(
          `contextMenus.create(${item.id ?? 'unknown'}) failed`,
          chrome.runtime.lastError.message,
        );
      }
    });
  }
}

function handleContextMenuClick(
  info: chrome.contextMenus.OnClickData,
  tab: chrome.tabs.Tab | undefined,
): void {
  if (!tab?.id) return;

  if (info.menuItemId === 'rewrite-selection') {
    const captureId = crypto.randomUUID();
    pendingEditableCaptures.set(tab.id, captureId);
    void openAssistantPanel({ tabId: tab.id, windowId: tab.windowId }).catch(() => {});
    void (async () => {
      try {
        if (info.pageUrl && tab.url !== info.pageUrl) throw new Error(t('spRewriteSelectAgain'));
        const credential = await getManagedCloudAuthContext();
        if (!credential || isRetiredManagedCloudOwner(credential.owner))
          throw new Error(t('spRewriteSignIn'));
        const target = await captureEditableTarget(
          tab,
          info.selectionText ?? '',
          credential.owner,
          () => !isRetiredManagedCloudOwner(credential.owner),
          info.frameId ? { id: info.frameId, url: info.frameUrl } : undefined,
        );
        if (pendingEditableCaptures.get(tab.id!) !== captureId) return;
        await chrome.storage.session.set({
          agi_pending_chat: {
            type: 'rewrite-selection',
            text: target.selectedText,
            url: target.url,
            tabId: target.tabId,
            target,
            windowId: tab.windowId,
            timestamp: Date.now(),
          },
        });
      } catch (error) {
        if (pendingEditableCaptures.get(tab.id!) !== captureId) return;
        const reason = sanitizePageText(
          error instanceof Error ? error.message : t('spRewriteSelectAgain'),
        ).slice(0, MAX_VALUE_LENGTH);
        showNotification(t('spRewriteUnavailable'), reason);
        void chrome.storage.session
          .set({
            agi_pending_chat: {
              type: 'rewrite-error',
              text: reason,
              url: tab.url ?? '',
              windowId: tab.windowId,
              timestamp: Date.now(),
            },
          })
          .catch(() => {});
      } finally {
        if (pendingEditableCaptures.get(tab.id!) === captureId)
          pendingEditableCaptures.delete(tab.id!);
      }
    })();
  } else if (info.menuItemId === 'ask-agi-workforce' && info.selectionText && tab.id) {
    void chrome.storage.session
      .set({
        agi_pending_chat: {
          type: 'ask-selection',
          text: info.selectionText,
          url: info.pageUrl ?? tab.url ?? '',
          ...(info.frameUrl ? { frameUrl: info.frameUrl } : {}),
          ...pendingChatWindowStamp(tab),
          timestamp: Date.now(),
        },
      })
      .catch((error: unknown) => {
        logger.warn('Failed to prepare selected browser context', error);
        showNotification(
          'Context unavailable',
          'The selected context was not attached. Try again.',
        );
      });
    void openAssistantPanel({ tabId: tab.id, windowId: tab.windowId }).catch(() => {});
  } else if (info.menuItemId === 'send-selection-local' && info.selectionText && tab.id) {
    try {
      const pending = createSelectionContextHandoff({
        selectedText: info.selectionText,
        pageUrl: info.pageUrl ?? tab.url ?? '',
        tabId: tab.id,
      });
      void chrome.storage.session
        .set({ [CONTEXT_HANDOFF_STORAGE_KEY]: pending })
        .catch((error: unknown) => {
          logger.warn('Failed to prepare selected-context handoff', error);
          showNotification(
            'Context handoff unavailable',
            'The selected context was not sent. Open the side panel and try again.',
          );
        });
      void openAssistantPanel({ tabId: pending.tabId, windowId: tab.windowId }).catch(
        (error: unknown) => {
          logger.warn('Failed to open selected-context preview', error);
          showNotification(
            'Context preview ready',
            'Open the AGI side panel to review and approve the selected context.',
          );
        },
      );
    } catch (error) {
      logger.warn('Rejected selected-context handoff', error);
      showNotification(
        'Context handoff unavailable',
        error instanceof Error ? error.message : 'The selected context was not sent.',
      );
    }
  } else if (info.menuItemId === 'explain-selection' && info.selectionText && tab.id) {
    chrome.storage.session
      .set({
        agi_pending_chat: {
          type: 'explain',
          text: info.selectionText,
          url: info.pageUrl ?? tab.url ?? '',
          ...(info.frameUrl ? { frameUrl: info.frameUrl } : {}),
          ...pendingChatWindowStamp(tab),
          timestamp: Date.now(),
        },
      })
      .catch((err) => {
        logger.warn('Failed to store pending chat (explain)', err);
      });
    openAssistantPanel({ tabId: tab.id, windowId: tab.windowId }).catch(() => {});
  } else if (info.menuItemId === 'translate-selection' && info.selectionText && tab.id) {
    chrome.storage.session
      .set({
        agi_pending_chat: {
          type: 'translate',
          text: info.selectionText,
          url: info.pageUrl ?? tab.url ?? '',
          ...(info.frameUrl ? { frameUrl: info.frameUrl } : {}),
          ...pendingChatWindowStamp(tab),
          timestamp: Date.now(),
        },
      })
      .catch((err) => {
        logger.warn('Failed to store pending chat (translate)', err);
      });
    openAssistantPanel({ tabId: tab.id, windowId: tab.windowId }).catch(() => {});
  } else if (info.menuItemId === 'ask-page' && tab.id) {
    chrome.storage.session
      .set({
        agi_pending_chat: {
          type: 'ask-page',
          text: '',
          url: info.pageUrl ?? '',
          ...pendingChatWindowStamp(tab),
          timestamp: Date.now(),
        },
      })
      .catch((err) => {
        logger.warn('Failed to store pending chat (ask about page)', err);
      });
    openAssistantPanel({ tabId: tab.id, windowId: tab.windowId }).catch(() => {});
  } else if (info.menuItemId === 'summarize-page' && tab.id) {
    chrome.storage.session
      .set({
        agi_pending_chat: {
          type: 'summarize',
          text: '',
          url: info.pageUrl ?? '',
          ...pendingChatWindowStamp(tab),
          timestamp: Date.now(),
        },
      })
      .catch((err) => {
        logger.warn('Failed to store pending chat (summarize)', err);
      });
    openAssistantPanel({ tabId: tab.id, windowId: tab.windowId }).catch(() => {});
  } else if (info.menuItemId === 'add-to-tab-group' && tab.id) {
    void ensureTabGroup(tab.id);
  }
}

chrome.contextMenus?.onClicked?.addListener(handleContextMenuClick);

chrome.action?.onClicked?.addListener((tab) => {
  void openAssistantPanel({ tabId: tab.id, windowId: tab.windowId }).catch((error: unknown) => {
    logger.warn('Opening the assistant from the toolbar failed', error);
  });
});

function releaseUnapprovedSiteAccess(): void {
  void releaseUnapprovedHostPermissions(chromeHostPermissionReconcileDeps(readUserSiteAllowlist))
    .then((released) => {
      if (released.length > 0)
        logger.info('Released site access that was allowed only once', { count: released.length });
    })
    .catch((error) => logger.warn('Site access could not be reconciled', error));
}

chrome.runtime.onStartup.addListener(releaseUnapprovedSiteAccess);

chrome.runtime.onInstalled.addListener((details) => {
  void rebuildContextMenus();
  releaseUnapprovedSiteAccess();
  if (details.reason !== 'install') return;
  void accountBoundary
    .startEmpty()
    .catch((error: unknown) => logger.warn('A new installation could not be put on record', error));
  void offerSidePanelOnInstall();
});

function sendNativeMessage(message: Record<string, unknown>): Promise<void> {
  return sendNativeRequest(message)
    .then(() => undefined)
    .catch((err: unknown) => {
      logger.warn('sendNativeMessage failed', err);
    });
}

chrome.tabs.onCreated.addListener((tab) => {
  if (computerUseRuns.size > 0) void noteTabCreated(tab);
});

chrome.tabs.onRemoved.addListener((tabId) => {
  forgetOpenedTabs(tabId);
  void servedAddresses.forgetTab(tabId);
  cancelInPagePrompts(tabId);
  void discardRecordingSession(tabId);
  const lease = computerUseRuns.forTab(tabId);
  if (lease) cancelActiveComputerUseRun('tab_removed', lease.runId);
  void taskSiteGrants.tabMoved(tabId);
  state.rateLimiter.reset(tabId);
  forgetPageWatchTab(tabId);
  webmcpToolsByTab.delete(tabId);
  webmcpNavigationGenerationByTab.delete(tabId);
});

// chrome.tabs.onUpdated takes no filter argument (the UpdateFilter overload is
// Firefox-only), so every favicon, title and audible change on every open tab
// reaches this listener. The first line is the cheapest possible answer for the
// common case: nothing is being driven and no tab's tools are cached.
chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (!hasWatchedTabWork()) return;
  const lease = computerUseRuns.forTab(tabId);
  // A task tab that moves is not a reason to end the task: the next action reads where the tab
  // is and decides from the site rules and who moved it (see resolveLeaseNavigation).
  if (lease?.tabId === tabId && changeInfo.status === 'complete') {
    watchComputerUseUserInput(tabId, true);
  }
  if (changeInfo.url !== undefined || changeInfo.status === 'loading') {
    suspendPageWatchForNavigation(tabId);
  }
  // Chrome reports 'loading' once the new document is the tab's own, and a reload carries no address:
  // the site is asked about again at once, so what the page does while it loads is recorded too.
  if (changeInfo.url !== undefined || changeInfo.status !== undefined) {
    void resumePageWatchAfterNavigation(tabId);
  }
  if (changeInfo.url === undefined && changeInfo.status !== 'loading') return;
  invalidateWebMCPToolsForNavigation(tabId);
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (changeInfo.url !== undefined) void taskSiteGrants.tabMoved(tabId, changeInfo.url);
});

chrome.commands.onCommand.addListener((command, tab) => {
  logger.debug('Command received', { command });

  switch (command) {
    case 'capture_page':
      captureCurrentPage();
      break;
    case STOP_AGENT_COMMAND:
      stopAgentFromShortcut(tab);
      break;
    case FOCUS_SIDE_PANEL_COMMAND:
      focusSidePanelFromShortcut(tab);
      break;
  }
});

/** The Stop shortcut: ends a running browser task as its on-page Stop does, and stops the reply. */
function stopAgentFromShortcut(tab?: chrome.tabs.Tab): void {
  // The task in the tab the person is on; with none there, every running task (it is the stop key).
  const here = typeof tab?.id === 'number' ? computerUseRuns.forTab(tab.id) : null;
  for (const lease of here ? [here] : computerUseRuns.all()) {
    cancelActiveComputerUseRun('user_stopped', lease.runId);
    watchComputerUseUserInput(lease.tabId, false);
  }
  void chrome.runtime.sendMessage({ type: STOP_ACTIVE_TURN_MESSAGE }).catch(() => undefined);
}

/**
 * The focus shortcut: opens the panel in the window the shortcut was pressed in and puts the cursor
 * in its composer. `sidePanel.open` is called first and synchronously, while the key press still
 * counts as the user's gesture.
 */
function focusSidePanelFromShortcut(tab: chrome.tabs.Tab | undefined): void {
  const opened =
    typeof tab?.id === 'number'
      ? openAssistantPanel({ tabId: tab.id, windowId: tab.windowId })
      : typeof tab?.windowId === 'number'
        ? openAssistantPanel({ windowId: tab.windowId })
        : Promise.reject(new Error('No window for the focus shortcut'));
  void chrome.storage.session
    .set({ [FOCUS_COMPOSER_STORAGE_KEY]: Date.now() })
    .catch(() => undefined);
  void opened
    .then(() => chrome.runtime.sendMessage({ type: FOCUS_COMPOSER_MESSAGE }))
    .catch(() => undefined);
}

async function captureCurrentPage(): Promise<void> {
  try {
    // The page is the one in front when the keys were pressed, not after the connection is made.
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!(await reachDesktopNow())) {
      showNotification(
        PAGE_CAPTURE_UNDELIVERED_TITLE,
        (await holdsDesktopPairing())
          ? PAGE_CAPTURE_DESKTOP_SILENT_MESSAGE
          : PAGE_CAPTURE_UNAVAILABLE_MESSAGE,
      );
      return;
    }

    if (!tab?.id) {
      logger.warn('No active tab found');
      return;
    }

    try {
      await authorizeBrowserToolTab(tab.id, { task: undefined });
    } catch (error) {
      showNotification(
        PAGE_CAPTURE_UNDELIVERED_TITLE,
        `${error instanceof Error ? error.message : PAGE_CAPTURE_SITE_NOT_APPROVED_MESSAGE} Nothing was captured.`,
      );
      return;
    }

    const tabId = tab.id;
    const dataUrl = await captureAdmittedTab(
      { id: tabId, windowId: tab.windowId, url: tab.url },
      {
        visibleTab: async (windowId) => (await chrome.tabs.query({ active: true, windowId }))[0],
        capture: (windowId) => chrome.tabs.captureVisibleTab(windowId, { format: 'png' }),
      },
    );
    if (dataUrl === null) {
      showNotification(PAGE_CAPTURE_UNDELIVERED_TITLE, PAGE_CAPTURE_TAB_CHANGED_MESSAGE);
      return;
    }
    await deliverPageCapture({
      send: () =>
        sendNativeRequest({
          type: NATIVE_PAGE_CAPTURE_MESSAGE,
          dataUrl,
          tabId,
          timestamp: Date.now(),
        }),
      readActionCount: async () => {
        const stats = await storageUtils.getItem<{ actionCount: number }>('stats', {
          actionCount: 0,
        });
        return stats?.actionCount ?? 0;
      },
      writeActionCount: (actionCount) => storageUtils.setItem('stats', { actionCount }),
      notify: showNotification,
      sent: { title: t('pageCaptureSentTitle'), message: t('pageCaptureSentMessage') },
    });
  } catch (error) {
    logger.error('Failed to capture page', error);
    showNotification(
      PAGE_CAPTURE_UNDELIVERED_TITLE,
      pageCaptureFailureMessage(error instanceof Error ? error.message : ''),
    );
  }
}

async function handleChatMessage(
  requested: Omit<ChatMessageMessage, 'owner'> & {
    owner?: ManagedCloudOwner;
  },
  _sender: chrome.runtime.MessageSender,
  delivery?: BackgroundChatDelivery,
  admissionSignal?: AbortSignal,
  scheduledTransport?: ScheduledTaskTransport,
): Promise<ChromeManagedChatResult> {
  if (admissionSignal?.aborted) {
    return scheduledTaskError('cancelled', 'The scheduled task was disabled or deleted.');
  }
  // Naming the account chat makes the server save the reply there. A temporary chat, which has no
  // local history, is not saved to the account and keeps its server chat id for context.
  const message =
    requested.historyConversationId && !(await readCloudMirroringEnabled())
      ? { ...requested, conversationId: undefined, assistantMessageId: undefined }
      : requested;
  const { clientInstanceId, id } = message;
  let streamKey: string;
  try {
    streamKey = createChromeManagedStreamKey(clientInstanceId, id);
  } catch {
    return {
      status: 'error',
      code: 'invalid_request',
      message: 'Invalid chat stream identifier.',
    };
  }
  const requestedOwner = message.owner ? normalizeManagedCloudOwner(message.owner) : null;
  if (requestedOwner && isRetiredManagedCloudOwner(requestedOwner)) {
    return scheduledTaskError(
      'auth_required',
      'The Managed Cloud account changed before this turn.',
    );
  }
  const credential = await getManagedCloudAuthContext();
  if (admissionSignal?.aborted) {
    return scheduledTaskError('cancelled', 'The scheduled task was disabled or deleted.');
  }
  if (
    !credential ||
    isRetiredManagedCloudOwner(credential.owner) ||
    (message.owner && !requestedOwner)
  ) {
    const result = {
      status: 'error',
      code: 'auth_required',
      message: 'Sign in to use AGI Cloud chat.',
    } as const;
    if (requestedOwner) {
      broadcastManagedChatChunk(requestedOwner, clientInstanceId, id, {
        text: '',
        done: true,
        error: '__AUTH_REQUIRED__',
      });
    }
    return result;
  }
  if (requestedOwner && !sameManagedCloudOwner(requestedOwner, credential.owner)) {
    const result = {
      status: 'error',
      code: 'auth_required',
      message: 'The Managed Cloud account changed before this turn started.',
    } as const;
    broadcastManagedChatChunk(requestedOwner, clientInstanceId, id, {
      text: '',
      done: true,
      error: '__AUTH_REQUIRED__',
    });
    return result;
  }
  const owner = credential.owner;
  if (message.conversationId && message.historyConversationId) {
    await flushQuestionBeforeTurn(owner, message.historyConversationId);
  }
  const broadcastChunk = (
    text: string,
    done: boolean,
    error?: string,
    routing?: ChatChunkMessage['routing'],
    activity?: Pick<ChatChunkMessage, 'agentEvent' | 'durableReplay' | 'cloudRun'>,
  ): void => {
    broadcastManagedChatChunk(owner, clientInstanceId, id, {
      text,
      done,
      error,
      routing,
      ...activity,
    });
  };

  if (activeChatStreams.has(streamKey)) {
    const result = {
      status: 'error',
      code: 'invalid_request',
      message: 'A stream with this identifier is already active.',
    } as const;
    broadcastChunk('', true, result.message);
    return result;
  }

  const activeStream: ActiveChatStream = {
    clientInstanceId,
    owner,
    token: credential.token,
    controller: new AbortController(),
    cancelRequested: false,
    cancelNotified: false,
    ...(delivery?.requestId ? { requestId: delivery.requestId } : {}),
    streamId: id,
    visibleText: '',
    ...(!delivery && message.historyConversationId
      ? { historyConversationId: message.historyConversationId }
      : {}),
    ...(message.assistantMessageId ? { assistantMessageId: message.assistantMessageId } : {}),
  };
  activeChatStreams.set(streamKey, activeStream);
  const abortForAdmission = (): void => {
    activeStream.cancelRequested = true;
    activeStream.controller.abort();
  };
  admissionSignal?.addEventListener('abort', abortForAdmission, { once: true });
  if (admissionSignal?.aborted) abortForAdmission();

  const transcript: string[] = [];
  const onStreamText = (text: string): void => {
    if (activeChatStreams.get(streamKey) !== activeStream) return;
    activeStream.visibleText += text;
    if (delivery && text) transcript.push(text);
    publishManagedChatChunk(streamKey, activeStream, id, { text, done: false });
  };
  const settleClosedPanelTurn = async (
    errorText?: string,
    errorCode?: Extract<ChromeManagedChatResult, { status: 'error' }>['code'],
  ): Promise<void> => {
    const conversationId = activeStream.historyConversationId;
    // The reply ended here, and only this worker saw how: its answer or its failure is saved as
    // an open panel would have shown it. Its stored run reference cannot replay that ending: a
    // reply that ran a browser step continued past it. A durable run cancelled here was ended by
    // whoever cancelled it (Stop, an account change, or a reopened panel). With the panel closed, a
    // durable run whose connection broke may still be going in AGI Cloud and is left for the
    // reopened panel to resume; a panel that only shows another chat sees its failure as it was.
    const durable = activeStream.cloudRun?.detachable === true;
    if (
      !activeStream.panelDetached ||
      activeStream.cancelRequested ||
      !conversationId ||
      (durable && errorCode === 'cancelled') ||
      (durable &&
        activeStream.panelGone === true &&
        errorText !== undefined &&
        (errorCode === undefined || DURABLE_RUN_UNSETTLED_FAILURES.has(errorCode)))
    )
      return;
    const content = activeStream.visibleText ?? '';
    const failure = errorText ?? (content.trim() ? undefined : t('spEmptyResponse'));
    activeStream.settlement = settleDetachedAssistantTurn(owner, conversationId, {
      content,
      ...(failure ? { errorText: failure } : {}),
      ...(activeStream.assistantMessageId
        ? { cloudMessageId: activeStream.assistantMessageId }
        : {}),
      ...(activeStream.cloudRun ? { cloudAgentRun: { ...activeStream.cloudRun } } : {}),
    })
      .then(() => undefined)
      .catch((error) => {
        logger.warn('The reply of a closed side panel could not be saved', error);
      });
    await activeStream.settlement;
  };
  let backgroundDeliveryAttempted = false;
  let backgroundDeliveryFailure: string | null = null;
  const deliverBackgroundResult = async (
    routing?: ChromeManagedChatResult['routing'],
  ): Promise<string | null> => {
    if (backgroundDeliveryAttempted) return backgroundDeliveryFailure;
    if (!delivery) return null;
    const answer = transcript.join('');
    if (!answer.trim()) return null;
    backgroundDeliveryAttempted = true;
    try {
      const stored = await recordBackgroundChatResult(
        delivery,
        owner,
        answer,
        routing
          ? {
              selectedModel:
                delivery.kind === 'shortcut' ? (message.modelSelection ?? 'auto') : 'auto',
              currentModelKey: routing.modelKey,
            }
          : undefined,
        routing?.answeredModel ?? routing?.modelKey,
      );
      if (!stored) {
        const message = 'The background answer could not be proven durable.';
        logger.error(message);
        backgroundDeliveryFailure = message;
        return backgroundDeliveryFailure;
      }
      return null;
    } catch (error) {
      logger.error('Failed to persist background chat result', error);
      backgroundDeliveryFailure = 'The background answer could not be persisted.';
      return backgroundDeliveryFailure;
    }
  };

  try {
    const browserContext =
      message.browserContext === undefined
        ? undefined
        : await readCallerBrowserContext(message.browserContext, () => {
            if (
              !isCurrentManagedCloudOperation(activeChatStreams.get(streamKey), activeStream) ||
              isRetiredManagedCloudOwner(owner)
            )
              throw new DOMException('This browser task is no longer current.', 'AbortError');
            activeStream.controller.signal.throwIfAborted();
          });
    // An observation travels only with the browser context that owns it. A turn that arrives with an
    // observation and no context (a plan with no browser tools) is answered about the page without it.
    const browserObservation = admitFormObservation(message.browserObservation, browserContext);
    const conversationContext = !delivery
      ? await captureCallerConversationContext(
          owner,
          message.historyConversationId,
          message.conversationId,
          () => {
            if (
              !isCurrentManagedCloudOperation(activeChatStreams.get(streamKey), activeStream) ||
              isRetiredManagedCloudOwner(owner)
            )
              throw new DOMException('This browser task is no longer current.', 'AbortError');
            activeStream.controller.signal.throwIfAborted();
          },
        )
      : undefined;
    let systemPrompt: string | undefined;
    const turnCarriesPage =
      (typeof message.pageContext === 'string' && message.pageContext.length > 0) ||
      isChatBrowserToolTier(message.browserToolTier) ||
      browserContext !== undefined;
    if (!delivery && turnCarriesPage) {
      try {
        const [activeTab] = await chrome.tabs.query({ active: true, currentWindow: true });
        const turnUrl = browserContext?.url ?? activeTab?.url;
        if (turnUrl) systemPrompt = getPlatformPrompt(turnUrl) ?? undefined;
      } catch {
        // Platform context is optional; inference remains Managed Cloud only.
      }
    }

    const chatTools = chatBrowserToolDefinitions(
      isChatBrowserToolTier(message.browserToolTier) ? message.browserToolTier : undefined,
      message.browserHistory === true,
    );
    const result = await executeChromeManagedChat(
      {
        id,
        ...(browserObservation ? { browserObservation } : {}),
        text: message.text,
        modelSelection: message.modelSelection,
        quickMode: message.quickMode,
        effort: message.effort,
        pageContext: message.pageContext,
        ...(typeof message.pageCount === 'number' &&
        Number.isSafeInteger(message.pageCount) &&
        message.pageCount > 1
          ? { pageCount: Math.min(message.pageCount, 10) }
          : {}),
        systemPrompt,
        ...(!delivery && turnCarriesPage ? { sidePanelPage: true as const } : {}),
        ...(!delivery && message.pageAccessNeeded === true
          ? { pageAccessNeeded: true as const }
          : {}),
        conversationHistory: message.conversationHistory,
        attachments: message.attachments,
        fileAttachments: message.fileAttachments,
        uploadedAttachments: message.uploadedAttachments,
        extendedThinking: message.extendedThinking,
        ...(message.workMode === 'agiwork' ? { workMode: 'agiwork' as const } : {}),
        ...(message.workMode === 'agiwork' && message.agiWorkPlan
          ? { agiWorkPlan: message.agiWorkPlan }
          : {}),
        ...(message.webSearch === false ? { webSearch: false } : {}),
        ...(message.research === true && message.workMode !== 'agiwork'
          ? { research: true as const }
          : {}),
        currentModelKey: message.currentModelKey,
        previousTaskType: message.previousTaskType,
        conversationId: message.conversationId,
        assistantMessageId: message.assistantMessageId,
        ...(message.memoryCommand ? { memoryCommand: message.memoryCommand } : {}),
        ...(message.skillName !== undefined ? { skillName: message.skillName } : {}),
        ...(!delivery && chatTools.length ? { tools: chatTools } : {}),
        ...(!delivery &&
        chatTools.length &&
        conversationContext &&
        browserContext?.documentId &&
        message.historyConversationId
          ? { callerToolContinuation: true }
          : {}),
        idempotencyKey: delivery?.requestId,
        completionMode: delivery ? 'unattended' : 'interactive',
        signal: activeStream.controller.signal,
      },
      {
        ...createChromeManagedChatDependencies(onStreamText, {
          onCodeExecution: (chunk) =>
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              codeExecution: chunk.execution,
            }),
          onRouting: async (routing) => {
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              routing,
            });
            await delivery?.onRouting?.(routing);
          },
          onAgentEvent: (chunk) =>
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              agentEvent: chunk.envelope,
              ...(chunk.durableReplay ? { durableReplay: true } : {}),
            }),
          onApprovalActions: (approvalActions) =>
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              approvalActions,
            }),
          onGeneratedFiles: (chunk) =>
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              generatedFiles: chunk.files,
            }),
          onInteractiveCard: (chunk) =>
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              interactiveCard: chunk.card,
            }),
          onSources: (chunk) =>
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              sources: { citations: chunk.citations, results: chunk.results },
            }),
          onRunReference: async (cloudRun) => {
            if (activeChatStreams.get(streamKey) !== activeStream) return;
            activeStream.cloudRun = { ...cloudRun };
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              cloudRun,
            });
            await delivery?.onRunReference?.(cloudRun);
          },
          onQuotaWarning: (quotaWarning) =>
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              quotaWarning,
            }),
          onWorkWithheld: () =>
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              workWithheld: true,
            }),
          beforeCallerAction: async (checkpoint, call) => {
            const saved = await readChromeCallerToolCustody(owner, checkpoint.run_id, () => {
              activeStream.controller.signal.throwIfAborted();
              if (
                !isCurrentManagedCloudOperation(activeChatStreams.get(streamKey), activeStream) ||
                isRetiredManagedCloudOwner(owner)
              )
                throw new Error('The browser task owner changed.');
            });
            if (!saved) throw new Error('The original browser admission is unavailable.');
            await assertOwnedCallerBrowserAction(
              saved,
              checkpoint,
              message.historyConversationId,
              streamKey,
              activeStream,
              id,
              callerCallScope(call),
            ).catch((error: unknown) => {
              throw callerGateFailure(error);
            });
          },
          onToolHandoff: async (calls, checkpoint) => {
            if (!isCurrentManagedCloudOperation(activeChatStreams.get(streamKey), activeStream))
              return { status: 'cancelled' };
            // Whatever path a call took to get here, nothing reaches the page before the user has
            // agreed to AGI working on websites. The custody gate asks the same on its own path.
            if (!(await sitesApprovedForTools(id, browserContext?.url)))
              return {
                status: 'resolved',
                results: unansweredToolResults(calls, t('spAllSitesNeededNext')),
              };
            return requestChatToolHandoff(activeStream, id, calls, checkpoint);
          },
        }),
        ...(!delivery && chatTools.length
          ? {
              callerCustody: createChromeCallerToolCustody(
                {
                  owner,
                  clientInstanceId,
                  streamId: id,
                  ...(browserContext ? { browserContext } : {}),
                  ...(conversationContext ? { conversationContext } : {}),
                  ...(message.historyConversationId
                    ? { historyConversationId: message.historyConversationId }
                    : {}),
                  ...(_sender?.documentId ? { originatingDocumentId: _sender.documentId } : {}),
                },
                () => {
                  if (
                    !isCurrentManagedCloudOperation(
                      activeChatStreams.get(streamKey),
                      activeStream,
                    ) ||
                    isRetiredManagedCloudOwner(owner)
                  )
                    throw new DOMException('This browser task is no longer current.', 'AbortError');
                  activeStream.controller.signal.throwIfAborted();
                },
              ),
            }
          : {}),
        ...(scheduledTransport
          ? {
              streamChat: (...args: Parameters<typeof streamFreeChat>) => {
                const [messages, token, options] = args;
                return streamFreeChat(messages, token, {
                  ...(options && 'aborted' in options ? { signal: options } : options),
                  fetchImpl: scheduledTransport.fetch,
                });
              },
              getModelAccess: async (token: string, signal?: AbortSignal) => {
                await scheduledTransport.beforeModelAccess();
                return getManagedModelAccess(token, signal);
              },
            }
          : {}),
        getAuthToken: async () => {
          activeStream.controller.signal.throwIfAborted();
          if (activeChatStreams.get(streamKey) !== activeStream)
            throw new Error('This Managed Cloud turn is no longer current.');
          const current = await getManagedCloudAuthContext();
          activeStream.controller.signal.throwIfAborted();
          if (
            !current ||
            activeChatStreams.get(streamKey) !== activeStream ||
            isRetiredManagedCloudOwner(current.owner) ||
            !sameManagedCloudOwner(current.owner, owner)
          )
            throw new Error('The Managed Cloud account changed before this turn.');
          activeStream.token = current.token;
          return current.token;
        },
      },
    );

    if (result.status === 'success') {
      await settleClosedPanelTurn();
      if (!activeStream.cancelNotified) {
        publishManagedChatChunk(streamKey, activeStream, id, {
          text: '',
          done: true,
          routing: result.routing,
        });
      }
      const deliveryFailure = await deliverBackgroundResult(result.routing);
      if (deliveryFailure) return scheduledTaskError('server_error', deliveryFailure);
      return result;
    }

    await settleClosedPanelTurn(result.message, result.code);
    if (!activeStream.cancelNotified) {
      activeStream.cancelNotified = true;
      // A spent allowance still needs the account panel refreshed, but the
      // sentence the gateway wrote says whose limit it is and this one did
      // not, so the refresh is keyed off the code and the message survives.
      const visibleError = result.code === 'auth_required' ? '__AUTH_REQUIRED__' : result.message;
      publishManagedChatChunk(streamKey, activeStream, id, {
        text: '',
        done: true,
        error: visibleError,
        errorCode: result.code,
        ...(result.retryAfterSeconds !== undefined
          ? { errorRetryAfterSeconds: result.retryAfterSeconds }
          : {}),
        ...(result.requestId !== undefined ? { errorRequestId: result.requestId } : {}),
        ...(result.quota ? { errorQuota: result.quota } : {}),
        ...(result.routing ? { routing: result.routing } : {}),
      });
    }
    const deliveryFailure = await deliverBackgroundResult(result.routing);
    if (result.code === 'auth_required') {
      await invalidateRejectedManagedCloudCredential(activeStream);
    }
    if (deliveryFailure) return scheduledTaskError('server_error', deliveryFailure);
    return result;
  } catch (error) {
    if (error instanceof ScheduledTaskTransportControl) throw error;
    const deliveryFailure = await deliverBackgroundResult();
    // Whatever threw here is this extension's own fault, and its words name a
    // module or a browser API rather than anything a reader can act on.
    const messageText = deliveryFailure ?? 'AGI Cloud chat failed on this device. Try again.';
    const result = {
      status: 'error',
      code: 'server_error',
      message: messageText,
    } as const;
    await settleClosedPanelTurn(messageText);
    if (!activeStream.cancelNotified) {
      activeStream.cancelNotified = true;
      publishManagedChatChunk(streamKey, activeStream, id, {
        text: '',
        done: true,
        error: messageText,
        errorCode: result.code,
      });
    }
    logger.error('handleChatMessage error', error);
    return result;
  } finally {
    admissionSignal?.removeEventListener('abort', abortForAdmission);
    releaseChatStream(streamKey, activeStream);
  }
}

/**
 * Hands a reply that kept running with no panel to the panel that asked to resume it: the panel is
 * told the reply's own id, and the browser steps still waiting on a panel are sent to it again.
 */
function reattachChatStream(
  streamKey: string,
  active: ActiveChatStream,
  clientInstanceId: string,
  requestedId: string,
): void {
  const streamId = active.streamId!;
  const handoffs = adoptPendingChatToolHandoffs(active, streamId, clientInstanceId);
  try {
    adoptedChatStreamKeys.set(createChromeManagedStreamKey(clientInstanceId, streamId), streamKey);
  } catch {
    return;
  }
  active.clientInstanceId = clientInstanceId;
  active.panelDetached = false;
  active.panelGone = false;
  syncDetachedChatHeartbeat();
  syncBrowserStepWaitingBadge();
  void broadcastManagedChatChunk(active.owner, clientInstanceId, requestedId, {
    text: '',
    done: false,
    continuesAs: streamId,
  }).then(() => {
    for (const handoff of handoffs)
      void chrome.runtime
        .sendMessage({
          type: 'CHAT_TOOL_HANDOFF',
          owner: active.owner,
          clientInstanceId,
          id: streamId,
          ...handoff,
        })
        .catch(() => undefined);
  });
}

async function handleResumeChatRun(message: ResumeChatRunMessage): Promise<void> {
  const { clientInstanceId, id } = message;
  let streamKey: string;
  try {
    streamKey = createChromeManagedStreamKey(clientInstanceId, id);
  } catch {
    return;
  }
  const routing =
    message.routing === undefined
      ? undefined
      : normalizeChromeManagedRoutingMetadata(message.routing);
  if (message.routing !== undefined && !routing) {
    broadcastManagedChatChunk(message.owner, clientInstanceId, id, {
      text: '',
      done: true,
      error: 'Invalid Managed Cloud routing metadata.',
    });
    return;
  }
  const credential = await getManagedCloudAuthContext();
  if (
    !credential ||
    isRetiredManagedCloudOwner(message.owner) ||
    isRetiredManagedCloudOwner(credential.owner) ||
    !sameManagedCloudOwner(credential.owner, message.owner)
  ) {
    broadcastManagedChatChunk(message.owner, clientInstanceId, id, {
      text: '',
      done: true,
      error: '__AUTH_REQUIRED__',
    });
    return;
  }

  for (const [detachedKey, detached] of activeChatStreams) {
    if (
      detached.panelDetached &&
      detached.cloudRun?.runId === message.cloudRun.runId &&
      sameManagedCloudOwner(detached.owner, credential.owner)
    ) {
      // The reply is still running here: the panel that asked follows it. Resuming the run from the
      // server instead would end this copy while it waits on a step only a panel can answer.
      if (!detached.settlement && detached.streamId) {
        reattachChatStream(detachedKey, detached, clientInstanceId, id);
        return;
      }
      detached.controller.abort();
      releaseChatStream(detachedKey, detached);
    }
  }
  if (activeChatStreams.has(streamKey)) {
    broadcastManagedChatChunk(message.owner, clientInstanceId, id, {
      text: '',
      done: true,
      error: 'This AGI Cloud run is already active.',
    });
    return;
  }

  const activeStream: ActiveChatStream = {
    clientInstanceId,
    owner: credential.owner,
    token: credential.token,
    controller: new AbortController(),
    cancelRequested: false,
    cancelNotified: false,
    cloudRun: { ...message.cloudRun },
    streamId: id,
    ...(message.historyConversationId
      ? { historyConversationId: message.historyConversationId }
      : {}),
  };
  activeChatStreams.set(streamKey, activeStream);

  await resumeOwnedManagedRun(message, streamKey, activeStream, routing ?? undefined);
}

async function assertOwnedCallerBrowserAction(
  saved: NonNullable<Awaited<ReturnType<typeof readChromeCallerToolCustody>>>,
  checkpoint: CallerToolContinuation,
  historyConversationId: string | undefined,
  streamKey: string,
  active: ActiveChatStream,
  freshStreamId?: string,
  scope: SiteAccessScope = 'act',
): Promise<void> {
  const assertCurrent = () => {
    active.controller.signal.throwIfAborted();
    if (
      !isCurrentManagedCloudOperation(activeChatStreams.get(streamKey), active) ||
      isRetiredManagedCloudOwner(active.owner)
    )
      throw new Error('The browser task owner changed.');
  };
  const browserContext = saved.currentBrowserContext ?? saved.binding.browserContext;
  // A page admitted on a site without Chrome access has no document identity yet, because it
  // could not be read. Reading it must still reach the prompt that asks for that access.
  if (!browserContext || (scope === 'act' && !browserContext.documentId))
    throw new Error('The original browser document could not be recovered.');
  await assertCallerConversationAuthority(
    saved.binding,
    historyConversationId,
    () =>
      isCurrentManagedCloudOperation(activeChatStreams.get(streamKey), active) &&
      !isRetiredManagedCloudOwner(active.owner),
    active.controller.signal,
  );
  await assertChromeManagedCallerRun(
    checkpoint,
    { requestId: saved.requestId, conversationId: saved.binding.conversationContext!.id },
    {
      getAuthToken: async () => {
        assertCurrent();
        const current = await getManagedCloudAuthContext();
        assertCurrent();
        if (!current || !sameManagedCloudOwner(current.owner, active.owner)) return null;
        active.token = current.token;
        return current.token;
      },
    },
    active.controller.signal,
  );
  const reading = scope === 'read';
  const taskTabIds = [browserContext.tabId, ...(saved.taskTabs ?? []).map((tab) => tab.tabId)];
  const readPage = () =>
    reading
      ? assertCallerReadPage(browserContext, assertCurrent)
      : assertCallerActionPage(browserContext, taskTabIds, assertCurrent).then(() => undefined);
  const authorize = () =>
    reading
      ? authorizeBrowserReadTab(browserContext.tabId)
      : authorizeBrowserToolTab(browserContext.tabId, { task: active.streamId });
  await readPage();
  let authorized;
  try {
    authorized = await authorize();
  } catch (error) {
    if (!(error instanceof BrowserSitePermissionRequired)) throw error;
    if (!freshStreamId) throw new CallerToolCustodyError(error.message);
    assertCurrent();
    let reply: unknown;
    // The site asked about is the one the tab is on now, not the one the task began on.
    const liveTab = await chrome.tabs.get(browserContext.tabId).catch(() => undefined);
    assertCurrent();
    try {
      reply = await chrome.runtime.sendMessage({
        type: 'REQUEST_CALLER_SITE_ACCESS',
        clientInstanceId: active.clientInstanceId,
        owner: active.owner,
        id: freshStreamId,
        tabId: browserContext.tabId,
        url: liveTab?.url ?? browserContext.url,
        scope,
      });
    } catch {
      reply = undefined;
    }
    assertCurrent();
    const outcome = callerSiteAccessOutcome(reply, t('spSiteAccessDroppedNext'));
    if (!outcome.proceed)
      // Only a user who pressed Decline declined; every other ending has its own wording.
      throw new CallerToolCustodyError(outcome.message, {
        declinedByUser: outcome.declinedByUser,
      });
    await readPage();
    authorized = await authorize();
  }
  assertCurrent();
  // A read stays on the site it was asked about. An action is authorized for the site the tab is
  // on now (above) and is held back only if the document is not the one the model read.
  if (
    reading &&
    normalizeApprovedSiteOrigin(authorized.url) !== normalizeApprovedSiteOrigin(browserContext.url)
  )
    throw new Error('The original browser site changed.');
  await readPage();
}

async function resumeOwnedManagedRun(
  message: ResumeChatRunMessage,
  streamKey: string,
  activeStream: ActiveChatStream,
  routing?: Exclude<ReturnType<typeof normalizeChromeManagedRoutingMetadata>, null>,
): Promise<void> {
  const { clientInstanceId, id } = message;
  try {
    let savedCaller: Awaited<ReturnType<typeof readChromeCallerToolCustody>> = null;
    try {
      savedCaller = await readChromeCallerToolCustody(
        activeStream.owner,
        message.cloudRun.runId,
        () => {
          activeStream.controller.signal.throwIfAborted();
          if (
            activeChatStreams.get(streamKey) !== activeStream ||
            isRetiredManagedCloudOwner(activeStream.owner)
          )
            throw new Error('The Managed Cloud account changed.');
        },
      );
      if (savedCaller?.binding.historyConversationId)
        assertCallerConversationLink(savedCaller.binding, message.historyConversationId);
      if (savedCaller && (savedCaller.binding.conversationContext || savedCaller.step))
        await assertCallerConversationAuthority(
          savedCaller.binding,
          message.historyConversationId,
          () =>
            isCurrentManagedCloudOperation(activeChatStreams.get(streamKey), activeStream) &&
            !isRetiredManagedCloudOwner(activeStream.owner),
          activeStream.controller.signal,
        );
    } catch {
      if (activeStream.controller.signal.aborted) return;
      broadcastManagedChatChunk(message.owner, clientInstanceId, id, {
        text: '',
        done: true,
        error:
          'Saved browser recovery state could not be verified. No browser action was repeated.',
      });
      return;
    }

    if (routing) {
      publishManagedChatChunk(streamKey, activeStream, id, {
        text: '',
        done: false,
        routing,
      });
    }
    const getCurrentResumeToken = async (): Promise<string | null> => {
      if (
        activeChatStreams.get(streamKey) !== activeStream ||
        activeStream.controller.signal.aborted
      )
        return null;
      const current = await getManagedCloudAuthContext();
      if (
        !current ||
        activeChatStreams.get(streamKey) !== activeStream ||
        !sameManagedCloudOwner(current.owner, activeStream.owner) ||
        isRetiredManagedCloudOwner(current.owner) ||
        activeStream.controller.signal.aborted
      )
        return null;
      activeStream.token = current.token;
      return current.token;
    };
    let visibleText = message.alreadyVisibleText;
    const replayPublicJournal = (
      onCallerCheckpoint?: (checkpoint: CallerToolContinuation) => void,
    ) =>
      resumeChromeManagedRun(
        {
          run: message.cloudRun,
          alreadyVisibleText: visibleText,
          ...(savedCaller ? { originalCallerToolNames: savedCaller.originalToolNames } : {}),
          signal: activeStream.controller.signal,
        },
        {
          getAuthToken: getCurrentResumeToken,
          onText: (text) => {
            visibleText += text;
            publishManagedChatChunk(streamKey, activeStream, id, { text, done: false });
          },
          ...(onCallerCheckpoint ? { onCallerCheckpoint } : {}),
          onAgentEvent: (agentEvent) =>
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              agentEvent,
              durableReplay: true,
            }),
          onApprovalActions: (approvalActions) =>
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              approvalActions,
            }),
          onRunReference: (cloudRun) => {
            if (activeChatStreams.get(streamKey) !== activeStream) return;
            activeStream.cloudRun = { ...cloudRun };
            publishManagedChatChunk(streamKey, activeStream, id, {
              text: '',
              done: false,
              cloudRun,
            });
          },
        },
      );
    const postReceipt = async (receipt: CallerToolResumeRequest) =>
      await executeChromeManagedCallerResume(
        {
          id,
          run: message.cloudRun,
          receipt: receipt,
          originalToolNames: savedCaller!.originalToolNames,
          signal: activeStream.controller.signal,
        },
        {
          ...createChromeManagedCallerResumeDependencies(() => undefined, {
            onCallerCheckpoint: () => undefined,
            onCodeExecution: (chunk) =>
              publishManagedChatChunk(streamKey, activeStream, id, {
                text: '',
                done: false,
                codeExecution: chunk.execution,
              }),
            onGeneratedFiles: (chunk) =>
              publishManagedChatChunk(streamKey, activeStream, id, {
                text: '',
                done: false,
                generatedFiles: chunk.files,
              }),
            onInteractiveCard: (chunk) =>
              publishManagedChatChunk(streamKey, activeStream, id, {
                text: '',
                done: false,
                interactiveCard: chunk.card,
              }),
            onSources: (chunk) =>
              publishManagedChatChunk(streamKey, activeStream, id, {
                text: '',
                done: false,
                sources: { citations: chunk.citations, results: chunk.results },
              }),
            onQuotaWarning: (quotaWarning) =>
              publishManagedChatChunk(streamKey, activeStream, id, {
                text: '',
                done: false,
                quotaWarning,
              }),
            onAgentEvent: (chunk) =>
              publishManagedChatChunk(streamKey, activeStream, id, {
                text: '',
                done: false,
                agentEvent: chunk.envelope,
                ...(chunk.durableReplay ? { durableReplay: true } : {}),
              }),
            onApprovalActions: (approvalActions) =>
              publishManagedChatChunk(streamKey, activeStream, id, {
                text: '',
                done: false,
                approvalActions,
              }),
            onRunReference: (cloudRun) => {
              if (activeChatStreams.get(streamKey) !== activeStream) return;
              activeStream.cloudRun = { ...cloudRun };
              publishManagedChatChunk(streamKey, activeStream, id, {
                text: '',
                done: false,
                cloudRun,
              });
            },
          }),
          getAuthToken: getCurrentResumeToken,
        },
      );
    let result:
      | Awaited<ReturnType<typeof resumeChromeManagedRun>>
      | Awaited<ReturnType<typeof executeChromeManagedCallerResume>> = { status: 'success' };
    const posted = new Set<number>();
    for (let step = 0; step <= MAX_CALLER_TOOL_STEPS; step += 1) {
      let checkpoint: CallerToolContinuation | undefined;
      result = await replayPublicJournal(
        savedCaller
          ? (value) => {
              checkpoint = value;
            }
          : undefined,
      );
      if (!checkpoint) break;
      if (step === MAX_CALLER_TOOL_STEPS || !savedCaller) {
        result = {
          status: 'error',
          code: 'server_error',
          message: 'The browser recovery step budget was exhausted.',
        };
        break;
      }
      try {
        const assertCurrent = () => {
          activeStream.controller.signal.throwIfAborted();
          if (
            !isCurrentManagedCloudOperation(activeChatStreams.get(streamKey), activeStream) ||
            isRetiredManagedCloudOwner(activeStream.owner)
          )
            throw new Error('The browser task owner changed.');
        };
        const current = await readChromeCallerToolCustody(
          activeStream.owner,
          message.cloudRun.runId,
          assertCurrent,
        );
        if (!current?.binding.historyConversationId)
          throw new Error('The original browser conversation could not be recovered.');
        savedCaller = current;
        const ready = async (call?: ToolCall) => {
          const latest = await readChromeCallerToolCustody(
            activeStream.owner,
            message.cloudRun.runId,
            assertCurrent,
          );
          if (!latest || latest.requestId !== current.requestId)
            throw new Error('The original browser admission changed.');
          await assertOwnedCallerBrowserAction(
            latest,
            checkpoint!,
            message.historyConversationId,
            streamKey,
            activeStream,
            undefined,
            callerCallScope(call),
          ).catch((error: unknown) => {
            throw callerGateFailure(error);
          });
        };
        if (posted.has(checkpoint.next_event_sequence))
          throw new Error(
            'The browser continuation was not acknowledged. Its receipt is retained.',
          );
        const receipt = await recoverCallerToolCheckpoint({
          saved: current,
          checkpoint,
          assertCurrent,
          beforeAction: ready,
          signal: activeStream.controller.signal,
          dispatch: async (calls, cursor) => {
            const latest = await readChromeCallerToolCustody(
              activeStream.owner,
              message.cloudRun.runId,
              assertCurrent,
            );
            const browserContext = latest?.currentBrowserContext ?? latest?.binding.browserContext;
            if (!latest || !browserContext?.documentId)
              throw new Error('The original browser document is unavailable.');
            return requestChatToolHandoff(activeStream, id, calls, cursor, {
              historyConversationId: current.binding.historyConversationId!,
              projectId: current.binding.conversationContext!.projectId,
              organizationId: current.binding.conversationContext!.organizationId,
              browserContext,
              ...(latest.browserObservation ? { observation: latest.browserObservation } : {}),
            });
          },
        });
        savedCaller = await readChromeCallerToolCustody(
          activeStream.owner,
          message.cloudRun.runId,
          assertCurrent,
        );
        posted.add(checkpoint.next_event_sequence);
        result = await postReceipt(receipt);
        if (result.status !== 'success') break;
      } catch (error) {
        result = {
          status: 'error',
          code: activeStream.controller.signal.aborted ? 'cancelled' : 'server_error',
          message:
            error instanceof Error
              ? error.message
              : 'The original browser task could not be recovered.',
        };
        break;
      }
    }
    if (result.status === 'success') {
      if (
        savedCaller?.step?.state === 'completed' &&
        activeStream.cloudRun?.state === 'completed'
      ) {
        try {
          await acknowledgeCompletedCallerRun(
            activeStream.owner,
            activeStream.cloudRun,
            savedCaller.step.cursor.next_event_sequence,
            () => {
              activeStream.controller.signal.throwIfAborted();
              if (
                activeChatStreams.get(streamKey) !== activeStream ||
                isRetiredManagedCloudOwner(activeStream.owner)
              )
                throw new Error('The browser recovery owner changed.');
            },
          );
        } catch {
          logger.warn('Completed browser recovery payload cleanup was deferred', {
            runId: message.cloudRun.runId,
          });
        }
      }

      publishManagedChatChunk(streamKey, activeStream, id, {
        text: '',
        done: true,
        ...(routing ? { routing } : {}),
        ...(activeStream.cloudRun ? { cloudRun: activeStream.cloudRun } : {}),
      });
      return;
    }
    const failure: Extract<
      Awaited<ReturnType<typeof executeChromeManagedCallerResume>>,
      { status: 'error' }
    > = result;
    if (!activeStream.cancelNotified) {
      activeStream.cancelNotified = true;
      publishManagedChatChunk(streamKey, activeStream, id, {
        text: '',
        done: true,
        error: result.code === 'auth_required' ? '__AUTH_REQUIRED__' : result.message,
        errorCode: result.code,
        ...(failure.retryAfterSeconds !== undefined
          ? { errorRetryAfterSeconds: failure.retryAfterSeconds }
          : {}),
        ...(failure.requestId !== undefined ? { errorRequestId: failure.requestId } : {}),
        ...(failure.quota ? { errorQuota: failure.quota } : {}),
        ...(routing ? { routing } : {}),
        ...(activeStream.cloudRun ? { cloudRun: activeStream.cloudRun } : {}),
      });
    }
    if (result.code === 'auth_required') {
      await invalidateRejectedManagedCloudCredential(activeStream);
    }
  } finally {
    releaseChatStream(streamKey, activeStream);
  }
}

async function handleResolveChatApproval(
  message: ResolveChatApprovalMessage | ResolveChatInputMessage,
): Promise<void> {
  const { clientInstanceId, id } = message;
  let streamKey: string;
  try {
    streamKey = createChromeManagedStreamKey(clientInstanceId, id);
  } catch {
    return;
  }
  const credential = await getManagedCloudAuthContext();
  if (
    !credential ||
    isRetiredManagedCloudOwner(message.owner) ||
    isRetiredManagedCloudOwner(credential.owner) ||
    !sameManagedCloudOwner(credential.owner, message.owner)
  ) {
    broadcastManagedChatChunk(message.owner, clientInstanceId, id, {
      text: '',
      done: true,
      error: '__AUTH_REQUIRED__',
    });
    return;
  }
  if (activeChatStreams.has(streamKey)) {
    broadcastManagedChatChunk(message.owner, clientInstanceId, id, {
      text: '',
      done: true,
      error: 'This AGI Cloud run is already active.',
    });
    return;
  }

  const activeStream: ActiveChatStream = {
    clientInstanceId,
    owner: credential.owner,
    token: credential.token,
    controller: new AbortController(),
    cancelRequested: false,
    cancelNotified: false,
    cloudRun: { ...message.cloudRun },
    streamId: id,
    ...(message.historyConversationId
      ? { historyConversationId: message.historyConversationId }
      : {}),
  };
  activeChatStreams.set(streamKey, activeStream);

  try {
    const assertCurrentResume = () => {
      if (
        !isCurrentManagedCloudOperation(activeChatStreams.get(streamKey), activeStream) ||
        isRetiredManagedCloudOwner(activeStream.owner)
      )
        throw new DOMException('This browser task is no longer current.', 'AbortError');
      activeStream.controller.signal.throwIfAborted();
    };
    const savedCaller = await readChromeCallerToolCustody(
      activeStream.owner,
      message.cloudRun.runId,
      assertCurrentResume,
    );
    if (savedCaller?.terminal || savedCaller?.step?.state === 'in_flight')
      throw new Error(
        'This browser task has finished or has an uncertain action. Open its saved result before continuing.',
      );
    if (savedCaller && (savedCaller.binding.conversationContext || savedCaller.step))
      await assertCallerConversationAuthority(
        savedCaller.binding,
        message.historyConversationId,
        () =>
          isCurrentManagedCloudOperation(activeChatStreams.get(streamKey), activeStream) &&
          !isRetiredManagedCloudOwner(activeStream.owner),
        activeStream.controller.signal,
      );
    let visibleText = message.alreadyVisibleText ?? '';
    let browserPending = false;
    const onText = (text: string) => {
      visibleText += text;
      publishManagedChatChunk(streamKey, activeStream, id, { text, done: false });
    };
    const callbacks: ChromeManagedResumeCallbacks = {
      ...(savedCaller
        ? {
            onCallerCheckpoint: () => {
              browserPending = true;
            },
          }
        : {}),
      onCodeExecution: (chunk) =>
        publishManagedChatChunk(streamKey, activeStream, id, {
          text: '',
          done: false,
          codeExecution: chunk.execution,
        }),
      onAgentEvent: (chunk) =>
        publishManagedChatChunk(streamKey, activeStream, id, {
          text: '',
          done: false,
          agentEvent: chunk.envelope,
          ...(chunk.durableReplay ? { durableReplay: true } : {}),
        }),
      onApprovalActions: (approvalActions) =>
        publishManagedChatChunk(streamKey, activeStream, id, {
          text: '',
          done: false,
          approvalActions,
        }),
      onGeneratedFiles: (chunk) =>
        publishManagedChatChunk(streamKey, activeStream, id, {
          text: '',
          done: false,
          generatedFiles: chunk.files,
        }),
      onInteractiveCard: (chunk) =>
        publishManagedChatChunk(streamKey, activeStream, id, {
          text: '',
          done: false,
          interactiveCard: chunk.card,
        }),
      onSources: (chunk) =>
        publishManagedChatChunk(streamKey, activeStream, id, {
          text: '',
          done: false,
          sources: { citations: chunk.citations, results: chunk.results },
        }),
      onRunReference: (cloudRun) => {
        if (activeChatStreams.get(streamKey) !== activeStream) return;
        activeStream.cloudRun = { ...cloudRun };
        publishManagedChatChunk(streamKey, activeStream, id, {
          text: '',
          done: false,
          cloudRun,
        });
      },
      onQuotaWarning: (quotaWarning) =>
        publishManagedChatChunk(streamKey, activeStream, id, {
          text: '',
          done: false,
          quotaWarning,
        }),
    };
    const getResumeToken = async () => {
      assertCurrentResume();
      const current = await getManagedCloudAuthContext();
      assertCurrentResume();
      if (!current || !sameManagedCloudOwner(current.owner, activeStream.owner)) return null;
      activeStream.token = current.token;
      return current.token;
    };
    const result =
      message.type === 'RESOLVE_CHAT_INPUT'
        ? await executeChromeManagedToolInput(
            {
              id,
              run: message.cloudRun,
              ...(savedCaller ? { originalCallerToolNames: savedCaller.originalToolNames } : {}),
              toolInputs: message.toolInputs,
              signal: activeStream.controller.signal,
            },
            {
              ...createChromeManagedToolInputDependencies(onText, callbacks),
              getAuthToken: getResumeToken,
            },
          )
        : await executeChromeManagedApproval(
            {
              id,
              run: message.cloudRun,
              ...(savedCaller ? { originalCallerToolNames: savedCaller.originalToolNames } : {}),
              toolApprovals: message.toolApprovals,
              ...(typeof message.guidance === 'string' ? { guidance: message.guidance } : {}),
              signal: activeStream.controller.signal,
            },
            {
              ...createChromeManagedApprovalDependencies(onText, callbacks),
              getAuthToken: getResumeToken,
            },
          );

    if (result.status === 'success' && browserPending) {
      await resumeOwnedManagedRun(
        {
          type: 'RESUME_CHAT_RUN',
          owner: activeStream.owner,
          clientInstanceId,
          id,
          historyConversationId: message.historyConversationId,
          cloudRun: activeStream.cloudRun ?? message.cloudRun,
          alreadyVisibleText: visibleText,
        },
        streamKey,
        activeStream,
      );
      return;
    }
    if (result.status === 'success') {
      publishManagedChatChunk(streamKey, activeStream, id, {
        text: '',
        done: true,
        ...(activeStream.cloudRun ? { cloudRun: activeStream.cloudRun } : {}),
      });
      return;
    }
    if (!activeStream.cancelNotified) {
      activeStream.cancelNotified = true;
      publishManagedChatChunk(streamKey, activeStream, id, {
        text: '',
        done: true,
        error: result.code === 'auth_required' ? '__AUTH_REQUIRED__' : result.message,
        errorCode: result.code,
        ...(result.retryAfterSeconds !== undefined
          ? { errorRetryAfterSeconds: result.retryAfterSeconds }
          : {}),
        ...(result.requestId !== undefined ? { errorRequestId: result.requestId } : {}),
        ...(result.quota ? { errorQuota: result.quota } : {}),
        ...(activeStream.cloudRun ? { cloudRun: activeStream.cloudRun } : {}),
      });
    }
    if (result.code === 'auth_required') {
      await invalidateRejectedManagedCloudCredential(activeStream);
    }
  } catch (error) {
    if (!activeStream.cancelNotified) {
      activeStream.cancelNotified = true;
      publishManagedChatChunk(streamKey, activeStream, id, {
        text: '',
        done: true,
        error: error instanceof Error ? error.message : 'The saved run could not be continued.',
        errorCode: activeStream.controller.signal.aborted ? 'cancelled' : 'server_error',
        ...(activeStream.cloudRun ? { cloudRun: activeStream.cloudRun } : {}),
      });
    }
  } finally {
    releaseChatStream(streamKey, activeStream);
  }
}

function inPagePromptFailure(
  outcome: InPagePromptOutcome,
  message: string,
  retryable = false,
): InPagePromptResponse {
  return { success: false, outcome, message, retryable };
}

function mapInPagePromptFailure(
  result: Extract<ChromeManagedChatResult, { status: 'error' }>,
): InPagePromptResponse {
  switch (result.code) {
    case 'auth_required':
      return inPagePromptFailure('signed_out', 'Sign in to use AGI Managed Cloud.');
    case 'plan_required':
      return inPagePromptFailure('plan_required', result.message);
    case 'quota_exceeded':
      return inPagePromptFailure('quota_exceeded', result.message);
    case 'account_unavailable':
      return inPagePromptFailure('account_unavailable', result.message, true);
    case 'account_suspended':
      return inPagePromptFailure('account_unavailable', result.message);
    case 'terms_required':
      return inPagePromptFailure('terms_required', result.message);
    case 'rate_limited':
      return inPagePromptFailure(
        'rate_limited',
        streamFailureText(result.message, {
          ...(result.retryAfterSeconds !== undefined
            ? { retryAfterSeconds: result.retryAfterSeconds }
            : {}),
        }),
        true,
      );
    case 'cancelled':
      return inPagePromptFailure('cancelled', 'Request cancelled.');
    case 'invalid_request':
    case 'model_not_admitted':
    case 'model_refused':
    case 'policy_blocked':
      return inPagePromptFailure('request_rejected', result.message);
    default:
      return inPagePromptFailure('retryable_error', result.message, true);
  }
}

function cancelInPagePrompts(tabId: number, requestId?: string): void {
  for (const active of activeChatStreams.values()) {
    if (active.inPageTabId !== tabId) continue;
    if (requestId !== undefined && active.inPageRequestId !== requestId) continue;
    active.cancelRequested = true;
    active.controller.abort();
  }
}

function cancelInPagePromptsOnUnapprovedOrigins(): void {
  for (const active of activeChatStreams.values()) {
    if (active.inPageTabId === undefined) continue;
    if (active.inPageOrigin && isOriginApprovedForBrowserTasks(active.inPageOrigin, undefined))
      continue;
    active.cancelRequested = true;
    active.controller.abort();
  }
}

const MAX_CLOSED_IN_PAGE_REQUESTS = 50;
const closedInPageRequests = new Set<string>();

function handleInPagePromptPort(port: chrome.runtime.Port): void {
  if (!port.name.startsWith(IN_PAGE_PROMPT_PORT_PREFIX)) return;
  const tabId = port.sender?.tab?.id;
  if (port.sender?.id !== chrome.runtime.id || typeof tabId !== 'number') {
    port.disconnect();
    return;
  }
  const requestId = port.name.slice(IN_PAGE_PROMPT_PORT_PREFIX.length);
  port.onDisconnect.addListener(() => {
    closedInPageRequests.add(requestId);
    if (closedInPageRequests.size > MAX_CLOSED_IN_PAGE_REQUESTS) {
      const oldest = closedInPageRequests.values().next().value;
      if (oldest !== undefined) closedInPageRequests.delete(oldest);
    }
    cancelInPagePrompts(tabId, requestId);
  });
}

async function handleInPagePrompt(
  prompt: string,
  pageContext?: string,
  senderUrl?: string,
  senderTabId?: number,
  requestId?: string,
): Promise<InPagePromptResponse> {
  if (!prompt.trim()) {
    return inPagePromptFailure('request_rejected', 'Enter a question or choose a page action.');
  }
  if (requestId !== undefined && closedInPageRequests.has(requestId)) {
    return inPagePromptFailure('cancelled', 'Request cancelled.');
  }
  let credential: Awaited<ReturnType<typeof getManagedCloudAuthContext>>;
  try {
    credential = await getManagedCloudAuthContext();
  } catch (error) {
    return inPagePromptFailure(
      'account_unavailable',
      error instanceof Error ? error.message : 'Could not verify the AGI account.',
      true,
    );
  }
  if (!credential || isRetiredManagedCloudOwner(credential.owner)) {
    return inPagePromptFailure('signed_out', 'Sign in to use AGI Managed Cloud.');
  }
  const systemPrompt = senderUrl ? (getPlatformPrompt(senderUrl) ?? undefined) : undefined;

  let responseText = '';
  const id = `in_page:${crypto.randomUUID()}`;
  const streamKey = createChromeManagedStreamKey('in_page', id);
  const activeStream: ActiveChatStream = {
    clientInstanceId: 'in_page',
    owner: credential.owner,
    token: credential.token,
    controller: new AbortController(),
    cancelRequested: false,
    cancelNotified: false,
    ...(senderTabId !== undefined ? { inPageTabId: senderTabId } : {}),
    ...(senderUrl ? { inPageOrigin: originOfUrl(senderUrl) } : {}),
    ...(requestId !== undefined ? { inPageRequestId: requestId } : {}),
  };
  activeChatStreams.set(streamKey, activeStream);
  let result: ChromeManagedChatResult;
  try {
    result = await executeChromeManagedChat(
      {
        id,
        text: prompt,
        pageContext,
        modelSelection: 'auto',
        systemPrompt,
        completionMode: 'unattended',
        signal: activeStream.controller.signal,
      },
      {
        ...createChromeManagedChatDependencies(
          (chunk) => {
            if (activeChatStreams.get(streamKey) === activeStream) responseText += chunk;
          },
          {
            onRunReference: (cloudRun) => {
              if (activeChatStreams.get(streamKey) === activeStream) {
                activeStream.cloudRun = { ...cloudRun };
              }
            },
          },
        ),
        getAuthToken: async () => credential.token,
      },
    );
    if (result.status === 'error' && result.code === 'auth_required') {
      await invalidateRejectedManagedCloudCredential(activeStream);
    }
  } catch (error) {
    return inPagePromptFailure(
      'retryable_error',
      error instanceof Error ? error.message : 'AGI Managed Cloud request failed.',
      true,
    );
  } finally {
    releaseChatStream(streamKey, activeStream);
  }

  if (result.status === 'success') {
    return {
      success: true,
      text: responseText || 'AGI Managed Cloud completed the request without a text response.',
      provider: 'managed_cloud',
      modelSelection: 'auto',
    };
  }
  return mapInPagePromptFailure(result);
}

function isValidMessage(message: unknown): message is ExtensionMessage {
  if (typeof message !== 'object' || message === null) {
    return false;
  }

  const msg = message as Record<string, unknown>;
  return typeof msg['type'] === 'string';
}

initialize();
installBackgroundErrorReporting();
void flushAutomationAuditOutbox();
const deliverQueuedReports = (): void =>
  void flushFeedbackOutbox().catch((error) => logger.warn('Queued reports were not sent', error));
deliverQueuedReports();
const lostComputerUseRunRecovery = recoverLostComputerUseRun({
  stopInputWatch: (tabId) =>
    chrome.tabs.sendMessage(tabId, { type: 'AGI_CU_WATCH_INPUT', watching: false }),
  detachDebugger: (tabId) => chrome.debugger.detach({ tabId }),
  ungroupTab: ungroupLostComputerUseTab,
  announce: (marker) =>
    sendComputerUseLifecycle({
      type: 'AGI_CU_STATE',
      status: 'error',
      reason: WORKER_RESTARTED_REASON,
      runId: marker.runId,
      runGeneration: marker.runGeneration,
      tabId: marker.tabIds[marker.tabIds.length - 1],
    }),
}).catch((error) => {
  logger.warn('A browser task lost with the previous worker could not be cleaned up', error);
  return null;
});

// chrome.debugger.onDetach has to be attached in the worker's first turn: a
// user pressing Cancel on Chrome's debugging bar wakes a worker that would
// otherwise register the listener only once a run started.
ensureOnDetachListener();

for (const retired of RETIRED_ALARM_NAMES) {
  void chrome.alarms.clear(retired);
}

watchCloudMirroringEnabled();
void settleMaintenanceAlarm();
void sendChromeHeartbeatIfDue();
chrome.runtime.onConnect.addListener(() => {
  void sendChromeHeartbeatIfDue();
});

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === MAINTENANCE_ALARM || alarm.name === CONVERSATION_SYNC_RETRY_ALARM) {
    void settleMaintenanceAlarm();
    return;
  }

  if (alarm.name === FEEDBACK_OUTBOX_ALARM) {
    deliverQueuedReports();
    return;
  }

  if (alarm.name.startsWith(TASK_ALARM_PREFIX)) {
    const taskId = alarm.name.slice(TASK_ALARM_PREFIX.length);
    const expectedGeneration = scheduledTaskExecutions.generation(taskId);
    void loadScheduledTasks()
      .then(async (tasks) => {
        const task = tasks.find((t) => t.id === taskId);
        if (!task?.enabled) {
          // Chrome keeps an alarm until it is cleared, so a deleted or disabled
          // task went on waking the worker on its old period forever.
          await chrome.alarms.clear(alarm.name);
          return;
        }
        await executeScheduledTask(task, expectedGeneration);
      })
      .catch((err) => {
        logger.warn(`Failed to load/execute scheduled task ${taskId}`, err);
      });
  }
});

chrome.runtime.onSuspendCanceled.addListener(() => {
  _bgCtx.nativeSuspendInProgress = false;
});

chrome.runtime.onSuspend.addListener(() => {
  _bgCtx.nativeSuspendInProgress = true;
  clearNativeReconnectTimer();

  if (!state.nativePort) {
    return;
  }

  try {
    state.nativePort.disconnect();
  } catch (error) {
    logger.debug('Native disconnect on suspend failed', error);
  }
});
