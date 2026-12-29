import { Alert, AppState, type NativeEventSubscription } from 'react-native';
import { api } from './api';
import { ApiHttpError } from './apiErrors';
import { managedCloudProjects, managedCloudProjectsIn } from './managedCloudProjects';
import {
  isPersonalWorkspace,
  workspaceRequest,
  workspaceScopeOf,
  type WorkspaceScope,
} from './workspaceScope';
import { agiNativeColors } from '@agiworkforce/design-tokens';
import type { ProjectSyncPushItem, ProjectsSyncPushResponse } from '@agiworkforce/cloud-contracts';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import {
  useCloudSyncStateStore,
  type CloudSyncStep,
  type DirtyMessageRef,
} from '@/stores/chat/cloudSyncStateStore';
import { persistedAttachmentMetadata } from '@/stores/chat/messageAttachments';
import { isStoppedFinishReason } from '@/src/features/chat/utils/agentActivity';
import { persistedSourcesForSync } from '@/src/features/chat/utils/messageSources';
import { keepShownOrder } from '@/stores/chat/reconcileCloudMessages';
import { hydrateStoredCloudMessage } from '@/stores/chat/hydrateCloudMessage';
import {
  isPhoneToolEntry,
  STATUS_STEPS_METADATA_KEY,
  statusStepsForSync,
  toolTimelineEntriesForSync,
} from '@/stores/chat/toolTimelineMetadata';
import { generatedImageToMobileArtifact, useArtifactStore } from '@/src/features/artifacts/store';
import { getDurableGeneratedImagePath } from '@/src/features/image/services/imagegen';
import { useCloudMemoryStore, type CloudMemoryEntry } from '@/stores/memory/cloudMemoryStore';
import { useMemorySyncStateStore } from '@/stores/memory/memorySyncStateStore';
import { useCloudProjectStore, type CloudProject } from '@/stores/projects/cloudProjectStore';
import { useProjectSyncStateStore } from '@/stores/projects/projectSyncStateStore';
import { confirmPendingProjectOnlyMemory } from '@/src/features/projects/service';
import { fetchWorkspaceOverview } from '@/src/features/team/service';
import { joinPulledRows } from '@/stores/workspaceRows';
import { useCloudSettingsStore } from '@/stores/settings/cloudSettingsStore';
import { useSettingsSyncStateStore } from '@/stores/settings/settingsSyncStateStore';
import {
  toCloudSettings,
  applyCloudSettings,
  withoutMemorySwitches,
  type CloudSettings,
} from './cloudSettingsMapping';
import type { ChatMessage, PendingToolInput } from '@/types/chat';
import {
  assertCloudAccountEpochCurrent,
  captureCloudAccountEpoch,
  isStaleCloudAccountOperation,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';
import {
  CONVERSATION_TITLE_MAX_LENGTH,
  MANAGED_CLOUD_CHAT_MAX_STORED_MESSAGE_LENGTH,
  SYNC_PROTOCOL_VERSION,
  ChatSyncPullResponseSchema,
  ChatSyncPushResponseSchema,
  MemorySyncPullResponseSchema,
  MemorySyncPushResponseSchema,
  MANAGED_CLOUD_SETTINGS_SYNC_PATH,
  SettingsSyncPullResponseSchema,
  SettingsSyncPushRequestSchema,
  SettingsSyncPushResponseSchema,
  type ConversationWireDelta,
  type MessageWireDelta,
  CloudToolApprovalProjectionSchema,
  TOOL_APPROVAL_SCOPES,
  TOOL_APPROVAL_SCOPE_DECISIONS,
  type ToolApprovalDecisionValue,
  type ToolApprovalScope,
  ManagedCloudAgentRunReferenceSchema,
  CloudSafeSettingsSchema,
  type CloudSafeSettings,
} from '@agiworkforce/cloud-contracts';
import {
  applyConversationDeltas as applyConversationDeltasCore,
  applyMessageDeltas as applyMessageDeltasCore,
  toConversationPushItem,
  conversationSyncContentMatches,
  toMessagePushItem,
  messageSyncContentMatches,
  isSyncableMessageRole,
  mapMemoryWireDelta,
  applyMemoryDeltas,
  toMemoryPushItem,
  memorySyncContentMatches,
  mapProjectWireDelta,
  bigintGreater,
  mergeCloudSafeSettings,
  rebaseCloudSafeSettings,
  shouldPushSettings,
  shouldApplyPulledSettings,
  selectNextCursor,
  type ConversationStorePort,
  type SyncConversationRecord,
  type MessageStorePort,
  type MessagePushItem,
  type SyncMessageRecord,
} from '@agiworkforce/sync';

const SYNC_PATH = '/api/chat/sync';
const MEMORY_SYNC_PATH = '/api/memory/sync';
/** Safety bound on the pull pagination loop (each page is up to 500 rows). */
const PULL_PAGE_GUARD = 50;
export const ARTIFACT_PUSH_BATCH_MAX = 500;
/** The per-request maxima of ChatSyncPushRequestSchema; the push test checks each body against it. */
export const CHAT_PUSH_CONVERSATIONS_MAX = 500;
export const CHAT_PUSH_MESSAGES_MAX = 2_000;

export function isManagedSyncEnabled(): boolean {
  try {
    return (
      FEATURES.cloudChat === true &&
      useChatAppModeStore.getState().appMode === 'cloud' &&
      captureCloudAccountEpoch() !== null
    );
  } catch {
    return false;
  }
}

const conversationPort: ConversationStorePort = {
  get: (id) => {
    const c = useChatCloudMessageStore.getState().conversations.find((x) => x.id === id);
    if (!c) return undefined;
    return {
      id: c.id,
      title: c.title.slice(0, CONVERSATION_TITLE_MAX_LENGTH),
      createdAt: c.createdAt,
      updatedAt: c.updatedAt,
      messageCount: c.messageCount,
      pinned: c.pinned,
      ...(c.starred !== undefined ? { starred: c.starred } : {}),
      model: c.model,
      projectId: c.projectId,
      serverVersion: c.serverVersion,
      ...(c.userTitlePending === true ? { userTitlePending: true } : {}),
    };
  },
  insert: (record) => {
    if (record.archived === true) return;
    useChatCloudMessageStore.getState().addCloudConversation({
      id: record.id,
      title: record.title,
      createdAt: record.createdAt,
      updatedAt: record.updatedAt,
      messageCount: record.messageCount,
      pinned: record.pinned,
      ...(record.starred !== undefined ? { starred: record.starred } : {}),
      model: record.model,
      projectId: record.projectId,
      ...(record.activeLeafMessageId !== undefined
        ? { activeLeafMessageId: record.activeLeafMessageId }
        : {}),
      serverVersion: record.serverVersion,
    });
  },
  patch: (id, patch) => {
    if (patch.archived === true) {
      useChatCloudMessageStore.getState().removeCloudConversation(id);
      return;
    }
    useChatCloudMessageStore.getState().patchCloudConversation(id, patch, { reported: true });
  },
  remove: (id) => {
    useChatCloudMessageStore.getState().removeCloudConversation(id);
    // A chat deleted on another device takes its unsent prompts with it. Required
    // on use: the queue restores itself from storage when first loaded.
    const { offlineQueue } =
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      require('@/services/offlineQueue') as typeof import('@/services/offlineQueue');
    offlineQueue.discardConversation(id);
  },
};

function messageContentToString(content: unknown): string {
  return typeof content === 'string' ? content : JSON.stringify(content);
}

const PHONE_INPUT_TOOL_PREFIX = 'phone-input:';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function projectPendingToolInput(
  existing: unknown,
  pending: PendingToolInput | undefined,
  phoneToolEntries: readonly Record<string, unknown>[] = [],
): Record<string, unknown>[] | undefined {
  const kept = (Array.isArray(existing) ? existing : []).filter(
    (entry): entry is Record<string, unknown> =>
      isRecord(entry) &&
      !(typeof entry['id'] === 'string' && entry['id'].startsWith(PHONE_INPUT_TOOL_PREFIX)) &&
      !(phoneToolEntries.length > 0 && isPhoneToolEntry(entry)) &&
      !pending?.toolCalls.some((call) => call.toolCallId === entry['toolCallId']),
  );
  const keptToolCallIds = new Set(
    kept.flatMap((entry) =>
      typeof entry['toolCallId'] === 'string' && !isPhoneToolEntry(entry)
        ? [entry['toolCallId']]
        : [],
    ),
  );
  const ownToolEntries = phoneToolEntries.filter(
    (entry) =>
      typeof entry['toolCallId'] !== 'string' ||
      (!keptToolCallIds.has(entry['toolCallId']) &&
        !pending?.toolCalls.some((call) => call.toolCallId === entry['toolCallId'])),
  );
  const paused = (pending?.toolCalls ?? []).map((call) => ({
    id: `${PHONE_INPUT_TOOL_PREFIX}${call.toolCallId}`,
    name: call.name,
    status: 'awaiting_input',
    toolCallId: call.toolCallId,
    ...(call.connectorId ? { connectorId: call.connectorId } : {}),
    inputRequests: call.inputRequests,
  }));
  const tools = [...kept, ...ownToolEntries, ...paused];
  return tools.length > 0 ? tools : undefined;
}

// Web stores a turn's reasoning under these keys and reads nothing else, so a
// phone turn writes them too and the thinking line survives a reopen anywhere.
function reasoningMetadataForSync(
  message: ChatMessage,
  base: Record<string, unknown>,
): Record<string, unknown> {
  if (message.role !== 'assistant') return {};
  const patch: Record<string, unknown> = {};
  if (typeof base['thinkingContent'] !== 'string' && message.reasoning?.trim()) {
    patch['thinkingContent'] = message.reasoning.slice(
      0,
      MANAGED_CLOUD_CHAT_MAX_STORED_MESSAGE_LENGTH,
    );
  }
  const duration = base['thinkingDuration'];
  if (typeof base['thinkingDurationSeconds'] !== 'number' && typeof duration === 'number') {
    patch['thinkingDurationSeconds'] = duration;
  }
  const startedAt = base['thinkingStartedAt'];
  if (typeof startedAt === 'number' && Number.isFinite(startedAt)) {
    patch['thinkingStartedAt'] = new Date(startedAt).toISOString();
  }
  return patch;
}

function approvalScopeOfDecision(decision: ToolApprovalDecisionValue): ToolApprovalScope {
  const scope = TOOL_APPROVAL_SCOPES.find(
    (candidate) => TOOL_APPROVAL_SCOPE_DECISIONS[candidate] === decision,
  );
  return scope ?? 'once';
}

function messageMetadataForSync(message: ChatMessage): Record<string, unknown> | null {
  const base = message.metadata ? { ...message.metadata } : {};
  const attachments =
    message.role === 'user' ? persistedAttachmentMetadata(message.attachments) : undefined;
  if (attachments) base['attachments'] = attachments;
  const sources = persistedSourcesForSync(message);
  if (sources) base['searchResults'] = sources;
  Object.assign(base, reasoningMetadataForSync(message, base));
  const candidateImageUrl =
    typeof message.imageUrl === 'string'
      ? message.imageUrl
      : typeof base['imageUrl'] === 'string'
        ? base['imageUrl']
        : undefined;
  const durableImagePath =
    message.imageGenPersisted === false
      ? null
      : getDurableGeneratedImagePath(
          candidateImageUrl === undefined ? undefined : { url: candidateImageUrl },
        );

  delete base['imageUrl'];
  delete base['imageGenPrompt'];
  delete base['imageGenModel'];
  delete base['revisedPrompt'];
  if (base['toolType'] === 'image-generation') delete base['toolType'];

  if (durableImagePath) {
    base['toolType'] = 'image-generation';
    base['imageUrl'] = durableImagePath;
    const prompt =
      typeof message.imageGenPrompt === 'string'
        ? message.imageGenPrompt
        : typeof message.metadata?.['imageGenPrompt'] === 'string'
          ? message.metadata['imageGenPrompt']
          : undefined;
    const model =
      typeof message.model === 'string'
        ? message.model
        : typeof message.metadata?.['imageGenModel'] === 'string'
          ? message.metadata['imageGenModel']
          : undefined;
    const revisedPrompt =
      typeof message.revisedPrompt === 'string'
        ? message.revisedPrompt
        : typeof message.metadata?.['revisedPrompt'] === 'string'
          ? message.metadata['revisedPrompt']
          : undefined;
    if (prompt) base['imageGenPrompt'] = prompt.slice(0, 4_000);
    if (model) base['imageGenModel'] = model.slice(0, 200);
    if (revisedPrompt) base['revisedPrompt'] = revisedPrompt.slice(0, 4_000);
  }

  const runReference = ManagedCloudAgentRunReferenceSchema.safeParse(base.cloudAgentRun);
  const calls = (message.toolCalls ?? [])
    .filter(
      (call) =>
        call.requiresApproval === true &&
        typeof call.toolCallId === 'string' &&
        call.toolCallId.length > 0,
    )
    .map((call) => ({
      toolCallId: call.toolCallId as string,
      name: call.name,
      ...(call.input !== undefined ? { input: call.input } : {}),
      ...(call.approvalActionHash ? { actionHash: call.approvalActionHash } : {}),
      ...(call.approvalDecision ? { approvalDecision: call.approvalDecision } : {}),
      ...(call.approvalDecision === 'approved' && call.approvalScope
        ? { approvalScope: approvalScopeOfDecision(call.approvalScope) }
        : {}),
    }));

  if (runReference.success && calls.length > 0) {
    base.cloudApproval = CloudToolApprovalProjectionSchema.parse({
      schemaVersion: 1,
      runId: runReference.data.runId,
      calls,
    });
  } else if (runReference.success || 'cloudApproval' in base) {
    base.cloudApproval = null;
  }

  const tools = projectPendingToolInput(
    base['tools'],
    message.pendingToolInput,
    message.role === 'assistant' ? toolTimelineEntriesForSync(message.toolCalls) : [],
  );
  if (tools) base['tools'] = tools;
  else delete base['tools'];

  const steps = message.role === 'assistant' ? statusStepsForSync(message.steps) : [];
  if (steps.length > 0) base[STATUS_STEPS_METADATA_KEY] = steps;

  return Object.keys(base).length > 0 ? base : null;
}

/**
 * A finished answer, as opposed to the partial text of an interrupted or failed turn: those take
 * the server's row, which may hold the complete reply the phone never received.
 */
function isSettledAssistantTurn(message: SyncMessageRecord): boolean {
  if (message.role !== 'assistant') return false;
  const metadata = message.metadata;
  if (!metadata) return false;
  const finishReason = metadata['finishReason'];
  return (
    typeof finishReason === 'string' &&
    !isStoppedFinishReason(finishReason) &&
    metadata['streamError'] === undefined
  );
}

function getMessageRecord(
  conversationId: string,
  messageId: string,
): SyncMessageRecord | undefined {
  return messagePort.getMessages(conversationId).find((message) => message.id === messageId);
}

function patchMessageServerVersion(
  conversationId: string,
  messageId: string,
  serverVersion: string,
): void {
  const current = useChatCloudMessageStore.getState().messages[conversationId] ?? [];
  useChatCloudMessageStore.getState().setCloudMessages(
    conversationId,
    current.map((message) => (message.id === messageId ? { ...message, serverVersion } : message)),
  );
}

const messagePort: MessageStorePort = {
  getMessages: (conversationId) => {
    const msgs = useChatCloudMessageStore.getState().messages[conversationId] ?? [];
    return msgs.map((m) => ({
      id: m.id,
      role: m.role,
      content: m.content,
      model: (m as { model?: string }).model,
      provider: (m as { provider?: string }).provider,
      // Read back, not just written: the delta apply merges onto this record, so
      // dropping it here would erase a lineage the transcript fetch learned.
      ...(m.parentId !== undefined ? { parentId: m.parentId } : {}),
      createdAt: (m as { createdAt?: string }).createdAt,
      metadata: messageMetadataForSync(m),
      serverVersion: m.serverVersion,
    }));
  },
  setMessages: (conversationId, records) => {
    const shownMessages = useChatCloudMessageStore.getState().messages[conversationId] ?? [];
    const existingById = new Map(shownMessages.map((m) => [m.id, m]));
    const mergedMessages = records.map((record) => {
      const existing = existingById.get(record.id);
      const { model: _model, provider: _provider, ...kept }: Partial<ChatMessage> = existing ?? {};
      return hydrateStoredCloudMessage(
        {
          ...kept,
          id: record.id,
          role: record.role === 'system' ? 'assistant' : record.role,
          content: record.content,
          ...(record.model ? { model: record.model } : {}),
          ...(record.provider ? { provider: record.provider } : {}),
          ...(record.parentId !== undefined ? { parentId: record.parentId } : {}),
          createdAt: record.createdAt,
          metadata: record.metadata ?? undefined,
          serverVersion: record.serverVersion,
        } as ChatMessage,
        existing,
      );
    });
    const chatMessages = keepShownOrder(shownMessages, mergedMessages);
    useChatCloudMessageStore.getState().setCloudMessages(conversationId, chatMessages);
    const conversationTitle =
      useChatCloudMessageStore
        .getState()
        .conversations.find((conversation) => conversation.id === conversationId)?.title ??
      'AGI Cloud';
    const artifactOwner = captureCloudAccountEpoch();
    const generatedImages = artifactOwner
      ? chatMessages.flatMap((message) => {
          const imagePath =
            message.type === 'image' && message.imageGenPersisted === true && message.imageUrl
              ? getDurableGeneratedImagePath({ url: message.imageUrl })
              : null;
          return imagePath
            ? [
                generatedImageToMobileArtifact({
                  messageId: message.id,
                  imagePath,
                  prompt: message.imageGenPrompt ?? message.revisedPrompt,
                  createdAt: message.createdAt,
                  conversationTitle,
                  provenance: { scope: 'cloud', ownerId: artifactOwner.ownerId },
                  accentColor: agiNativeColors.dark.terraCotta,
                }),
              ]
            : [];
        })
      : [];
    if (generatedImages.length > 0) {
      useArtifactStore.getState().addArtifacts(generatedImages);
    }
  },
};

export function applyConversationDeltas(
  deltas: ConversationWireDelta[],
  workspaceScope?: string,
): void {
  const dirtyIds = useCloudSyncStateStore.getState().dirtyConversationIds;
  applyConversationDeltasCore(conversationPort, deltas, dirtyIds);
  if (workspaceScope === undefined || deltas.length === 0) return;
  const organizationId = isPersonalWorkspace(workspaceScope) ? null : workspaceScope;
  const pulledIds = new Set(deltas.map((delta) => delta.id));
  useChatCloudMessageStore.setState((state) => ({
    conversations: state.conversations.map((conversation) =>
      pulledIds.has(conversation.id) ? { ...conversation, organizationId } : conversation,
    ),
  }));
}

function applyMessageDeltas(deltas: MessageWireDelta[]): void {
  applyMessageDeltasCore(messagePort, deltas, useCloudSyncStateStore.getState().dirtyMessages);
}

/** Returns the workspace the chats came from; null when the server did not name one. */
async function pull(account: CloudAccountEpoch): Promise<WorkspaceScope> {
  // The artifact copies on the phone can reach less far than its chats, because they carry their own
  // cursor. The pull starts at the earlier of the two and leaves alone the chats already here.
  let chatCursor = useCloudSyncStateStore.getState().cursor;
  const artifactCursor =
    useArtifactStore.getState().cloudArtifactSyncCursor(account.ownerId) ?? chatCursor;
  let cursor = bigintGreater(chatCursor, artifactCursor) ? artifactCursor : chatCursor;
  let workspaceScope: WorkspaceScope = null;
  for (let page = 0; page < PULL_PAGE_GUARD; page += 1) {
    const raw = await api.get<unknown>(`${SYNC_PATH}?since=${encodeURIComponent(cursor)}`);
    assertCloudAccountEpochCurrent(account);
    const res = ChatSyncPullResponseSchema.parse(raw);
    const reached = chatCursor;
    const isNew = (row: { server_version: string }) => bigintGreater(row.server_version, reached);
    applyConversationDeltas(res.conversations.filter(isNew), res.workspaceScope);
    applyMessageDeltas(res.messages.filter(isNew));
    cursor = selectNextCursor(cursor, res.cursor);
    useArtifactStore.getState().applyCloudArtifactDeltas(res.artifacts, account.ownerId, cursor);
    chatCursor = selectNextCursor(chatCursor, cursor);
    useCloudSyncStateStore.getState().setCursor(chatCursor);
    workspaceScope = res.workspaceScope ?? null;
    if (!res.hasMore) break;
  }
  return workspaceScope;
}

interface ChatPushBatch<
  C extends { id: string },
  M extends { id: string },
  A extends { id: string },
> {
  conversations: C[];
  messages: M[];
  artifacts: A[];
}

function chunkItems<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

/**
 * Splits the dirty set into requests inside the contract maxima. Every conversation goes out no
 * later than the messages that need it: a request applies conversations before messages, so the
 * common case stays one request and only an oversized set spills into earlier conversation-only
 * and later message-only requests.
 */
function planChatPushBatches<
  C extends { id: string },
  M extends { id: string },
  A extends { id: string },
>(conversations: C[], messages: M[], artifacts: A[]): Array<ChatPushBatch<C, M, A>> {
  const conversationChunks = chunkItems(conversations, CHAT_PUSH_CONVERSATIONS_MAX);
  const messageChunks = chunkItems(messages, CHAT_PUSH_MESSAGES_MAX);
  const batches: Array<ChatPushBatch<C, M, A>> = conversationChunks
    .slice(0, -1)
    .map((chunk) => ({ conversations: chunk, messages: [], artifacts: [] }));
  const lead = {
    conversations: conversationChunks.at(-1) ?? [],
    messages: messageChunks[0] ?? [],
    artifacts,
  };
  if (lead.conversations.length > 0 || lead.messages.length > 0 || lead.artifacts.length > 0) {
    batches.push(lead);
  }
  for (const chunk of messageChunks.slice(1)) {
    batches.push({ conversations: [], messages: chunk, artifacts: [] });
  }
  return batches;
}

/** Halves a batch in conversation, message, artifact order; null once it holds one item. */
function splitChatPushBatch<
  C extends { id: string },
  M extends { id: string },
  A extends { id: string },
>(batch: ChatPushBatch<C, M, A>): [ChatPushBatch<C, M, A>, ChatPushBatch<C, M, A>] | null {
  const total = batch.conversations.length + batch.messages.length + batch.artifacts.length;
  if (total <= 1) return null;
  const half = Math.ceil(total / 2);
  // `offset` is how many items precede this list, so the first half is the first `half` items overall.
  const cut = <T>(items: T[], offset: number): [T[], T[]] => {
    const at = Math.max(0, Math.min(items.length, half - offset));
    return [items.slice(0, at), items.slice(at)];
  };
  const [conversationsA, conversationsB] = cut(batch.conversations, 0);
  const [messagesA, messagesB] = cut(batch.messages, batch.conversations.length);
  const [artifactsA, artifactsB] = cut(
    batch.artifacts,
    batch.conversations.length + batch.messages.length,
  );
  return [
    { conversations: conversationsA, messages: messagesA, artifacts: artifactsA },
    { conversations: conversationsB, messages: messagesB, artifacts: artifactsB },
  ];
}

/** Statuses for a request the server refused because of what it carried, not who sent it. */
const PUSH_ITEM_REFUSAL_STATUSES = new Set([400, 413, 422]);

function isPushItemRefusal(error: unknown): error is ApiHttpError {
  return error instanceof ApiHttpError && PUSH_ITEM_REFUSAL_STATUSES.has(error.status);
}

/**
 * Items the server refused on their own. They stay dirty, so no edit is lost, but an unchanged
 * item is not sent again each cycle, which would cost a bisection every thirty seconds. A hold
 * lapses after PUSH_QUARANTINE_MS so a refusal that was about the server's state at that moment,
 * not the item, cannot park an item until the app restarts.
 */
const PUSH_QUARANTINE_MS = 10 * 60_000;
let quarantineAccountKey: string | null = null;
const quarantinedPushItems = new Map<
  string,
  { signature: string; error: ApiHttpError; expiresAt: number }
>();

export function __resetCloudSyncQuarantineForTests(): void {
  quarantineAccountKey = null;
  quarantinedPushItems.clear();
}

/**
 * Bisection requests one push cycle may spend. A refusal that is about the whole request rather
 * than one item, such as a protocol the server will not read, would otherwise bisect every item.
 */
const PUSH_ISOLATION_REQUEST_BUDGET = 24;

function withoutQuarantined<T extends { id: string }>(
  kind: 'conversation' | 'message' | 'artifact',
  items: T[],
  onSkipped: (error: ApiHttpError) => void,
): T[] {
  return items.filter((item) => {
    const key = `${kind}:${item.id}`;
    const held = quarantinedPushItems.get(key);
    if (!held) return true;
    if (held.expiresAt <= Date.now()) {
      quarantinedPushItems.delete(key);
      return true;
    }
    if (held.signature === JSON.stringify(item)) {
      onSkipped(held.error);
      return false;
    }
    quarantinedPushItems.delete(key);
    return true;
  });
}

/**
 * What a refused push says about its workspace, or null when the refusal is not about one. A
 * workspace that refuses must not hold back the changes made in the others, and one the person has
 * left will never take the changes still waiting for it.
 */
async function workspaceRefusal(
  account: CloudAccountEpoch,
  scope: WorkspaceScope,
  error: unknown,
): Promise<{ left: boolean } | null> {
  if (!(error instanceof ApiHttpError) || error.status !== 403) return null;
  if (scope === null || isPersonalWorkspace(scope)) return { left: false };
  try {
    const { workspaces } = await fetchWorkspaceOverview(undefined, account);
    assertCloudAccountEpochCurrent(account);
    return { left: !workspaces.some((workspace) => workspace.id === scope) };
  } catch (lookupError) {
    if (isStaleCloudAccountOperation(lookupError)) throw lookupError;
    assertCloudAccountEpochCurrent(account);
    return { left: false };
  }
}

/** Returns the reason of each workspace whose policy refused its chats; throws any other failure. */
async function push(account: CloudAccountEpoch): Promise<Map<WorkspaceScope, string>> {
  const syncOffReasons = new Map<WorkspaceScope, string>();
  const { dirtyConversationIds, dirtyMessages } = useCloudSyncStateStore.getState();
  const accountKey = `${account.ownerId}:${account.epoch}`;
  if (quarantineAccountKey !== accountKey) {
    quarantinedPushItems.clear();
    quarantineAccountKey = accountKey;
  }
  let quarantinedRefusal = null as ApiHttpError | null;
  const noteQuarantined = (error: ApiHttpError): void => {
    quarantinedRefusal ??= error;
  };
  const artifacts = withoutQuarantined(
    'artifact',
    useArtifactStore
      .getState()
      .pendingCloudArtifactPushes(account.ownerId)
      .filter((item) => !isTemporaryCloudConversation(item.conversationId)),
    noteQuarantined,
  ).slice(0, ARTIFACT_PUSH_BATCH_MAX);
  if (dirtyConversationIds.length === 0 && dirtyMessages.length === 0 && artifacts.length === 0) {
    // Only refused artifacts may remain; reporting idle would hide that they are still unsent.
    if (quarantinedRefusal) throw quarantinedRefusal;
    return syncOffReasons;
  }
  const sentArtifactContentById = new Map(artifacts.map((item) => [item.id, item.content]));

  const temporaryConversationIds = dirtyConversationIds.filter(isTemporaryCloudConversation);
  const conversationSnapshots = dirtyConversationIds
    .filter((id) => !isTemporaryCloudConversation(id))
    .map((id) => conversationPort.get(id))
    .filter((c): c is SyncConversationRecord => Boolean(c));
  const conversations = withoutQuarantined(
    'conversation',
    conversationSnapshots.map((c) => toConversationPushItem(c)),
    noteQuarantined,
  );
  const sentConversationById = new Map(conversationSnapshots.map((c) => [c.id, c]));

  const cloud = useChatCloudMessageStore.getState();
  const scopeByConversation = new Map(
    cloud.conversations.map((c) => [c.id, workspaceScopeOf(c.organizationId)]),
  );
  const scopeOf = (conversationId: string): WorkspaceScope =>
    scopeByConversation.get(conversationId) ?? null;

  const buildableRefs: DirtyMessageRef[] = [];
  const deadRefs: DirtyMessageRef[] = [];
  const messages: MessagePushItem[] = [];
  const sentMessageById = new Map<string, SyncMessageRecord>();
  for (const ref of dirtyMessages) {
    const msg = (cloud.messages[ref.conversationId] ?? []).find((m) => m.id === ref.messageId);
    const role = msg?.role;
    if (
      !msg ||
      !role ||
      !isSyncableMessageRole(role) ||
      isTemporaryCloudConversation(ref.conversationId)
    ) {
      deadRefs.push(ref);
      continue;
    }
    buildableRefs.push(ref);
    const snapshot: SyncMessageRecord & { role: typeof role } = {
      id: msg.id,
      role,
      content: messageContentToString(msg.content),
      model: (msg as { model?: string }).model,
      provider: (msg as { provider?: string }).provider,
      createdAt: (msg as { createdAt?: string }).createdAt,
      metadata: messageMetadataForSync(msg),
      serverVersion: msg.serverVersion,
    };
    sentMessageById.set(msg.id, snapshot);
    messages.push(toMessagePushItem(ref.conversationId, snapshot));
  }
  const pushableMessages = withoutQuarantined('message', messages, noteQuarantined);

  const resolvedConversationIds = new Set<string>(temporaryConversationIds);
  const resolvedMessageIds = new Set<string>();
  const applyPushResponse = (
    res: ReturnType<typeof ChatSyncPushResponseSchema.parse>,
    scope: WorkspaceScope,
  ): void => {
    // A missing row means gone only in the workspace it belongs to. Without one named, the server
    // looked in the selected workspace, where another workspace's row is missing too.
    const mayBeElsewhere = (current: unknown): boolean => !current && scope === null;
    const artifactStore = useArtifactStore.getState();
    for (const applied of res.applied.artifacts) {
      if (!sentArtifactContentById.has(applied.id)) continue;
      artifactStore.markArtifactPushed(
        applied.id,
        applied.server_version,
        sentArtifactContentById.get(applied.id),
      );
    }
    for (const conflict of res.conflicts.artifacts) {
      if (!sentArtifactContentById.has(conflict.id)) continue;
      if (mayBeElsewhere(conflict.current)) continue;
      artifactStore.settleArtifactPushConflict(conflict.id, conflict.current);
    }
    for (const applied of res.applied.conversations) {
      const sent = sentConversationById.get(applied.id);
      const latest = conversationPort.get(applied.id);
      const settled = !latest || (sent && conversationSyncContentMatches(sent, latest));
      if (latest) {
        conversationPort.patch(applied.id, {
          serverVersion: applied.server_version,
          ...(settled ? { userTitlePending: false } : {}),
        });
      }
      if (settled) resolvedConversationIds.add(applied.id);
    }
    for (const applied of res.applied.messages) {
      const ref = buildableRefs.find((candidate) => candidate.messageId === applied.id);
      const sent = sentMessageById.get(applied.id);
      if (!ref || !sent) continue;
      const latest = getMessageRecord(ref.conversationId, applied.id);
      if (latest) {
        patchMessageServerVersion(ref.conversationId, applied.id, applied.server_version);
      }
      if (!latest || messageSyncContentMatches(sent, latest)) {
        resolvedMessageIds.add(applied.id);
      }
    }
    for (const conflict of res.conflicts.conversations) {
      const sent = sentConversationById.get(conflict.id);
      const latest = conversationPort.get(conflict.id);
      if (mayBeElsewhere(conflict.current)) continue;
      if (!conflict.current || conflict.current.deleted_at) {
        conversationPort.remove(conflict.id);
        resolvedConversationIds.add(conflict.id);
        continue;
      }
      const needsRebase = sent?.serverVersion === undefined || sent.userTitlePending === true;
      if (sent && latest && (needsRebase || !conversationSyncContentMatches(sent, latest))) {
        conversationPort.patch(conflict.id, {
          ...latest,
          serverVersion: conflict.current.server_version,
        });
      } else {
        applyConversationDeltasCore(conversationPort, [conflict.current], []);
        resolvedConversationIds.add(conflict.id);
      }
    }
    for (const conflict of res.conflicts.messages) {
      const ref = buildableRefs.find((candidate) => candidate.messageId === conflict.id);
      const sent = sentMessageById.get(conflict.id);
      if (!conflict.current || !ref) continue;
      const latest = getMessageRecord(ref.conversationId, conflict.id);
      if (
        !conflict.current.deleted_at &&
        sent &&
        latest &&
        !messageSyncContentMatches(sent, latest)
      ) {
        applyMessageDeltasCore(messagePort, [conflict.current], [ref]);
        continue;
      }
      if (
        !conflict.current.deleted_at &&
        sent &&
        latest &&
        sent.serverVersion === undefined &&
        isSettledAssistantTurn(latest)
      ) {
        // The server wrote this finished answer itself while the phone's first push was on its
        // way, so the row exists without the metadata only the phone has (requested and resolved
        // model, thinking time, tool timeline). The server's text, version and own metadata keys
        // are taken, the phone's metadata is laid over them, and the message stays dirty so the
        // next push sends it.
        applyMessageDeltasCore(messagePort, [
          {
            ...conflict.current,
            metadata: { ...conflict.current.metadata, ...latest.metadata },
          },
        ]);
        continue;
      }
      applyMessageDeltasCore(messagePort, [conflict.current]);
      resolvedMessageIds.add(conflict.id);
    }
  };

  type PushBatch = ChatPushBatch<
    (typeof conversations)[number],
    (typeof messages)[number],
    (typeof artifacts)[number]
  >;
  let refusedItem = null as ApiHttpError | null;
  let isolationRequestsLeft = PUSH_ISOLATION_REQUEST_BUDGET;
  // A lone item is held back only once the same cycle shows the server accepting another request:
  // a request-level 400, 413 or 422 refuses every item alone too, and would otherwise park items
  // that are valid. The decision waits for the end of the cycle because the accepted request may
  // be sent after the refused one.
  let acceptedRequests = 0;
  const refusedAlone: Array<{ key: string; signature: string; error: ApiHttpError }> = [];
  const sendBatch = async (batch: PushBatch, scope: WorkspaceScope): Promise<void> => {
    useArtifactStore.getState().markArtifactPushesSent(batch.artifacts);
    let raw: unknown;
    try {
      raw = await api.post<unknown>(
        SYNC_PATH,
        {
          protocolVersion: SYNC_PROTOCOL_VERSION,
          conversations: batch.conversations,
          messages: batch.messages,
          ...(batch.artifacts.length > 0 ? { artifacts: batch.artifacts } : {}),
        },
        ...workspaceRequest(scope),
      );
    } catch (error) {
      if (!isPushItemRefusal(error)) throw error;
      // One bad item fails its whole request, so bisect until the refused item stands alone.
      const halves = splitChatPushBatch(batch);
      if (halves) {
        if (isolationRequestsLeft < 2) throw error;
        isolationRequestsLeft -= 2;
        await sendBatch(halves[0], scope);
        await sendBatch(halves[1], scope);
        return;
      }
      const [kind, item] = batch.conversations[0]
        ? (['conversation', batch.conversations[0]] as const)
        : batch.messages[0]
          ? (['message', batch.messages[0]] as const)
          : (['artifact', batch.artifacts[0]] as const);
      if (item) {
        refusedAlone.push({
          key: `${kind}:${item.id}`,
          signature: JSON.stringify(item),
          error,
        });
      }
      refusedItem ??= error;
      return;
    }
    assertCloudAccountEpochCurrent(account);
    applyPushResponse(ChatSyncPushResponseSchema.parse(raw), scope);
    acceptedRequests += 1;
  };

  let pushFailure: unknown = null;
  const dropWorkspace = (scope: WorkspaceScope): void => {
    for (const [id, conversationScope] of scopeByConversation) {
      if (conversationScope !== scope) continue;
      conversationPort.remove(id);
      resolvedConversationIds.add(id);
    }
    for (const ref of buildableRefs) {
      if (scopeOf(ref.conversationId) === scope) resolvedMessageIds.add(ref.messageId);
    }
    for (const artifact of artifacts) {
      if (scopeOf(artifact.conversationId) !== scope) continue;
      useArtifactStore.getState().settleArtifactPushConflict(artifact.id, null);
    }
  };
  /** False when nothing more can be sent in this cycle. */
  const sendWorkspace = async (scope: WorkspaceScope): Promise<boolean> => {
    try {
      for (const batch of planChatPushBatches(
        conversations.filter((item) => scopeOf(item.id) === scope),
        pushableMessages.filter((item) => scopeOf(item.conversationId) === scope),
        artifacts.filter((item) => scopeOf(item.conversationId) === scope),
      )) {
        await sendBatch(batch, scope);
      }
      return true;
    } catch (error) {
      if (isStaleCloudAccountOperation(error)) throw error;
      const refusal = await workspaceRefusal(account, scope, error);
      const syncOffReason = workspaceChatSyncRefusal(error);
      if (refusal?.left) dropWorkspace(scope);
      else if (syncOffReason !== null) syncOffReasons.set(scope, syncOffReason);
      else pushFailure ??= error;
      return refusal !== null;
    }
  };
  const scopes = new Set([
    ...conversations.map((item) => scopeOf(item.id)),
    ...pushableMessages.map((item) => scopeOf(item.conversationId)),
    ...artifacts.map((item) => scopeOf(item.conversationId)),
  ]);
  for (const scope of scopes) {
    if (!(await sendWorkspace(scope))) break;
  }
  // Whatever the server accepted is settled even when a later request failed.
  assertCloudAccountEpochCurrent(account);
  if (acceptedRequests > 0) {
    const expiresAt = Date.now() + PUSH_QUARANTINE_MS;
    for (const { key, signature, error } of refusedAlone) {
      quarantinedPushItems.set(key, { signature, error, expiresAt });
    }
  }

  const clearedMessageRefs = [
    ...deadRefs,
    ...buildableRefs.filter((ref) => resolvedMessageIds.has(ref.messageId)),
  ];
  useCloudSyncStateStore.getState().clearDirty([...resolvedConversationIds], clearedMessageRefs);
  const failure = pushFailure ?? refusedItem ?? quarantinedRefusal;
  if (failure !== null) throw failure;
  return syncOffReasons;
}

async function pullMemory(account: CloudAccountEpoch): Promise<void> {
  let cursor = useMemorySyncStateStore.getState().memoryCursor;
  for (let page = 0; page < PULL_PAGE_GUARD; page += 1) {
    const raw = await api.get<unknown>(`${MEMORY_SYNC_PATH}?since=${encodeURIComponent(cursor)}`);
    assertCloudAccountEpochCurrent(account);
    const res = MemorySyncPullResponseSchema.parse(raw);
    if (
      res.workspaceScope !== undefined &&
      res.workspaceScope !== useCloudMemoryStore.getState().workspaceScope
    ) {
      const askedFromStart = cursor === '0';
      const syncState = useMemorySyncStateStore.getState();
      cursor = '0';
      syncState.setMemoryCursor(cursor);
      useCloudMemoryStore
        .getState()
        .moveCloudMemoryToWorkspace(res.workspaceScope, syncState.dirtyMemoryIds);
      // The page starts at the other workspace's cursor, so it can miss older memories.
      if (!askedFromStart) continue;
    }
    if (res.memoryEnabled !== undefined) {
      useMemorySyncStateStore.getState().setAccountMemoryEnabled(res.memoryEnabled);
      if (!useCloudSettingsStore.getState().memoryPolicyInitialized) {
        useCloudSettingsStore.setState({ memoryEnabled: res.memoryEnabled });
      }
    }
    const memories = res.memories;
    if (memories.length > 0) {
      useCloudMemoryStore.setState((state) => {
        const { rows, held } = joinPulledRows(
          { rows: state.entries, held: state.heldEntries },
          memories.map((memory) => memory.id),
        );
        return { entries: rows, heldEntries: held };
      });
      const current: CloudMemoryEntry[] = useCloudMemoryStore.getState().entries;
      const dirtyIds = useMemorySyncStateStore.getState().dirtyMemoryIds;
      const merged = applyMemoryDeltas(current, memories.map(mapMemoryWireDelta), dirtyIds);
      useCloudMemoryStore.setState({ entries: merged });
    }
    cursor = selectNextCursor(cursor, res.cursor);
    useMemorySyncStateStore.getState().setMemoryCursor(cursor);
    if (!res.hasMore) break;
  }
}

const MEMORY_PUSH_BATCH_MAX = 1_000;

const MEMORY_REFUSED_MESSAGE =
  'Your account memory settings refused this memory, so it was not saved.';

function storedMemory(id: string): CloudMemoryEntry | undefined {
  const { entries, heldEntries } = useCloudMemoryStore.getState();
  return (
    entries.find((entry) => entry.id === id) ?? heldEntries.find(({ row }) => row.id === id)?.row
  );
}

/** Returns the refusal of a workspace whose changes stay pending; throws what stops every push. */
async function pushMemory(account: CloudAccountEpoch): Promise<unknown> {
  const { dirtyMemoryIds } = useMemorySyncStateStore.getState();
  if (dirtyMemoryIds.length === 0) return null;

  const { entries, heldEntries, workspaceScope } = useCloudMemoryStore.getState();
  const entryById = new Map(
    [...entries, ...heldEntries.map(({ row }) => row)].map((e) => [e.id, e]),
  );
  const heldScopeById = new Map(heldEntries.map((held) => [held.row.id, held.workspaceScope]));

  const liveIds: string[] = [];
  const deadIds: string[] = [];
  const payloadByScope = new Map<WorkspaceScope, ReturnType<typeof toMemoryPushItem>[]>();

  for (const id of dirtyMemoryIds.slice(0, MEMORY_PUSH_BATCH_MAX)) {
    const entry = entryById.get(id);
    if (!entry) {
      deadIds.push(id);
      continue;
    }
    liveIds.push(id);
    const scope = heldScopeById.has(id) ? (heldScopeById.get(id) ?? null) : workspaceScope;
    payloadByScope.set(scope, [...(payloadByScope.get(scope) ?? []), toMemoryPushItem(entry)]);
  }

  const ackedIds = new Set<string>();
  const resolvedIds = new Set<string>();
  let failure: unknown = null;
  let refused: unknown = null;
  for (const [scope, payload] of payloadByScope) {
    let raw: unknown;
    try {
      raw = await api.post<unknown>(
        MEMORY_SYNC_PATH,
        { protocolVersion: SYNC_PROTOCOL_VERSION, memories: payload },
        ...workspaceRequest(scope),
      );
    } catch (error) {
      if (isStaleCloudAccountOperation(error)) throw error;
      const refusal = await workspaceRefusal(account, scope, error);
      if (!refusal) {
        failure = error;
        break;
      }
      if (refusal.left) {
        for (const { id } of payload) {
          useCloudMemoryStore.getState().hardDeleteCloudMemory(id);
          resolvedIds.add(id);
        }
      } else {
        refused ??= error;
      }
      continue;
    }
    assertCloudAccountEpochCurrent(account);
    const res = MemorySyncPushResponseSchema.parse(raw);
    for (const applied of res.applied) {
      ackedIds.add(applied.id);
      const sent = entryById.get(applied.id);
      const latest = storedMemory(applied.id);
      if (latest) {
        useCloudMemoryStore
          .getState()
          .upsertCloudMemory({ ...latest, serverVersion: applied.server_version });
      }
      if (!latest || (sent && memorySyncContentMatches(sent, latest))) {
        resolvedIds.add(applied.id);
      }
    }
    for (const conflict of res.conflicts) {
      const sent = entryById.get(conflict.id);
      const latest = storedMemory(conflict.id);
      // Without a workspace named, a missing row can be another workspace's.
      if (!conflict.current && scope === null) continue;
      if (!conflict.current || conflict.current.is_deleted) {
        useCloudMemoryStore.getState().hardDeleteCloudMemory(conflict.id);
        resolvedIds.add(conflict.id);
        continue;
      }
      const serverWinner = mapMemoryWireDelta(conflict.current);
      const needsLegacyRebase = sent?.serverVersion === undefined;
      if (sent && latest && (needsLegacyRebase || !memorySyncContentMatches(sent, latest))) {
        useCloudMemoryStore
          .getState()
          .upsertCloudMemory({ ...latest, serverVersion: serverWinner.serverVersion });
      } else {
        useCloudMemoryStore.getState().upsertCloudMemory(serverWinner);
        resolvedIds.add(conflict.id);
      }
    }
    const refusals = new Set<string>();
    let droppedRefused = false;
    for (const rejected of res.rejected ?? []) {
      if (entryById.get(rejected.id)?.serverVersion === undefined) {
        useCloudMemoryStore.getState().hardDeleteCloudMemory(rejected.id);
        droppedRefused = true;
      } else {
        useMemorySyncStateStore.getState().setMemoryCursor('0');
      }
      resolvedIds.add(rejected.id);
      refusals.add(rejected.message ?? MEMORY_REFUSED_MESSAGE);
    }
    if (droppedRefused) {
      /* eslint-disable @typescript-eslint/no-require-imports */
      const { useMemoryStore } =
        require('@/src/features/memory/store') as typeof import('@/src/features/memory/store');
      /* eslint-enable @typescript-eslint/no-require-imports */
      void useMemoryStore.getState().fetchMemories();
    }
    if (refusals.size > 0) Alert.alert('Memory not saved', [...refusals].join('\n\n'));
  }

  for (const id of liveIds) {
    if (!resolvedIds.has(id)) continue;
    const deleted = entryById.get(id)?.isDeleted === true && ackedIds.has(id);
    if (deleted || heldScopeById.has(id)) {
      useCloudMemoryStore.getState().hardDeleteCloudMemory(id);
    }
  }

  const toClear = [...deadIds, ...resolvedIds];
  useMemorySyncStateStore.getState().clearMemoryDirty(toClear);
  if (failure !== null) throw failure;
  return refused;
}

async function pullProjects(account: CloudAccountEpoch): Promise<void> {
  let cursor = useProjectSyncStateStore.getState().projectCursor;
  for (let page = 0; page < PULL_PAGE_GUARD; page += 1) {
    const res = await managedCloudProjects.pullProjects(cursor);
    assertCloudAccountEpochCurrent(account);
    if (
      res.workspaceScope !== undefined &&
      res.workspaceScope !== useCloudProjectStore.getState().workspaceScope
    ) {
      const askedFromStart = cursor === '0';
      const syncState = useProjectSyncStateStore.getState();
      cursor = '0';
      syncState.setProjectCursor(cursor);
      useCloudProjectStore
        .getState()
        .moveCloudProjectsToWorkspace(res.workspaceScope, [
          ...syncState.dirtyProjectIds,
          ...syncState.projectOnlyMemoryPendingIds,
        ]);
      // The page starts at the other workspace's cursor, so it can miss older projects.
      if (!askedFromStart) continue;
    }
    const items = res.projects;
    if (items.length > 0) {
      useCloudProjectStore.setState((state) => {
        const { rows, held } = joinPulledRows(
          { rows: state.projects, held: state.heldProjects },
          items.map((project) => project.id),
        );
        return { projects: rows, heldProjects: held };
      });
      const deltas = items.map(mapProjectWireDelta);
      const dirtyIds = new Set(useProjectSyncStateStore.getState().dirtyProjectIds);
      const preserved: CloudProject[] = [];
      const authoritative: CloudProject[] = [];
      for (const delta of deltas) {
        const local = useCloudProjectStore.getState().projects.find((p) => p.id === delta.id);
        if (dirtyIds.has(delta.id) && local && delta.deletedAt === null) {
          preserved.push({
            ...local,
            serverVersion:
              local.serverVersion && bigintGreater(local.serverVersion, delta.serverVersion)
                ? local.serverVersion
                : delta.serverVersion,
          });
        } else {
          authoritative.push(delta);
        }
      }
      if (authoritative.length > 0) {
        useCloudProjectStore.getState().applyCloudProjectDeltas(authoritative);
      }
      for (const project of preserved) {
        useCloudProjectStore.getState().upsertCloudProject(project);
      }
    }
    cursor = selectNextCursor(cursor, res.cursor);
    useProjectSyncStateStore.getState().setProjectCursor(cursor);
    if (!res.hasMore) break;
  }
}

function storedProject(id: string): CloudProject | undefined {
  const { projects, heldProjects } = useCloudProjectStore.getState();
  return projects.find((p) => p.id === id) ?? heldProjects.find(({ row }) => row.id === id)?.row;
}

/** Returns the refusal of a workspace whose changes stay pending; throws what stops every push. */
async function pushProjects(account: CloudAccountEpoch): Promise<unknown> {
  const { dirtyProjectIds } = useProjectSyncStateStore.getState();
  if (dirtyProjectIds.length === 0) return null;

  const { projects, heldProjects, workspaceScope } = useCloudProjectStore.getState();
  const projectById = new Map(
    [...projects, ...heldProjects.map(({ row }) => row)].map((p) => [p.id, p]),
  );
  const heldScopeById = new Map(heldProjects.map((held) => [held.row.id, held.workspaceScope]));

  const liveIds: string[] = [];
  const deadIds: string[] = [];
  const payloadByScope = new Map<WorkspaceScope, ProjectSyncPushItem[]>();
  const projectOnlyMemoryIds = new Set(
    useProjectSyncStateStore.getState().projectOnlyMemoryPendingIds,
  );

  for (const id of dirtyProjectIds) {
    const project = projectById.get(id);
    if (!project) {
      deadIds.push(id);
      continue;
    }
    liveIds.push(id);
    const item: ProjectSyncPushItem = {
      id: project.id,
      name: project.name,
      description: project.description,
      instructions: project.instructions,
      color: project.color,
      isArchived: project.isArchived,
      metadata: project.metadata,
      ...(projectOnlyMemoryIds.has(id) ? { usesGlobalMemory: false } : {}),
      baseVersion: project.serverVersion ?? '0',
      deletedAt: project.deletedAt,
    };
    const scope = heldScopeById.has(id) ? (heldScopeById.get(id) ?? null) : workspaceScope;
    payloadByScope.set(scope, [...(payloadByScope.get(scope) ?? []), item]);
  }

  const ackedIds = new Set<string>();
  const resolvedConflictIds = new Set<string>();
  let failure: unknown = null;
  let refused: unknown = null;
  for (const [scope, payload] of payloadByScope) {
    let res: ProjectsSyncPushResponse;
    try {
      res = await managedCloudProjectsIn(scope).pushProjects({ projects: payload });
    } catch (error) {
      if (isStaleCloudAccountOperation(error)) throw error;
      const refusal = await workspaceRefusal(account, scope, error);
      if (!refusal) {
        failure = error;
        break;
      }
      if (refusal.left) {
        for (const { id } of payload) {
          useCloudProjectStore.getState().hardDeleteCloudProject(id);
          resolvedConflictIds.add(id);
        }
      } else {
        refused ??= error;
      }
      continue;
    }
    assertCloudAccountEpochCurrent(account);
    for (const applied of res.applied) {
      ackedIds.add(applied.id);
      const sent = projectById.get(applied.id);
      const latest = storedProject(applied.id);
      if (latest) {
        useCloudProjectStore
          .getState()
          .upsertCloudProject({ ...latest, serverVersion: applied.server_version });
      }
      if (sent && latest && projectSyncContentMatches(sent, latest)) {
        resolvedConflictIds.add(applied.id);
      }
    }
    for (const conflict of res.conflicts) {
      const sent = projectById.get(conflict.id);
      const latest = storedProject(conflict.id);
      if (!conflict.current) {
        // Without a workspace named, a missing row can be another workspace's.
        if (scope === null) continue;
        useCloudProjectStore.getState().hardDeleteCloudProject(conflict.id);
        resolvedConflictIds.add(conflict.id);
        continue;
      }
      const serverWinner = mapProjectWireDelta(conflict.current);
      if (serverWinner.deletedAt !== null) {
        useCloudProjectStore.getState().applyCloudProjectDeltas([serverWinner]);
        resolvedConflictIds.add(conflict.id);
        continue;
      }
      const needsLegacyRebase = sent?.serverVersion === undefined;
      if (sent && latest && (needsLegacyRebase || !projectSyncContentMatches(sent, latest))) {
        useCloudProjectStore
          .getState()
          .upsertCloudProject({ ...latest, serverVersion: serverWinner.serverVersion });
      } else {
        if (!heldScopeById.has(conflict.id)) {
          useCloudProjectStore.getState().applyCloudProjectDeltas([serverWinner]);
        }
        resolvedConflictIds.add(conflict.id);
      }
    }
  }

  for (const id of liveIds) {
    if (!resolvedConflictIds.has(id)) continue;
    const deleted = projectById.get(id)?.deletedAt !== null && ackedIds.has(id);
    if (deleted || (heldScopeById.has(id) && !projectOnlyMemoryIds.has(id))) {
      useCloudProjectStore.getState().hardDeleteCloudProject(id);
    }
  }

  const toClear = [...deadIds, ...resolvedConflictIds];
  useProjectSyncStateStore.getState().clearProjectDirty(toClear);
  if (failure !== null) throw failure;
  return refused;
}

const PROJECT_MEMORY_SCOPE_NOT_SAVED_MESSAGE =
  'Project created. Memory setting was not saved; change it in Project settings.';

function refuseProjectOnlyMemory(id: string): void {
  useProjectSyncStateStore.getState().clearProjectOnlyMemoryPending(id);
  useCloudProjectStore.getState().patchCloudProjectDetails(id, { usesGlobalMemory: true });
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { showToast } =
    require('@/src/shared/components/Toast') as typeof import('@/src/shared/components/Toast');
  /* eslint-enable @typescript-eslint/no-require-imports */
  showToast(PROJECT_MEMORY_SCOPE_NOT_SAVED_MESSAGE);
}

async function applyPendingProjectOnlyMemory(account: CloudAccountEpoch): Promise<void> {
  let retryLater: unknown = null;
  for (const id of useProjectSyncStateStore.getState().projectOnlyMemoryPendingIds) {
    if (!useProjectSyncStateStore.getState().projectOnlyMemoryPendingIds.includes(id)) continue;
    if (useCloudProjectStore.getState().heldProjects.some(({ row }) => row.id === id)) continue;
    const project = useCloudProjectStore.getState().projects.find((p) => p.id === id);
    if (!project || project.deletedAt !== null) {
      useProjectSyncStateStore.getState().clearProjectOnlyMemoryPending(id);
      continue;
    }
    if (!project.serverVersion || project.serverVersion === '0') continue;
    try {
      const outcome = await confirmPendingProjectOnlyMemory(id, account);
      assertCloudAccountEpochCurrent(account);
      if (outcome === 'refused') refuseProjectOnlyMemory(id);
    } catch (error) {
      if (isStaleCloudAccountOperation(error)) throw error;
      assertCloudAccountEpochCurrent(account);
      retryLater ??= error;
    }
  }
  if (retryLater !== null) throw retryLater;
}

function projectSyncContentMatches(left: CloudProject, right: CloudProject): boolean {
  return (
    left.id === right.id &&
    left.name === right.name &&
    left.description === right.description &&
    left.instructions === right.instructions &&
    left.color === right.color &&
    left.isArchived === right.isArchived &&
    JSON.stringify(left.metadata) === JSON.stringify(right.metadata) &&
    left.deletedAt === right.deletedAt
  );
}

function parseSettingsSnapshot(serialized: string): CloudSafeSettings {
  if (!serialized) return {};
  try {
    const parsed = CloudSafeSettingsSchema.safeParse(JSON.parse(serialized));
    return parsed.success ? parsed.data : {};
  } catch {
    return {};
  }
}

async function pushSettings(account: CloudAccountEpoch): Promise<CloudSettings> {
  const storeSnapshot = useCloudSettingsStore.getState();
  const { settingsUpdatedAt } = storeSnapshot;
  const current = toCloudSettings(storeSnapshot);
  const currentJson = JSON.stringify(current);
  const {
    lastPushedSnapshot,
    serverSnapshot,
    settingsCursor: baseVersion,
  } = useSettingsSyncStateStore.getState();

  if (!shouldPushSettings(settingsUpdatedAt, currentJson, lastPushedSnapshot)) return current;

  // The snapshot of what the server last held may carry memory switches from an earlier version
  // or another scope; they are never sent back.
  const outgoing = withoutMemorySwitches(
    mergeCloudSafeSettings(parseSettingsSnapshot(serverSnapshot), current as CloudSafeSettings),
  );

  const raw = await api.post<unknown>(
    MANAGED_CLOUD_SETTINGS_SYNC_PATH,
    SettingsSyncPushRequestSchema.parse({ settings: outgoing, baseVersion }),
  );
  assertCloudAccountEpochCurrent(account);
  const res = SettingsSyncPushResponseSchema.parse(raw);

  if (res.applied) {
    useSettingsSyncStateStore
      .getState()
      .setSettingsCursor(
        selectNextCursor(useSettingsSyncStateStore.getState().settingsCursor, res.cursor),
      );
    useSettingsSyncStateStore.getState().setServerSnapshot(JSON.stringify(outgoing));
  }
  useSettingsSyncStateStore.getState().setLastPushedSnapshot(currentJson);
  return current;
}

async function pullSettings(
  localRequestBase: CloudSettings,
  account: CloudAccountEpoch,
): Promise<void> {
  const cursor = useSettingsSyncStateStore.getState().settingsCursor;
  const raw = await api.get<unknown>(
    `${MANAGED_CLOUD_SETTINGS_SYNC_PATH}?since=${encodeURIComponent(cursor)}`,
  );
  assertCloudAccountEpochCurrent(account);
  const res = SettingsSyncPullResponseSchema.parse(raw);

  // What a pull says about the memory switches is the personal account's or a workspace's, which
  // this snapshot cannot tell apart, so it is never applied or kept.
  const pulledSettings = withoutMemorySwitches(res.settings);
  const advancedCursor = selectNextCursor(cursor, res.cursor);

  if (shouldApplyPulledSettings(advancedCursor, cursor, Object.keys(pulledSettings).length)) {
    const dirtyMarkerBeforeApply = useCloudSettingsStore.getState().settingsUpdatedAt;
    const localCurrent = toCloudSettings(useCloudSettingsStore.getState());
    const rebased = rebaseCloudSafeSettings(
      pulledSettings,
      localRequestBase as CloudSafeSettings,
      localCurrent as CloudSafeSettings,
    );

    applyCloudSettings(pulledSettings as CloudSettings);
    const serverLocalProjection = toCloudSettings(useCloudSettingsStore.getState());
    applyCloudSettings(rebased.localChanges as CloudSettings);

    const syncState = useSettingsSyncStateStore.getState();
    syncState.setLastPushedSnapshot(JSON.stringify(serverLocalProjection));
    syncState.setServerSnapshot(JSON.stringify(pulledSettings));
    useCloudSettingsStore
      .getState()
      ._setSettingsUpdatedAt(
        rebased.hasLocalChanges ? (dirtyMarkerBeforeApply ?? new Date().toISOString()) : null,
      );
  }

  useSettingsSyncStateStore.getState().setSettingsCursor(advancedCursor);
}

function workspaceChatSyncRefusal(error: unknown): string | null {
  if (!(error instanceof ApiHttpError) || error.status !== 403) return null;
  const refusal = error.body?.['error'] as { type?: unknown } | undefined;
  return refusal?.type === 'organization_policy' ? error.message : null;
}

async function syncChats(account: CloudAccountEpoch): Promise<string | null> {
  // A refused push must not hold back the pull: the phone would stop seeing every other device's
  // changes for as long as one local item stays unsendable.
  let pushFailure: unknown = null;
  let syncOffReasons = new Map<WorkspaceScope, string>();
  try {
    syncOffReasons = await push(account);
  } catch (error) {
    if (isStaleCloudAccountOperation(error)) throw error;
    pushFailure = error;
  }
  let workspaceInUse: WorkspaceScope;
  try {
    workspaceInUse = await pull(account);
  } catch (error) {
    if (isStaleCloudAccountOperation(error)) throw error;
    const refusal = workspaceChatSyncRefusal(error);
    if (refusal !== null) return refusal;
    throw pushFailure ?? error;
  }
  if (pushFailure !== null) throw pushFailure;
  // Changes sent with no workspace named went to the one in use.
  return syncOffReasons.get(workspaceInUse) ?? syncOffReasons.get(null) ?? null;
}

let syncingAccountKey: string | null = null;
let currentPass: Promise<void> = Promise.resolve();

/** A pass already running may have read the workspace just left, so this one starts after it. */
export async function syncAfterCurrentPass(): Promise<void> {
  await currentPass;
  await syncNow();
}

export async function syncNow(): Promise<void> {
  if (!isManagedSyncEnabled()) return;
  const account = captureCloudAccountEpoch();
  if (!account) return;
  const accountKey = `${account.ownerId}:${account.epoch}`;
  if (syncingAccountKey === accountKey) return;
  syncingAccountKey = accountKey;
  currentPass = runSyncPass(account, accountKey);
  await currentPass;
}

async function runSyncPass(account: CloudAccountEpoch, accountKey: string): Promise<void> {
  useCloudSyncStateStore.getState().setStatus('syncing');
  const failures: Array<{ step: CloudSyncStep; message: string }> = [];
  const runStep = async (step: CloudSyncStep, work: () => Promise<void>): Promise<void> => {
    try {
      await work();
    } catch (err) {
      if (isStaleCloudAccountOperation(err)) throw err;
      failures.push({ step, message: err instanceof Error ? err.message : String(err) });
    }
    assertCloudAccountEpochCurrent(account);
  };
  try {
    await runStep('chats', async () => {
      const chatSyncOffReason = await syncChats(account);
      assertCloudAccountEpochCurrent(account);
      useCloudSyncStateStore.getState().setChatSyncOffReason(chatSyncOffReason);
    });
    await runStep('memory', async () => {
      const refused = await pushMemory(account);
      await pullMemory(account);
      if (refused !== null) throw refused;
    });
    await runStep('projects', async () => {
      const refused = await pushProjects(account);
      await pullProjects(account);
      await applyPendingProjectOnlyMemory(account);
      if (refused !== null) throw refused;
    });
    await runStep('settings', async () => {
      const settingsRequestBase = await pushSettings(account);
      await pullSettings(settingsRequestBase, account);
    });
    const firstFailure = failures[0];
    if (firstFailure) {
      useCloudSyncStateStore.getState().setStatus(
        'error',
        firstFailure.message,
        failures.map((failure) => failure.step),
      );
      return;
    }
    useCloudSyncStateStore.getState().setStatus('idle');
    useCloudSyncStateStore.setState({ lastSyncAt: Date.now() });
  } catch (err) {
    if (isStaleCloudAccountOperation(err)) return;
    useCloudSyncStateStore
      .getState()
      .setStatus('error', err instanceof Error ? err.message : String(err));
  } finally {
    if (syncingAccountKey === accountKey) syncingAccountKey = null;
  }
}

let loopHandle: ReturnType<typeof setInterval> | null = null;
let resumeSync: NativeEventSubscription | null = null;

export function startCloudSyncLoop(intervalMs = 30_000): void {
  if (loopHandle) return;
  loopHandle = setInterval(() => {
    if (AppState.currentState === 'active') void syncNow();
  }, intervalMs);
  resumeSync = AppState.addEventListener('change', (state) => {
    if (state === 'active') void syncNow();
  });
  if (AppState.currentState === 'active') void syncNow();
}

export function stopCloudSyncLoop(): void {
  resumeSync?.remove();
  resumeSync = null;
  if (loopHandle) {
    clearInterval(loopHandle);
    loopHandle = null;
  }
}

function isTemporaryCloudConversation(id: string): boolean {
  return (
    useChatCloudMessageStore.getState().conversations.find((conversation) => conversation.id === id)
      ?.temporary === true
  );
}

export function markConversationForSync(id: string): void {
  if (isTemporaryCloudConversation(id)) return;
  useCloudSyncStateStore.getState().markConversationDirty(id);
}

export function markMessageForSync(conversationId: string, messageId: string): void {
  if (isTemporaryCloudConversation(conversationId)) return;
  useCloudSyncStateStore.getState().markMessageDirty(conversationId, messageId);
}

export function markMemoryForSync(id: string): void {
  useMemorySyncStateStore.getState().markMemoryDirty(id);
}

export function markProjectForSync(id: string): void {
  useProjectSyncStateStore.getState().markProjectDirty(id);
}
