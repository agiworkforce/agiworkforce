import type { Effort, InteractiveCard, RoutingTaskType } from '@agiworkforce/types';
import type { AgentEvent, AgentEventEnvelope } from '@agiworkforce/types/protocol';
import type {
  ManagedCloudAgentRunReference,
  GeneratedFileWire,
  ToolApprovalDecisionWire,
  ToolInputResponseWire,
  ManagedCloudChatAttachment,
} from '@agiworkforce/cloud-contracts';
import type { ManagedCloudOwner } from './features/cloud-bridge/managedCloudAuthority';
import type {
  ApprovalAction,
  ManagedChatSourcesDelta,
  ManagedCodeExecution,
  ManagedMemoryCommandTurn,
  ManagedQuotaBlock,
  ManagedQuotaWarningSignal,
} from './features/cloud-bridge/freeTrialClient';
import type { SiteToolEffect } from './features/tools/siteToolRegistry';
import type { ChatBrowserToolTier } from './features/computer-use/chatBrowserTools';
import type { ToolCall } from './features/computer-use/toolHandoff';
import type { ChatToolResult } from './features/computer-use/chatToolResults';
import type {
  BrowserUploadBinding,
  BrowserUploadedFileMetadata,
} from './features/computer-use/userFileUpload';
import type { BrowserSiteToolBinding } from './features/tools/browserAgentSiteTools';
import type { CallerBrowserContext } from './features/cloud-bridge/callerBrowserContext';
import type { ChatToolCursor } from './features/computer-use/chatToolResults';
import type { ContextHandoffDestinationId } from './features/context-handoff';
import type { FormFillPlan } from './features/content/formFillPlan';
import type { FormObservationReference } from './features/browser-tools/documentBridge';
import type { PageMetadata } from './page-metadata';

export type ConnectionStatus = 'connected' | 'disconnected' | 'connecting' | 'error';
export type NativeMessageType =
  | 'CAPTURE_SCREENSHOT'
  | 'CLICK'
  | 'TYPE'
  | 'GET_TEXT'
  | 'WAIT_FOR_SELECTOR'
  | 'GET_PAGE_INFO'
  | 'GET_CONNECTION_STATUS'
  | 'GET_CLOUD_AUTH_TOKEN'
  | 'MANAGED_CLOUD_AUTH_CHANGED'
  | 'RECONNECT_NATIVE'
  | 'UNPAIR_NATIVE'
  | 'CONNECTION_STATUS_CHANGED'
  | 'TAB_READY'
  | 'SYNC_PAGE_CONTEXT'
  | 'APPROVE_CONTEXT_HANDOFF'
  | 'CANCEL_CONTEXT_HANDOFF'
  | 'RUN_PAGE_ACTIONS'
  | 'AUTO_FILL_JOB_APPLICATION'
  | 'CHAT_MESSAGE'
  | 'CANCEL_STREAM'
  | 'RESUME_CHAT_RUN'
  | 'ADOPT_CHAT_TURN'
  | 'DETACH_CHAT_TURN'
  | 'RESOLVE_CHAT_APPROVAL'
  | 'RESOLVE_CHAT_INPUT'
  | 'RESOLVE_CHAT_TOOLS'
  | 'GRANT_SITE_ONCE'
  | 'REVOKE_SITE_ONCE'
  | 'CANCEL_COMPUTER_USE'
  | 'GET_COMPUTER_USE_STATE'
  | 'AGI_CU_APPROVE_REQUEST'
  | 'AGI_CU_APPROVE_RESPONSE'
  | 'PAUSE_COMPUTER_USE'
  | 'RESUME_COMPUTER_USE'
  | 'ADD_COMPUTER_USE_GUIDANCE'
  | 'AGI_CU_USER_INPUT'
  | 'AGI_CU_SHOW_ACTION'
  | 'AGI_CU_WATCH_INPUT'
  | 'IN_PAGE_PROMPT'
  | 'CANCEL_IN_PAGE_PROMPT'
  | 'OPEN_SIDE_PANEL'
  | 'OPEN_EXTENSION_SETTINGS'
  | 'GET_SIDE_PANEL_OPEN'
  | 'SIDE_PANEL_CLOSED'
  | 'GET_PAGE_ACCESS'
  | 'PAGE_ACCESS_CHANGED'
  | 'GET_AUTOFILL_PROFILE'
  | 'AUTHORIZE_SITE_TOOL_DESTINATION'
  | 'GET_ACCESSIBILITY_TREE'
  | 'START_RECORDING'
  | 'STOP_RECORDING'
  | 'GET_RECORDED_ACTIONS'
  | 'SET_RECORDING_VALUE_CAPTURE'
  | 'RECORDING_ACTION'
  | 'FIND_ELEMENTS'
  | 'FILL_FIELDS'
  | 'BUILD_ACCESSIBILITY_TREE'
  | 'WEBMCP_DISCOVER_TOOLS'
  | 'WEBMCP_CALL_TOOL'
  | 'WEBMCP_CANCEL_TOOL'
  | 'WEBMCP_TOOLS_CHANGED'
  | 'SAVE_SHORTCUT'
  | 'LIST_SHORTCUTS'
  | 'DELETE_SHORTCUT'
  | 'UPDATE_SHORTCUT'
  | 'REPLAY_SHORTCUT'
  | 'GET_TAB_GROUP_STATE'
  | 'ADD_TAB_TO_GROUP'
  | 'REMOVE_TAB_FROM_GROUP'
  | 'CREATE_SCHEDULED_TASK'
  | 'LIST_SCHEDULED_TASKS'
  | 'UPDATE_SCHEDULED_TASK'
  | 'DELETE_SCHEDULED_TASK'
  | 'LIST_MEMORIES'
  | 'ADD_MEMORY'
  | 'UPDATE_MEMORY'
  | 'DELETE_MEMORY'
  | 'GET_QUICK_MODE'
  | 'SET_QUICK_MODE'
  | 'SYNC_CONVERSATION'
  | 'SAVE_CONVERSATION_NOW'
  | 'ENSURE_CLOUD_CONVERSATION'
  | 'DELETE_CLOUD_CONVERSATION'
  | 'START_DOWNLOAD'
  | 'LIST_DOWNLOADS'
  | 'REVEAL_DOWNLOAD'
  | 'SET_PAGE_WATCH'
  | 'READ_PAGE_CONSOLE'
  | 'READ_PAGE_NETWORK';

