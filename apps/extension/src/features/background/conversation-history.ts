import { storedReviewFrames, type BrowserReviewFrame } from '../computer-use/reviewFrames';
import { redactBrowserTypingActivity } from '../computer-use/browserTurnActivity';
import {
  AgentEventEnvelopeSchema,
  ManagedCloudAgentRunReferenceSchema,
  parseGeneratedFilesDelta,
  readPersistedInteractiveCards,
  CONVERSATION_TITLE_MAX_LENGTH,
  type CouncilMessageReference,
  type GeneratedFileWire,
  type ManagedCloudAgentRunReference,
  type ManagedCloudConversation,
  ToolApprovalActionHashSchema,
} from '@agiworkforce/cloud-contracts';
import {
  TERMINAL_AGENT_TASK_STATES,
  getModelMetadataById,
  isWorkspaceReasoningEffort,
  type Effort,
  type InteractiveCard,
  type RoutingTaskType,
} from '@agiworkforce/types';
import type { AgentEvent, AgentEventEnvelope } from '@agiworkforce/types/protocol';
import type {
  SidePanelMessageAttachment,
  SidePanelPageReference,
  SidePanelSource,
} from '../side-panel/chat-state';
import {
  normalizeManagedCloudOwner,
  managedCloudOwnerKey,
  sameManagedCloudOwner,
  type ManagedCloudOwner,
} from '../cloud-bridge/managedCloudAuthority';
import { cloudMirroringEnabledSnapshot } from '../privacy/cloudMirroring';
import { ROUTING_TASK_TYPES } from '../cloud-bridge/managedChatRouting';
import { isChromeVideoTaskId } from '../cloud-bridge/videoTaskId';
import { councilOwnsAnswer, readCouncilTurn, type CouncilStart } from '../../lib/councilTurn';
import { UUID_PATTERN } from '../../lib/uuid';
import { t } from '../../i18n';
import {
  CODE_EXECUTION_OUTPUT_MAX_CHARS,
  type ManagedCodeExecution,
} from '../cloud-bridge/freeTrialClient';

export const BROWSER_STORE_KEY = 'agi_browser_conversations_v2';
const LEGACY_BROWSER_STORE_KEY = 'agi_browser_conversations_v1';
const LEGACY_HISTORY_KEY = 'agi_conversation_history';
const LEGACY_ACTIVE_MESSAGES_KEY = 'agi_side_panel_messages';
export const MAX_CONVERSATIONS = 100;
const MAX_CONVERSATION_SCAN = MAX_CONVERSATIONS * 2;
export const MAX_MESSAGES_PER_CONVERSATION = 100;
export const MAX_HISTORY_CONTENT_CHARS = 64_000;
const MAX_HISTORY_QUERY_CHARS = 200;
const MAX_SEARCHABLE_CHARS_PER_CONVERSATION = 128_000;
export const MAX_CONVERSATION_STORE_BYTES = 4 * 1024 * 1024;
const MAX_CONVERSATION_ENTRY_BYTES = 1024 * 1024;
const MAX_NORMALIZED_STORE_CONTENT_CHARS = 3 * 1024 * 1024;
const MAX_NORMALIZED_CONVERSATION_CONTENT_CHARS = 768 * 1024;
const MAX_STORED_AGENT_EVENTS_PER_MESSAGE = 200;
const MAX_STORED_AGENT_EVENTS_TOTAL = 1_000;
const MAX_STORED_GENERATED_FILES_PER_MESSAGE = 20;
const MAX_AGENT_EVENT_SERIALIZED_CHARS = 32_000;
const MAX_AGENT_EVENT_SERIALIZED_CHARS_TOTAL = 512 * 1024;
const TTL_MS = 30 * 24 * 60 * 60 * 1000;
const CONVERSATION_STORE_LOCK = 'agi-browser-conversation-store-v2';
const MAX_BACKGROUND_MESSAGES = 100;
export const MAX_CONVERSATION_TITLE_CHARS = CONVERSATION_TITLE_MAX_LENGTH;
const MAX_CONVERSATION_PROJECT_ID_CHARS = 128;
const BACKGROUND_DELIVERY_ID_PATTERN = /^[A-Za-z0-9._:-]{8,128}$/;
const REMOTE_VERSION_PATTERN = /^\d{1,19}$/;
const AUTO_ROUTE_REASON_PATTERN = /^[a-z_]{1,40}$/;
export const BACKGROUND_ANSWER_TRUNCATION_NOTICE =
  '\n\n[Answer truncated because it exceeded the browser-local history limit.]';

const MAX_CLOUD_SYNC_ERROR_CHARS = 200;
export const MAX_HISTORY_ERROR_TEXT_CHARS = 1_000;
const MAX_STORED_MESSAGE_ATTACHMENTS = 20;
const MAX_STORED_MESSAGE_PAGES = 8;
const MAX_STORED_MESSAGE_SOURCES = 40;
const MAX_STORED_LABEL_CHARS = 300;
const MAX_STORED_SNIPPET_CHARS = 600;
const MAX_STORED_URL_CHARS = 2_048;
const MAX_STORED_DURATION_MS = 24 * 60 * 60 * 1000;

export type ConversationRuntime = 'managed-cloud' | 'local';

export interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
  timestamp: number;
  /** Still mid-reply as of the last save; see `SidePanelChatMessage.interrupted`. */
  streaming?: boolean;
  backgroundDeliveryId?: string;
  agentEvents?: AgentEventEnvelope[];
  browserEvents?: AgentEventEnvelope[];
  browserReviewFrames?: BrowserReviewFrame[];
  cloudAgentRun?: ManagedCloudAgentRunReference;
  cloudApprovalDecisions?: Record<string, 'approved' | 'rejected'>;
  cloudApprovalActions?: Record<string, string>;
  cloudApprovalError?: string;
  managedQuickMode?: boolean;
  agiWorkPlanDeclined?: boolean;
  /** The user stopped this reply before any text arrived; synced as finishReason 'stopped'. */
  stoppedByUser?: boolean;
  model?: string;
  autoRouteReason?: string;
  movedFromModel?: string;
  provider?: string;
  generatedFiles?: GeneratedFileWire[];
  interactiveCards?: InteractiveCard[];
  codeExecution?: ManagedCodeExecution;
  videoTaskId?: string;
  videoStartId?: string;
  council?: CouncilMessageReference;
  councilStart?: CouncilStart;
  attachments?: SidePanelMessageAttachment[];
  pages?: SidePanelPageReference[];
  sources?: SidePanelSource[];
  citations?: SidePanelSource[];
  durationMs?: number;
  runtime?: ConversationRuntime;
  error?: boolean;
  errorText?: string;
  streamCancellation?: 'pending' | 'unconfirmed';
  cloudMessageId?: string;
  cloudSyncedAt?: number;
  cloudSyncedChars?: number;
  cloudSyncedFingerprint?: string;
}

export interface ConversationCloudSyncState {
  conversationId?: string;
  organizationId?: string | null;
  createAcknowledged?: boolean;
  syncedTitle?: string;
  syncedProjectId?: string | null;
  syncedPinned?: boolean;
  syncedStarred?: boolean;
  syncedArchived?: boolean;
  remoteUpdatedAt?: string;
  remoteVersion?: string;
  remoteImportedAt?: number;
  messagesLoaded?: boolean;
  totalMessageCount?: number;
  messagesOffset?: number;
  state: 'idle' | 'pending' | 'error' | 'blocked';
  blockedReason?: 'non-cloud-runtime' | 'auth' | 'policy' | 'not-found' | 'workspace';
  lastError?: string;
  lastAttemptAt?: number;
  retryAfter?: number;
  retryAfterStatedByServer?: boolean;
}

export interface ConversationEntry {
  id: string;
  owner: ManagedCloudOwner;
  title: string;
  messages: HistoryMessage[];
  savedAt: number;
  routing: ConversationRoutingState;
  projectId?: string;
  customTitle?: string;
  pinned?: boolean;
  starred?: boolean;
  archived?: boolean;
  cloudSync?: ConversationCloudSyncState;
}

export interface ConversationEntryChanges {
  customTitle?: string | null;
  pinned?: boolean;
  archived?: boolean;
  projectId?: string | null;
}

export interface ConversationRoutingState {
  selectedModel: string;
  currentModelKey?: string;
  previousTaskType?: RoutingTaskType;
  effort?: Effort;
}

export interface BackgroundTurn {
  prompt: string;
  answer: string;
  timestamp?: number;
  deliveryId?: string;
  runtime?: ConversationRuntime;
  answeredModel?: string;
}

export interface BackgroundTurnAppendResult {
  entry: ConversationEntry;
  status: 'inserted' | 'updated' | 'unchanged';
  persistedAnswer: string;
}

interface BrowserConversationStore {
  version: 2;
  activeConversationId: string | null;
  activeOwner: ManagedCloudOwner | null;
  conversations: ConversationEntry[];
}

const EMPTY_STORE: BrowserConversationStore = {
  version: 2,
  activeConversationId: null,
  activeOwner: null,
  conversations: [],
};

let mutationQueue: Promise<void> = Promise.resolve();

interface HistoryNormalizationBudget {
  remainingContentChars: number;
  remainingAgentEvents: number;
  remainingAgentEventChars: number;
}

function createHistoryNormalizationBudget(
  contentChars = MAX_NORMALIZED_CONVERSATION_CONTENT_CHARS,
  agentEvents = MAX_STORED_AGENT_EVENTS_TOTAL,
  agentEventChars = MAX_AGENT_EVENT_SERIALIZED_CHARS_TOTAL,
): HistoryNormalizationBudget {
  return {
    remainingContentChars: contentChars,
    remainingAgentEvents: agentEvents,
    remainingAgentEventChars: agentEventChars,
  };
}

function cloneHistoryNormalizationBudget(
  budget: HistoryNormalizationBudget,
): HistoryNormalizationBudget {
  return { ...budget };
}

function commitHistoryNormalizationBudget(
  target: HistoryNormalizationBudget,
  source: HistoryNormalizationBudget,
): void {
  target.remainingContentChars = source.remainingContentChars;
  target.remainingAgentEvents = source.remainingAgentEvents;
  target.remainingAgentEventChars = source.remainingAgentEventChars;
}

function boundedStructuredChars(value: unknown, maximum: number): number | null {
  const stack: Array<{ value: unknown; depth: number }> = [{ value, depth: 0 }];
  const seen = new WeakSet<object>();
  let estimatedChars = 0;
  let visitedNodes = 0;

  while (stack.length > 0) {
    const current = stack.pop()!;
    visitedNodes += 1;
    if (visitedNodes > 2_048 || current.depth > 24) return null;
    const candidate = current.value;
    if (candidate === null) {
      estimatedChars += 4;
    } else if (typeof candidate === 'string') {
      estimatedChars += candidate.length + 2;
    } else if (typeof candidate === 'number' || typeof candidate === 'boolean') {
      estimatedChars += 16;
    } else if (typeof candidate === 'object') {
      if (seen.has(candidate)) return null;
      seen.add(candidate);
      if (Array.isArray(candidate)) {
        if (candidate.length > 512) return null;
        estimatedChars += candidate.length + 2;
        for (let index = candidate.length - 1; index >= 0; index -= 1) {
          stack.push({ value: candidate[index], depth: current.depth + 1 });
        }
      } else {
        let propertyCount = 0;
        for (const key in candidate as Record<string, unknown>) {
          if (!Object.prototype.hasOwnProperty.call(candidate, key)) continue;
          propertyCount += 1;
          if (propertyCount > 512) return null;
          estimatedChars += key.length + 3;
          stack.push({
            value: (candidate as Record<string, unknown>)[key],
            depth: current.depth + 1,
          });
        }
      }
    } else {
      return null;
    }
    if (estimatedChars > maximum) return null;
  }
  return estimatedChars;
}

function normalizeStoredAgentEvents(
  value: unknown,
  budget: HistoryNormalizationBudget,
): AgentEventEnvelope[] | undefined {
  if (!Array.isArray(value) || budget.remainingAgentEvents <= 0) return undefined;
  if (budget.remainingAgentEventChars <= 0) return undefined;
  const rawEvents = value.slice(
    -Math.min(MAX_STORED_AGENT_EVENTS_PER_MESSAGE, budget.remainingAgentEvents),
  );
  const parsedEvents: AgentEventEnvelope[] = [];
  let consumedEventChars = 0;
  for (const rawEvent of rawEvents) {
    const eventChars = boundedStructuredChars(rawEvent, MAX_AGENT_EVENT_SERIALIZED_CHARS);
    if (eventChars === null || consumedEventChars + eventChars > budget.remainingAgentEventChars) {
      continue;
    }
    const parsed = AgentEventEnvelopeSchema.safeParse(rawEvent);
    if (!parsed.success) continue;
    parsedEvents.push(parsed.data);
    consumedEventChars += eventChars;
  }
  if (parsedEvents.length === 0) return undefined;
  budget.remainingAgentEvents -= parsedEvents.length;
  budget.remainingAgentEventChars -= consumedEventChars;
  return parsedEvents;
}

