import { executeOwnedCallerToolCalls } from './callerToolExecution';
import { CallerStaleStreak } from './callerGate';
import { sidePanelPageGuidance } from '../side-panel/pageGuidance';
import { ScheduledTaskTransportControl } from '../background/scheduled-task-transport';
import type { RoutingTaskType } from '@agiworkforce/routing';
import type { AgentTaskState } from '@agiworkforce/types/protocol';
import {
  billingPlanCapabilityPlanLabels,
  canUseBillingPlanCapability,
  getAutoRoutingProfileTiers,
  getModelEffortOptions,
  getModelMetadataById,
  isWorkspaceReasoningEffort,
  resolveModelEffort,
  TERMINAL_AGENT_TASK_STATES,
  type Effort,
} from '@agiworkforce/types';
import {
  AGIWORK_PLAN_MAX_STEPS,
  DEFAULT_CHAT_TOOL_MAX_STEPS,
  MAX_CALLER_TOOL_STEPS,
  CallerToolResumeRequestSchema,
  HostedCallerToolBatchSchema,
  MAX_AGIWORK_GOAL_CHARS,
  MAX_AGIWORK_PLAN_STEP_CHARS,
  ManagedCloudAgentRunReferenceSchema,
  ToolApprovalResumeRequestSchema,
  ToolInputResumeRequestSchema,
  type ManagedCloudAgentRunReference,
  type CallerToolResumeRequest,
  type ToolApprovalDecisionWire,
  type ToolInputResponseWire,
  ManagedCloudUploadedChatAttachmentsSchema,
  chatAttachmentContentPart,
  MAX_CHAT_ATTACHMENT_COUNT,
  type ManagedCloudChatAttachment,
} from '@agiworkforce/cloud-contracts';
import {
  type ApprovalAction,
  AccountUnavailableError,
  createMultimodalUserContent,
  getAuthToken,
  MANAGED_CHAT_FILE_ASSET_ID,
  MANAGED_CHAT_MAX_ATTACHMENTS,
  getManagedModelAccess,
  streamFreeChat,
  streamManagedChatApproval,
  streamManagedCallerReceipt,
  streamManagedChatToolInput,
  type FreeTrialChunk,
  type FreeTrialMessage,
  type ManagedChatFileAttachment,
  type ManagedChatStreamOptions,
  type ManagedMemoryCommandTurn,
  type ManagedModelAccess,
  type ManagedQuotaBlock,
  type ManagedQuotaWarningSignal,
  imageDataUrlByteLength,
  MANAGED_CHAT_MAX_ATTACHMENT_BYTES,
} from './freeTrialClient';
import {
  NO_ROUTE_MESSAGE,
  ROUTING_TASK_TYPES,
  resolveChromeManagedChatRoute,
} from './managedChatRouting';
import { MEMORY_COMMAND_KINDS, MEMORY_COMMAND_STATUSES } from './memoryClient';
import { isSkillName } from './skillsClient';
import { imageLimitMessage, managedModelImageLimit } from './managedModelLimits';
import { normalizeAnsweredModel } from './answeredModel';
import { buildUserContent } from './pageContextFence';
import { UUID_PATTERN } from '../../lib/uuid';
import type { ChromeManagedRoutingMetadata } from '../../types';
import type { ToolDefinition } from '../computer-use/browserToolDefinitions';
import {
  MAX_CHAT_TOOL_RESULT_CHARS,
  CHAT_BROWSER_TASK_TOOL,
  CHAT_READ_PAGE_TOOL,
  planAllowsChatBrowserTools,
} from '../computer-use/chatBrowserTools';
import { offersPageActions, requestsPageAction } from '@agiworkforce/routing';
import type { ToolCall, CallerToolContinuation } from '../computer-use/toolHandoff';
import { CallerToolCustodyError, type ChromeCallerToolCustody } from './callerToolCustody';
import type { CallerBrowserContext } from './callerBrowserContext';
import type { ChatToolResult } from '../computer-use/chatToolResults';
import type { FormObservationReference } from '../browser-tools/documentBridge';
import type { TaskTabScope } from '../browser-tools/taskTabScope';

const MAX_MESSAGE_CHARS = 32_000;
const MAX_PAGE_CONTEXT_CHARS = 64_000;
const MAX_SYSTEM_PROMPT_CHARS = 16_000;
const MAX_HISTORY_MESSAGES = 100;
const MAX_IDENTIFIER_CHARS = 200;
export const MAX_MANAGED_TOOL_LEGS = DEFAULT_CHAT_TOOL_MAX_STEPS;
export const MANAGED_TOOL_CONTINUATION_RETRIES = 2;
export const MANAGED_TOOL_CONTINUATION_RETRY_MS = 750;

function waitBeforeContinuationRetry(attempt: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const timer = setTimeout(resolve, MANAGED_TOOL_CONTINUATION_RETRY_MS * 2 ** attempt);
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        resolve();
      },
      { once: true },
    );
  });
}
const STREAM_ID_PATTERN = /^[A-Za-z0-9._:-]{1,200}$/;
const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;

export function createChromeManagedStreamKey(clientInstanceId: string, streamId: string): string {
  if (!STREAM_ID_PATTERN.test(clientInstanceId)) {
    throw new Error('Invalid Chrome client instance identifier.');
  }
  if (!STREAM_ID_PATTERN.test(streamId)) {
    throw new Error('Invalid Chrome stream identifier.');
  }
  return JSON.stringify([clientInstanceId, streamId]);
}

export interface ChromeManagedChatRequest {
  browserObservation?: FormObservationReference;
  id: string;
  text: string;
  modelSelection?: string;
  quickMode?: boolean;
  effort?: Effort;
  pageContext?: string;
  /** How many pages ride on this turn; two or more is a comparison. */
  pageCount?: number;
  systemPrompt?: string;
  /** The turn comes from the side panel beside a page, so the model is told how to treat it. */
  sidePanelPage?: true;
  /** The side panel withheld page tools because the site is not approved. */
  pageAccessNeeded?: true;
  conversationHistory?: Array<{
    role: 'user' | 'assistant';
    content: string;
    uploadedAttachments?: ManagedCloudChatAttachment[];
  }>;
  attachments?: string[];
  fileAttachments?: ManagedChatFileAttachment[];
  uploadedAttachments?: ManagedCloudChatAttachment[];
  extendedThinking?: boolean;
  workMode?: 'chat' | 'agiwork';
  agiWorkPlan?: string[];
  research?: boolean;
  webSearch?: boolean;
  currentModelKey?: string | null;
  previousTaskType?: RoutingTaskType | null;
  idempotencyKey?: string;
  completionMode?: 'interactive' | 'unattended';
  conversationId?: string;
  assistantMessageId?: string;
  memoryCommand?: ManagedMemoryCommandTurn;
  skillName?: string;
  tools?: readonly ToolDefinition[];
  callerToolContinuation?: boolean;
  signal?: AbortSignal;
}

export type ChromeManagedToolResult = ChatToolResult & {
  browserContext?: CallerBrowserContext;
  taskTabs?: TaskTabScope;
};

export type ChromeManagedToolHandoffOutcome =
  | { status: 'resolved'; results: ChromeManagedToolResult[]; tools?: readonly ToolDefinition[] }
  | { status: 'cancelled' };

export type ChromeManagedRoutingResult = ChromeManagedRoutingMetadata;