export interface BaseMessage {
  type: NativeMessageType;
  timestamp?: number;
  tabId?: number;
}

export interface CaptureScreenshotMessage extends BaseMessage {
  type: 'CAPTURE_SCREENSHOT';
  format?: 'png' | 'jpeg' | 'webp';
  quality?: number;
}

export interface CaptureScreenshotResponse {
  success: boolean;
  data?: string;
  error?: string;
  timestamp?: number;
}

export interface ClickMessage extends BaseMessage {
  type: 'CLICK';
  selector: string;
  options?: {
    delay?: number;
    button?: 'left' | 'middle' | 'right';
  };
}

export interface ClickResponse {
  success: boolean;
  element?: {
    tag: string;
    id?: string;
    className?: string;
    text?: string;
  };
  error?: string;
}

export interface DoubleClickResponse {
  success: boolean;
  error?: string;
}

export interface RightClickResponse {
  success: boolean;
  error?: string;
}

export interface TypeMessage extends BaseMessage {
  type: 'TYPE';
  selector: string;
  text: string;
  options?: {
    delay?: number;
    clear?: boolean;
  };
}

export interface TypeResponse {
  success: boolean;
  charsTyped?: number;
  error?: string;
}

export interface GetTextMessage extends BaseMessage {
  type: 'GET_TEXT';
  selector: string;
}

export interface GetTextResponse {
  success: boolean;
  text?: string;
  error?: string;
}

export interface GetAttributeResponse {
  success: boolean;
  value?: string;
  error?: string;
}

export interface SetAttributeResponse {
  success: boolean;
  error?: string;
}

export interface WaitForSelectorMessage extends BaseMessage {
  type: 'WAIT_FOR_SELECTOR';
  selector: string;
  timeout?: number;
  options?: {
    visible?: boolean;
  };
}

export interface WaitForSelectorResponse {
  success: boolean;
  found?: boolean;
  error?: string;
}

export interface ExecuteScriptResponse {
  success: boolean;
  result?: unknown;
  error?: string;
}

export interface GetPageInfoMessage extends BaseMessage {
  type: 'GET_PAGE_INFO';
}

export interface GetPageObservationMessage extends Omit<BaseMessage, 'type'> {
  type: 'GET_PAGE_OBSERVATION';
  pageUrl: string;
  /**
   * Reads one part of a long page from this character offset instead of the page's start. The
   * answer carries `totalLength` and, when more follows, `nextStart`. Not with `find`.
   */
  start?: number;
  /** Returns the places in the page's text containing this phrase (plain text, any case). */
  find?: string;
}

export interface GetPageInfoResponse {
  success: boolean;
  url?: string;
  title?: string;
  html?: string;
  selectedText?: string;
  metadata?: PageMetadata;
  error?: string;
}

export interface FormInfo {
  id?: string;
  name?: string;
  method: string;
  action?: string;
  fields: FormField[];
}

export interface FormField {
  name: string;
  type: string;
  value?: string;
  required: boolean;
  options?: string[];
}

export interface GetFormsResponse {
  success: boolean;
  forms?: FormInfo[];
  error?: string;
}

export interface FillFormResponse {
  success: boolean;
  fieldsFilled?: number;
  error?: string;
}

export interface SubmitFormResponse {
  success: boolean;
  error?: string;
}

export interface JobApplicationFiles {
  resumeDataUrl?: string;
  resumeFileName?: string;
  coverLetterDataUrl?: string;
  coverLetterFileName?: string;
}

export interface JobApplicationProfile {
  firstName?: string;
  lastName?: string;
  fullName?: string;
  email?: string;
  phone?: string;
  locationCity?: string;
  locationState?: string;
  locationCountry?: string;
  linkedinUrl?: string;
  githubUrl?: string;
  portfolioUrl?: string;
  websiteUrl?: string;
  currentCompany?: string;
  currentTitle?: string;
  yearsOfExperience?: string;
  workAuthorization?: string;
  requiresSponsorship?: boolean | string;
  salaryExpectation?: string;
  resumeText?: string;
  coverLetterText?: string;
  customAnswers?: Record<string, string>;
  files?: JobApplicationFiles;
}

export interface JobAutofillOptions {
  platform?: 'auto' | 'greenhouse' | 'workday' | 'generic';
  autoSubmit?: boolean;
  allowSubmitWithMissingRequired?: boolean;
  includeOptionalFields?: boolean;
  delayMs?: number;
  maxSubmitSteps?: number;
}

export interface AutoFillJobApplicationMessage extends BaseMessage {
  type: 'AUTO_FILL_JOB_APPLICATION';
  profile?: JobApplicationProfile;
  options?: JobAutofillOptions;
}

export interface AutoFillJobApplicationResponse {
  success: boolean;
  platform?: 'greenhouse' | 'workday' | 'generic' | 'unknown';
  filledCount?: number;
  skippedCount?: number;
  genericFlowStarted?: boolean;
  missingRequiredFields?: string[];
  submitted?: boolean;
  submissionAttempted?: boolean;
  stepsAdvanced?: number;
  details?: {
    filledFields: string[];
    skippedFields: string[];
    errors: string[];
  };
  error?: string;
}

export interface ConnectionStatusMessage extends BaseMessage {
  type: 'GET_CONNECTION_STATUS';
}