function normalizeHistoryMessage(
  value: unknown,
  budget: HistoryNormalizationBudget,
): HistoryMessage | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const message = value as Record<string, unknown>;
  if (
    (message['role'] !== 'user' && message['role'] !== 'assistant') ||
    typeof message['content'] !== 'string' ||
    message['content'].length > MAX_HISTORY_CONTENT_CHARS ||
    typeof message['timestamp'] !== 'number' ||
    !Number.isFinite(message['timestamp'])
  ) {
    return undefined;
  }
  if (message['content'].length > budget.remainingContentChars) return undefined;
  budget.remainingContentChars -= message['content'].length;

  const normalized: HistoryMessage = {
    role: message['role'],
    content: message['content'],
    timestamp: message['timestamp'],
  };
  if (
    typeof message['backgroundDeliveryId'] === 'string' &&
    BACKGROUND_DELIVERY_ID_PATTERN.test(message['backgroundDeliveryId'])
  ) {
    normalized.backgroundDeliveryId = message['backgroundDeliveryId'];
  }
  if (message['role'] === 'assistant') {
    const agentEvents = normalizeStoredAgentEvents(message['agentEvents'], budget);
    if (agentEvents) normalized.agentEvents = agentEvents;
    const browserEvents = normalizeStoredAgentEvents(message['browserEvents'], budget);
    if (browserEvents) {
      normalized.browserEvents = browserEvents.map((envelope) => ({
        ...envelope,
        event: redactBrowserTypingActivity(envelope.event),
      }));
      const frames = storedReviewFrames(message['browserReviewFrames']);
      if (frames.length) normalized.browserReviewFrames = frames;
    }
  }
  if (message['role'] === 'assistant') {
    const run = ManagedCloudAgentRunReferenceSchema.safeParse(message['cloudAgentRun']);
    if (run.success) normalized.cloudAgentRun = run.data;
    const decisions = message['cloudApprovalDecisions'];
    if (decisions && typeof decisions === 'object' && !Array.isArray(decisions)) {
      const entries = Object.entries(decisions);
      if (
        entries.length <= 32 &&
        entries.every(
          ([toolCallId, decision]) =>
            toolCallId.length > 0 &&
            toolCallId.length <= 128 &&
            !containsControlCharacter(toolCallId) &&
            (decision === 'approved' || decision === 'rejected'),
        )
      ) {
        normalized.cloudApprovalDecisions = Object.fromEntries(entries) as Record<
          string,
          'approved' | 'rejected'
        >;
      }
    }
    const actions = Object.entries((message['cloudApprovalActions'] ?? {}) as object).filter(
      (entry): entry is [string, string] =>
        entry[0].length > 0 &&
        entry[0].length <= 256 &&
        !containsControlCharacter(entry[0]) &&
        ToolApprovalActionHashSchema.safeParse(entry[1]).success,
    );
    if (actions.length > 0 && actions.length <= 32)
      normalized.cloudApprovalActions = Object.fromEntries(actions);
    if (
      typeof message['cloudApprovalError'] === 'string' &&
      message['cloudApprovalError'].length > 0 &&
      message['cloudApprovalError'].length <= 500 &&
      !containsControlCharacter(message['cloudApprovalError'])
    ) {
      normalized.cloudApprovalError = message['cloudApprovalError'];
    }
    if (message['managedQuickMode'] === true) normalized.managedQuickMode = true;
    if (message['agiWorkPlanDeclined'] === true) normalized.agiWorkPlanDeclined = true;
    if (message['stoppedByUser'] === true) normalized.stoppedByUser = true;
    if (message['streaming'] === true) normalized.streaming = true;
    if (isSafeModelReference(message['model'])) {
      const modelMetadata = getModelMetadataById(message['model']);
      if (modelMetadata) {
        normalized.model = message['model'];
        normalized.provider = modelMetadata.provider;
      }
    }
    if (
      typeof message['autoRouteReason'] === 'string' &&
      AUTO_ROUTE_REASON_PATTERN.test(message['autoRouteReason'])
    ) {
      normalized.autoRouteReason = message['autoRouteReason'];
    }
    if (
      isSafeModelReference(message['movedFromModel']) &&
      getModelMetadataById(message['movedFromModel'])
    ) {
      normalized.movedFromModel = message['movedFromModel'];
    }
    const rawGeneratedFiles = message['generatedFiles'];
    const generatedFiles = parseGeneratedFilesDelta({
      files: Array.isArray(rawGeneratedFiles)
        ? rawGeneratedFiles.slice(0, MAX_STORED_GENERATED_FILES_PER_MESSAGE)
        : [],
    });
    if (generatedFiles.length > 0) normalized.generatedFiles = generatedFiles;
    const interactiveCards = readPersistedInteractiveCards({
      interactiveCards: message['interactiveCards'],
    });
    if (interactiveCards.length > 0) normalized.interactiveCards = interactiveCards;
    const codeExecution = readStoredCodeExecution(message['codeExecution']);
    if (codeExecution) normalized.codeExecution = codeExecution;
    if (isChromeVideoTaskId(message['videoTaskId']))
      normalized.videoTaskId = message['videoTaskId'];
    if (typeof message['videoStartId'] === 'string' && UUID_PATTERN.test(message['videoStartId'])) {
      normalized.videoStartId = message['videoStartId'];
    }
    Object.assign(normalized, readCouncilTurn(message));
    const sources = readStoredSources(message['sources']);
    if (sources.length > 0) normalized.sources = sources;
    const citations = readStoredSources(message['citations']);
    if (citations.length > 0) normalized.citations = citations;
    const durationMs = message['durationMs'];
    if (
      typeof durationMs === 'number' &&
      Number.isFinite(durationMs) &&
      durationMs >= 0 &&
      durationMs <= MAX_STORED_DURATION_MS
    ) {
      normalized.durationMs = durationMs;
    }
  }
  if (message['role'] === 'user') {
    const attachments = readStoredAttachments(message['attachments']);
    if (attachments.length > 0) normalized.attachments = attachments;
    const pages = readStoredPages(message['pages']);
    if (pages.length > 0) normalized.pages = pages;
  }
  if (message['runtime'] === 'managed-cloud' || message['runtime'] === 'local') {
    normalized.runtime = message['runtime'];
  }
  if (message['error'] === true) {
    normalized.error = true;
  }
  if (typeof message['errorText'] === 'string' && message['errorText'].length > 0) {
    const text = message['errorText'].slice(
      0,
      Math.min(MAX_HISTORY_ERROR_TEXT_CHARS, budget.remainingContentChars),
    );
    budget.remainingContentChars -= text.length;
    if (text) normalized.errorText = text;
  }
  if (
    message['role'] === 'assistant' &&
    (message['streamCancellation'] === 'pending' || message['streamCancellation'] === 'unconfirmed')
  ) {
    normalized.streamCancellation = message['streamCancellation'];
  }
  if (
    typeof message['cloudMessageId'] === 'string' &&
    UUID_PATTERN.test(message['cloudMessageId'])
  ) {
    normalized.cloudMessageId = message['cloudMessageId'];
  }
  if (typeof message['cloudSyncedAt'] === 'number' && Number.isFinite(message['cloudSyncedAt'])) {
    normalized.cloudSyncedAt = message['cloudSyncedAt'];
  }
  if (
    typeof message['cloudSyncedChars'] === 'number' &&
    Number.isFinite(message['cloudSyncedChars'])
  ) {
    normalized.cloudSyncedChars = message['cloudSyncedChars'];
  }
  if (
    typeof message['cloudSyncedFingerprint'] === 'string' &&
    /^[0-9]+:[0-9a-f]{8}:[0-9a-f]{8}$/.test(message['cloudSyncedFingerprint'])
  ) {
    normalized.cloudSyncedFingerprint = message['cloudSyncedFingerprint'];
  }
  return normalized;
}

function readStoredCodeExecution(value: unknown): ManagedCodeExecution | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const status = record['status'];
  if (status !== 'completed' && status !== 'failed') return undefined;
  const output = (field: 'stdout' | 'stderr'): string =>
    typeof record[field] === 'string'
      ? (record[field] as string).slice(0, CODE_EXECUTION_OUTPUT_MAX_CHARS)
      : '';
  const returnCode = record['returnCode'];
  const errorCode = record['errorCode'];
  return {
    status,
    stdout: output('stdout'),
    stderr: output('stderr'),
    ...(typeof returnCode === 'number' && Number.isInteger(returnCode) ? { returnCode } : {}),
    ...(typeof errorCode === 'string' &&
    errorCode.length <= 80 &&
    !containsControlCharacter(errorCode)
      ? { errorCode }
      : {}),
  };
}

function containsControlCharacter(value: string): boolean {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

function readStoredLabel(value: unknown, maximum: number): string | undefined {
  if (typeof value !== 'string') return undefined;
  const collapsed = value.replace(/\s+/g, ' ').trim();
  return collapsed ? collapsed.slice(0, maximum) : undefined;
}

function readStoredWebUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > MAX_STORED_URL_CHARS) return undefined;
  try {
    const { protocol } = new URL(value);
    return protocol === 'https:' || protocol === 'http:' ? value : undefined;
  } catch {
    return undefined;
  }
}

function storedRecords(value: unknown, maximum: number): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value
    .slice(0, maximum)
    .filter(
      (entry): entry is Record<string, unknown> =>
        entry !== null && typeof entry === 'object' && !Array.isArray(entry),
    );
}

function readStoredAttachments(value: unknown): SidePanelMessageAttachment[] {
  return storedRecords(value, MAX_STORED_MESSAGE_ATTACHMENTS).flatMap((entry) => {
    const kind = entry['kind'];
    const name = readStoredLabel(entry['name'], MAX_STORED_LABEL_CHARS);
    const mimeType = readStoredLabel(entry['mimeType'], 128);
    if ((kind !== 'image' && kind !== 'file') || !name || !mimeType) return [];
    const assetId =
      typeof entry['assetId'] === 'string' && UUID_PATTERN.test(entry['assetId'])
        ? entry['assetId']
        : undefined;
    return [{ kind, name, mimeType, ...(assetId ? { assetId } : {}) }];
  });
}

function readStoredPages(value: unknown): SidePanelPageReference[] {
  return storedRecords(value, MAX_STORED_MESSAGE_PAGES).flatMap((entry) => {
    const url = readStoredWebUrl(entry['url']);
    if (!url) return [];
    return [{ url, title: readStoredLabel(entry['title'], MAX_STORED_LABEL_CHARS) ?? url }];
  });
}

function readStoredSources(value: unknown): SidePanelSource[] {
  return storedRecords(value, MAX_STORED_MESSAGE_SOURCES).flatMap((entry) => {
    const url = readStoredWebUrl(entry['url']);
    if (!url) return [];
    const snippet = readStoredLabel(entry['snippet'], MAX_STORED_SNIPPET_CHARS);
    const publishedDate = readStoredLabel(entry['publishedDate'], 64);
    return [
      {
        url,
        title: readStoredLabel(entry['title'], MAX_STORED_LABEL_CHARS) ?? url,
        ...(snippet ? { snippet } : {}),
        ...(publishedDate ? { publishedDate } : {}),
      },
    ];
  });
}

function isSafeModelReference(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 200 &&
    !containsControlCharacter(value)
  );
}

function isSafeConversationId(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    value.length > 0 &&
    value.length <= 200 &&
    !containsControlCharacter(value)
  );
}

function assertManagedCloudOwner(owner: ManagedCloudOwner): void {
  if (!normalizeManagedCloudOwner(owner)) throw new Error('Invalid Managed Cloud owner');
}

function normalizeRoutingState(value: unknown): ConversationRoutingState {
  if (!value || typeof value !== 'object') return { selectedModel: 'auto' };
  const routing = value as Record<string, unknown>;
  if (!isSafeModelReference(routing['selectedModel'])) return { selectedModel: 'auto' };

  const normalized: ConversationRoutingState = {
    selectedModel: routing['selectedModel'],
  };
  if (isSafeModelReference(routing['currentModelKey'])) {
    normalized.currentModelKey = routing['currentModelKey'];
  }
  if (
    typeof routing['previousTaskType'] === 'string' &&
    ROUTING_TASK_TYPES.has(routing['previousTaskType'] as RoutingTaskType)
  ) {
    normalized.previousTaskType = routing['previousTaskType'] as RoutingTaskType;
  }
  if (isWorkspaceReasoningEffort(routing['effort'])) {
    normalized.effort = routing['effort'] as Effort;
  }
  return normalized;
}