export type ChromeManagedChatResult =
  | { status: 'success'; routing: ChromeManagedRoutingResult }
  | {
      status: 'error';
      code:
        | 'invalid_request'
        | 'auth_required'
        | 'account_unavailable'
        | 'model_not_admitted'
        | 'routing_unavailable'
        | Extract<FreeTrialChunk, { type: 'error' }>['code'];
      message: string;
      retryAfterSeconds?: number;
      requestId?: string;
      quota?: ManagedQuotaBlock;
      routing?: ChromeManagedRoutingResult;
    };

export interface ChromeManagedChatDependencies {
  getAuthToken: typeof getAuthToken;
  getModelAccess: typeof getManagedModelAccess;
  streamChat: typeof streamFreeChat;
  onRouting?: (routing: ChromeManagedRoutingResult) => void | Promise<void>;
  onText: (text: string) => void | Promise<void>;
  onCodeExecution?: (
    chunk: Extract<FreeTrialChunk, { type: 'code-execution' }>,
  ) => void | Promise<void>;
  onAgentEvent?: (chunk: Extract<FreeTrialChunk, { type: 'agent-event' }>) => void | Promise<void>;
  onApprovalActions?: (actions: ApprovalAction[]) => void | Promise<void>;
  onGeneratedFiles?: (
    chunk: Extract<FreeTrialChunk, { type: 'generated-files' }>,
  ) => void | Promise<void>;
  onInteractiveCard?: (
    chunk: Extract<FreeTrialChunk, { type: 'interactive-card' }>,
  ) => void | Promise<void>;
  onSources?: (chunk: Extract<FreeTrialChunk, { type: 'sources' }>) => void | Promise<void>;
  onRunReference?: (run: Extract<FreeTrialChunk, { type: 'run' }>['run']) => void | Promise<void>;
  onQuotaWarning?: (warning: ManagedQuotaWarningSignal) => void | Promise<void>;
  /** The plan has no multi-step tasks, so the server answered this one in chat. */
  onWorkWithheld?: () => void | Promise<void>;
  onToolHandoff?: (
    calls: ToolCall[],
    checkpoint?: CallerToolContinuation,
  ) => Promise<ChromeManagedToolHandoffOutcome>;
  callerCustody?: ChromeCallerToolCustody;
  beforeCallerAction?: (checkpoint: CallerToolContinuation, call: ToolCall) => Promise<void>;
}

export interface ChromeManagedApprovalRequest {
  id: string;
  run: ManagedCloudAgentRunReference;
  toolApprovals: ToolApprovalDecisionWire[];
  originalCallerToolNames?: readonly string[];
  guidance?: string;
  signal?: AbortSignal;
}

export type ChromeManagedApprovalResult =
  | { status: 'success' }
  | {
      status: 'error';
      code:
        'invalid_request' | 'auth_required' | Extract<FreeTrialChunk, { type: 'error' }>['code'];
      message: string;
      retryAfterSeconds?: number;
      requestId?: string;
      quota?: ManagedQuotaBlock;
    };

export interface ChromeManagedToolInputRequest {
  id: string;
  run: ManagedCloudAgentRunReference;
  toolInputs: ToolInputResponseWire[];
  originalCallerToolNames?: readonly string[];
  signal?: AbortSignal;
}

export interface ChromeManagedApprovalDependencies {
  getAuthToken: typeof getAuthToken;
  streamApproval: typeof streamManagedChatApproval;
  onCallerCheckpoint?: (checkpoint: CallerToolContinuation) => void | Promise<void>;
  onText: (text: string) => void | Promise<void>;
  onCodeExecution?: (
    chunk: Extract<FreeTrialChunk, { type: 'code-execution' }>,
  ) => void | Promise<void>;
  onAgentEvent?: (chunk: Extract<FreeTrialChunk, { type: 'agent-event' }>) => void | Promise<void>;
  onApprovalActions?: (actions: ApprovalAction[]) => void | Promise<void>;
  onGeneratedFiles?: (
    chunk: Extract<FreeTrialChunk, { type: 'generated-files' }>,
  ) => void | Promise<void>;
  onInteractiveCard?: (
    chunk: Extract<FreeTrialChunk, { type: 'interactive-card' }>,
  ) => void | Promise<void>;
  onSources?: (chunk: Extract<FreeTrialChunk, { type: 'sources' }>) => void | Promise<void>;
  onRunReference?: (run: Extract<FreeTrialChunk, { type: 'run' }>['run']) => void | Promise<void>;
  onQuotaWarning?: (warning: ManagedQuotaWarningSignal) => void | Promise<void>;
}

const DEFAULT_DEPENDENCIES: Omit<ChromeManagedChatDependencies, 'onText'> = {
  getAuthToken,
  getModelAccess: getManagedModelAccess,
  streamChat: streamFreeChat,
};

type ChromeManagedResumeHandlers = Omit<
  ChromeManagedApprovalDependencies,
  'getAuthToken' | 'streamApproval'
>;

export type ChromeManagedResumeCallbacks = Omit<ChromeManagedResumeHandlers, 'onText'>;

export interface ChromeManagedToolInputDependencies extends ChromeManagedResumeHandlers {
  getAuthToken: typeof getAuthToken;
  streamToolInput: typeof streamManagedChatToolInput;
}

const DEFAULT_APPROVAL_DEPENDENCIES: Omit<ChromeManagedApprovalDependencies, 'onText'> = {
  getAuthToken,
  streamApproval: streamManagedChatApproval,
};

const DEFAULT_TOOL_INPUT_DEPENDENCIES: Omit<ChromeManagedToolInputDependencies, 'onText'> = {
  getAuthToken,
  streamToolInput: streamManagedChatToolInput,
};