export interface GetCloudAuthTokenMessage extends BaseMessage {
  type: 'GET_CLOUD_AUTH_TOKEN';
  refresh: boolean;
}

export interface GetCloudAuthTokenResponse {
  success: boolean;
  token?: string;
  owner?: ManagedCloudOwner;
  error?: string;
}

export interface ManagedCloudAuthChangedMessage extends BaseMessage {
  type: 'MANAGED_CLOUD_AUTH_CHANGED';
  previousOwner: ManagedCloudOwner;
}

export interface ManagedCloudAuthChangedResponse {
  success: boolean;
  /** False when the autofill profile of the account that left is still on this device. */
  profileCleared?: boolean;
  error?: string;
}

export interface ReconnectNativeMessage extends BaseMessage {
  type: 'RECONNECT_NATIVE';
}

/** Tells the desktop this browser has unpaired, so it drops its record too. */
export interface UnpairNativeMessage extends BaseMessage {
  type: 'UNPAIR_NATIVE';
}

export interface ConnectionStatusResponse {
  success: boolean;
  nativeConnected: boolean;
  connectionStatus: ConnectionStatus;
  error?: string;
}

export interface ConnectionStatusChangedMessage extends BaseMessage {
  type: 'CONNECTION_STATUS_CHANGED';
  connected: boolean;
  status: ConnectionStatus;
}

export interface TabReadyMessage extends BaseMessage {
  type: 'TAB_READY';
}

export interface TabReadyResponse {
  success: boolean;
  ready: boolean;
}

export interface SyncPageContextMessage extends BaseMessage {
  type: 'SYNC_PAGE_CONTEXT';
  context?: {
    url?: string;
    title?: string;
    html?: string;
    selectedText?: string;
    timestamp?: number;
    reason?: string;
    metadata?: PageMetadata;
  };
  metadata?: PageMetadata;
}

export interface ApproveContextHandoffMessage extends BaseMessage {
  type: 'APPROVE_CONTEXT_HANDOFF';
  handoffId: string;
  destination?: ContextHandoffDestinationId;
}

export interface CancelContextHandoffMessage extends BaseMessage {
  type: 'CANCEL_CONTEXT_HANDOFF';
  handoffId: string;
}

export interface ContextHandoffResponse {
  success: boolean;
  error?: string;
  consumed?: boolean;
  destination?: string;
}

export interface RunPageAction {
  targetFingerprint?: string;
  recordedOrigin?: string;
  recordedPage?: string;
  id: string;
  type: string;
  selector?: string | null;
  value?: string | null;
  delay?: number | null;
}

export interface RunPageActionsMessage extends BaseMessage {
  expectedPage?: string;
  type: 'RUN_PAGE_ACTIONS';
  expectedOrigin?: string;
  taskId: string;
  actions: RunPageAction[];
}

export interface RunPageActionsResponse {
  success: boolean;
  taskId?: string;
  result?: unknown;
  actionsPerformed?: number;
  actionsSkipped?: number;
  duration?: number;
  screenshot?: string;
  error?: string;
}

export interface ChatMessageMessage extends BaseMessage {
  type: 'CHAT_MESSAGE';
  browserObservation?: FormObservationReference;
  browserContext?: CallerBrowserContext;
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  id: string;
  text: string;
  pageContext?: string;
  /** How many pages ride on this message; two or more is a comparison. */
  pageCount?: number;
  conversationHistory?: Array<{
    role: 'user' | 'assistant';
    content: string;
    uploadedAttachments?: ManagedCloudChatAttachment[];
  }>;
  attachments?: string[];
  fileAttachments?: Array<{ assetId: string; mimeType: string }>;
  uploadedAttachments?: ManagedCloudChatAttachment[];
  extendedThinking?: boolean;
  modelSelection?: string;
  quickMode?: boolean;
  workMode?: 'chat' | 'agiwork';
  agiWorkPlan?: string[];
  /** Deep Research: the server adds its research prompt and searches many sources. */
  research?: boolean;
  webSearch?: boolean;
  effort?: Effort;
  currentModelKey?: string;
  previousTaskType?: RoutingTaskType;
  conversationId?: string;
  historyConversationId?: string;
  assistantMessageId?: string;
  memoryCommand?: ManagedMemoryCommandTurn;
  skillName?: string;
  browserToolTier?: ChatBrowserToolTier;
  browserHistory?: boolean;
  /** No page tool rides on this turn because the person has not approved the site. */
  pageAccessNeeded?: boolean;
}

export interface ChatToolHandoffMessage {
  type: 'CHAT_TOOL_HANDOFF';
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  id: string;
  handoffId: string;
  calls: ToolCall[];
  callerCheckpoint?: ChatToolCursor;
  recoveryContext?: {
    historyConversationId: string;
    projectId: string | null;
    organizationId: string | null;
    browserContext: CallerBrowserContext;
    observation?: FormObservationReference;
  };
}

export interface ResolveChatToolsMessage extends BaseMessage {
  type: 'RESOLVE_CHAT_TOOLS';
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  id: string;
  handoffId: string;
  cancelled?: boolean;
  results?: ChatToolResult[];
  browserToolTier?: ChatBrowserToolTier;
  browserHistory?: boolean;
}

export interface GrantSiteOnceMessage extends BaseMessage {
  type: 'GRANT_SITE_ONCE';
  grantId: string;
  /** The chat reply the person allowed the site for: the only task that may use it. */
  taskId: string;
  clientInstanceId: string;
  origin: string;
  tabId: number;
  use: 'read' | 'act';
  hostPermissionAdded: boolean;
}

/** Ends what one task was allowed, or everything allowed in one side panel. */
export interface RevokeSiteOnceMessage extends BaseMessage {
  type: 'REVOKE_SITE_ONCE';
  taskId?: string;
  clientInstanceId?: string;
}