function normalizeConversationProjectId(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (
    !trimmed ||
    trimmed.length > MAX_CONVERSATION_PROJECT_ID_CHARS ||
    containsControlCharacter(trimmed)
  ) {
    return undefined;
  }
  return trimmed;
}

function normalizeCloudSyncState(value: unknown): ConversationCloudSyncState | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const raw = value as Record<string, unknown>;
  const state =
    raw['state'] === 'pending' || raw['state'] === 'error' || raw['state'] === 'blocked'
      ? raw['state']
      : 'idle';
  const normalized: ConversationCloudSyncState = { state };
  if (typeof raw['conversationId'] === 'string' && UUID_PATTERN.test(raw['conversationId'])) {
    normalized.conversationId = raw['conversationId'];
  }
  if (
    raw['organizationId'] === null ||
    (typeof raw['organizationId'] === 'string' && UUID_PATTERN.test(raw['organizationId']))
  ) {
    normalized.organizationId = raw['organizationId'];
  }
  if (typeof raw['createAcknowledged'] === 'boolean') {
    normalized.createAcknowledged = raw['createAcknowledged'];
  }
  if (
    typeof raw['syncedTitle'] === 'string' &&
    raw['syncedTitle'].length > 0 &&
    raw['syncedTitle'].length <= MAX_CONVERSATION_TITLE_CHARS &&
    !containsControlCharacter(raw['syncedTitle'])
  ) {
    normalized.syncedTitle = raw['syncedTitle'];
  }
  if (raw['syncedProjectId'] === null) {
    normalized.syncedProjectId = null;
  } else {
    const syncedProjectId = normalizeConversationProjectId(raw['syncedProjectId']);
    if (syncedProjectId) normalized.syncedProjectId = syncedProjectId;
  }
  for (const key of ['syncedPinned', 'syncedStarred', 'syncedArchived'] as const) {
    if (typeof raw[key] === 'boolean') normalized[key] = raw[key];
  }
  if (
    typeof raw['remoteUpdatedAt'] === 'string' &&
    Number.isFinite(Date.parse(raw['remoteUpdatedAt']))
  )
    normalized.remoteUpdatedAt = raw['remoteUpdatedAt'];
  if (typeof raw['remoteVersion'] === 'string' && REMOTE_VERSION_PATTERN.test(raw['remoteVersion']))
    normalized.remoteVersion = raw['remoteVersion'];
  if (typeof raw['messagesLoaded'] === 'boolean') normalized.messagesLoaded = raw['messagesLoaded'];
  if (typeof raw['remoteImportedAt'] === 'number' && Number.isFinite(raw['remoteImportedAt']))
    normalized.remoteImportedAt = raw['remoteImportedAt'];
  for (const key of ['totalMessageCount', 'messagesOffset'] as const) {
    if (typeof raw[key] === 'number' && Number.isSafeInteger(raw[key]) && raw[key] >= 0)
      normalized[key] = raw[key];
  }
  if (
    raw['blockedReason'] === 'non-cloud-runtime' ||
    raw['blockedReason'] === 'auth' ||
    raw['blockedReason'] === 'policy' ||
    raw['blockedReason'] === 'not-found' ||
    raw['blockedReason'] === 'workspace'
  ) {
    normalized.blockedReason = raw['blockedReason'];
  }
  if (typeof raw['lastError'] === 'string' && raw['lastError'].length > 0) {
    const bounded = boundCloudSyncErrorText(raw['lastError']);
    if (bounded) normalized.lastError = bounded;
  }
  if (typeof raw['lastAttemptAt'] === 'number' && Number.isFinite(raw['lastAttemptAt'])) {
    normalized.lastAttemptAt = raw['lastAttemptAt'];
  }
  if (typeof raw['retryAfter'] === 'number' && Number.isFinite(raw['retryAfter'])) {
    normalized.retryAfter = raw['retryAfter'];
    if (raw['retryAfterStatedByServer'] === true) normalized.retryAfterStatedByServer = true;
  }
  const isEmpty =
    normalized.state === 'idle' &&
    normalized.conversationId === undefined &&
    normalized.organizationId === undefined &&
    normalized.createAcknowledged === undefined &&
    normalized.syncedTitle === undefined &&
    normalized.syncedProjectId === undefined &&
    normalized.syncedPinned === undefined &&
    normalized.syncedStarred === undefined &&
    normalized.syncedArchived === undefined &&
    normalized.remoteUpdatedAt === undefined &&
    normalized.remoteVersion === undefined &&
    normalized.remoteImportedAt === undefined &&
    normalized.messagesLoaded === undefined &&
    normalized.totalMessageCount === undefined &&
    normalized.messagesOffset === undefined &&
    normalized.blockedReason === undefined &&
    normalized.lastError === undefined &&
    normalized.lastAttemptAt === undefined &&
    normalized.retryAfter === undefined;
  return isEmpty ? undefined : normalized;
}

function boundCloudSyncErrorText(value: string): string | undefined {
  let stripped = '';
  for (
    let index = 0;
    index < value.length && stripped.length < MAX_CLOUD_SYNC_ERROR_CHARS;
    index += 1
  ) {
    const code = value.charCodeAt(index);
    stripped += code <= 0x1f || code === 0x7f ? ' ' : value[index];
  }
  const trimmed = stripped.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function normalizeConversationEntry(
  value: unknown,
  budget: HistoryNormalizationBudget,
): ConversationEntry | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const entry = value as Record<string, unknown>;
  const owner = normalizeManagedCloudOwner(entry['owner']);
  if (
    !owner ||
    !isSafeConversationId(entry['id']) ||
    typeof entry['title'] !== 'string' ||
    entry['title'].length === 0 ||
    entry['title'].length > MAX_CONVERSATION_TITLE_CHARS ||
    containsControlCharacter(entry['title']) ||
    !Array.isArray(entry['messages']) ||
    typeof entry['savedAt'] !== 'number' ||
    !Number.isFinite(entry['savedAt'])
  ) {
    return undefined;
  }
  const entryBudget = cloneHistoryNormalizationBudget(budget);
  const rawMessages = entry['messages'].slice(-MAX_MESSAGES_PER_CONVERSATION);
  const messages = normalizeMessages(rawMessages, entryBudget);
  if (messages.length !== rawMessages.length) return undefined;
  const title = entry['title'].trim();
  if (!title) return undefined;
  const cloudSync = normalizeCloudSyncState(entry['cloudSync']);
  const projectId = normalizeConversationProjectId(entry['projectId']);
  const customTitle = normalizeConversationTitle(entry['customTitle']);
  const normalized: ConversationEntry = {
    id: entry['id'],
    owner,
    title: customTitle ?? title,
    messages,
    savedAt: entry['savedAt'],
    routing: normalizeRoutingState(entry['routing']),
    ...(projectId ? { projectId } : {}),
    ...(customTitle ? { customTitle } : {}),
    ...(typeof entry['pinned'] === 'boolean' ? { pinned: entry['pinned'] } : {}),
    ...(typeof entry['starred'] === 'boolean' ? { starred: entry['starred'] } : {}),
    ...(typeof entry['archived'] === 'boolean' ? { archived: entry['archived'] } : {}),
    ...(cloudSync ? { cloudSync } : {}),
  };
  commitHistoryNormalizationBudget(budget, entryBudget);
  return normalized;
}

function normalizeConversationEntries(value: unknown): ConversationEntry[] {
  if (!Array.isArray(value)) return [];
  const normalized: ConversationEntry[] = [];
  const ids = new Set<string>();
  const budget = createHistoryNormalizationBudget(
    MAX_NORMALIZED_STORE_CONTENT_CHARS,
    MAX_STORED_AGENT_EVENTS_TOTAL,
    MAX_AGENT_EVENT_SERIALIZED_CHARS_TOTAL,
  );
  for (const valueEntry of value.slice(0, MAX_CONVERSATION_SCAN)) {
    const entry = normalizeConversationEntry(valueEntry, budget);
    const entryIdentity = entry ? `${managedCloudOwnerKey(entry.owner)}:${entry.id}` : undefined;
    if (entry && entryIdentity && !ids.has(entryIdentity)) {
      normalized.push(entry);
      ids.add(entryIdentity);
    }
    if (normalized.length >= MAX_CONVERSATIONS) break;
  }
  return normalized;
}

function normalizeMessages(
  value: unknown,
  budget = createHistoryNormalizationBudget(),
): HistoryMessage[] {
  if (!Array.isArray(value)) return [];
  const rawMessages = value.slice(-MAX_MESSAGES_PER_CONVERSATION);
  const normalized: HistoryMessage[] = [];
  for (let index = rawMessages.length - 1; index >= 0; index -= 1) {
    const message = normalizeHistoryMessage(rawMessages[index], budget);
    if (message) normalized.push(message);
  }
  normalized.reverse();
  return normalized;
}

function carryForwardCloudSyncState(
  existing: readonly HistoryMessage[],
  incoming: HistoryMessage[],
): HistoryMessage[] {
  if (existing.length === 0) return incoming;
  const byKey = new Map<string, HistoryMessage>();
  for (const message of existing) {
    byKey.set(`${message.role}:${message.timestamp}`, message);
  }
  return incoming.map((message) => {
    const prior = byKey.get(`${message.role}:${message.timestamp}`);
    if (!prior) return message;
    return {
      ...message,
      ...(message.runtime === undefined && prior.runtime !== undefined
        ? { runtime: prior.runtime }
        : {}),
      ...(message.cloudMessageId === undefined && prior.cloudMessageId !== undefined
        ? { cloudMessageId: prior.cloudMessageId }
        : {}),
      ...(message.cloudSyncedAt === undefined && prior.cloudSyncedAt !== undefined
        ? { cloudSyncedAt: prior.cloudSyncedAt }
        : {}),
      ...(message.cloudSyncedChars === undefined && prior.cloudSyncedChars !== undefined
        ? { cloudSyncedChars: prior.cloudSyncedChars }
        : {}),
      ...(message.cloudSyncedFingerprint === undefined && prior.cloudSyncedFingerprint !== undefined
        ? { cloudSyncedFingerprint: prior.cloudSyncedFingerprint }
        : {}),
    };
  });
}

function pruneExpired(entries: ConversationEntry[]): ConversationEntry[] {
  const cutoff = Date.now() - TTL_MS;
  return entries.filter((entry) => entry.savedAt >= cutoff);
}

function deriveTitle(messages: HistoryMessage[]): string {
  const firstUser = messages.find((message) => message.role === 'user');
  if (!firstUser) return 'Conversation';
  const text = firstUser.content.trim().replace(/\s+/g, ' ');
  return text.length > 60 ? `${text.slice(0, 57)}...` : text;
}

function normalizeConversationTitle(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const collapsed = value.replace(/\s+/g, ' ').trim();
  if (collapsed.length === 0 || containsControlCharacter(collapsed)) return undefined;
  return collapsed.length > MAX_CONVERSATION_TITLE_CHARS
    ? `${collapsed.slice(0, MAX_CONVERSATION_TITLE_CHARS - 3)}...`
    : collapsed;
}

export function createBrowserConversationId(): string {
  return `conv-${Date.now()}-${crypto.randomUUID().slice(0, 8)}`;
}

function createConversation(
  owner: ManagedCloudOwner,
  messages: HistoryMessage[],
  routing: ConversationRoutingState = { selectedModel: 'auto' },
  id = createBrowserConversationId(),
): ConversationEntry {
  const normalizedMessages = normalizeMessages(messages);
  return {
    id,
    owner: { ...owner },
    title: deriveTitle(normalizedMessages),
    messages: normalizedMessages,
    savedAt: Date.now(),
    routing: normalizeRoutingState(routing),
  };
}

/**
 * `undefined` leaves the recorded project alone, a string binds the chat to that
 * project, and `null` unbinds it. The third case is what lets "no project" be
 * stated rather than merely omitted.
 */
function applyConversationProject(
  entry: ConversationEntry,
  projectId: string | null | undefined,
): ConversationEntry {
  if (projectId === undefined) return entry;
  const normalized = projectId === null ? undefined : normalizeConversationProjectId(projectId);
  if (normalized === entry.projectId) return entry;
  const next = { ...entry };
  if (normalized) next.projectId = normalized;
  else delete next.projectId;
  return next;
}