function validateRequest(request: ChromeManagedChatRequest): string | null {
  if (typeof request.id !== 'string' || !STREAM_ID_PATTERN.test(request.id))
    return 'Invalid stream identifier.';
  if (
    typeof request.text !== 'string' ||
    !request.text.trim() ||
    request.text.length > MAX_MESSAGE_CHARS
  ) {
    return 'Message text must be between 1 and 32,000 characters.';
  }
  if (
    request.modelSelection !== undefined &&
    (typeof request.modelSelection !== 'string' ||
      !request.modelSelection.trim() ||
      request.modelSelection.length > MAX_IDENTIFIER_CHARS)
  ) {
    return 'Invalid model selection.';
  }
  if (request.quickMode !== undefined && typeof request.quickMode !== 'boolean') {
    return 'Invalid Quick mode value.';
  }
  if (
    request.memoryCommand !== undefined &&
    (!MEMORY_COMMAND_KINDS.has(request.memoryCommand.kind) ||
      !MEMORY_COMMAND_STATUSES.has(request.memoryCommand.status))
  ) {
    return 'Invalid memory command.';
  }
  if (request.skillName !== undefined && !isSkillName(request.skillName)) {
    return 'Invalid skill.';
  }
  if (request.effort !== undefined && !isWorkspaceReasoningEffort(request.effort)) {
    return 'Invalid reasoning effort.';
  }
  if (
    request.pageContext !== undefined &&
    (typeof request.pageContext !== 'string' || request.pageContext.length > MAX_PAGE_CONTEXT_CHARS)
  ) {
    return 'Page context exceeds the allowed size.';
  }
  if (
    request.systemPrompt !== undefined &&
    (typeof request.systemPrompt !== 'string' ||
      request.systemPrompt.length > MAX_SYSTEM_PROMPT_CHARS)
  ) {
    return 'Platform context exceeds the allowed size.';
  }
  if (
    !Array.isArray(request.conversationHistory ?? []) ||
    (request.conversationHistory?.length ?? 0) > MAX_HISTORY_MESSAGES
  ) {
    return 'Conversation history exceeds the allowed size.';
  }
  for (const message of request.conversationHistory ?? []) {
    if (
      !message ||
      (message.role !== 'user' && message.role !== 'assistant') ||
      typeof message.content !== 'string' ||
      message.content.length > MAX_MESSAGE_CHARS
    ) {
      return 'Conversation history is malformed.';
    }
    if (
      !ManagedCloudUploadedChatAttachmentsSchema.safeParse(message.uploadedAttachments ?? [])
        .success
    )
      return 'Conversation history contains invalid uploaded attachment references.';
  }
  if (!Array.isArray(request.attachments ?? [])) return 'Attachments are malformed.';
  const fileAttachments = request.fileAttachments ?? [];
  if (!Array.isArray(fileAttachments) || fileAttachments.length > MANAGED_CHAT_MAX_ATTACHMENTS) {
    return 'Attachments are malformed.';
  }
  for (const file of fileAttachments) {
    if (
      !file ||
      typeof file.assetId !== 'string' ||
      !MANAGED_CHAT_FILE_ASSET_ID.test(file.assetId) ||
      typeof file.mimeType !== 'string' ||
      file.mimeType.length === 0 ||
      file.mimeType.length > 255
    ) {
      return 'Attachments are malformed.';
    }
  }
  const uploaded = ManagedCloudUploadedChatAttachmentsSchema.safeParse(
    request.uploadedAttachments ?? [],
  );
  if (!uploaded.success)
    return 'Uploaded attachments are malformed or exceed their message budget.';
  if (
    (request.attachments?.length ?? 0) + fileAttachments.length + uploaded.data.length >
    Math.min(MAX_CHAT_ATTACHMENT_COUNT, MANAGED_CHAT_MAX_ATTACHMENTS)
  )
    return 'The combined attachments exceed the message file limit.';
  try {
    const inlineBytes = (request.attachments ?? []).reduce(
      (bytes, attachment) => bytes + imageDataUrlByteLength(attachment),
      0,
    );
    const uploadedBytes = uploaded.data.reduce(
      (bytes, attachment) => bytes + attachment.byteCount,
      0,
    );
    if (inlineBytes + uploadedBytes > MANAGED_CHAT_MAX_ATTACHMENT_BYTES)
      return 'The combined attachments exceed the message byte limit.';
  } catch {
    return 'Inline attachments must be supported image data URLs.';
  }
  if (
    request.idempotencyKey !== undefined &&
    !IDEMPOTENCY_KEY_PATTERN.test(request.idempotencyKey)
  ) {
    return 'Invalid Managed Cloud request identity.';
  }
  if (
    request.agiWorkPlan !== undefined &&
    (request.workMode !== 'agiwork' ||
      !Array.isArray(request.agiWorkPlan) ||
      request.agiWorkPlan.length === 0 ||
      request.agiWorkPlan.length > AGIWORK_PLAN_MAX_STEPS ||
      request.agiWorkPlan.some(
        (step) =>
          typeof step !== 'string' ||
          !step.trim() ||
          step.trim().length > MAX_AGIWORK_PLAN_STEP_CHARS,
      ))
  ) {
    return 'The plan for this task is invalid.';
  }
  if (
    request.tools !== undefined &&
    (!Array.isArray(request.tools) ||
      (request.tools.length > 0 && request.completionMode === 'unattended'))
  ) {
    return 'Browser tools are not available for this turn.';
  }
  if (
    request.completionMode !== undefined &&
    request.completionMode !== 'interactive' &&
    request.completionMode !== 'unattended'
  ) {
    return 'Invalid Managed Cloud completion mode.';
  }
  if (request.conversationId !== undefined && !UUID_PATTERN.test(request.conversationId)) {
    return 'Invalid Managed Cloud conversation identifier.';
  }
  if (request.assistantMessageId !== undefined && !UUID_PATTERN.test(request.assistantMessageId)) {
    return 'Invalid Managed Cloud assistant message identifier.';
  }
  if (
    request.currentModelKey !== undefined &&
    request.currentModelKey !== null &&
    (typeof request.currentModelKey !== 'string' ||
      !request.currentModelKey.trim() ||
      request.currentModelKey.length > MAX_IDENTIFIER_CHARS)
  ) {
    return 'Current routing model is invalid.';
  }
  if (
    request.previousTaskType !== undefined &&
    request.previousTaskType !== null &&
    !ROUTING_TASK_TYPES.has(request.previousTaskType)
  ) {
    return 'Previous routing task is invalid.';
  }
  return null;
}

async function managedChatIdempotencyKey(
  kind: 'send' | 'approval' | 'input',
  value: string,
): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  const hex = Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join(
    '',
  );
  return `agi.chrome.${kind}.${hex}`;
}

function attachmentMime(dataUrl: string): string {
  const match = /^data:(image\/(?:png|jpeg|webp|gif));base64,/i.exec(dataUrl);
  return match?.[1]?.toLowerCase() ?? 'application/octet-stream';
}

/** Medium when the routed model offers it, so a fresh chat is not pinned to its lowest stop. */
function defaultAutoEffort(modelKey: string): Effort | undefined {
  return getModelEffortOptions(modelKey).includes('medium') ? 'medium' : undefined;
}

function isAutoSelection(selection: string): boolean {
  return selection === 'auto' || selection.startsWith('auto-');
}

export type UnattendedRunFailureCode = 'invalid_request' | 'server_error' | 'cancelled';

const UNATTENDED_INPUT_REQUIRED = {
  code: 'invalid_request',
  message: 'The scheduled AGI Cloud run requires input and cannot finish unattended.',
} as const;

/**
 * States a scheduled or shortcut run can end in without doing its work.
 * Reporting one as success marks the schedule finished, so each maps to an
 * error: a final one for a run that waits on a person or was cancelled, a
 * retryable one for a run that broke or stopped short.
 */
const UNATTENDED_UNFINISHED_TASK_STATES: Partial<
  Record<AgentTaskState, { code: UnattendedRunFailureCode; message: string }>
> = {
  awaiting_input: UNATTENDED_INPUT_REQUIRED,
  awaiting_approval: UNATTENDED_INPUT_REQUIRED,
  paused: { code: 'invalid_request', message: 'The scheduled AGI Cloud run is paused.' },
  failed: { code: 'server_error', message: 'The scheduled AGI Cloud run failed.' },
  partial: {
    code: 'server_error',
    message: 'The scheduled AGI Cloud run finished only part of its work.',
  },
  timed_out: {
    code: 'server_error',
    message: 'The scheduled AGI Cloud run stopped when it ran out of time.',
  },
  cancelled: { code: 'cancelled', message: 'The scheduled AGI Cloud run was cancelled.' },
};

export function unattendedRunFailure(
  taskState: AgentTaskState | undefined,
): { code: UnattendedRunFailureCode; message: string } | undefined {
  return taskState ? UNATTENDED_UNFINISHED_TASK_STATES[taskState] : undefined;
}

function adjudicateManagedChatCompletion(
  completionMode: ChromeManagedChatRequest['completionMode'],
  taskState: AgentTaskState | undefined,
  routing: ChromeManagedRoutingResult,
): ChromeManagedChatResult {
  const failure = completionMode === 'unattended' ? unattendedRunFailure(taskState) : undefined;
  if (failure) return { status: 'error', ...failure, routing };
  return { status: 'success', routing };
}