export interface CheckSiteOnceMessage extends Omit<BaseMessage, 'type'> {
  type: 'CHECK_SITE_ONCE';
  taskId: string;
  origin: string;
  use: 'read' | 'act';
}

/** Asks the worker where a tab's page was loaded from, before a task relies on the one approval. */
export interface CheckTaskSiteAddressMessage extends Omit<BaseMessage, 'type' | 'tabId'> {
  type: 'CHECK_TASK_SITE_ADDRESS';
  tabId: number;
  /** false answers from what Chrome reported only, with no request to the site. */
  probe?: boolean;
}

export interface CancelStreamMessage extends BaseMessage {
  type: 'CANCEL_STREAM';
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  id: string;
  cloudRun?: ManagedCloudAgentRunReference;
  /** For a reply no panel shows: why it stopped, written as its ending (at most 300 characters). */
  endingText?: string;
}

export interface ChromeManagedRoutingMetadata {
  modelKey: string;
  taskType: RoutingTaskType;
  reason: string;
  effort?: Effort;
  answeredModel?: string;
}

export interface ResumeChatRunMessage extends BaseMessage {
  type: 'RESUME_CHAT_RUN';
  historyConversationId?: string;
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  id: string;
  cloudRun: ManagedCloudAgentRunReference;
  alreadyVisibleText: string;
  routing?: ChromeManagedRoutingMetadata;
}

export interface AdoptChatTurnMessage extends BaseMessage {
  type: 'ADOPT_CHAT_TURN';
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  historyConversationId: string;
}

export type AdoptedChatToolHandoff = Pick<
  ChatToolHandoffMessage,
  'handoffId' | 'calls' | 'callerCheckpoint' | 'recoveryContext'
>;

/**
 * A step of an adopted reply whose browser task has started. It is never handed to a panel to run
 * again; the worker answers it from the task's own ending. `events` are the task's steps as raw
 * activity events (BrowserRunActivityTranslator), from the start of the task.
 */
export interface LinkedBrowserRun {
  handoffId: string;
  toolCallId: string;
  runId: string;
  status: 'running' | 'completed' | 'stopped' | 'error';
  browserContext?: CallerBrowserContext;
  events: AgentEvent[];
}

export interface AdoptedChatTurn {
  id: string;
  text: string;
  cloudRun?: ManagedCloudAgentRunReference;
  assistantMessageId?: string;
  toolHandoffs?: AdoptedChatToolHandoff[];
  linkedBrowserRuns?: LinkedBrowserRun[];
}

/** The panel moved to another conversation while this reply goes on; the worker writes its final turn. */
export interface DetachChatTurnMessage extends BaseMessage {
  type: 'DETACH_CHAT_TURN';
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  id: string;
}

/** The worker answered a reply's browser step itself; no panel may answer it again. */
export interface ChatToolsResolvedMessage {
  type: 'CHAT_TOOLS_RESOLVED';
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  id: string;
  handoffId: string;
}

export interface ResolveChatApprovalMessage extends BaseMessage {
  type: 'RESOLVE_CHAT_APPROVAL';
  alreadyVisibleText?: string;
  historyConversationId?: string;
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  id: string;
  cloudRun: ManagedCloudAgentRunReference;
  toolApprovals: ToolApprovalDecisionWire[];
  guidance?: string;
}

export interface ResolveChatInputMessage extends BaseMessage {
  type: 'RESOLVE_CHAT_INPUT';
  alreadyVisibleText?: string;
  historyConversationId?: string;
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  id: string;
  cloudRun: ManagedCloudAgentRunReference;
  toolInputs: ToolInputResponseWire[];
}

export interface ChatChunkMessage {
  type: 'CHAT_CHUNK';
  owner: ManagedCloudOwner;
  clientInstanceId: string;
  id: string;
  text: string;
  done: boolean;
  error?: string;
  errorCode?: string;
  errorRetryAfterSeconds?: number;
  errorRequestId?: string;
  errorQuota?: ManagedQuotaBlock;
  quotaWarning?: ManagedQuotaWarningSignal;
  /** The plan has no multi-step tasks, so the server answered this one in chat. */
  workWithheld?: true;
  agentEvent?: AgentEventEnvelope;
  approvalActions?: ApprovalAction[];
  durableReplay?: true;
  /**
   * The reply the panel asked to resume is still running in the worker under this id: the panel
   * follows it there (its turn takes this id), and no second copy of the run is started.
   */
  continuesAs?: string;
  cloudRun?: ManagedCloudAgentRunReference;
  routing?: ChromeManagedRoutingMetadata;
  generatedFiles?: GeneratedFileWire[];
  interactiveCard?: InteractiveCard;
  sources?: ManagedChatSourcesDelta;
  codeExecution?: ManagedCodeExecution;
}

export interface ChatMessageResponse {
  success: boolean;
  error?: string;
}

export interface AdoptChatTurnResponse {
  success: boolean;
  error?: string;
  adopted?: AdoptedChatTurn;
}

export type InPagePromptOutcome =
  | 'signed_out'
  | 'plan_required'
  | 'quota_exceeded'
  | 'account_unavailable'
  | 'terms_required'
  | 'rate_limited'
  | 'cancelled'
  | 'request_rejected'
  | 'retryable_error';

export interface CancelInPagePromptMessage extends BaseMessage {
  type: 'CANCEL_IN_PAGE_PROMPT';
}

export interface InPagePromptMessage extends BaseMessage {
  type: 'IN_PAGE_PROMPT';
  prompt: string;
  pageContext?: string;
  requestId?: string;
}

export type InPagePromptResponse =
  | {
      success: true;
      text: string;
      provider: 'managed_cloud';
      modelSelection: 'auto';
    }
  | {
      success: false;
      outcome: InPagePromptOutcome;
      message: string;
      retryable: boolean;
    };