async function storageGet(keys: string[]): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.get(keys, (result) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve(result);
    });
  });
}

async function storageSet(items: Record<string, unknown>): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.set(items, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve();
    });
  });
}

async function storageRemove(keys: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    chrome.storage.local.remove(keys, () => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      resolve();
    });
  });
}

function parseStore(value: unknown): BrowserConversationStore | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const store = value as Record<string, unknown>;
  if (store['version'] !== 2 || !Array.isArray(store['conversations'])) return undefined;
  const conversations = normalizeConversationEntries(store['conversations']);
  const activeCandidate = store['activeConversationId'];
  const activeOwner = normalizeManagedCloudOwner(store['activeOwner']);
  const hasOwnedActiveConversation =
    typeof activeCandidate === 'string' &&
    activeOwner !== null &&
    conversations.some(
      (entry) => entry.id === activeCandidate && sameManagedCloudOwner(entry.owner, activeOwner),
    );
  return {
    version: 2,
    activeConversationId: hasOwnedActiveConversation ? activeCandidate : null,
    activeOwner: hasOwnedActiveConversation ? activeOwner : null,
    conversations,
  };
}

function parseLegacyBrowserStore(value: unknown): BrowserConversationStore | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const store = value as Record<string, unknown>;
  if (store['version'] !== 1 || !Array.isArray(store['conversations'])) return undefined;
  return { ...EMPTY_STORE, conversations: [] };
}

async function readStore(): Promise<BrowserConversationStore> {
  const stored = await storageGet([
    BROWSER_STORE_KEY,
    LEGACY_BROWSER_STORE_KEY,
    LEGACY_HISTORY_KEY,
    LEGACY_ACTIVE_MESSAGES_KEY,
  ]);
  const current = parseStore(stored[BROWSER_STORE_KEY]);
  if (current) {
    return { ...current, conversations: pruneExpired(current.conversations) };
  }

  const legacyBrowserStore = parseLegacyBrowserStore(stored[LEGACY_BROWSER_STORE_KEY]);
  if (legacyBrowserStore) {
    const boundedLegacyStore = boundConversationStoreForWrite(legacyBrowserStore);
    await storageSet({ [BROWSER_STORE_KEY]: boundedLegacyStore });
    await storageRemove([LEGACY_BROWSER_STORE_KEY]);
    return {
      ...boundedLegacyStore,
      conversations: pruneExpired(boundedLegacyStore.conversations),
    };
  }

  const hasLegacyHistory = stored[LEGACY_HISTORY_KEY] !== undefined;
  const hasLegacyActiveMessages = stored[LEGACY_ACTIVE_MESSAGES_KEY] !== undefined;
  if (!hasLegacyHistory && !hasLegacyActiveMessages) {
    return { ...EMPTY_STORE, conversations: [] };
  }

  const boundedMigratedStore: BrowserConversationStore = {
    version: 2,
    activeConversationId: null,
    activeOwner: null,
    conversations: [],
  };
  await storageSet({ [BROWSER_STORE_KEY]: boundedMigratedStore });
  await storageRemove([LEGACY_HISTORY_KEY, LEGACY_ACTIVE_MESSAGES_KEY]);
  return boundedMigratedStore;
}

async function writeStore(store: BrowserConversationStore): Promise<BrowserConversationStore> {
  const bounded = boundConversationStoreForWrite(store);
  await storageSet({
    [BROWSER_STORE_KEY]: bounded,
  });
  return bounded;
}

function serializedByteLength(value: unknown): number {
  try {
    const serialized = JSON.stringify(value);
    return typeof serialized === 'string'
      ? new TextEncoder().encode(serialized).byteLength
      : Number.POSITIVE_INFINITY;
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

function withoutReviewFrames(entry: ConversationEntry): ConversationEntry {
  if (!entry.messages.some((message) => message.browserReviewFrames?.length)) return entry;
  return {
    ...entry,
    messages: entry.messages.map(({ browserReviewFrames: _frames, ...message }) => message),
  };
}

function fitConversationEntryToBudget(entry: ConversationEntry): ConversationEntry | undefined {
  if (serializedByteLength(entry) <= MAX_CONVERSATION_ENTRY_BYTES) return entry;

  entry = withoutReviewFrames(entry);
  if (serializedByteLength(entry) <= MAX_CONVERSATION_ENTRY_BYTES) return entry;
  let low = 0;
  let high = entry.messages.length;
  while (low < high) {
    const midpoint = Math.floor((low + high) / 2);
    const candidate = { ...entry, messages: entry.messages.slice(midpoint) };
    if (serializedByteLength(candidate) <= MAX_CONVERSATION_ENTRY_BYTES) {
      high = midpoint;
    } else {
      low = midpoint + 1;
    }
  }
  const fitted = { ...entry, messages: entry.messages.slice(low) };
  return serializedByteLength(fitted) <= MAX_CONVERSATION_ENTRY_BYTES ? fitted : undefined;
}

function boundConversationStoreForWrite(store: BrowserConversationStore): BrowserConversationStore {
  const candidates = pruneExpired(store.conversations)
    .slice(0, MAX_CONVERSATIONS)
    .map(fitConversationEntryToBudget)
    .filter((entry): entry is ConversationEntry => entry !== undefined);
  if (serializedByteLength(candidates) + 1024 > MAX_CONVERSATION_STORE_BYTES) {
    let size = serializedByteLength(candidates) + 1024;
    for (let i = candidates.length - 1; i >= 0 && size > MAX_CONVERSATION_STORE_BYTES; i--) {
      const entry = candidates[i]!;
      const plain = withoutReviewFrames(entry);
      if (plain === entry) continue;
      size -= serializedByteLength(entry) - serializedByteLength(plain);
      candidates[i] = plain;
    }
  }
  const active =
    store.activeConversationId && store.activeOwner
      ? candidates.find(
          (entry) =>
            entry.id === store.activeConversationId &&
            sameManagedCloudOwner(entry.owner, store.activeOwner),
        )
      : undefined;
  const activeKey = active ? `${managedCloudOwnerKey(active.owner)}:${active.id}` : undefined;
  const priority = active
    ? [
        active,
        ...candidates.filter(
          (entry) => `${managedCloudOwnerKey(entry.owner)}:${entry.id}` !== activeKey,
        ),
      ]
    : candidates;
  const selectedEntryKeys = new Set<string>();
  let usedBytes = 1_024;
  for (const entry of priority) {
    const entryBytes = serializedByteLength(entry);
    if (!Number.isFinite(entryBytes) || usedBytes + entryBytes + 1 > MAX_CONVERSATION_STORE_BYTES) {
      continue;
    }
    selectedEntryKeys.add(`${managedCloudOwnerKey(entry.owner)}:${entry.id}`);
    usedBytes += entryBytes + 1;
  }

  const bounded: BrowserConversationStore = {
    version: 2,
    activeConversationId: active && selectedEntryKeys.has(activeKey!) ? active.id : null,
    activeOwner: active && selectedEntryKeys.has(activeKey!) ? { ...active.owner } : null,
    conversations: candidates.filter((entry) =>
      selectedEntryKeys.has(`${managedCloudOwnerKey(entry.owner)}:${entry.id}`),
    ),
  };
  while (
    bounded.conversations.length > 0 &&
    serializedByteLength(bounded) > MAX_CONVERSATION_STORE_BYTES
  ) {
    let removableIndex = -1;
    for (let index = bounded.conversations.length - 1; index >= 0; index -= 1) {
      const candidate = bounded.conversations[index];
      if (
        !candidate ||
        candidate.id !== bounded.activeConversationId ||
        !bounded.activeOwner ||
        !sameManagedCloudOwner(candidate.owner, bounded.activeOwner)
      ) {
        removableIndex = index;
        break;
      }
    }
    if (removableIndex < 0) break;
    bounded.conversations.splice(removableIndex, 1);
  }
  return bounded;
}

async function withConversationStoreLock<T>(operation: () => Promise<T>): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.locks) {
    return navigator.locks.request(CONVERSATION_STORE_LOCK, operation);
  }
  return operation();
}