export function normalizeChromeManagedRoutingMetadata(
  value: unknown,
): ChromeManagedRoutingMetadata | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const modelKey = record['modelKey'];
  const taskType = record['taskType'];
  const reason = record['reason'];
  const requestedEffort = record['effort'];
  const answeredModel =
    record['answeredModel'] === undefined
      ? undefined
      : normalizeAnsweredModel(record['answeredModel']);
  if (
    answeredModel === null ||
    typeof modelKey !== 'string' ||
    modelKey.length === 0 ||
    modelKey.length > MAX_IDENTIFIER_CHARS ||
    !getModelMetadataById(modelKey) ||
    typeof taskType !== 'string' ||
    !ROUTING_TASK_TYPES.has(taskType as RoutingTaskType) ||
    typeof reason !== 'string' ||
    reason.length === 0 ||
    reason.length > 500
  ) {
    return null;
  }
  if (
    requestedEffort !== undefined &&
    (typeof requestedEffort !== 'string' ||
      !isWorkspaceReasoningEffort(requestedEffort) ||
      resolveModelEffort(modelKey, requestedEffort) !== requestedEffort)
  ) {
    return null;
  }
  return {
    modelKey,
    taskType: taskType as RoutingTaskType,
    reason,
    ...(requestedEffort === undefined ? {} : { effort: requestedEffort as Effort }),
    ...(answeredModel ? { answeredModel } : {}),
  };
}