export interface OpenSidePanelMessage extends BaseMessage {
  type: 'OPEN_SIDE_PANEL';
}

export interface OpenExtensionSettingsMessage extends BaseMessage {
  type: 'OPEN_EXTENSION_SETTINGS';
}

export interface GetSidePanelOpenMessage extends BaseMessage {
  type: 'GET_SIDE_PANEL_OPEN';
}

export interface SidePanelClosedMessage extends BaseMessage {
  type: 'SIDE_PANEL_CLOSED';
  windowId: number;
}

export interface GetPageAccessMessage extends BaseMessage {
  type: 'GET_PAGE_ACCESS';
}

export interface PageAccessChangedMessage extends BaseMessage {
  type: 'PAGE_ACCESS_CHANGED';
}

export interface GetAutofillProfileMessage extends BaseMessage {
  type: 'GET_AUTOFILL_PROFILE';
}

export interface AuthorizeSiteToolDestinationMessage extends BaseMessage {
  type: 'AUTHORIZE_SITE_TOOL_DESTINATION';
  url: string;
}

export interface GetAccessibilityTreeMessage extends BaseMessage {
  type: 'GET_ACCESSIBILITY_TREE';
}

export interface BuildAccessibilityTreeMessage extends BaseMessage {
  type: 'BUILD_ACCESSIBILITY_TREE';
}

export interface GetAccessibilityTreeResponse {
  success: boolean;
  data?: unknown;
  error?: string;
}

export interface StartRecordingMessage extends BaseMessage {
  followPages?: boolean;
  captureValues?: boolean;
  type: 'START_RECORDING';
  expectedOrigin?: string;
}

export interface StopRecordingMessage extends BaseMessage {
  type: 'STOP_RECORDING';
}

export interface GetRecordedActionsMessage extends BaseMessage {
  type: 'GET_RECORDED_ACTIONS';
}

export interface SetRecordingValueCaptureMessage extends BaseMessage {
  type: 'SET_RECORDING_VALUE_CAPTURE';
  enabled: boolean;
}

export interface RecordingActionMessage extends BaseMessage {
  type: 'RECORDING_ACTION';
  action: unknown;
  targetDescription?: string;
}

export interface RecordingResponse {
  success: boolean;
  recording?: boolean;
  actions?: RecordedAction[];
  error?: string;
}

export interface FindElementsMessage extends BaseMessage {
  type: 'FIND_ELEMENTS';
  query?: string;
}

export interface FillFieldsMessage extends BaseMessage {
  type: 'FILL_FIELDS';
  fields: Array<{ selector: string; value: string }>;
}

export interface WebMCPToolInfo {
  name: string;
  description: string;
  inputSchema?: Record<string, unknown>;
  source: 'imperative' | 'declarative';
  effect: SiteToolEffect;
}

export interface WebMCPDiscoverToolsMessage extends BaseMessage {
  type: 'WEBMCP_DISCOVER_TOOLS';
  pageGeneration?: number;
}

export interface WebMCPDiscoverToolsResponse {
  success: boolean;
  supported: boolean;
  tools: WebMCPToolInfo[];
  tabId?: number;
  pageGeneration?: number;
  pageInstanceId?: string;
  url?: string;
  error?: string;
}

export interface WebMCPCallToolMessage extends BaseMessage {
  type: 'WEBMCP_CALL_TOOL';
  toolName: string;
  arguments?: Record<string, unknown>;
  browserAgentBinding?: BrowserSiteToolBinding;
  browserAgentCallId?: string;
}

export interface WebMCPCancelToolMessage extends BaseMessage {
  type: 'WEBMCP_CANCEL_TOOL';
  browserAgentCallId: string;
  pageInstanceId: string;
}

export interface WebMCPCallToolResponse {
  success: boolean;
  result?: unknown;
  error?: string;
}

export interface WebMCPToolsChangedMessage extends BaseMessage {
  type: 'WEBMCP_TOOLS_CHANGED';
  tools: WebMCPToolInfo[];
  url?: string;
}

export interface AddTabToGroupMessage extends BaseMessage {
  type: 'ADD_TAB_TO_GROUP';
}

export interface GetTabGroupStateMessage extends BaseMessage {
  type: 'GET_TAB_GROUP_STATE';
}

export interface RemoveTabFromGroupMessage extends BaseMessage {
  type: 'REMOVE_TAB_FROM_GROUP';
}

export interface TabGroupResponse {
  success: boolean;
  grouped?: boolean;
  error?: string;
}

export interface SavedShortcut {
  id: string;
  name: string;
  actions: RunPageAction[];
  createdAt: number;
  createdByOrigin: string;
  url?: string;
  prompt?: string;
  startUrl?: string;
  scheduled?: boolean;
  ownerAccountId?: string | null;
}

export interface SaveShortcutMessage extends BaseMessage {
  type: 'SAVE_SHORTCUT';
  name: string;
  actions: RunPageAction[];
  url?: string;
  prompt?: string;
  startUrl?: string;
  scheduled?: boolean;
}

export interface ListShortcutsMessage extends BaseMessage {
  type: 'LIST_SHORTCUTS';
}

export interface DeleteShortcutMessage extends BaseMessage {
  type: 'DELETE_SHORTCUT';
  shortcutId: string;
}

export interface UpdateShortcutMessage extends BaseMessage {
  type: 'UPDATE_SHORTCUT';
  shortcutId: string;
  name: string;
  prompt: string;
}

export interface ReplayShortcutMessage extends BaseMessage {
  type: 'REPLAY_SHORTCUT';
  shortcutId: string;
  modelSelection?: string;
}

export interface ShortcutResponse {
  success: boolean;
  shortcuts?: SavedShortcut[];
  error?: string;
}

export type ScheduleType = 'hourly' | 'daily' | 'weekly' | 'monthly';