function mutateStore<T>(operation: (store: BrowserConversationStore) => Promise<T>): Promise<T> {
  const result = mutationQueue.then(() =>
    withConversationStoreLock(async () => operation(await readStore())),
  );
  mutationQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function readAfterMutations(): Promise<BrowserConversationStore> {
  await mutationQueue;
  return withConversationStoreLock(readStore);
}

export async function appendBackgroundTurn(
  owner: ManagedCloudOwner,
  conversationId: string,
  title: string,
  turn: BackgroundTurn,
  routing: ConversationRoutingState = { selectedModel: 'auto' },
): Promise<BackgroundTurnAppendResult | undefined> {
  assertManagedCloudOwner(owner);
  if (!isSafeConversationId(conversationId)) {
    throw new Error('Invalid browser conversation id');
  }
  if (turn.deliveryId && !BACKGROUND_DELIVERY_ID_PATTERN.test(turn.deliveryId)) {
    throw new Error('Invalid background delivery id');
  }
  const answer = normalizeBackgroundAnswer(turn.answer);
  if (answer.length === 0) return undefined;

  const at = turn.timestamp ?? Date.now();
  const answeringModel =
    turn.answeredModel ??
    (routing.currentModelKey && routing.currentModelKey !== 'auto'
      ? routing.currentModelKey
      : undefined);
  const assistantModel = answeringModel ? getModelMetadataById(answeringModel) : undefined;
  const appended: HistoryMessage[] = [
    {
      role: 'user',
      content: turn.prompt,
      timestamp: at,
      ...(turn.deliveryId ? { backgroundDeliveryId: turn.deliveryId } : {}),
      ...(turn.runtime ? { runtime: turn.runtime } : {}),
    },
    {
      role: 'assistant',
      content: answer,
      timestamp: at + 1,
      ...(turn.deliveryId ? { backgroundDeliveryId: turn.deliveryId } : {}),
      ...(turn.runtime ? { runtime: turn.runtime } : {}),
      ...(assistantModel ? { model: assistantModel.id, provider: assistantModel.provider } : {}),
    },
  ];

  return mutateStore(async (store) => {
    const existing = store.conversations.find(
      (entry) => entry.id === conversationId && sameManagedCloudOwner(entry.owner, owner),
    );
    const priorDeliveryMessages =
      existing && turn.deliveryId
        ? existing.messages.filter((message) => message.backgroundDeliveryId === turn.deliveryId)
        : [];
    if (
      existing &&
      priorDeliveryMessages.length === 2 &&
      priorDeliveryMessages[0]?.role === 'user' &&
      priorDeliveryMessages[0].content === turn.prompt &&
      priorDeliveryMessages[1]?.role === 'assistant' &&
      priorDeliveryMessages[1].content === answer
    ) {
      return { entry: existing, status: 'unchanged', persistedAnswer: answer };
    }
    const retainedMessages =
      existing && turn.deliveryId
        ? existing.messages.filter((message) => message.backgroundDeliveryId !== turn.deliveryId)
        : (existing?.messages ?? []);
    const normalizedMessages = normalizeMessages([...retainedMessages, ...appended]).slice(
      -MAX_BACKGROUND_MESSAGES,
    );
    const messages = existing
      ? carryForwardCloudSyncState(existing.messages, normalizedMessages)
      : normalizedMessages;
    const entry: ConversationEntry = {
      ...(existing ?? {}),
      id: conversationId,
      owner: { ...owner },
      title: existing?.customTitle ?? normalizeConversationTitle(title) ?? deriveTitle(messages),
      messages,
      savedAt: Date.now(),
      routing: normalizeRoutingState(routing),
      ...(existing?.customTitle ? { customTitle: existing.customTitle } : {}),
      ...(existing?.pinned ? { pinned: true } : {}),
      ...(existing?.archived ? { archived: true } : {}),
      ...(existing?.cloudSync ? { cloudSync: existing.cloudSync } : {}),
    };
    store.conversations = [
      entry,
      ...store.conversations.filter(
        (candidate) =>
          candidate.id !== conversationId || !sameManagedCloudOwner(candidate.owner, owner),
      ),
    ].slice(0, MAX_CONVERSATIONS);
    const persistedStore = await writeStore(store);
    const persistedEntry = persistedStore.conversations.find(
      (candidate) =>
        candidate.id === conversationId && sameManagedCloudOwner(candidate.owner, owner),
    );
    const persistedAssistant = persistedEntry?.messages[persistedEntry.messages.length - 1];
    if (
      !persistedEntry ||
      persistedAssistant?.role !== 'assistant' ||
      persistedAssistant.content !== answer ||
      (turn.deliveryId && persistedAssistant.backgroundDeliveryId !== turn.deliveryId)
    ) {
      return undefined;
    }
    return {
      entry: persistedEntry,
      status: priorDeliveryMessages.length > 0 ? 'updated' : 'inserted',
      persistedAnswer: persistedAssistant.content,
    };
  });
}

export interface DetachedTurnSettlement {
  content: string;
  errorText?: string;
  cloudMessageId?: string;
  /** The run the reply ended on, which a reply that ran a browser step moved past. */
  cloudAgentRun?: ManagedCloudAgentRunReference;
}

export async function settleDetachedAssistantTurn(
  owner: ManagedCloudOwner,
  conversationId: string,
  settlement: DetachedTurnSettlement,
): Promise<boolean> {
  assertManagedCloudOwner(owner);
  if (!isSafeConversationId(conversationId)) return false;
  return mutateStore(async (store) => {
    const entry = store.conversations.find(
      (candidate) =>
        candidate.id === conversationId && sameManagedCloudOwner(candidate.owner, owner),
    );
    const index = entry ? entry.messages.length - 1 : -1;
    const turn = entry?.messages[index];
    if (!entry || turn?.role !== 'assistant' || turn.streaming !== true) return false;
    const settled: HistoryMessage = { ...turn };
    delete settled.streaming;
    const content =
      settlement.content.length >= turn.content.length ? settlement.content : turn.content;
    const messages = [...entry.messages];
    messages[index] = {
      ...settled,
      content,
      ...(settlement.errorText ? { error: true, errorText: settlement.errorText } : {}),
      ...(settlement.cloudMessageId && !turn.cloudMessageId
        ? { cloudMessageId: settlement.cloudMessageId }
        : {}),
      ...(settlement.cloudAgentRun ? { cloudAgentRun: { ...settlement.cloudAgentRun } } : {}),
    };
    const updated: ConversationEntry = {
      ...entry,
      messages: normalizeMessages(messages),
      savedAt: Date.now(),
    };
    store.conversations = store.conversations.map((candidate) =>
      candidate === entry ? updated : candidate,
    );
    await writeStore(store);
    return true;
  });
}

/**
 * Which recorded event an activity event is, whoever wrote it: a tool step by its call id, a task
 * state by its task and state. Two writers of one turn (the panel and the worker) agree on these.
 */
function browserEventIdentity(event: AgentEvent): string {
  return event.type === 'tool-execution-start' || event.type === 'tool-execution-end'
    ? `${event.type}:${event.toolCallId}`
    : event.type === 'task-state-changed'
      ? `${event.type}:${event.taskId}:${event.state}`
      : JSON.stringify(event);
}

/**
 * Adds to a stored turn what a browser task did while no side panel was open to record it: the steps
 * the turn does not have yet and how the task ended, so the reopened chat shows the real run (its
 * steps and "Worked for"), not a task frozen at the moment the panel closed. The turn is the last
 * assistant message that already holds events of `runId`; nothing it has is changed or reordered.
 */
export async function appendDetachedBrowserRunEvents(
  owner: ManagedCloudOwner,
  conversationId: string,
  runId: string,
  events: readonly AgentEvent[],
): Promise<boolean> {
  assertManagedCloudOwner(owner);
  if (!isSafeConversationId(conversationId) || !runId || events.length === 0) return false;
  const belongsToRun = (event: AgentEvent): boolean =>
    (event.type === 'task-state-changed' && event.taskId === runId) ||
    ((event.type === 'tool-execution-start' || event.type === 'tool-execution-end') &&
      event.toolCallId.startsWith(`${runId}:`));
  const identity = browserEventIdentity;
  return mutateStore(async (store) => {
    const entry = store.conversations.find(
      (candidate) =>
        candidate.id === conversationId && sameManagedCloudOwner(candidate.owner, owner),
    );
    if (!entry) return false;
    let index = entry.messages.length - 1;
    while (
      index >= 0 &&
      !(
        entry.messages[index]?.role === 'assistant' &&
        (entry.messages[index]?.browserEvents ?? []).some((envelope) =>
          belongsToRun(envelope.event),
        )
      )
    )
      index -= 1;
    const turn = entry.messages[index];
    const existing = turn?.browserEvents ?? [];
    const last = existing[existing.length - 1];
    if (!turn || !last) return false;
    const seen = new Set(existing.map((envelope) => identity(envelope.event)));
    let sequence = last.sequence;
    const added: AgentEventEnvelope[] = [];
    for (const event of events) {
      const key = identity(event);
      if (seen.has(key)) continue;
      seen.add(key);
      sequence += 1;
      added.push({
        schemaVersion: last.schemaVersion,
        sessionId: last.sessionId,
        turnId: last.turnId,
        sequence,
        emittedAtMs: Date.now(),
        event: redactBrowserTypingActivity(event),
      });
    }
    if (added.length === 0) return false;
    const messages = [...entry.messages];
    messages[index] = { ...turn, browserEvents: [...existing, ...added] };
    store.conversations = store.conversations.map((candidate) =>
      candidate === entry
        ? { ...entry, messages: normalizeMessages(messages), savedAt: Date.now() }
        : candidate,
    );
    await writeStore(store);
    return true;
  });
}

/**
 * Writes a browser task's latest state into its own turn in a stored conversation, open or not: the
 * assistant message whose first browser event belongs to `turnId` is replaced. The active
 * conversation pointer is left alone, so a task finishing in the background never opens its chat.
 */
export async function replaceStoredBrowserTurn(
  owner: ManagedCloudOwner,
  conversationId: string,
  turnId: string,
  message: HistoryMessage,
): Promise<boolean> {
  assertManagedCloudOwner(owner);
  if (!isSafeConversationId(conversationId) || typeof turnId !== 'string' || turnId.length === 0)
    return false;
  if (message.role !== 'assistant') return false;
  return mutateStore(async (store) => {
    const entry = store.conversations.find(
      (candidate) =>
        candidate.id === conversationId && sameManagedCloudOwner(candidate.owner, owner),
    );
    if (!entry) return false;
    const index = entry.messages.findIndex(
      (candidate) =>
        candidate.role === 'assistant' && candidate.browserEvents?.[0]?.turnId === turnId,
    );
    if (index < 0) return false;
    const messages = [...entry.messages];
    messages[index] = message;
    const updated: ConversationEntry = {
      ...entry,
      messages: normalizeMessages(messages),
      savedAt: Date.now(),
    };
    store.conversations = store.conversations.map((candidate) =>
      candidate === entry ? updated : candidate,
    );
    await writeStore(store);
    return true;
  });
}

/**
 * Merges a browser task's activity into its own turn without touching anything else about the turn:
 * events and review frames the turn lacks are added, in order, and none it has are removed. The
 * reply's text, its streaming state and its ending are left as they are, so a panel writing a task's
 * progress can never undo the worker's settlement of a reply that finished while the panel was away.
 */
export async function patchStoredBrowserTurn(
  owner: ManagedCloudOwner,
  conversationId: string,
  turnId: string,
  patch: {
    browserEvents?: readonly AgentEventEnvelope[];
    browserReviewFrames?: readonly BrowserReviewFrame[];
  },
): Promise<boolean> {
  assertManagedCloudOwner(owner);
  if (!isSafeConversationId(conversationId) || typeof turnId !== 'string' || turnId.length === 0)
    return false;
  return mutateStore(async (store) => {
    const entry = store.conversations.find(
      (candidate) =>
        candidate.id === conversationId && sameManagedCloudOwner(candidate.owner, owner),
    );
    if (!entry) return false;
    const index = entry.messages.findIndex(
      (candidate) =>
        candidate.role === 'assistant' && candidate.browserEvents?.[0]?.turnId === turnId,
    );
    const turn = entry.messages[index];
    if (!turn) return false;
    const existing = turn.browserEvents ?? [];
    const seen = new Set(existing.map((envelope) => browserEventIdentity(envelope.event)));
    const merged = [...existing];
    for (const envelope of patch.browserEvents ?? []) {
      if (envelope.turnId !== turnId) continue;
      const key = browserEventIdentity(envelope.event);
      if (seen.has(key)) continue;
      seen.add(key);
      merged.push(envelope);
    }
    // One ordered stream for the turn: the projection reads sequences in order.
    const first = merged[0]?.sequence ?? 0;
    const events = merged.map((envelope, position) => ({
      ...envelope,
      sequence: first + position,
    }));
    const frames = [...(turn.browserReviewFrames ?? [])];
    const framesSeen = new Set(frames.map((frame) => frame.dataUrl));
    for (const frame of patch.browserReviewFrames ?? []) {
      if (framesSeen.has(frame.dataUrl)) continue;
      framesSeen.add(frame.dataUrl);
      frames.push(frame);
    }
    const changed =
      events.length !== existing.length ||
      events.some((envelope, position) => envelope.sequence !== existing[position]?.sequence) ||
      frames.length !== (turn.browserReviewFrames ?? []).length;
    if (!changed) return false;
    const messages = [...entry.messages];
    messages[index] = {
      ...turn,
      browserEvents: events,
      ...(frames.length ? { browserReviewFrames: frames } : {}),
    };
    store.conversations = store.conversations.map((candidate) =>
      candidate === entry
        ? { ...entry, messages: normalizeMessages(messages), savedAt: Date.now() }
        : candidate,
    );
    await writeStore(store);
    return true;
  });
}

export async function settleStoredVideoStart(
  owner: ManagedCloudOwner,
  conversationId: string,
  operationId: string,
  result: { taskId: string } | { errorText: string },
): Promise<boolean> {
  assertManagedCloudOwner(owner);
  if (!isSafeConversationId(conversationId) || !UUID_PATTERN.test(operationId)) return false;
  if ('taskId' in result && !isChromeVideoTaskId(result.taskId)) return false;
  return mutateStore(async (store) => {
    const entry = store.conversations.find(
      (item) => item.id === conversationId && sameManagedCloudOwner(item.owner, owner),
    );
    const turn = entry?.messages.find(
      (item) => item.role === 'assistant' && item.videoStartId === operationId,
    );
    if (!entry || !turn || turn.videoTaskId) return false;
    const { error: _error, errorText: _errorText, ...pending } = turn;
    const settled =
      'taskId' in result
        ? { ...pending, videoTaskId: result.taskId }
        : { ...pending, error: true, errorText: result.errorText };
    const messages = normalizeMessages(
      entry.messages.map((item) => (item === turn ? settled : item)),
    );
    store.conversations = store.conversations.map((item) =>
      item === entry ? { ...entry, messages } : item,
    );
    await writeStore(store);
    return true;
  });
}

/** Records how a council's start ended, whichever chat the panel shows by then. */
export async function settleStoredCouncilStart(
  owner: ManagedCloudOwner,
  conversationId: string,
  startId: string,
  result: { council: CouncilMessageReference } | { errorText: string; refused: boolean },
): Promise<boolean> {
  assertManagedCloudOwner(owner);
  if (!isSafeConversationId(conversationId) || !UUID_PATTERN.test(startId)) return false;
  return mutateStore(async (store) => {
    const entry = store.conversations.find(
      (item) => item.id === conversationId && sameManagedCloudOwner(item.owner, owner),
    );
    const turn = entry?.messages.find(
      (item) => item.role === 'assistant' && item.councilStart?.id === startId,
    );
    if (!entry || !turn) return false;
    const { error: _error, errorText: _errorText, councilStart: _start, ...pending } = turn;
    const settled: HistoryMessage =
      'council' in result
        ? { ...pending, council: result.council }
        : {
            ...pending,
            councilStart: { id: startId, ...(result.refused ? { refused: true as const } : {}) },
            error: true,
            errorText: result.errorText,
          };
    const messages = normalizeMessages(
      entry.messages.map((item) => (item === turn ? settled : item)),
    );
    store.conversations = store.conversations.map((item) =>
      item === entry ? { ...entry, messages } : item,
    );
    await writeStore(store);
    return true;
  });
}

function normalizeBackgroundAnswer(value: string): string {
  const answer = value.trim();
  if (answer.length <= MAX_HISTORY_CONTENT_CHARS) return answer;

  const prefixLimit = MAX_HISTORY_CONTENT_CHARS - BACKGROUND_ANSWER_TRUNCATION_NOTICE.length;
  let prefix = answer.slice(0, prefixLimit);
  const lastCodeUnit = prefix.charCodeAt(prefix.length - 1);
  if (lastCodeUnit >= 0xd800 && lastCodeUnit <= 0xdbff) prefix = prefix.slice(0, -1);
  return `${prefix.trimEnd()}${BACKGROUND_ANSWER_TRUNCATION_NOTICE}`;
}

export async function saveConversation(
  owner: ManagedCloudOwner,
  messages: HistoryMessage[],
  routing: ConversationRoutingState = { selectedModel: 'auto' },
): Promise<string> {
  assertManagedCloudOwner(owner);
  if (messages.length === 0) return '';
  return mutateStore(async (store) => {
    const entry = createConversation(owner, messages, routing);
    store.conversations = [entry, ...store.conversations].slice(0, MAX_CONVERSATIONS);
    await writeStore(store);
    return entry.id;
  });
}

export async function upsertConversation(
  owner: ManagedCloudOwner,
  conversationId: string,
  messages: HistoryMessage[],
  routing: ConversationRoutingState = { selectedModel: 'auto' },
  projectId?: string | null,
): Promise<ConversationEntry | undefined> {
  assertManagedCloudOwner(owner);
  if (!isSafeConversationId(conversationId)) {
    throw new Error('Invalid browser conversation id');
  }
  if (messages.length === 0) return undefined;

  return mutateStore(async (store) => {
    const normalizedMessages = normalizeMessages(messages);
    const existing = store.conversations.find(
      (entry) => entry.id === conversationId && sameManagedCloudOwner(entry.owner, owner),
    );
    const carried = existing
      ? carryForwardCloudSyncState(existing.messages, normalizedMessages)
      : normalizedMessages;
    const base: ConversationEntry = existing
      ? {
          ...existing,
          title: existing.customTitle ?? deriveTitle(carried),
          messages: carried,
          savedAt: Date.now(),
          routing: normalizeRoutingState(routing),
        }
      : createConversation(owner, carried, routing, conversationId);
    const entry = applyConversationProject(base, projectId);
    store.activeConversationId = conversationId;
    store.activeOwner = { ...owner };
    store.conversations = [
      entry,
      ...store.conversations.filter(
        (candidate) =>
          candidate.id !== conversationId || !sameManagedCloudOwner(candidate.owner, owner),
      ),
    ].slice(0, MAX_CONVERSATIONS);
    await writeStore(store);
    return entry;
  });
}

export async function persistConversationSeed(
  owner: ManagedCloudOwner,
  conversationId: string,
  seed: ConversationEntry,
): Promise<ConversationEntry | undefined> {
  assertManagedCloudOwner(owner);
  if (!isSafeConversationId(conversationId)) {
    throw new Error('Invalid browser conversation id');
  }
  const normalizedSeed = normalizeConversationEntry(
    { ...seed, owner, id: conversationId, savedAt: Date.now() },
    createHistoryNormalizationBudget(MAX_NORMALIZED_STORE_CONTENT_CHARS),
  );
  if (!normalizedSeed) return undefined;

  return mutateStore(async (store) => {
    const existing = store.conversations.find(
      (entry) => entry.id === conversationId && sameManagedCloudOwner(entry.owner, owner),
    );
    if (existing) return existing;
    store.conversations = [normalizedSeed, ...store.conversations].slice(0, MAX_CONVERSATIONS);
    await writeStore(store);
    return normalizedSeed;
  });
}

export async function saveActiveConversation(
  owner: ManagedCloudOwner,
  messages: HistoryMessage[],
  routing: ConversationRoutingState = { selectedModel: 'auto' },
): Promise<ConversationEntry | undefined> {
  assertManagedCloudOwner(owner);
  if (messages.length === 0) return undefined;
  return mutateStore(async (store) => {
    const normalizedMessages = normalizeMessages(messages);
    const existing =
      store.activeConversationId && sameManagedCloudOwner(store.activeOwner, owner)
        ? store.conversations.find(
            (entry) =>
              entry.id === store.activeConversationId && sameManagedCloudOwner(entry.owner, owner),
          )
        : undefined;
    const entry: ConversationEntry = existing
      ? {
          ...existing,
          title: existing.customTitle ?? deriveTitle(normalizedMessages),
          messages: normalizedMessages,
          savedAt: Date.now(),
          routing: normalizeRoutingState(routing),
        }
      : createConversation(owner, normalizedMessages, routing);
    store.activeConversationId = entry.id;
    store.activeOwner = { ...owner };
    store.conversations = [
      entry,
      ...store.conversations.filter(
        (candidate) => candidate.id !== entry.id || !sameManagedCloudOwner(candidate.owner, owner),
      ),
    ].slice(0, MAX_CONVERSATIONS);
    await writeStore(store);
    return entry;
  });
}

export async function rebindAuthenticatedConversationHistory(
  owner: ManagedCloudOwner,
  ownerIsCurrent: () => Promise<boolean>,
): Promise<boolean> {
  assertManagedCloudOwner(owner);
  if (!(await ownerIsCurrent())) return false;
  return mutateStore(async (store) => {
    if (!(await ownerIsCurrent())) return false;
    const accountEntries = store.conversations.filter(
      (entry) => entry.owner.accountId === owner.accountId,
    );
    const ids = new Set<string>();
    for (const entry of accountEntries) {
      if (ids.has(entry.id)) {
        throw new Error(
          'Saved chat session records overlap; history was preserved without rebinding.',
        );
      }
      ids.add(entry.id);
    }
    if (accountEntries.every((entry) => sameManagedCloudOwner(entry.owner, owner))) return true;
    const conversations = store.conversations.map((entry) =>
      entry.owner.accountId === owner.accountId ? { ...entry, owner: { ...owner } } : entry,
    );
    const rebound = boundConversationStoreForWrite({
      ...store,
      conversations,
      activeOwner:
        store.activeOwner?.accountId === owner.accountId ? { ...owner } : store.activeOwner,
    });
    if (
      rebound.conversations.length !== conversations.length ||
      rebound.conversations.some((entry, index) => entry !== conversations[index])
    )
      throw new Error(
        'Saved chats exceed the rebound history budget; all original history was preserved.',
      );
    if (!(await ownerIsCurrent())) return false;
    await writeStore(rebound);
    return ownerIsCurrent();
  });
}

export async function getActiveConversation(
  owner: ManagedCloudOwner,
): Promise<ConversationEntry | undefined> {
  assertManagedCloudOwner(owner);
  const store = await readAfterMutations();
  const active =
    store.activeConversationId && sameManagedCloudOwner(store.activeOwner, owner)
      ? store.conversations.find(
          (entry) =>
            entry.id === store.activeConversationId && sameManagedCloudOwner(entry.owner, owner),
        )
      : undefined;
  return active;
}

export async function startNewConversation(owner: ManagedCloudOwner): Promise<void> {
  assertManagedCloudOwner(owner);
  await mutateStore(async (store) => {
    if (
      store.activeConversationId &&
      sameManagedCloudOwner(store.activeOwner, owner) &&
      store.conversations.some(
        (entry) =>
          entry.id === store.activeConversationId && sameManagedCloudOwner(entry.owner, owner),
      )
    ) {
      store.activeConversationId = null;
      store.activeOwner = null;
    }
    await writeStore(store);
  });
}

export async function activateConversation(
  owner: ManagedCloudOwner,
  id: string,
): Promise<ConversationEntry | undefined> {
  assertManagedCloudOwner(owner);
  return mutateStore(async (store) => {
    const entry = store.conversations.find(
      (candidate) => candidate.id === id && sameManagedCloudOwner(candidate.owner, owner),
    );
    if (!entry) return undefined;
    store.activeConversationId = id;
    store.activeOwner = { ...owner };
    await writeStore(store);
    return entry;
  });
}

export async function listConversations(owner: ManagedCloudOwner): Promise<ConversationEntry[]> {
  assertManagedCloudOwner(owner);
  return (await readAfterMutations()).conversations.filter((entry) =>
    sameManagedCloudOwner(entry.owner, owner),
  );
}

export function filterConversations(
  entries: readonly ConversationEntry[],
  query: string,
): ConversationEntry[] {
  const terms = query
    .slice(0, MAX_HISTORY_QUERY_CHARS)
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);
  const boundedEntries = entries.slice(0, MAX_CONVERSATIONS);
  if (terms.length === 0) return [...boundedEntries];

  return boundedEntries.filter((entry) => {
    let searchable = entry.title.slice(0, MAX_SEARCHABLE_CHARS_PER_CONVERSATION).toLowerCase();
    for (const message of entry.messages) {
      const remaining = MAX_SEARCHABLE_CHARS_PER_CONVERSATION - searchable.length;
      if (remaining <= 0) break;
      searchable += `\n${message.content.slice(0, Math.max(0, remaining - 1)).toLowerCase()}`;
    }
    return terms.every((term) => searchable.includes(term));
  });
}