export async function executeChromeManagedChat(
  request: ChromeManagedChatRequest,
  dependencies: ChromeManagedChatDependencies,
): Promise<ChromeManagedChatResult> {
  const validationError = validateRequest(request);
  if (validationError) {
    return { status: 'error', code: 'invalid_request', message: validationError };
  }

  let initialTools: readonly ToolDefinition[];
  try {
    if (request.tools !== undefined && !Array.isArray(request.tools)) {
      throw new Error('Invalid browser tool offering.');
    }
    initialTools = structuredClone(request.tools ?? []);
  } catch {
    return { status: 'error', code: 'invalid_request', message: 'Invalid browser tool offering.' };
  }
  if (
    request.callerToolContinuation !== undefined &&
    (typeof request.callerToolContinuation !== 'boolean' ||
      (request.callerToolContinuation && (!initialTools.length || !dependencies.callerCustody)))
  ) {
    return {
      status: 'error',
      code: 'invalid_request',
      message: 'Browser recovery state is unavailable for this turn. Send it again.',
    };
  }

  const userContent = buildUserContent(request.text.trim(), request.pageContext);
  const uploadedAttachments = ManagedCloudUploadedChatAttachmentsSchema.parse(
    request.uploadedAttachments ?? [],
  );
  const inlineAttachments = [...(request.attachments ?? [])];
  const historyAttachments: ManagedCloudChatAttachment[] = [];
  const history = (request.conversationHistory ?? []).map((message): FreeTrialMessage => {
    const uploaded = ManagedCloudUploadedChatAttachmentsSchema.parse(
      message.uploadedAttachments ?? [],
    );
    historyAttachments.push(...uploaded);
    return {
      role: message.role,
      content:
        uploaded.length > 0
          ? [{ type: 'text', text: message.content }, ...uploaded.map(chatAttachmentContentPart)]
          : message.content,
    };
  });
  let finalUserContent: FreeTrialMessage['content'] = userContent;
  try {
    if (inlineAttachments.length || uploadedAttachments.length || request.fileAttachments?.length) {
      finalUserContent = [
        ...createMultimodalUserContent(
          userContent,
          inlineAttachments,
          request.fileAttachments ?? [],
        ),
        ...uploadedAttachments.map(chatAttachmentContentPart),
      ];
    }
  } catch (error) {
    return {
      status: 'error',
      code: 'invalid_request',
      message: error instanceof Error ? error.message : 'Attachments are invalid.',
    };
  }

  let token = await dependencies.getAuthToken();
  if (!token) {
    return {
      status: 'error',
      code: 'auth_required',
      message: 'Sign in to use AGI Cloud chat.',
    };
  }

  let access: ManagedModelAccess;
  try {
    access = await dependencies.getModelAccess(token, request.signal);
  } catch (error) {
    if (error instanceof ScheduledTaskTransportControl) throw error;
    if (request.signal?.aborted) {
      return { status: 'error', code: 'cancelled', message: 'Cancelled.' };
    }
    if (error instanceof AccountUnavailableError) {
      return { status: 'error', code: 'account_suspended', message: error.message };
    }
    return {
      status: 'error',
      code:
        error instanceof Error && error.message.includes('Authentication')
          ? 'auth_required'
          : 'account_unavailable',
      message: error instanceof Error ? error.message : 'Unable to verify model access.',
    };
  }

  if (!canUseBillingPlanCapability(access.subscriptionTier, 'managed_chat')) {
    return {
      status: 'error',
      code: 'plan_required',
      message: 'Managed Cloud chat is not available for this AGI account.',
    };
  }
  if (
    request.workMode === 'agiwork' &&
    !canUseBillingPlanCapability(access.subscriptionTier, 'agi_work')
  ) {
    return {
      status: 'error',
      code: 'plan_required',
      message: `Multi-step tasks are included in ${billingPlanCapabilityPlanLabels('agi_work')}.`,
    };
  }

  const requestedSelection = request.modelSelection?.trim() || 'auto';
  const quickProfile = getAutoRoutingProfileTiers().find(
    (profile) => profile.profile === 'economy',
  );
  const quickAuto = request.quickMode === true && isAutoSelection(requestedSelection);
  if (quickAuto && (!quickProfile || !access.allowedAutoModes.includes(quickProfile.id))) {
    return {
      status: 'error',
      code: 'model_not_admitted',
      message: 'Quick routing is not available for this account. Choose Auto or a model directly.',
    };
  }
  const selection = quickAuto ? quickProfile!.id : requestedSelection;
  if (
    selection !== 'auto' &&
    selection.startsWith('auto-') &&
    !access.allowedAutoModes.includes(selection)
  ) {
    return {
      status: 'error',
      code: 'model_not_admitted',
      message: 'The selected Auto profile is not available for this account.',
    };
  }
  if (!isAutoSelection(selection) && !access.modelIds.includes(selection)) {
    return {
      status: 'error',
      code: 'model_not_admitted',
      message: 'The selected model is not available for this account.',
    };
  }

  const routing = resolveChromeManagedChatRoute({
    selection,
    admittedModelKeys: new Set(access.modelIds),
    text: request.text,
    subscriptionTier: access.subscriptionTier,
    history: (request.conversationHistory ?? []).map((message) => ({ ...message })),
    attachments: [
      ...inlineAttachments.map((attachment) => ({
        mime: attachmentMime(attachment),
        type: 'image',
      })),
      ...[...uploadedAttachments, ...historyAttachments.slice(-MAX_CHAT_ATTACHMENT_COUNT)]
        .slice(0, MAX_CHAT_ATTACHMENT_COUNT)
        .map((attachment) => ({
          mime: attachment.mimeType,
          type: attachment.type === 'image' ? 'image' : 'document',
        })),
      ...(request.fileAttachments ?? []).map((file) => ({
        mime: file.mimeType,
        type: file.mimeType.startsWith('image/') ? 'image' : 'document',
      })),
    ],
    currentModelKey: request.currentModelKey,
    previousTaskType: request.previousTaskType,
    tools: initialTools,
    ...(request.pageCount !== undefined ? { pageCount: request.pageCount } : {}),
  });
  if (routing.status === 'unavailable') {
    return {
      status: 'error',
      code: 'routing_unavailable',
      // The reasons name catalog models, which the user never sees.
      message: NO_ROUTE_MESSAGE,
    };
  }
  if (!access.modelIds.includes(routing.modelKey)) {
    return {
      status: 'error',
      code: 'model_not_admitted',
      message: 'The routed model is not available for this account.',
    };
  }
  const imageLimit = managedModelImageLimit(routing.modelKey);
  const imageCount =
    (request.attachments?.length ?? 0) +
    (request.fileAttachments ?? []).filter((file) => file.mimeType.startsWith('image/')).length +
    [...uploadedAttachments, ...historyAttachments].filter((file) => file.type === 'image').length;
  if (imageLimit !== null && imageCount > imageLimit) {
    return {
      status: 'error',
      code: 'invalid_request',
      message: imageLimitMessage(routing.modelKey, imageLimit),
    };
  }

  const messages: FreeTrialMessage[] = [];
  if (request.systemPrompt) messages.push({ role: 'system', content: request.systemPrompt });
  messages.push(...history);
  messages.push({ role: 'user', content: finalUserContent });

  // Auto chooses effort with the route. Until the user picks one, a model that offers Medium runs at
  // Medium, as the web app does, rather than at the first stop of its list.
  const effort =
    request.effort !== undefined
      ? resolveModelEffort(routing.modelKey, request.effort)
      : isAutoSelection(selection) && request.quickMode !== true
        ? defaultAutoEffort(routing.modelKey)
        : undefined;
  const routedModelSearches = getModelMetadataById(routing.modelKey)?.capabilities.search === true;

  let routingResult: ChromeManagedRoutingResult = {
    modelKey: routing.modelKey,
    taskType: routing.taskType,
    reason: routing.reason,
    ...(effort ? { effort } : {}),
  };
  await dependencies.onRouting?.(routingResult);

  const goal = request.text.trim();
  // The user's own words ask for something to happen in the open tab (scroll, type, click, open):
  // that is done with the page tools in the tab they are looking at, so no hosted search rides
  // along to answer it from somewhere else instead.
  const pageActionRequested = offersPageActions(initialTools) && requestsPageAction(goal);
  const reviewsPlan =
    request.workMode === 'agiwork' &&
    request.completionMode !== 'unattended' &&
    goal.length <= MAX_AGIWORK_GOAL_CHARS;
  const streamOptions: ManagedChatStreamOptions = {
    model: isAutoSelection(selection) ? selection : routing.modelKey,
    idempotencyKey: request.idempotencyKey ?? (await managedChatIdempotencyKey('send', request.id)),
    ...(effort ? { effort } : {}),
    extendedThinking: request.extendedThinking,
    // Nobody is there to answer an unattended run, so it stays the turn it was scheduled as.
    workMode:
      request.workMode === 'agiwork'
        ? 'agiwork'
        : request.completionMode === 'unattended'
          ? 'chat'
          : 'auto',
    ...(reviewsPlan ? { agiWorkGoal: goal } : {}),
    ...(reviewsPlan && request.agiWorkPlan
      ? { agiWorkPlan: request.agiWorkPlan.map((step) => step.trim()) }
      : {}),
    // While browser tools are offered for the turn the page is read in the tab, so no second, hosted
    // way to fetch a page rides along: it would raise its own server approval for a site the tab is
    // already on. Web search stays. The server is told "no" outright, so it does not infer a fetch
    // from the wording of the message.
    ...(routedModelSearches &&
    request.webSearch !== false &&
    request.workMode !== 'agiwork' &&
    !pageActionRequested
      ? initialTools.length > 0
        ? { webSearch: true, webFetch: false }
        : { webSearch: true, webFetch: true }
      : initialTools.length > 0
        ? { webFetch: false }
        : {}),
    ...(request.research === true && request.workMode !== 'agiwork' ? { research: true } : {}),
    ...(request.conversationId ? { conversationId: request.conversationId } : {}),
    ...(request.assistantMessageId ? { assistantMessageId: request.assistantMessageId } : {}),
    ...(request.memoryCommand ? { memoryCommand: request.memoryCommand } : {}),
    ...(request.skillName ? { skillName: request.skillName } : {}),
    signal: request.signal,
  };
  let latestTaskState: AgentTaskState | undefined;
  // The plan read above is this turn's own, so a plan that changed after the panel
  // admitted the stream still sends no tool definition the server would refuse.
  let tools =
    getModelMetadataById(routing.modelKey)?.capabilities.tools === true &&
    planAllowsChatBrowserTools(access.subscriptionTier)
      ? initialTools
      : [];
  if (request.sidePanelPage === true || request.pageAccessNeeded === true) {
    const guidance = sidePanelPageGuidance({
      pageAccessNeeded: request.pageAccessNeeded === true && tools.length === 0,
      pageAttached: Boolean(request.pageContext),
      readTool: tools.some((tool) => tool.function.name === CHAT_READ_PAGE_TOOL),
      actTool: tools.some((tool) => tool.function.name === CHAT_BROWSER_TASK_TOOL),
      actionRequested: pageActionRequested,
    });
    if (guidance) messages.unshift({ role: 'system', content: guidance });
  }
  let custodyAdmitted = false;
  const custodyFailure = (error: unknown): ChromeManagedChatResult => {
    console.warn('[managed-chat] browser task stopped:', error);
    return custodyFailureResult(error);
  };
  const custodyFailureResult = (error: unknown): ChromeManagedChatResult => ({
    status: 'error',
    code: request.signal?.aborted
      ? 'cancelled'
      : error instanceof CallerToolCustodyError && error.declinedByUser
        ? 'declined'
        : 'protocol_error',
    message: request.signal?.aborted
      ? 'Cancelled.'
      : error instanceof CallerToolCustodyError
        ? error.message
        : `Browser recovery state could not be saved${
            error instanceof Error && error.message ? ` (${error.message})` : ''
          }. Check the page before trying again.`,
    routing: routingResult,
  });
  let callerResume: CallerToolResumeRequest | undefined;
  const callerStaleStreak = new CallerStaleStreak();
  let callerStepCount = 0;
  let legSeparatorPending = false;
  for (let leg = 0; leg < MAX_MANAGED_TOOL_LEGS || callerResume !== undefined; leg += 1) {
    if (leg > 0) {
      // A tool leg can wait on the user and a browser task for minutes, longer
      // than a session token lives, so each continuation asks for a fresh one.
      token = await dependencies.getAuthToken();
      if (!token) {
        return {
          status: 'error',
          code: 'auth_required',
          message: 'Sign in to use AGI Cloud chat.',
        };
      }
    }
    const legTools = !callerResume && leg === MAX_MANAGED_TOOL_LEGS - 1 ? [] : tools;
    const legOptions: ManagedChatStreamOptions = {
      ...streamOptions,
      ...(leg === 0
        ? {}
        : {
            idempotencyKey: await managedChatIdempotencyKey(
              'send',
              `${streamOptions.idempotencyKey}:${leg}`,
            ),
          }),
      ...(legTools.length > 0 ? { tools: structuredClone(legTools) } : {}),
      ...(callerResume ? { callerResume: structuredClone(callerResume) } : {}),
      ...(request.callerToolContinuation === true && !callerResume && legTools.length > 0
        ? { callerToolContinuation: true }
        : {}),
    };
    let legText = '';
    let handoff: ToolCall[] | null = null;
    let continuation: Extract<FreeTrialChunk, { type: 'tool-handoff' }>['continuation'];
    let terminal: ChromeManagedChatResult | null = null;
    for (let attempt = 0; ; attempt += 1) {
      let admitted = false;
      let turnStillRunning = false;
      terminal = null;
      const attemptOptions: ManagedChatStreamOptions =
        attempt === 0 || callerResume
          ? legOptions
          : {
              ...legOptions,
              idempotencyKey: await managedChatIdempotencyKey(
                'send',
                `${streamOptions.idempotencyKey}:${leg}:${attempt}`,
              ),
            };
      if (!callerResume) {
        custodyAdmitted = false;
        if (legTools.length && dependencies.callerCustody) {
          try {
            await dependencies.callerCustody.admit(
              attemptOptions.idempotencyKey!,
              structuredClone(legTools),
              request.browserObservation,
            );
            custodyAdmitted = true;
          } catch (error) {
            return custodyFailure(error);
          }
        }
      }
      for await (const chunk of dependencies.streamChat(messages, token, attemptOptions)) {
        if (chunk.type !== 'error' && chunk.type !== 'answered-model') admitted = true;
        if (chunk.type === 'text') {
          // The words before a tool call and the words after it are two paragraphs, not one run.
          if (legSeparatorPending && chunk.text.length > 0) {
            legSeparatorPending = false;
            await dependencies.onText('\n\n');
          }
          legText += chunk.text;
          await dependencies.onText(chunk.text);
          continue;
        }
        if (chunk.type === 'code-execution') {
          await dependencies.onCodeExecution?.(chunk);
          continue;
        }
        if (chunk.type === 'agent-event') {
          if (chunk.envelope.event.type === 'task-state-changed') {
            latestTaskState = chunk.envelope.event.state;
          }
          await dependencies.onAgentEvent?.(chunk);
          continue;
        }
        if (chunk.type === 'approval-actions') {
          await dependencies.onApprovalActions?.(chunk.actions);
          continue;
        }
        if (chunk.type === 'generated-files') {
          await dependencies.onGeneratedFiles?.(chunk);
          continue;
        }
        if (chunk.type === 'interactive-card') {
          await dependencies.onInteractiveCard?.(chunk);
          continue;
        }
        if (chunk.type === 'sources') {
          await dependencies.onSources?.(chunk);
          continue;
        }
        if (chunk.type === 'run') {
          if (custodyAdmitted) {
            try {
              await dependencies.callerCustody!.bindRun(chunk.run.runId);
            } catch (error) {
              return custodyFailure(error);
            }
          }
          if (chunk.run.state) latestTaskState = chunk.run.state;
          await dependencies.onRunReference?.(chunk.run);
          continue;
        }
        if (chunk.type === 'quota-warning') {
          await dependencies.onQuotaWarning?.(chunk.warning);
          continue;
        }
        if (chunk.type === 'work-withheld') {
          await dependencies.onWorkWithheld?.();
          continue;
        }
        if (chunk.type === 'answered-model') {
          if (chunk.model !== (routingResult.answeredModel ?? routingResult.modelKey)) {
            routingResult = { ...routingResult, answeredModel: chunk.model };
            await dependencies.onRouting?.(routingResult);
          }
          continue;
        }
        if (chunk.type === 'tool-handoff') {
          handoff = chunk.calls;
          continuation = chunk.continuation;
          continue;
        }
        if (chunk.type === 'error') {
          turnStillRunning = chunk.turnStillRunning === true;
          terminal = {
            status: 'error',
            code: chunk.code,
            message: chunk.message,
            ...(chunk.retryAfterSeconds !== undefined
              ? { retryAfterSeconds: chunk.retryAfterSeconds }
              : {}),
            ...(chunk.requestId !== undefined ? { requestId: chunk.requestId } : {}),
            ...(chunk.quota ? { quota: chunk.quota } : {}),
            routing: routingResult,
          };
          break;
        }
        if (!handoff) {
          terminal = adjudicateManagedChatCompletion(
            request.completionMode,
            latestTaskState,
            routingResult,
          );
        }
        break;
      }
      if (
        leg > 0 &&
        !admitted &&
        !turnStillRunning &&
        attempt < MANAGED_TOOL_CONTINUATION_RETRIES &&
        terminal?.status === 'error' &&
        terminal.code === 'server_error' &&
        !request.signal?.aborted
      ) {
        await waitBeforeContinuationRetry(attempt, request.signal);
        continue;
      }
      break;
    }
    if (terminal) {
      if (
        custodyAdmitted &&
        terminal.status === 'success' &&
        ((!callerResume && latestTaskState === undefined) ||
          (latestTaskState !== undefined && TERMINAL_AGENT_TASK_STATES.has(latestTaskState)))
      ) {
        try {
          await dependencies.callerCustody!.finish();
        } catch (error) {
          return custodyFailure(error);
        }
      }
      return terminal;
    }
    if (!handoff) break;
    if (callerResume && !continuation) {
      return {
        status: 'error',
        code: 'protocol_error',
        message: 'The resumed caller task lost its owned continuation.',
        routing: routingResult,
      };
    }
    if (!dependencies.onToolHandoff || legTools.length === 0) {
      return {
        status: 'error',
        code: 'protocol_error',
        message: 'AGI Cloud asked for a browser tool this turn did not offer.',
        routing: routingResult,
      };
    }
    let ownedCalls = handoff;
    let ownedCursor: Omit<CallerToolResumeRequest, 'tool_results' | 'observations'> | undefined;
    if (continuation) {
      if (callerStepCount >= MAX_CALLER_TOOL_STEPS) {
        return {
          status: 'error',
          code: 'protocol_error',
          message: 'The browser task exceeded its caller action budget.',
          routing: routingResult,
        };
      }
      callerStepCount += 1;
      const calls = HostedCallerToolBatchSchema.safeParse(handoff);
      const checkpointCalls = HostedCallerToolBatchSchema.safeParse(continuation.calls);
      if (
        !calls.success ||
        !checkpointCalls.success ||
        JSON.stringify(calls.data) !== JSON.stringify(checkpointCalls.data) ||
        calls.data.some(
          (call) => !legTools.some((tool) => tool.function.name === call.function.name),
        )
      ) {
        return {
          status: 'error',
          code: 'protocol_error',
          message: 'The pending caller actions do not match this run’s browser tool offering.',
          routing: routingResult,
        };
      }
      const checkpoint = CallerToolResumeRequestSchema.safeParse({
        schema_version: continuation.schema_version,
        run_id: continuation.run_id,
        turn_id: continuation.turn_id,
        next_event_sequence: continuation.next_event_sequence,
        tool_results: calls.data.map((call) => ({ tool_call_id: call.id, content: '' })),
      });
      if (
        !checkpoint.success ||
        (callerResume &&
          (checkpoint.data.run_id !== callerResume.run_id ||
            checkpoint.data.next_event_sequence <= callerResume.next_event_sequence))
      ) {
        return {
          status: 'error',
          code: 'protocol_error',
          message: 'The caller checkpoint does not advance the current browser run.',
          routing: routingResult,
        };
      }
      const { tool_results: _preflightResults, ...cursor } = checkpoint.data;
      ownedCursor = cursor;
      ownedCalls = calls.data;
    }
    if (request.signal?.aborted) {
      return { status: 'error', code: 'cancelled', message: 'Cancelled.', routing: routingResult };
    }
    const custodyCheckpoint = ownedCursor
      ? { ...ownedCursor, calls: structuredClone(ownedCalls) }
      : undefined;
    let replay: CallerToolResumeRequest | null = null;
    if (custodyAdmitted && custodyCheckpoint) {
      try {
        replay = await dependencies.callerCustody!.claim(custodyCheckpoint);
        if (replay) {
          const { tool_results: _results, observations: _observations, ...replayCursor } = replay;
          if (JSON.stringify(replayCursor) !== JSON.stringify(ownedCursor))
            throw new CallerToolCustodyError(
              'The saved browser receipt belongs to another checkpoint.',
            );
        }
      } catch (error) {
        return custodyFailure(error);
      }
    }
    if (request.signal?.aborted)
      return { status: 'error', code: 'cancelled', message: 'Cancelled.', routing: routingResult };
    let outcome: ChromeManagedToolHandoffOutcome;
    if (replay) {
      outcome = {
        status: 'resolved',
        results: replay.tool_results.map((result) => ({
          toolCallId: result.tool_call_id,
          content: result.content,
        })),
      };
    } else if (custodyCheckpoint && custodyAdmitted) {
      try {
        outcome = await executeOwnedCallerToolCalls({
          checkpoint: custodyCheckpoint,
          custody: dependencies.callerCustody!,
          dispatch: dependencies.onToolHandoff,
          signal: request.signal,
          staleStreak: callerStaleStreak,
          ...(dependencies.beforeCallerAction
            ? {
                beforeAction: (call) =>
                  dependencies.beforeCallerAction!(structuredClone(custodyCheckpoint), call),
              }
            : {}),
        });
      } catch (error) {
        return custodyFailure(error);
      }
    } else {
      outcome = custodyCheckpoint
        ? await dependencies.onToolHandoff(
            structuredClone(ownedCalls),
            structuredClone(custodyCheckpoint),
          )
        : await dependencies.onToolHandoff(structuredClone(ownedCalls));
    }
    if (outcome.status === 'cancelled' || request.signal?.aborted) {
      return { status: 'error', code: 'cancelled', message: 'Cancelled.', routing: routingResult };
    }
    const resultsById = new Map(outcome.results.map((result) => [result.toolCallId, result]));
    if (ownedCursor) {
      const parsed = CallerToolResumeRequestSchema.safeParse({
        ...ownedCursor,
        tool_results: outcome.results.map((result) => ({
          tool_call_id: result.toolCallId,
          content: result.content,
        })),
        ...(replay?.observations ? { observations: replay.observations } : {}),
      });
      if (
        !parsed.success ||
        outcome.results.length !== ownedCalls.length ||
        ownedCalls.some((call) => !resultsById.has(call.id))
      ) {
        return {
          status: 'error',
          code: 'protocol_error',
          message: 'The browser results do not match the pending caller actions.',
          routing: routingResult,
        };
      }
      if (custodyAdmitted && custodyCheckpoint && !replay) {
        try {
          callerResume = await dependencies.callerCustody!.complete(custodyCheckpoint, parsed.data);
        } catch (error) {
          return custodyFailure(error);
        }
      } else {
        callerResume = parsed.data;
      }
    } else {
      callerResume = undefined;
      if (custodyAdmitted) {
        try {
          await dependencies.callerCustody!.finish();
        } catch (error) {
          return custodyFailure(error);
        }
        custodyAdmitted = false;
      }
    }
    legSeparatorPending = legText.trim().length > 0 && !/\s$/u.test(legText);
    messages.push({ role: 'assistant', content: legText, tool_calls: ownedCalls });
    for (const call of ownedCalls) {
      messages.push({
        role: 'tool',
        tool_call_id: call.id,
        content: callerResume
          ? resultsById.get(call.id)!.content
          : (
              resultsById.get(call.id)?.content ?? 'This browser tool did not return a result.'
            ).slice(0, MAX_CHAT_TOOL_RESULT_CHARS),
      });
    }
    if (outcome.tools && !ownedCursor) tools = structuredClone(outcome.tools);
  }

  return {
    status: 'error',
    code: 'protocol_error',
    message: 'AGI Cloud closed the stream without a terminal event.',
    routing: routingResult,
  };
}