export interface ScheduledTask {
  id: string;
  name: string;
  description?: string;
  enabled: boolean;
  scheduleType: ScheduleType;
  scheduleValue: string;
  shortcutId?: string;
  prompt?: string;
  createdAt: number;
  lastRun?: number;
  managedCloudAccountId?: string;
  createdByOrigin: string;
}

export interface CreateScheduledTaskMessage extends BaseMessage {
  type: 'CREATE_SCHEDULED_TASK';
  owner?: ManagedCloudOwner;
  task: Omit<ScheduledTask, 'id' | 'createdAt' | 'lastRun' | 'managedCloudAccountId'>;
}

export interface ListScheduledTasksMessage extends BaseMessage {
  type: 'LIST_SCHEDULED_TASKS';
  owner?: ManagedCloudOwner;
}

export interface UpdateScheduledTaskMessage extends BaseMessage {
  type: 'UPDATE_SCHEDULED_TASK';
  owner?: ManagedCloudOwner;
  taskId: string;
  updates: Partial<
    Pick<
      ScheduledTask,
      | 'name'
      | 'description'
      | 'enabled'
      | 'scheduleType'
      | 'scheduleValue'
      | 'shortcutId'
      | 'prompt'
    >
  >;
}

export interface DeleteScheduledTaskMessage extends BaseMessage {
  type: 'DELETE_SCHEDULED_TASK';
  owner?: ManagedCloudOwner;
  taskId: string;
}

export interface ScheduledTaskResponse {
  success: boolean;
  tasks?: ScheduledTask[];
  error?: string;
}

export interface ListMemoriesMessage extends BaseMessage {
  type: 'LIST_MEMORIES';
  owner: ManagedCloudOwner;
  offset?: number;
}

export interface AddMemoryMessage extends BaseMessage {
  type: 'ADD_MEMORY';
  owner: ManagedCloudOwner;
  content: string;
}

export interface UpdateMemoryMessage extends BaseMessage {
  type: 'UPDATE_MEMORY';
  owner: ManagedCloudOwner;
  id: string;
  content: string;
}

export interface DeleteMemoryMessage extends BaseMessage {
  type: 'DELETE_MEMORY';
  owner: ManagedCloudOwner;
  id: string;
}

export interface ComputerUseUserInputMessage extends BaseMessage {
  type: 'AGI_CU_USER_INPUT';
  command?: 'stop' | 'takeover';
  runId?: string;
}

export interface ComputerUseShowActionMessage extends BaseMessage {
  type: 'AGI_CU_SHOW_ACTION';
  runId?: string;
  x: number;
  y: number;
}

export interface ComputerUseWatchInputMessage extends BaseMessage {
  type: 'AGI_CU_WATCH_INPUT';
  runId?: string;
  paused?: boolean;
  watching: boolean;
}

export interface GetQuickModeMessage extends BaseMessage {
  type: 'GET_QUICK_MODE';
}

export interface SetQuickModeMessage extends BaseMessage {
  type: 'SET_QUICK_MODE';
  enabled: boolean;
}

export interface GetQuickModeResponse {
  success: boolean;
  enabled?: boolean;
  error?: string;
}

export interface SyncConversationMessage extends BaseMessage {
  type: 'SYNC_CONVERSATION';
  owner: ManagedCloudOwner;
  conversationId: string;
  streaming?: boolean;
}

export interface SaveConversationNowMessage extends BaseMessage {
  type: 'SAVE_CONVERSATION_NOW';
  owner: ManagedCloudOwner;
  conversationId: string;
}

export interface SaveConversationNowResponse {
  success: boolean;
  status?: 'saved' | 'not-saved' | 'refused' | 'mirroring-off' | 'streaming';
  reason?: string;
  retryAt?: number;
  error?: string;
}

export interface EnsureCloudConversationMessage extends BaseMessage {
  type: 'ENSURE_CLOUD_CONVERSATION';
  owner: ManagedCloudOwner;
  conversationId: string;
}

export interface DeleteCloudConversationMessage extends BaseMessage {
  type: 'DELETE_CLOUD_CONVERSATION';
  owner: ManagedCloudOwner;
  cloudConversationId: string;
  organizationId: string | null;
}

export interface RunAutofillMessage {
  type: 'AGI_RUN_AUTOFILL';
  tabId?: number;
}

export interface FillApplicationContactMessage {
  type: 'FILL_APPLICATION_CONTACT';
  tabId: number;
  pageUrl: string;
  documentId?: string;
  profile: JobApplicationProfile;
  replaceExisting?: boolean;
  /** The chat reply that fills, so a site allowed for it counts. */
  taskId?: string;
  owner: ManagedCloudOwner;
}

export interface FillObservedFormMessage extends Omit<BaseMessage, 'type'> {
  type: 'FILL_OBSERVED_FORM';
  tabId: number;
  pageUrl: string;
  documentId: string;
  formSnapshotId: string;
  plan: FormFillPlan;
  /** The sign-in identifier fields (username, email) the user confirmed typing, by selector; no other. */
  confirmedIdentifiers?: string[];
  /** Name the plan's fields by their visible labels and fill nothing. */
  describeOnly?: boolean;
  /** The chat reply that fills, so a site allowed for it counts. */
  taskId?: string;
  owner: ManagedCloudOwner;
}

export interface BrowserContextTabReference {
  readonly tabId: number;
  readonly windowId: number;
  readonly url: string;
  readonly title: string;
  readonly documentId?: string;
}

export interface EditableSelectionFrame {
  id: number;
  url: string;
}

export interface CaptureEditableSelectionMessage extends Omit<BaseMessage, 'type'> {
  type: 'CAPTURE_EDITABLE_SELECTION';
  pageUrl: string;
  selectedText: string;
  owner: ManagedCloudOwner;
  topUrl?: string;
}