export async function getConversation(
  owner: ManagedCloudOwner,
  id: string,
): Promise<ConversationEntry | undefined> {
  assertManagedCloudOwner(owner);
  return (await readAfterMutations()).conversations.find(
    (entry) => entry.id === id && sameManagedCloudOwner(entry.owner, owner),
  );
}

export interface ManagedCloudHistoryImport {
  conversation: ManagedCloudConversation;
  messages?: HistoryMessage[];
  totalMessageCount?: number;
  messagesOffset?: number;
}

function retainedFlag(
  local: boolean | undefined,
  synced: boolean | undefined,
  remote: boolean,
): boolean {
  return local !== undefined && local !== (synced ?? false) ? local : remote;
}

/** `updatedAt` stays when a chat is renamed or pinned; its version moves with every change. */
function isOlderThanSynced(
  remote: ManagedCloudConversation,
  sync: ConversationCloudSyncState,
): boolean {
  if (sync.remoteVersion !== undefined && remote.serverVersion !== undefined)
    return BigInt(sync.remoteVersion) > BigInt(remote.serverVersion);
  return (
    sync.remoteUpdatedAt !== undefined &&
    Date.parse(sync.remoteUpdatedAt) > Date.parse(remote.updatedAt)
  );
}

function remoteState(
  remote: ManagedCloudConversation,
): Pick<ConversationCloudSyncState, 'remoteUpdatedAt' | 'remoteVersion'> {
  return { remoteUpdatedAt: remote.updatedAt, remoteVersion: remote.serverVersion };
}

function aliasWithRemoteFlags(
  alias: ConversationEntry,
  remote: ManagedCloudConversation,
  organizationId: string | null,
): ConversationEntry | null {
  const sync = alias.cloudSync;
  if (!sync) return null;
  if (sync.organizationId !== undefined && sync.organizationId !== organizationId) return null;
  if (isOlderThanSynced(remote, sync)) return null;
  const pinned = retainedFlag(alias.pinned, sync.syncedPinned, remote.pinned);
  const starred = retainedFlag(alias.starred, sync.syncedStarred, remote.starred);
  const archived = retainedFlag(alias.archived, sync.syncedArchived, remote.archived);
  if (
    (alias.pinned === true) === pinned &&
    (alias.starred === true) === starred &&
    (alias.archived === true) === archived &&
    (sync.syncedPinned === true) === remote.pinned &&
    (sync.syncedStarred === true) === remote.starred &&
    (sync.syncedArchived === true) === remote.archived
  )
    return null;
  return {
    ...alias,
    pinned,
    starred,
    archived,
    cloudSync: {
      ...sync,
      syncedPinned: remote.pinned,
      syncedStarred: remote.starred,
      syncedArchived: remote.archived,
      ...remoteState(remote),
    },
  };
}

/**
 * The reply this device holds for the account thread's last user message when the account copy does
 * not have it yet: its run was still going (a side panel closed mid-reply, the server writes the reply
 * only when the run ends), or this device never sent it. It is kept, never dropped, and is marked as
 * not yet in the account so the next sync sends it. A reply whose run had finished and that this
 * device had already saved, but the account no longer has, was removed there and is not brought back.
 */