async function relayManagedResume(
  stream: AsyncGenerator<FreeTrialChunk>,
  dependencies: ChromeManagedResumeHandlers,
  unterminatedMessage: string,
  expectedRunId: string,
): Promise<ChromeManagedApprovalResult> {
  for await (const chunk of stream) {
    if (chunk.type === 'text') {
      await dependencies.onText(chunk.text);
      continue;
    }
    if (chunk.type === 'code-execution') {
      await dependencies.onCodeExecution?.(chunk);
      continue;
    }
    if (chunk.type === 'agent-event') {
      await dependencies.onAgentEvent?.(chunk);
      continue;
    }
    if (chunk.type === 'approval-actions') {
      await dependencies.onApprovalActions?.(chunk.actions);
      continue;
    }
    if (chunk.type === 'generated-files') {
      await dependencies.onGeneratedFiles?.(chunk);
      continue;
    }
    if (chunk.type === 'interactive-card') {
      await dependencies.onInteractiveCard?.(chunk);
      continue;
    }
    if (chunk.type === 'sources') {
      await dependencies.onSources?.(chunk);
      continue;
    }
    if (chunk.type === 'run') {
      if (chunk.run.runId !== expectedRunId)
        return {
          status: 'error',
          code: 'protocol_error',
          message: 'The continuation returned another run.',
        };
      await dependencies.onRunReference?.(chunk.run);
      continue;
    }
    if (chunk.type === 'quota-warning') {
      await dependencies.onQuotaWarning?.(chunk.warning);
      continue;
    }
    if (chunk.type === 'answered-model') continue;
    if (chunk.type === 'tool-handoff') {
      if (
        dependencies.onCallerCheckpoint &&
        chunk.continuation &&
        chunk.continuation.run_id === expectedRunId &&
        JSON.stringify(chunk.calls) === JSON.stringify(chunk.continuation.calls)
      ) {
        const { calls, ...cursor } = chunk.continuation;
        const parsed = CallerToolResumeRequestSchema.safeParse({
          ...cursor,
          tool_results: calls.map((call) => ({ tool_call_id: call.id, content: '' })),
        });
        if (parsed.success && HostedCallerToolBatchSchema.safeParse(calls).success) {
          await dependencies.onCallerCheckpoint(structuredClone(chunk.continuation));
          continue;
        }
      }
      return {
        status: 'error',
        code: 'protocol_error',
        message:
          'This run has more browser work. Its original browser context must be recovered before continuing.',
      };
    }
    if (chunk.type === 'error') {
      return {
        status: 'error',
        code: chunk.code,
        message: chunk.message,
        ...(chunk.retryAfterSeconds !== undefined
          ? { retryAfterSeconds: chunk.retryAfterSeconds }
          : {}),
        ...(chunk.requestId !== undefined ? { requestId: chunk.requestId } : {}),
        ...(chunk.quota ? { quota: chunk.quota } : {}),
      };
    }
    return { status: 'success' };
  }

  return { status: 'error', code: 'protocol_error', message: unterminatedMessage };
}