export interface ApplyEditableSelectionMessage extends Omit<BaseMessage, 'type'> {
  type: 'APPLY_EDITABLE_SELECTION';
  tabId: number;
  pageUrl: string;
  documentId: string;
  selectionId: string;
  text: string;
  owner: ManagedCloudOwner;
  frame?: EditableSelectionFrame;
  topUrl?: string;
}

export interface UndoEditableSelectionMessage extends Omit<BaseMessage, 'type'> {
  type: 'UNDO_EDITABLE_SELECTION';
  tabId: number;
  pageUrl: string;
  documentId: string;
  selectionId: string;
  owner: ManagedCloudOwner;
  frame?: EditableSelectionFrame;
  topUrl?: string;
}

export interface EditableSelectionResponse {
  success: boolean;
  selection?: { id: string; label: string; selectedText: string };
  applied?: boolean;
  verified?: boolean;
  undoAvailable?: boolean;
  error?: string;
}

export interface StartComputerUseMessage {
  type: 'AGI_START_COMPUTER_USE';
  runId: string;
  goal: string;
  tabId: number;
  modelSelection?: string;
  selectedTabs?: readonly BrowserContextTabReference[];
  pageContext?: string;
  historyConversationId?: string;
  /**
   * The model started this task from a chat, whether or not a server continuation links it to a
   * checkpoint. Its goal carries the model's own summary, which no approval may rest on.
   */
  startedByModel?: boolean;
  /** What the user typed, apart from the model's goal; empty authorizes nothing. */
  userRequest?: string;
  callerHandoff?: {
    handoffId: string;
    toolCallId: string;
    clientInstanceId: string;
    streamId: string;
  };
}

export interface CancelComputerUseMessage extends BaseMessage {
  type: 'CANCEL_COMPUTER_USE';
  runId?: string;
  reason?: 'account_changed' | 'panel_closed' | 'task_silent' | 'user_cleared' | 'user_stopped';
  windowId?: number;
}

/**
 * Asked by a side panel on boot. A computer-use run lives in the service
 * worker, not in the panel document, so a panel that was closed and reopened
 * has no way to know a run is still driving a tab unless it asks.
 */
export interface GetComputerUseStateMessage extends BaseMessage {
  type: 'GET_COMPUTER_USE_STATE';
}

export interface ComputerUseTakeoverMessage extends BaseMessage {
  type: 'PAUSE_COMPUTER_USE' | 'RESUME_COMPUTER_USE';
  runId: string;
}

export interface ComputerUseGuidanceMessage extends BaseMessage {
  type: 'ADD_COMPUTER_USE_GUIDANCE';
  runId: string;
  text: string;
}

export interface ComputerUseCommandResponse {
  success: boolean;
  applied?: boolean;
  runId?: string;
  runGeneration?: number;
  running?: boolean;
  paused?: boolean;
  pauseReason?: string;
  /** The task a chat reply's step started; it belongs to that chat turn, not the Computer Use view. */
  chatLinked?: boolean;
  tabId?: number;
  windowId?: number;
  error?: string;
  /** The tab already has a browser task; the start was refused and the other task kept running. */
  tabBusy?: boolean;
  /** GET_COMPUTER_USE_STATE: every task now running and every start waiting for a slot. */
  runs?: Array<{
    runId: string;
    runGeneration: number;
    tabId: number;
    windowId?: number;
    status: 'running' | 'paused';
    chatLinked?: boolean;
    /** The chat the task was started from. */
    historyConversationId?: string;
  }>;
  queued?: Array<{ runId: string; status: 'queued'; position: number }>;
  /** CANCEL_COMPUTER_USE without a run: the tasks it stopped. */
  runIds?: string[];
}

export interface ComputerUseApprovalRequestMessage extends BaseMessage {
  type: 'AGI_CU_APPROVE_REQUEST';
  requestId: string;
  runId: string;
  runGeneration: number;
  tabId: number;
  toolName: string;
  description: string;
  /** The selector the step was given, folded under the card; never its title. */
  details?: string;
  uploadBinding?: BrowserUploadBinding;
}

export interface ComputerUseApprovalResponseMessage extends BaseMessage {
  type: 'AGI_CU_APPROVE_RESPONSE';
  requestId: string;
  runId: string;
  runGeneration: number;
  tabId: number;
  allowed: boolean;
  forTask?: boolean;
  /** The person pressed the deny button; a card that was dismissed or expired did not say no. */
  denied?: boolean;
  uploadBinding?: BrowserUploadBinding;
  upload?: BrowserUploadedFileMetadata[];
}

export interface StartDownloadMessage extends BaseMessage {
  type: 'START_DOWNLOAD';
  url: string;
}

export interface ListDownloadsMessage extends BaseMessage {
  type: 'LIST_DOWNLOADS';
}

export interface RevealDownloadMessage extends BaseMessage {
  type: 'REVEAL_DOWNLOAD';
  downloadId: number;
}

export interface SessionDownload {
  id: number;
  url: string;
  filename: string;
  origin: string;
  state: 'in_progress' | 'complete' | 'interrupted';
  bytesReceived: number;
  totalBytes: number;
  startedAt: number;
  error?: string;
}

export interface DownloadResponse {
  success: boolean;
  download?: SessionDownload;
  downloads?: SessionDownload[];
  error?: string;
}

export interface SetPageWatchMessage extends BaseMessage {
  type: 'SET_PAGE_WATCH';
  watching: boolean;
}

export interface ReadPageConsoleMessage extends BaseMessage {
  type: 'READ_PAGE_CONSOLE';
  pattern?: string;
  level?: 'error' | 'warning' | 'info' | 'log' | 'debug';
  limit?: number;
}

export interface ReadPageNetworkMessage extends BaseMessage {
  type: 'READ_PAGE_NETWORK';
  pattern?: string;
  resourceType?: string;
  failedOnly?: boolean;
  limit?: number;
}