function unsavedReplyAfter(
  remote: readonly HistoryMessage[],
  local: readonly HistoryMessage[],
): HistoryMessage[] {
  const last = remote[remote.length - 1];
  if (last?.role !== 'user' || !last.cloudMessageId) return [];
  const shared = local.findIndex(
    (message) => message.role === 'user' && message.cloudMessageId === last.cloudMessageId,
  );
  const reply = shared < 0 ? undefined : local[shared + 1];
  if (!reply || reply.role !== 'assistant' || shared + 2 !== local.length) return [];
  // A run waiting on a browser step the panel was running (its reply's last event asks for a tool)
  // is still going even though the account reports it ready for review.
  const lastEvent = reply.agentEvents?.[reply.agentEvents.length - 1]?.event;
  const runStillGoing =
    reply.cloudAgentRun !== undefined &&
    (!TERMINAL_AGENT_TASK_STATES.has(reply.cloudAgentRun.state ?? 'running') ||
      (lastEvent?.type === 'stop' && lastEvent.reason === 'tool-use'));
  if (reply.cloudSyncedAt !== undefined && !runStillGoing) return [];
  if (
    reply.cloudMessageId &&
    remote.some((message) => message.cloudMessageId === reply.cloudMessageId)
  )
    return [];
  const {
    cloudSyncedAt: _syncedAt,
    cloudSyncedChars: _syncedChars,
    cloudSyncedFingerprint: _syncedFingerprint,
    ...unsaved
  } = reply;
  return [unsaved];
}

/**
 * A council question the account never received: its start was lost before it arrived. The account's
 * copy of the chat lacks it, so it is kept here as a turn that failed, with the person's words.
 */
function unsavedCouncilTurn(
  remote: readonly HistoryMessage[],
  local: readonly HistoryMessage[],
): HistoryMessage[] {
  const [question, answer] = local.slice(-2);
  if (question?.role !== 'user' || !answer?.councilStart || answer.council) return [];
  const saved = new Set(remote.map((message) => message.cloudMessageId));
  if (saved.has(answer.cloudMessageId) || saved.has(question.cloudMessageId)) return [];
  return [
    question,
    {
      ...answer,
      councilStart: { ...answer.councilStart, refused: true },
      error: true,
      errorText: answer.errorText ?? t('spCouncilStartFailed'),
    },
  ];
}

function retainDeviceActivity(
  message: HistoryMessage,
  previous: readonly HistoryMessage[],
): HistoryMessage {
  if (!message || message.runtime !== 'managed-cloud' || !message.cloudMessageId) return message;
  const matches = previous.filter(
    (candidate) => candidate.cloudMessageId === message.cloudMessageId,
  );
  const local = matches.length === 1 ? matches[0] : undefined;
  // A council's question is saved with the pages sent in it. Here it stays the words the person
  // wrote, beside the pages they attached.
  if (
    local?.role === 'user' &&
    message.role === 'user' &&
    local.pages?.length &&
    message.content.startsWith(`${local.content}\n\n`)
  )
    return { ...message, content: local.content, pages: local.pages };
  if (
    !local ||
    local.runtime !== 'managed-cloud' ||
    local.role !== message.role ||
    local.content !== message.content
  )
    return message;
  return {
    ...message,
    ...(message.agentEvents === undefined && local.agentEvents
      ? { agentEvents: local.agentEvents }
      : {}),
    ...(local.browserReviewFrames ? { browserReviewFrames: local.browserReviewFrames } : {}),
    ...(message.browserEvents === undefined && local.browserEvents
      ? { browserEvents: local.browserEvents }
      : {}),
    ...(message.cloudAgentRun === undefined && local.cloudAgentRun
      ? { cloudAgentRun: local.cloudAgentRun }
      : {}),
    ...(message.cloudApprovalDecisions === undefined && local.cloudApprovalDecisions
      ? { cloudApprovalDecisions: local.cloudApprovalDecisions }
      : {}),
    ...(message.cloudApprovalActions === undefined && local.cloudApprovalActions
      ? { cloudApprovalActions: local.cloudApprovalActions }
      : {}),
    ...(message.durationMs === undefined && local.durationMs !== undefined
      ? { durationMs: local.durationMs }
      : {}),
    // Why this device stopped the turn (a sign-out, a closed panel) is known only here.
    ...(message.errorText === undefined && local.errorText
      ? { error: true, errorText: local.errorText }
      : {}),
  };
}

export async function importManagedCloudConversationHistory(
  owner: ManagedCloudOwner,
  organizationId: string | null,
  imports: readonly ManagedCloudHistoryImport[],
  ownerIsCurrent: () => boolean | Promise<boolean>,
  protectsConversation: (conversationId: string) => boolean,
): Promise<number> {
  assertManagedCloudOwner(owner);
  return mutateStore(async (store) => {
    if (!(await ownerIsCurrent()) || !cloudMirroringEnabledSnapshot()) return 0;
    const unsettledEntries = new Set(
      store.conversations.filter(
        (entry) =>
          pendingCloudMessages(entry).length > 0 ||
          entry.cloudSync?.blockedReason === 'non-cloud-runtime' ||
          entry.messages.some(
            (message) =>
              message.runtime !== 'managed-cloud' ||
              message.streaming === true ||
              message.streamCancellation !== undefined,
          ),
      ),
    );
    const protectedEntries = store.conversations.filter(
      (entry) => protectsConversation(entry.id) || unsettledEntries.has(entry),
    );
    let imported = 0;
    const changedIds = new Set<string>();
    let conversations = [...store.conversations];
    for (const incoming of imports.slice(0, MAX_CONVERSATIONS)) {
      const remote = incoming.conversation;
      if (
        !UUID_PATTERN.test(remote.id) ||
        remote.isTemporary ||
        remote.organizationId !== organizationId ||
        !Number.isFinite(Date.parse(remote.updatedAt))
      )
        continue;
      const title = normalizeConversationTitle(remote.title);
      const projectId =
        remote.projectId === null ? undefined : normalizeConversationProjectId(remote.projectId);
      if (!title || (remote.projectId !== null && !projectId)) continue;
      const existing = conversations.find(
        (entry) =>
          sameManagedCloudOwner(entry.owner, owner) &&
          (entry.cloudSync?.conversationId === remote.id || entry.id === remote.id),
      );
      conversations = conversations.map((candidate) => {
        if (
          candidate === existing ||
          candidate.cloudSync?.conversationId !== remote.id ||
          !sameManagedCloudOwner(candidate.owner, owner) ||
          protectedEntries.includes(candidate) ||
          protectsConversation(candidate.id)
        )
          return candidate;
        const reconciled = aliasWithRemoteFlags(candidate, remote, organizationId);
        if (!reconciled) return candidate;
        imported += 1;
        changedIds.add(reconciled.id);
        return reconciled;
      });
      if (
        existing?.cloudSync?.organizationId !== undefined &&
        existing.cloudSync.organizationId !== organizationId
      )
        continue;
      if (existing?.cloudSync && isOlderThanSynced(remote, existing.cloudSync)) continue;
      const sync = existing?.cloudSync;
      if (existing && protectedEntries.includes(existing)) {
        if (
          !unsettledEntries.has(existing) &&
          sync?.createAcknowledged === true &&
          sync.state === 'idle' &&
          sync.conversationId === remote.id &&
          sync.syncedTitle === existing.title &&
          existing.title !== title
        ) {
          const entry: ConversationEntry = {
            ...existing,
            title,
            customTitle: title,
            cloudSync: { ...sync, syncedTitle: title, ...remoteState(remote) },
          };
          const updated = conversations.map((candidate) =>
            candidate === existing ? entry : candidate,
          );
          const bounded = boundConversationStoreForWrite({ ...store, conversations: updated });
          if (updated.every((candidate) => bounded.conversations.includes(candidate))) {
            conversations = updated;
            protectedEntries[protectedEntries.indexOf(existing)] = entry;
            imported += 1;
          }
        }
        continue;
      }
      if (protectsConversation(existing?.id ?? remote.id)) continue;
      const retainedTitle =
        existing && sync?.syncedTitle !== existing.title ? existing.title : title;
      const retainedProjectId =
        existing && conversationProjectNeedsSync(existing) ? existing.projectId : projectId;
      const messages =
        incoming.messages === undefined
          ? (existing?.messages ?? [])
          : normalizeMessages(
              incoming.messages.map((message) =>
                retainDeviceActivity(message, existing?.messages ?? []),
              ),
            );
      if (incoming.messages !== undefined && incoming.messages.length > 0 && messages.length === 0)
        continue;
      const unsavedReply =
        incoming.messages === undefined
          ? []
          : [
              ...unsavedReplyAfter(incoming.messages, existing?.messages ?? []),
              ...unsavedCouncilTurn(incoming.messages, existing?.messages ?? []),
            ];
      const markedMessages =
        incoming.messages === undefined
          ? messages
          : [
              ...messages.map((message) => ({
                ...message,
                cloudSyncedAt: Date.now(),
                cloudSyncedChars: message.content.length,
                cloudSyncedFingerprint: cloudMessageSyncFingerprint(message),
              })),
              ...unsavedReply,
            ];
      const entry: ConversationEntry = {
        ...(existing ?? {}),
        id: existing?.id ?? remote.id,
        owner: { ...owner },
        title: retainedTitle,
        customTitle: retainedTitle,
        messages: markedMessages,
        savedAt: Date.now(),
        routing:
          existing?.routing ??
          normalizeRoutingState({
            selectedModel: remote.selectedRouteId ?? remote.model ?? 'auto',
          }),
        pinned: retainedFlag(existing?.pinned, sync?.syncedPinned, remote.pinned),
        starred: retainedFlag(existing?.starred, sync?.syncedStarred, remote.starred),
        archived: retainedFlag(existing?.archived, sync?.syncedArchived, remote.archived),
        cloudSync: {
          conversationId: remote.id,
          organizationId,
          createAcknowledged: true,
          state: 'idle',
          syncedTitle: title,
          syncedProjectId: remote.projectId,
          syncedPinned: remote.pinned,
          syncedStarred: remote.starred,
          syncedArchived: remote.archived,
          ...remoteState(remote),
          remoteImportedAt: Date.now(),
          messagesLoaded:
            incoming.messages !== undefined ||
            (sync?.messagesLoaded ?? Boolean(existing?.messages.length)),
          ...(incoming.totalMessageCount !== undefined
            ? { totalMessageCount: incoming.totalMessageCount }
            : sync?.totalMessageCount !== undefined
              ? { totalMessageCount: sync.totalMessageCount }
              : {}),
          ...(incoming.messagesOffset !== undefined
            ? { messagesOffset: incoming.messagesOffset }
            : sync?.messagesOffset !== undefined
              ? { messagesOffset: sync.messagesOffset }
              : {}),
        },
      };
      if (retainedProjectId) entry.projectId = retainedProjectId;
      else delete entry.projectId;
      conversations = [entry, ...conversations.filter((candidate) => candidate !== existing)];
      const bounded = boundConversationStoreForWrite({ ...store, conversations });
      if (protectedEntries.some((candidate) => !bounded.conversations.includes(candidate))) {
        conversations = conversations.filter((candidate) => candidate !== entry);
        if (existing) conversations.push(existing);
        continue;
      }
      conversations = bounded.conversations;
      if (
        conversations.some(
          (candidate) => candidate.id === entry.id && sameManagedCloudOwner(candidate.owner, owner),
        )
      ) {
        imported += 1;
        changedIds.add(entry.id);
      }
    }
    if (!(await ownerIsCurrent()) || !cloudMirroringEnabledSnapshot()) return 0;
    if ([...changedIds].some(protectsConversation)) return 0;
    if (imported > 0) await writeStore({ ...store, conversations });
    return imported;
  });
}

export interface ConversationDeletionRecord {
  cloudConversationId?: string;
  organizationId?: string | null;
}

export async function updateConversationEntry(
  owner: ManagedCloudOwner,
  id: string,
  changes: ConversationEntryChanges,
): Promise<ConversationEntry | undefined> {
  assertManagedCloudOwner(owner);
  return mutateStore(async (store) => {
    const index = store.conversations.findIndex(
      (entry) => entry.id === id && sameManagedCloudOwner(entry.owner, owner),
    );
    const current = store.conversations[index];
    if (!current) return undefined;
    let next: ConversationEntry = applyConversationProject({ ...current }, changes.projectId);
    if (changes.customTitle !== undefined) {
      const customTitle =
        changes.customTitle === null ? undefined : normalizeConversationTitle(changes.customTitle);
      if (customTitle) next = { ...next, customTitle, title: customTitle };
      else {
        const { customTitle: _cleared, ...rest } = next;
        next = { ...rest, title: deriveTitle(next.messages) };
      }
    }
    if (changes.pinned !== undefined) {
      const { pinned: _pinned, ...rest } = next;
      next = changes.pinned ? { ...rest, pinned: true } : rest;
    }
    if (changes.archived !== undefined) {
      const { archived: _archived, ...rest } = next;
      next = changes.archived ? { ...rest, archived: true } : rest;
    }
    store.conversations = store.conversations.map((entry, position) =>
      position === index ? next : entry,
    );
    await writeStore(store);
    return next;
  });
}