export async function executeChromeManagedApproval(
  request: ChromeManagedApprovalRequest,
  dependencies: ChromeManagedApprovalDependencies,
): Promise<ChromeManagedApprovalResult> {
  if (
    !STREAM_ID_PATTERN.test(request.id) ||
    !ManagedCloudAgentRunReferenceSchema.safeParse(request.run).success ||
    !ToolApprovalResumeRequestSchema.safeParse({
      run_id: request.run.runId,
      tool_approvals: request.toolApprovals,
      ...(request.guidance === undefined ? {} : { guidance: request.guidance }),
    }).success
  ) {
    return {
      status: 'error',
      code: 'invalid_request',
      message: 'Invalid Managed Cloud approval request.',
    };
  }

  request = {
    ...request,
    run: { ...request.run },
    toolApprovals: structuredClone(request.toolApprovals),
    ...(request.originalCallerToolNames !== undefined
      ? { originalCallerToolNames: [...request.originalCallerToolNames] }
      : {}),
  };
  const token = await dependencies.getAuthToken();
  if (!token) {
    return {
      status: 'error',
      code: 'auth_required',
      message: 'Sign in to continue this Managed Cloud approval.',
    };
  }

  return relayManagedResume(
    dependencies.streamApproval(request.run.runId, request.toolApprovals, token, {
      signal: request.signal,
      ...(request.originalCallerToolNames !== undefined
        ? { originalCallerToolNames: request.originalCallerToolNames }
        : {}),
      ...(request.guidance === undefined ? {} : { guidance: request.guidance }),
      idempotencyKey: await managedChatIdempotencyKey(
        'approval',
        `${request.id}:${request.run.runId}:${JSON.stringify(request.toolApprovals)}:${request.guidance ?? ''}`,
      ),
    }),
    dependencies,
    'AGI Cloud closed the approval stream without a terminal event.',
    request.run.runId,
  );
}