export interface PageConsoleEntry {
  at: number;
  level: 'error' | 'warning' | 'info' | 'log' | 'debug';
  source: string;
  text: string;
  url?: string;
  line?: number;
}

export interface PageNetworkEntry {
  requestId: string;
  at: number;
  method: string;
  url: string;
  resourceType: string;
  status?: number;
  statusText?: string;
  durationMs?: number;
  bytes?: number;
  failure?: string;
}

export interface PageWatchResponse {
  success: boolean;
  watching?: boolean;
  origin?: string;
  console?: PageConsoleEntry[];
  network?: PageNetworkEntry[];
  error?: string;
}

export type ExtensionMessage =
  | CaptureScreenshotMessage
  | ClickMessage
  | TypeMessage
  | GetTextMessage
  | WaitForSelectorMessage
  | GetPageInfoMessage
  | GetPageObservationMessage
  | ConnectionStatusMessage
  | GetCloudAuthTokenMessage
  | ManagedCloudAuthChangedMessage
  | ReconnectNativeMessage
  | UnpairNativeMessage
  | ConnectionStatusChangedMessage
  | TabReadyMessage
  | SyncPageContextMessage
  | RunPageActionsMessage
  | AutoFillJobApplicationMessage
  | ChatMessageMessage
  | CancelStreamMessage
  | ResumeChatRunMessage
  | AdoptChatTurnMessage
  | DetachChatTurnMessage
  | ResolveChatApprovalMessage
  | ResolveChatInputMessage
  | ResolveChatToolsMessage
  | GrantSiteOnceMessage
  | RevokeSiteOnceMessage
  | CheckSiteOnceMessage
  | CheckTaskSiteAddressMessage
  | InPagePromptMessage
  | CancelInPagePromptMessage
  | OpenSidePanelMessage
  | OpenExtensionSettingsMessage
  | GetSidePanelOpenMessage
  | SidePanelClosedMessage
  | GetPageAccessMessage
  | PageAccessChangedMessage
  | GetAutofillProfileMessage
  | AuthorizeSiteToolDestinationMessage
  | GetAccessibilityTreeMessage
  | BuildAccessibilityTreeMessage
  | StartRecordingMessage
  | StopRecordingMessage
  | GetRecordedActionsMessage
  | SetRecordingValueCaptureMessage
  | RecordingActionMessage
  | FindElementsMessage
  | FillFieldsMessage
  | WebMCPDiscoverToolsMessage
  | WebMCPCallToolMessage
  | WebMCPCancelToolMessage
  | WebMCPToolsChangedMessage
  | AddTabToGroupMessage
  | GetTabGroupStateMessage
  | RemoveTabFromGroupMessage
  | SaveShortcutMessage
  | ListShortcutsMessage
  | DeleteShortcutMessage
  | UpdateShortcutMessage
  | ReplayShortcutMessage
  | CreateScheduledTaskMessage
  | ListScheduledTasksMessage
  | UpdateScheduledTaskMessage
  | DeleteScheduledTaskMessage
  | ListMemoriesMessage
  | AddMemoryMessage
  | UpdateMemoryMessage
  | DeleteMemoryMessage
  | ComputerUseUserInputMessage
  | ComputerUseShowActionMessage
  | ComputerUseWatchInputMessage
  | GetQuickModeMessage
  | SetQuickModeMessage
  | SyncConversationMessage
  | SaveConversationNowMessage
  | EnsureCloudConversationMessage
  | DeleteCloudConversationMessage
  | RunAutofillMessage
  | FillApplicationContactMessage
  | FillObservedFormMessage
  | CaptureEditableSelectionMessage
  | ApplyEditableSelectionMessage
  | UndoEditableSelectionMessage
  | StartComputerUseMessage
  | ComputerUseApprovalRequestMessage
  | ComputerUseApprovalResponseMessage
  | CancelComputerUseMessage
  | GetComputerUseStateMessage
  | ComputerUseTakeoverMessage
  | ComputerUseGuidanceMessage
  | ApproveContextHandoffMessage
  | CancelContextHandoffMessage
  | StartDownloadMessage
  | ListDownloadsMessage
  | RevealDownloadMessage
  | SetPageWatchMessage
  | ReadPageConsoleMessage
  | ReadPageNetworkMessage;

export type ExtensionResponse =
  | EditableSelectionResponse
  | CaptureScreenshotResponse
  | ClickResponse
  | DoubleClickResponse
  | RightClickResponse
  | TypeResponse
  | GetTextResponse
  | GetAttributeResponse
  | SetAttributeResponse
  | WaitForSelectorResponse
  | ExecuteScriptResponse
  | GetPageInfoResponse
  | GetFormsResponse
  | FillFormResponse
  | SubmitFormResponse
  | ConnectionStatusResponse
  | GetCloudAuthTokenResponse
  | TabReadyResponse
  | RunPageActionsResponse
  | AutoFillJobApplicationResponse
  | ChatMessageResponse
  | AdoptChatTurnResponse
  | InPagePromptResponse
  | GetAccessibilityTreeResponse
  | RecordingResponse
  | WebMCPDiscoverToolsResponse
  | WebMCPCallToolResponse
  | TabGroupResponse
  | ShortcutResponse
  | ScheduledTaskResponse
  | GetQuickModeResponse
  | ComputerUseCommandResponse
  | ContextHandoffResponse
  | DownloadResponse
  | PageWatchResponse;

export interface RateLimitState {
  count: number;
  resetTime: number;
  lastScreenshot: number;
}

export interface AutomationState {
  isControlled: boolean;
  highlightedElement: Element | null;
  isRecording: boolean;
  recordedActions: RecordedAction[];
  connectionStatus: ConnectionStatus;
  captureValues: boolean;
}

export interface RecordedAction {
  type: NativeMessageType;
  selector?: string;
  data?: Record<string, unknown>;
  timestamp: number;
}