export async function deleteConversation(
  owner: ManagedCloudOwner,
  id: string,
): Promise<ConversationDeletionRecord | undefined> {
  assertManagedCloudOwner(owner);
  return mutateStore(async (store) => {
    const target = store.conversations.find(
      (entry) => entry.id === id && sameManagedCloudOwner(entry.owner, owner),
    );
    if (!target) return undefined;
    const cloudConversationId = target.cloudSync?.conversationId;
    const organizationId = target.cloudSync?.organizationId;
    store.conversations = store.conversations.filter(
      (entry) => entry.id !== id || !sameManagedCloudOwner(entry.owner, owner),
    );
    if (store.activeConversationId === id && sameManagedCloudOwner(store.activeOwner, owner)) {
      store.activeConversationId = null;
      store.activeOwner = null;
    }
    await writeStore(store);
    return cloudConversationId && organizationId !== undefined
      ? { cloudConversationId, organizationId }
      : {};
  });
}

export function isCloudPersistenceEligible(entry: ConversationEntry): boolean {
  if (!cloudMirroringEnabledSnapshot()) return false;
  if (entry.cloudSync?.blockedReason === 'non-cloud-runtime') return false;
  if (entry.messages.length === 0) return false;
  return entry.messages.every((message) => message.runtime === 'managed-cloud');
}

export function isCloudMetadataPersistenceEligible(entry: ConversationEntry): boolean {
  if (isCloudPersistenceEligible(entry)) return true;
  const sync = entry.cloudSync;
  return (
    cloudMirroringEnabledSnapshot() &&
    entry.messages.length === 0 &&
    sync?.messagesLoaded === false &&
    sync.conversationId !== undefined &&
    UUID_PATTERN.test(sync.conversationId) &&
    sync.organizationId !== undefined &&
    sync.createAcknowledged === true &&
    (sync.blockedReason === undefined ||
      sync.blockedReason === 'auth' ||
      sync.blockedReason === 'policy')
  );
}

export function cloudMessageSyncFingerprint(message: HistoryMessage): string {
  const serialized = JSON.stringify({
    role: message.role,
    content: message.content,
    attachments: message.attachments,
    managedQuickMode: message.managedQuickMode === true,
    cloudAgentRunId: message.cloudAgentRun?.runId,
    model: message.model,
    provider: message.provider,
    generatedFiles: message.generatedFiles,
    interactiveCards: message.interactiveCards,
    ...(message.agiWorkPlanDeclined ? { agiWorkPlanDeclined: true } : {}),
    ...(message.stoppedByUser ? { stoppedByUser: true } : {}),
    ...(message.error ? { error: true, errorText: message.errorText } : {}),
  });
  let first = 0x811c9dc5;
  let second = 0x9e3779b9;
  for (let index = 0; index < serialized.length; index += 1) {
    const code = serialized.charCodeAt(index);
    first = Math.imul(first ^ code, 0x01000193);
    second = Math.imul(second ^ code, 0x85ebca6b);
  }
  return `${serialized.length}:${(first >>> 0).toString(16).padStart(8, '0')}:${(second >>> 0)
    .toString(16)
    .padStart(8, '0')}`;
}

export function pendingCloudMessages(entry: ConversationEntry): HistoryMessage[] {
  return entry.messages.filter(
    (message, index) =>
      // The account saves a council's question and answer itself. Sending this device's copy
      // would put an older text over the answer, or the question after it.
      !councilOwnsAnswer(message) &&
      !(message.role === 'user' && councilOwnsAnswer(entry.messages[index + 1])) &&
      message.content.trim().length > 0 &&
      (message.cloudSyncedAt === undefined ||
        message.cloudSyncedChars !== message.content.length ||
        message.cloudSyncedFingerprint !== cloudMessageSyncFingerprint(message)),
  );
}

export function conversationHasUnsavedCloudChanges(entry: ConversationEntry): boolean {
  return (
    pendingCloudMessages(entry).length > 0 ||
    entry.cloudSync?.state === 'pending' ||
    entry.cloudSync?.state === 'error'
  );
}

export function conversationProjectNeedsSync(entry: ConversationEntry): boolean {
  if (entry.cloudSync?.conversationId === undefined) return false;
  const synced = entry.cloudSync.syncedProjectId;
  return (entry.projectId ?? null) !== (synced === undefined ? null : synced);
}

export function conversationAwaitsProjectBinding(
  entry: ConversationEntry | undefined,
  pendingProjectBinding: string | null | undefined,
): boolean {
  if (pendingProjectBinding !== undefined) return true;
  if (!entry || (!entry.projectId && !entry.cloudSync?.syncedProjectId)) return false;
  return entry.cloudSync?.createAcknowledged !== true || conversationProjectNeedsSync(entry);
}

export function conversationFlagsNeedSync(entry: ConversationEntry): boolean {
  if (entry.cloudSync?.conversationId === undefined) return false;
  return (
    (entry.pinned === true) !== (entry.cloudSync.syncedPinned === true) ||
    (entry.archived === true) !== (entry.cloudSync.syncedArchived === true)
  );
}

export function conversationMetadataNeedsSync(entry: ConversationEntry): boolean {
  if (!entry.cloudSync?.conversationId) return false;
  return (
    entry.cloudSync.syncedTitle !== entry.title ||
    conversationProjectNeedsSync(entry) ||
    (entry.pinned !== undefined && entry.pinned !== (entry.cloudSync.syncedPinned ?? false)) ||
    (entry.starred !== undefined && entry.starred !== (entry.cloudSync.syncedStarred ?? false)) ||
    (entry.archived !== undefined && entry.archived !== (entry.cloudSync.syncedArchived ?? false))
  );
}

function owesCloudSync(entry: ConversationEntry, owner: ManagedCloudOwner): boolean {
  if (!sameManagedCloudOwner(entry.owner, owner)) return false;
  if (!isCloudMetadataPersistenceEligible(entry)) return false;
  if (
    entry.cloudSync?.blockedReason === 'not-found' ||
    entry.cloudSync?.blockedReason === 'workspace'
  ) {
    return false;
  }
  return (
    pendingCloudMessages(entry).length > 0 ||
    (entry.cloudSync?.conversationId !== undefined &&
      (conversationMetadataNeedsSync(entry) ||
        entry.cloudSync.organizationId === undefined ||
        entry.cloudSync.createAcknowledged !== true))
  );
}

export async function listConversationsNeedingCloudSync(
  owner: ManagedCloudOwner,
): Promise<ConversationEntry[]> {
  assertManagedCloudOwner(owner);
  const now = Date.now();
  return (await readAfterMutations()).conversations.filter(
    (entry) =>
      !(entry.cloudSync?.retryAfter !== undefined && entry.cloudSync.retryAfter > now) &&
      owesCloudSync(entry, owner),
  );
}

export async function earliestCloudSyncRetryAt(
  owner: ManagedCloudOwner,
): Promise<number | undefined> {
  assertManagedCloudOwner(owner);
  const now = Date.now();
  let earliest: number | undefined;
  for (const entry of (await readAfterMutations()).conversations) {
    const retryAfter = entry.cloudSync?.retryAfter;
    if (entry.cloudSync?.state === 'blocked' || retryAfter === undefined || retryAfter <= now) {
      continue;
    }
    if (earliest !== undefined && retryAfter >= earliest) continue;
    if (owesCloudSync(entry, owner)) earliest = retryAfter;
  }
  return earliest;
}

export async function claimCloudConversationBinding(
  owner: ManagedCloudOwner,
  conversationId: string,
  mintCloudConversationId: () => string,
): Promise<ConversationEntry | undefined> {
  assertManagedCloudOwner(owner);
  if (!isSafeConversationId(conversationId)) return undefined;
  return mutateStore(async (store) => {
    const index = store.conversations.findIndex(
      (entry) => entry.id === conversationId && sameManagedCloudOwner(entry.owner, owner),
    );
    const existing = index >= 0 ? store.conversations[index] : undefined;
    if (!existing || index < 0) return undefined;
    if (!isCloudMetadataPersistenceEligible(existing)) return undefined;

    const hadBinding = existing.cloudSync?.conversationId !== undefined;
    const minted = existing.cloudSync?.conversationId ?? mintCloudConversationId();
    if (!UUID_PATTERN.test(minted)) return undefined;

    const messages = existing.messages.map((message) =>
      message.cloudMessageId || message.content.trim().length === 0
        ? message
        : { ...message, cloudMessageId: crypto.randomUUID() },
    );
    const cloudSync: ConversationCloudSyncState = {
      ...(existing.cloudSync ?? { state: 'idle' }),
      conversationId: minted,
      ...(!hadBinding ? { createAcknowledged: false } : {}),
      state: 'pending',
      lastAttemptAt: Date.now(),
    };
    const entry: ConversationEntry = { ...existing, messages, cloudSync };
    store.conversations = store.conversations.map((candidate, candidateIndex) =>
      candidateIndex === index ? entry : candidate,
    );
    await writeStore(store);
    return entry;
  });
}

export async function recordCloudMessagesSynced(
  owner: ManagedCloudOwner,
  conversationId: string,
  results: readonly {
    cloudMessageId: string;
    syncedChars: number;
    syncedFingerprint: string;
  }[],
  syncedTitle?: string,
): Promise<void> {
  assertManagedCloudOwner(owner);
  if (results.length === 0 && syncedTitle === undefined) return;
  const accepted = new Map(results.map((result) => [result.cloudMessageId, result]));
  const at = Date.now();
  await mutateStore(async (store) => {
    const index = store.conversations.findIndex(
      (entry) => entry.id === conversationId && sameManagedCloudOwner(entry.owner, owner),
    );
    const existing = index >= 0 ? store.conversations[index] : undefined;
    if (!existing || index < 0) return;
    const messages = existing.messages.map((message) => {
      if (!message.cloudMessageId) return message;
      const result = accepted.get(message.cloudMessageId);
      if (!result) return message;
      return {
        ...message,
        cloudSyncedAt: at,
        cloudSyncedChars: result.syncedChars,
        cloudSyncedFingerprint: result.syncedFingerprint,
      };
    });
    const cloudSync: ConversationCloudSyncState = {
      ...(existing.cloudSync ?? { state: 'idle' }),
      state: 'idle',
      ...(syncedTitle !== undefined ? { syncedTitle } : {}),
    };
    const hasTerminalBlock =
      cloudSync.blockedReason === 'non-cloud-runtime' ||
      cloudSync.blockedReason === 'not-found' ||
      cloudSync.blockedReason === 'workspace';
    if (hasTerminalBlock) {
      cloudSync.state = 'blocked';
    } else {
      delete cloudSync.lastError;
      delete cloudSync.retryAfter;
      delete cloudSync.retryAfterStatedByServer;
      if (cloudSync.blockedReason === 'auth' || cloudSync.blockedReason === 'policy') {
        delete cloudSync.blockedReason;
      }
    }
    store.conversations = store.conversations.map((candidate, candidateIndex) =>
      candidateIndex === index ? { ...existing, messages, cloudSync } : candidate,
    );
    await writeStore(store);
  });
}

export async function recordCloudSyncState(
  owner: ManagedCloudOwner,
  conversationId: string,
  patch: Partial<ConversationCloudSyncState>,
): Promise<void> {
  try {
    assertManagedCloudOwner(owner);
    await mutateStore(async (store) => {
      const index = store.conversations.findIndex(
        (entry) => entry.id === conversationId && sameManagedCloudOwner(entry.owner, owner),
      );
      const existing = index >= 0 ? store.conversations[index] : undefined;
      if (!existing || index < 0) return;
      const merged: ConversationCloudSyncState = {
        ...(existing.cloudSync ?? { state: 'idle' }),
        ...patch,
      };
      const terminalReason = existing.cloudSync?.blockedReason;
      if (
        terminalReason === 'non-cloud-runtime' ||
        terminalReason === 'not-found' ||
        terminalReason === 'workspace'
      ) {
        merged.state = 'blocked';
        merged.blockedReason = terminalReason;
      }
      const normalized = normalizeCloudSyncState(merged) ?? { state: 'idle' };
      store.conversations = store.conversations.map((candidate, candidateIndex) =>
        candidateIndex === index ? { ...existing, cloudSync: normalized } : candidate,
      );
      await writeStore(store);
    });
  } catch {
    // Best-effort bookkeeping only. The sweep alarm retries from stored state.
  }
}

export async function blockCloudPersistence(
  owner: ManagedCloudOwner,
  conversationId: string,
  reason: 'non-cloud-runtime',
): Promise<void> {
  await recordCloudSyncState(owner, conversationId, { state: 'blocked', blockedReason: reason });
}