export async function executeChromeManagedToolInput(
  request: ChromeManagedToolInputRequest,
  dependencies: ChromeManagedToolInputDependencies,
): Promise<ChromeManagedApprovalResult> {
  if (
    !STREAM_ID_PATTERN.test(request.id) ||
    !ManagedCloudAgentRunReferenceSchema.safeParse(request.run).success ||
    !ToolInputResumeRequestSchema.safeParse({
      run_id: request.run.runId,
      tool_inputs: request.toolInputs,
    }).success
  ) {
    return {
      status: 'error',
      code: 'invalid_request',
      message: 'Invalid Managed Cloud input response.',
    };
  }

  request = {
    ...request,
    run: { ...request.run },
    toolInputs: structuredClone(request.toolInputs),
    ...(request.originalCallerToolNames !== undefined
      ? { originalCallerToolNames: [...request.originalCallerToolNames] }
      : {}),
  };
  const token = await dependencies.getAuthToken();
  if (!token) {
    return {
      status: 'error',
      code: 'auth_required',
      message: 'Sign in to answer this Managed Cloud request.',
    };
  }

  return relayManagedResume(
    dependencies.streamToolInput(request.run.runId, request.toolInputs, token, {
      signal: request.signal,
      ...(request.originalCallerToolNames !== undefined
        ? { originalCallerToolNames: request.originalCallerToolNames }
        : {}),
      idempotencyKey: await managedChatIdempotencyKey(
        'input',
        `${request.id}:${request.run.runId}:${request.run.lastSequence}:${JSON.stringify(request.toolInputs)}`,
      ),
    }),
    dependencies,
    'AGI Cloud closed the input stream without a terminal event.',
    request.run.runId,
  );
}

export function createChromeManagedChatDependencies(
  onText: ChromeManagedChatDependencies['onText'],
  callbacks: Pick<
    ChromeManagedChatDependencies,
    | 'onRouting'
    | 'onCodeExecution'
    | 'onAgentEvent'
    | 'onApprovalActions'
    | 'onGeneratedFiles'
    | 'onInteractiveCard'
    | 'onSources'
    | 'onRunReference'
    | 'onQuotaWarning'
    | 'onWorkWithheld'
    | 'onToolHandoff'
    | 'beforeCallerAction'
  > = {},
): ChromeManagedChatDependencies {
  return { ...DEFAULT_DEPENDENCIES, onText, ...callbacks };
}

export function createChromeManagedApprovalDependencies(
  onText: ChromeManagedApprovalDependencies['onText'],
  callbacks: Pick<
    ChromeManagedApprovalDependencies,
    | 'onCodeExecution'
    | 'onAgentEvent'
    | 'onApprovalActions'
    | 'onGeneratedFiles'
    | 'onInteractiveCard'
    | 'onSources'
    | 'onRunReference'
    | 'onQuotaWarning'
  > = {},
): ChromeManagedApprovalDependencies {
  return { ...DEFAULT_APPROVAL_DEPENDENCIES, onText, ...callbacks };
}

export function createChromeManagedToolInputDependencies(
  onText: ChromeManagedToolInputDependencies['onText'],
  callbacks: ChromeManagedResumeCallbacks = {},
): ChromeManagedToolInputDependencies {
  return { ...DEFAULT_TOOL_INPUT_DEPENDENCIES, onText, ...callbacks };
}

export interface ChromeManagedCallerResumeRequest {
  id: string;
  run: ManagedCloudAgentRunReference;
  receipt: CallerToolResumeRequest;
  originalToolNames: readonly string[];
  signal?: AbortSignal;
}
export interface ChromeManagedCallerResumeDependencies extends ChromeManagedResumeHandlers {
  getAuthToken: typeof getAuthToken;
  streamCaller: typeof streamManagedCallerReceipt;
}
export function createChromeManagedCallerResumeDependencies(
  onText: ChromeManagedResumeHandlers['onText'],
  callbacks: ChromeManagedResumeCallbacks = {},
): ChromeManagedCallerResumeDependencies {
  return { getAuthToken, streamCaller: streamManagedCallerReceipt, onText, ...callbacks };
}
export async function executeChromeManagedCallerResume(
  request: ChromeManagedCallerResumeRequest,
  dependencies: ChromeManagedCallerResumeDependencies,
): Promise<ChromeManagedApprovalResult> {
  const receipt = CallerToolResumeRequestSchema.safeParse(request.receipt);
  if (
    !STREAM_ID_PATTERN.test(request.id) ||
    !ManagedCloudAgentRunReferenceSchema.safeParse(request.run).success ||
    !receipt.success ||
    receipt.data.run_id !== request.run.runId ||
    !Array.isArray(request.originalToolNames) ||
    request.originalToolNames.length === 0 ||
    !request.originalToolNames.every(
      (name) => typeof name === 'string' && name.trim().length > 0,
    ) ||
    new Set(request.originalToolNames).size !== request.originalToolNames.length
  )
    return {
      status: 'error',
      code: 'invalid_request',
      message: 'Invalid saved browser continuation.',
    };
  const names = [...request.originalToolNames];
  if (request.signal?.aborted) return { status: 'error', code: 'cancelled', message: 'Cancelled.' };
  let token: string | null;
  try {
    token = await dependencies.getAuthToken();
  } catch {
    return {
      status: 'error',
      code: request.signal?.aborted ? 'cancelled' : 'server_error',
      message: 'Sign-in could not be refreshed for the saved browser result.',
    };
  }
  if (request.signal?.aborted) return { status: 'error', code: 'cancelled', message: 'Cancelled.' };
  if (!token)
    return {
      status: 'error',
      code: 'auth_required',
      message: 'Sign in to continue this browser task.',
    };
  try {
    return await relayManagedResume(
      dependencies.streamCaller(receipt.data, names, token, {
        ...(request.signal ? { signal: request.signal } : {}),
      }),
      dependencies,
      'The saved browser continuation closed without a terminal event.',
      request.run.runId,
    );
  } catch (error) {
    if (error instanceof ScheduledTaskTransportControl) throw error;
    return {
      status: 'error',
      code: request.signal?.aborted ? 'cancelled' : 'server_error',
      message:
        'The saved browser result could not be delivered. Its receipt is retained for recovery.',
    };
  }
}
