import { Alert } from 'react-native';
import NetInfo from '@react-native-community/netinfo';
import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { agiNativeColors } from '@agiworkforce/design-tokens';
import { mmkvStorage, rehydrateWhenMmkvReady } from '@/lib/mmkv';
import { FEATURES } from '@/lib/v1FeatureFlags';
import { useAuthStore } from '@/src/features/auth/store';
import {
  captureCloudAccountEpoch,
  assertCloudAccountEpochCurrent,
  isCloudAccountEpochCurrent,
  subscribeCloudAccountEpochChange,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';
import { useProjectStore } from '@/src/features/projects/store';
import { useCloudProjectStore } from '@/stores/projects/cloudProjectStore';
import { useModelStore } from '@/src/features/model-picker/store';
import { isSelectableModelIdForAccess } from '@/src/features/model-picker/service';
import { useWaitlistStore } from '@/src/features/waitlist/store';
import { useTierStore } from '@/src/features/billing/store';
import { useChatAppModeStore } from '@/src/features/chat/store/appModeStore';
import { useSettingsStore } from '@/stores/settingsStore';
import {
  executionModeForConversation,
  executionModeForModel,
  executionModeForSelection,
  providerForExecutionMode,
  type ConversationExecutionMode,
} from '@/src/features/chat/utils/conversationMode';
import { visibleThreadFor } from '@/src/features/chat/utils/conversationThread';
import type { ChatMessage, ConversationSummary, MessageAttachment } from '@/types/chat';
import { reconcileLoadedCloudMessages } from './reconcileCloudMessages';
import { hydrateStoredCloudMessage } from './hydrateCloudMessage';
import { storableMessage, storableMessageMap } from './storableMessage';
import { settleRunningSteps } from './conversationTurnState';
import { normalizeManagedCloudConversationForMobile } from './managedCloudConversationSummary';
import { uuidv7 } from '@agiworkforce/utils/uuidv7';
import {
  appendToThread,
  CONVERSATION_TITLE_MAX_LENGTH,
  copyTitle,
  MANAGED_CLOUD_CHAT_MAX_PAGE_SIZE,
  ManagedCloudChatHttpError,
  ManagedCloudCreateConversationBranchResponseSchema,
  managedCloudConversationBranchesPath,
  normalizeManagedCloudConversation,
  RESPONSE_RATING_COMMENT_MAX_CHARS,
  RESPONSE_RATING_RATE_LIMITED,
  RESPONSE_RATING_REMOVE_FAILED,
  RESPONSE_RATING_SEND_FAILED,
  lineAfterRemoval,
  resolveSurvivingLeaf,
  type ConversationCopyKind,
  type ManagedCloudConversation,
  type ManagedCloudConversationHistoryStats,
  type ResponseRating,
} from '@agiworkforce/cloud-contracts';
import { api } from '@/services/api';
import { managedCloudChat } from '@/services/managedCloudChat';
import { releaseDeletedConversationAttachments } from '@/services/localChatAttachments';
import { markConversationForSync, markMessageForSync, syncNow } from '@/services/cloudSyncEngine';
import {
  recordResponseRatingRemote,
  setCloudMessageReactionRemote,
  type ResponseRatingDetailsInput,
} from '@/src/features/chat/services/cloudMessageMutations';
import {
  cancelImageGeneration,
  getDurableGeneratedImagePath,
} from '@/src/features/image/services/imagegen';
import {
  deriveAndMapToMobileArtifacts,
  generatedImageToMobileArtifact,
  provideChatLookup,
  useArtifactStore,
} from '@/src/features/artifacts/store';
import type { MobileArtifactProvenance } from '@/src/features/artifacts/types';
import { resolveInterruptedGeneration } from '@/stores/chat/chatCloudMessageStore';
import { getConversationMessageStore } from './conversationRepository';
import {
  cancelVideoGeneration,
  generatedVideoFromStatus,
  getVideoStatus,
} from '@/src/features/video/services/videogen';
import { useCloudSyncStateStore } from './cloudSyncStateStore';
import { ResponseRatingError } from './responseRatingError';
import { ApiHttpError } from '@/services/apiErrors';
import { NEW_CHAT_STYLE_KEY, useChatViewStore } from './chatViewStore';
import {
  beginCloudHistoryLoad,
  finishCloudHistoryLoad,
  invalidateAllCloudHistoryLoads,
  isCloudHistoryLoadCurrent,
  publishCloudHistoryLoading,
  recordCloudHistoryLeafWrite,
  subscribeCloudHistoryLoading,
} from './cloudHistoryLoad';

const NOT_FOUND_STATUS = 404;
const RATING_TARGET_MISSING_MESSAGE =
  'This response is no longer saved in AGI Cloud, so your rating was not kept.';
const TOO_MANY_REQUESTS_STATUS = 429;

const RATING_DETAILS_CLOUD_ONLY = 'A reason can be sent only for an answer in a Cloud chat.';
const RATING_DETAILS_EMPTY = 'Choose a reason or add details first.';

function responseRatingOf(reaction: MessageReaction): ResponseRating | null {
  return reaction === 'thumbsUp' ? 'up' : reaction === 'thumbsDown' ? 'down' : null;
}

function responseRatingFailureMessage(error: unknown, reaction: MessageReaction): string {
  if (error instanceof ApiHttpError && error.status === TOO_MANY_REQUESTS_STATUS) {
    return RESPONSE_RATING_RATE_LIMITED;
  }
  return reaction === null ? RESPONSE_RATING_REMOVE_FAILED : RESPONSE_RATING_SEND_FAILED;
}

const CLOUD_CONVERSATION_PAGE_SIZE = MANAGED_CLOUD_CHAT_MAX_PAGE_SIZE;
const CLOUD_MESSAGE_PAGE_SIZE = 500;
let conversationListRequestVersion = 0;
let cloudConversationPagination: {
  accountEpoch: CloudAccountEpoch;
  requestVersion: number;
  nextOffset: number;
  nextCursor: string | null;
  conversations: ManagedCloudConversation[];
  historyStats?: ManagedCloudConversationHistoryStats;
} | null = null;
type MessageReaction = 'thumbsUp' | 'thumbsDown' | null;
const cloudReactionWrites = new Map<
  string,
  { tail: Promise<void>; committedReaction: MessageReaction }
>();

async function rateMessage(
  conversationId: string,
  messageId: string,
  reaction: MessageReaction,
  details?: ResponseRatingDetailsInput,
): Promise<void> {
  const ownerStore = getConversationMessageStore(conversationId);
  const conversation = ownerStore
    .getState()
    .conversations.find((candidate) => candidate.id === conversationId);
  const isCloud =
    conversation !== undefined && executionModeForConversation(conversation) === 'cloud';
  const accountEpoch = isCloud ? captureCloudAccountEpoch() : null;
  if (isCloud && !isCloudAccountEpochCurrent(accountEpoch)) {
    throw new ResponseRatingError('Sign in to rate this Cloud message.');
  }
  let previousReaction: MessageReaction = null;
  const rated: { message: ChatMessage | null } = { message: null };
  ownerStore.setState((state) => {
    const msgs = state.messages[conversationId];
    if (!msgs) return state;
    return {
      messages: {
        ...state.messages,
        [conversationId]: msgs.map((message) => {
          if (message.id !== messageId) return message;
          const storedReaction = message.metadata?.reaction;
          previousReaction =
            storedReaction === 'thumbsUp' || storedReaction === 'thumbsDown'
              ? storedReaction
              : null;
          rated.message = {
            ...message,
            metadata: { ...message.metadata, reaction },
          };
          return rated.message;
        }),
      },
    };
  });
  const optimisticMessage = rated.message;
  if (isCloud && optimisticMessage) {
    if (accountEpoch === null) throw new ResponseRatingError('Sign in to rate this Cloud message.');
    const key = `${accountEpoch.ownerId}:${accountEpoch.epoch}:${conversationId}:${messageId}`;
    const pending = cloudReactionWrites.get(key) ?? {
      tail: Promise.resolve(),
      committedReaction: previousReaction,
    };
    const previousWrite = pending.tail;
    const write = (async () => {
      await previousWrite.catch(() => undefined);
      if (!isCloudAccountEpochCurrent(accountEpoch)) return;
      const currentMessage = ownerStore
        .getState()
        .messages[conversationId]?.find((message) => message.id === messageId);
      if (currentMessage !== optimisticMessage) return;
      const stillOptimistic = () =>
        isCloudAccountEpochCurrent(accountEpoch) &&
        ownerStore
          .getState()
          .messages[conversationId]?.find((message) => message.id === messageId) ===
          optimisticMessage;
      const restoreCommittedReaction = () =>
        ownerStore.setState((state) => ({
          messages: {
            ...state.messages,
            [conversationId]: (state.messages[conversationId] ?? []).map((message) =>
              message === optimisticMessage
                ? {
                    ...message,
                    metadata: { ...message.metadata, reaction: pending.committedReaction },
                  }
                : message,
            ),
          },
        }));
      try {
        const rating = responseRatingOf(reaction);
        await (details
          ? recordResponseRatingRemote(conversationId, messageId, rating, accountEpoch, details)
          : recordResponseRatingRemote(conversationId, messageId, rating, accountEpoch));
      } catch (error) {
        if (!stillOptimistic()) return;
        restoreCommittedReaction();
        throw new ResponseRatingError(responseRatingFailureMessage(error, reaction));
      }
      if (details && pending.committedReaction === reaction) return;
      try {
        await setCloudMessageReactionRemote(conversationId, messageId, reaction, accountEpoch);
      } catch (error) {
        if (!stillOptimistic()) return;
        const missingOnServer = error instanceof ApiHttpError && error.status === NOT_FOUND_STATUS;
        if (missingOnServer && optimisticMessage.serverVersion === undefined) {
          useCloudSyncStateStore.getState().markMessageDirty(conversationId, messageId);
          pending.committedReaction = reaction;
          return;
        }
        restoreCommittedReaction();
        throw new ResponseRatingError(
          missingOnServer
            ? RATING_TARGET_MISSING_MESSAGE
            : 'Could not save your rating. Check your connection and retry.',
        );
      }
      if (isCloudAccountEpochCurrent(accountEpoch)) pending.committedReaction = reaction;
    })();
    pending.tail = write;
    cloudReactionWrites.set(key, pending);
    void write.then(
      () => {
        if (cloudReactionWrites.get(key)?.tail === write) cloudReactionWrites.delete(key);
      },
      () => {
        if (cloudReactionWrites.get(key)?.tail === write) cloudReactionWrites.delete(key);
      },
    );
    await write;
  }
}

function appendNewConversations(
  into: ManagedCloudConversation[],
  page: readonly ManagedCloudConversation[],
): void {
  const seen = new Set(into.map((conversation) => conversation.id));
  for (const conversation of page) {
    if (seen.has(conversation.id)) continue;
    seen.add(conversation.id);
    into.push(conversation);
  }
}

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const KEPT_CHAT_TITLE_MAX_LENGTH = 200;

function getCloudStore() {
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { useChatCloudMessageStore } =
    require('@/stores/chat/chatCloudMessageStore') as typeof import('@/stores/chat/chatCloudMessageStore');
  /* eslint-enable @typescript-eslint/no-require-imports */
  return useChatCloudMessageStore;
}
export { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';

export interface ForkConversationOptions {
  title?: string;
  model?: string;
  forkPointMessageId?: string;
}

interface MessageState {
  conversations: ConversationSummary[];
  currentConversationId: string | null;
  messages: Record<string, ChatMessage[]>;
  isLoadingConversations: boolean;
  isLoadingMoreConversations: boolean;
  hasMoreCloudConversations: boolean;
  conversationLoadError: string | null;
  isLoadingMessages: boolean;
  messageLoadErrorConversationId: string | null;
  missingConversationId: string | null;
  clearMessageLoadError: () => void;

  setCurrentConversationId: (id: string | null) => void;
  clearCloudConversationSelection: (cloudConversationIds: string[]) => void;
  loadConversations: (options?: { firstPageOnly?: boolean }) => Promise<void>;
  loadMoreConversations: () => Promise<void>;
  createConversation: (title?: string, projectId?: string) => Promise<string>;
  forkConversation: (
    sourceConversationId: string,
    options?: ForkConversationOptions,
  ) => Promise<string>;
  deleteConversation: (
    id: string,
    cloudAccount?: CloudAccountEpoch,
    onCloudDeleteStarted?: () => void,
  ) => Promise<boolean>;
  /** Removes a chat created for a first message that was never sent. */
  discardUnsentConversation: (id: string) => Promise<void>;
  loadMessages: (conversationId: string) => Promise<void>;
  renameConversation: (id: string, title: string) => Promise<void>;
  setConversationModel: (id: string, model: string) => Promise<boolean>;
  pinConversation: (id: string) => Promise<void>;
  moveConversationToProject: (id: string, projectId: string | null) => Promise<boolean>;
  makeConversationPermanent: (id: string) => void;
  /** The server still has, or finished, the job of a picture or video shown as failed. */
  reopenMediaGeneration: (conversationId: string, messageId: string) => void;
  keepTemporaryConversation: (id: string) => Promise<void>;
  markConversationRead: (id: string) => void;
  markConversationUnread: (id: string) => void;
  deleteMessage: (conversationId: string, messageId: string) => void;
  rememberFollowUpSuggestions: (
    conversationId: string,
    messageId: string,
    suggestions: readonly string[],
  ) => void;
  setMessageReaction: (
    conversationId: string,
    messageId: string,
    reaction: 'thumbsUp' | 'thumbsDown' | null,
  ) => Promise<void>;
  submitResponseRatingDetails: (
    conversationId: string,
    messageId: string,
    details: ResponseRatingDetailsInput,
  ) => Promise<void>;
  enqueueOfflineMessage: (
    conversationId: string,
    content: string,
    model: string,
    queueId: string,
  ) => void;
  beginImageGeneration: (
    conversationId: string,
    commandContent: string,
    prompt: string,
    model: string,
    attachments?: MessageAttachment[],
  ) => string;
  completeImageGeneration: (
    conversationId: string,
    assistantMessageId: string,
    result: {
      imageUrl: string;
      persisted?: boolean;
      persistenceWarning?: string;
      revisedPrompt?: string;
      model?: string;
      aspectRatio?: string;
    },
  ) => void;
  failImageGeneration: (
    conversationId: string,
    assistantMessageId: string,
    errorMessage: string,
    retryAt?: number,
  ) => void;
  stopImageGeneration: (conversationId: string, assistantMessageId: string) => void;
  beginVideoGeneration: (
    conversationId: string,
    commandContent: string,
    prompt: string,
    model: string,
  ) => string;
  updateVideoGenerationProgress: (
    conversationId: string,
    assistantMessageId: string,
    progress: number | undefined,
    status: NonNullable<ChatMessage['videoGenStatus']>,
  ) => void;
  completeVideoGeneration: (
    conversationId: string,
    assistantMessageId: string,
    result: {
      videoUrl: string;
      thumbnailUrl?: string;
      model?: string;
    },
  ) => void;
  failVideoGeneration: (
    conversationId: string,
    assistantMessageId: string,
    errorMessage: string,
  ) => void;
  recordVideoGenerationTask: (
    conversationId: string,
    assistantMessageId: string,
    taskId: string,
  ) => void;
  isVideoGenerationCancelRequested: (conversationId: string, assistantMessageId: string) => boolean;
  stopVideoGeneration: (conversationId: string, assistantMessageId: string) => Promise<void>;
  resolveOfflineMessage: (conversationId: string, queueId: string) => void;
  failOfflineMessage: (conversationId: string, queueId: string) => void;
  appendVoiceTurn: (
    conversationId: string,
    turn: { id: string; role: 'user' | 'assistant'; content: string; model: string },
  ) => void;
}

/** Rows this phone adds to a chat, and the leaf to record when that chat has versions. */
function continuedThread(
  conversations: readonly ConversationSummary[],
  conversationId: string,
  rows: readonly ChatMessage[],
  added: readonly ChatMessage[],
): { rows: ChatMessage[]; leaf: Pick<ConversationSummary, 'activeLeafMessageId'> } {
  const leafId = conversations.find((c) => c.id === conversationId)?.activeLeafMessageId;
  const next = appendToThread(rows, leafId, added);
  if (next.activeLeafId === (leafId ?? null)) return { rows: next.rows, leaf: {} };
  recordCloudHistoryLeafWrite(conversationId);
  return { rows: next.rows, leaf: { activeLeafMessageId: next.activeLeafId } };
}

function setConversationUnread(id: string, unread: boolean): void {
  const store = useChatMessageStore;
  if (store.getState().conversations.some((c) => c.id === id)) {
    store.setState((state) => ({
      conversations: state.conversations.map((c) => (c.id === id ? { ...c, unread } : c)),
    }));
  } else {
    getCloudStore().getState().patchCloudConversation(id, { unread });
  }
}

function stoppedByAppExit(message: ChatMessage): ChatMessage {
  return settleRunningSteps({
    ...message,
    isStreaming: false,
    metadata: { ...message.metadata, finishReason: 'stopped' },
  });
}

export const useChatMessageStore = create<MessageState>()(
  persist(
    (set, get) => ({
      conversations: [],
      currentConversationId: null,
      messages: {},
      isLoadingConversations: false,
      isLoadingMoreConversations: false,
      hasMoreCloudConversations: false,
      conversationLoadError: null,
      isLoadingMessages: false,
      messageLoadErrorConversationId: null,
      missingConversationId: null,

      clearMessageLoadError: () => set({ messageLoadErrorConversationId: null }),

      setCurrentConversationId: (id) => {
        set({ currentConversationId: id });
      },

      clearCloudConversationSelection: (cloudConversationIds) => {
        const cloudIds = new Set(cloudConversationIds);
        set((state) =>
          state.currentConversationId && cloudIds.has(state.currentConversationId)
            ? { currentConversationId: null }
            : {},
        );
      },

      loadConversations: async (options) => {
        const requestVersion = ++conversationListRequestVersion;
        const cloudListRequested = shouldLoadCloudConversationList();
        const accountEpoch = cloudListRequested ? captureCloudAccountEpoch() : null;
        cloudConversationPagination = null;
        set({
          isLoadingConversations: true,
          isLoadingMoreConversations: false,
          hasMoreCloudConversations: false,
          conversationLoadError: null,
        });
        try {
          if (cloudListRequested) {
            if (!accountEpoch) throw new Error('Cloud account is not active');
            const conversations: ManagedCloudConversation[] = [];
            let offset = 0;
            let cursor: string | null = null;
            let hasMore = true;
            let historyStats: ManagedCloudConversationHistoryStats | undefined;
            while (hasMore) {
              const page = await managedCloudChat.listConversations({
                limit: CLOUD_CONVERSATION_PAGE_SIZE,
                ...(cursor ? { cursor } : { offset }),
                includeHistoryStats: offset === 0,
                archived: 'exclude',
              });
              if (
                requestVersion !== conversationListRequestVersion ||
                !isCloudAccountEpochCurrent(accountEpoch)
              ) {
                return;
              }
              if (page.hasMore && page.nextOffset <= offset && !page.nextCursor) {
                throw new Error('Cloud conversation pagination did not advance.');
              }
              appendNewConversations(conversations, page.conversations);
              if (offset === 0) historyStats = page.historyStats;
              hasMore = page.hasMore;
              offset = page.nextOffset;
              cursor = page.nextCursor;
              getCloudStore()
                .getState()
                .setCloudConversations(
                  conversations.map(normalizeManagedCloudConversationForMobile),
                  historyStats,
                );
              if (options?.firstPageOnly && hasMore) {
                cloudConversationPagination = {
                  accountEpoch,
                  requestVersion,
                  nextOffset: offset,
                  nextCursor: cursor,
                  conversations,
                  historyStats,
                };
                set({ hasMoreCloudConversations: true });
                break;
              }
            }
          }
        } catch {
          if (
            requestVersion === conversationListRequestVersion &&
            (!cloudListRequested || !accountEpoch || isCloudAccountEpochCurrent(accountEpoch))
          ) {
            set({
              conversationLoadError:
                'Chats could not be refreshed. Check your connection and try again.',
            });
          }
        } finally {
          if (requestVersion === conversationListRequestVersion) {
            set({ isLoadingConversations: false });
          }
        }
      },

      loadMoreConversations: async () => {
        const pagination = cloudConversationPagination;
        if (
          !pagination ||
          get().isLoadingMoreConversations ||
          !shouldLoadCloudConversationList() ||
          !isCloudAccountEpochCurrent(pagination.accountEpoch) ||
          pagination.requestVersion !== conversationListRequestVersion
        ) {
          return;
        }
        set({ isLoadingMoreConversations: true, conversationLoadError: null });
        try {
          const page = await managedCloudChat.listConversations({
            limit: CLOUD_CONVERSATION_PAGE_SIZE,
            ...(pagination.nextCursor
              ? { cursor: pagination.nextCursor }
              : { offset: pagination.nextOffset }),
            archived: 'exclude',
          });
          if (
            pagination.requestVersion !== conversationListRequestVersion ||
            !isCloudAccountEpochCurrent(pagination.accountEpoch)
          ) {
            if (pagination.requestVersion === conversationListRequestVersion) {
              cloudConversationPagination = null;
              set({ hasMoreCloudConversations: false });
            }
            return;
          }
          if (page.hasMore && page.nextOffset <= pagination.nextOffset && !page.nextCursor) {
            throw new Error('Cloud conversation pagination did not advance.');
          }
          appendNewConversations(pagination.conversations, page.conversations);
          pagination.nextOffset = page.nextOffset;
          pagination.nextCursor = page.nextCursor;
          getCloudStore()
            .getState()
            .setCloudConversations(
              pagination.conversations.map(normalizeManagedCloudConversationForMobile),
              pagination.historyStats,
            );
          if (!page.hasMore) cloudConversationPagination = null;
          set({ hasMoreCloudConversations: page.hasMore });
        } catch {
          if (
            pagination.requestVersion === conversationListRequestVersion &&
            isCloudAccountEpochCurrent(pagination.accountEpoch)
          ) {
            set({
              conversationLoadError:
                'Older chats could not be loaded. Check your connection and retry.',
            });
          }
        } finally {
          if (pagination.requestVersion === conversationListRequestVersion) {
            set({ isLoadingMoreConversations: false });
          }
        }
      },

      createConversation: async (title?: string, projectId?: string) => {
        const selectedModel = useModelStore.getState().selectedModel;
        const requestedMode = useChatAppModeStore.getState().appMode;
        const effectiveProjectId =
          requestedMode === 'local'
            ? (projectId ?? useProjectStore.getState().activeProjectId ?? undefined)
            : resolveCloudProjectId(projectId);
        const selectedModelMode = executionModeForSelection(selectedModel, requestedMode);
        const conversationModel = selectedModelMode === requestedMode ? selectedModel : undefined;

        const conversationId = await createConversationForMode(
          set,
          title,
          effectiveProjectId,
          conversationModel,
          requestedMode,
        );
        useChatViewStore.getState().adoptStyleSelection(NEW_CHAT_STYLE_KEY, conversationId);
        return conversationId;
      },

      forkConversation: async (sourceConversationId, options) => {
        const sourceStore = getConversationMessageStore(sourceConversationId);
        const sourceState = sourceStore.getState();
        const sourceConversation = sourceState.conversations.find(
          (conversation) => conversation.id === sourceConversationId,
        );
        const sourceMessages = visibleThreadFor(
          sourceState.messages[sourceConversationId] ?? [],
          sourceConversation,
        );
        const sourceMode = sourceConversation
          ? executionModeForConversation(sourceConversation)
          : executionModeForModel(options?.model);
        const requestedModelMode = options?.model
          ? executionModeForSelection(options.model, sourceMode)
          : sourceMode;
        const forkModel =
          options?.model && requestedModelMode === sourceMode
            ? options.model
            : sourceConversation?.model;
        const kind = options?.forkPointMessageId ? 'branch' : 'copy';
        if (sourceMode === 'cloud') {
          const branchPointId =
            options?.forkPointMessageId ?? sourceMessages[sourceMessages.length - 1]?.id;
          if (!branchPointId) throw new Error('There is no message to branch from yet.');
          const branchId = await createCloudBranch(sourceConversationId, branchPointId, kind);
          const branchPatch = {
            ...(forkModel && forkModel !== sourceConversation?.model ? { model: forkModel } : {}),
            ...(options?.title?.trim() ? { title: options.title.trim() } : {}),
          };
          if (Object.keys(branchPatch).length > 0) {
            await managedCloudChat.updateConversation(branchId, branchPatch);
            getCloudStore().getState().patchCloudConversation(branchId, branchPatch);
          }
          set({ currentConversationId: branchId });
          return branchId;
        }

        const forkTitle =
          options?.title ??
          copyTitle(
            sourceConversation?.title,
            kind,
            sourceState.conversations.map((conversation) => conversation.title),
          );
        const forkId = createStoredConversation(
          set,
          forkTitle,
          sourceConversation?.projectId,
          forkModel,
          sourceMode,
        );
        const forkIndex = options?.forkPointMessageId
          ? sourceMessages.findIndex((message) => message.id === options.forkPointMessageId)
          : -1;
        const branchedMessages =
          forkIndex >= 0 ? sourceMessages.slice(0, forkIndex + 1) : sourceMessages;
        const forkPointMessageId =
          options?.forkPointMessageId ?? sourceMessages[sourceMessages.length - 1]?.id;
        const now = Date.now();
        const forkedMessages = branchedMessages.map((message, index) => {
          const {
            isStreaming: _isStreaming,
            isQueued: _isQueued,
            offlineQueueId: _offlineQueueId,
            queueFailed: _queueFailed,
            parentId: _parentId,
            ...safeMessage
          } = message;

          return {
            ...safeMessage,
            id: `${message.id}_fork_${now}_${index}`,
            conversationId: forkId,
            model: forkModel ?? message.model,
          };
        });

        const forkStore = getConversationMessageStore(forkId);
        forkStore.setState((state) => ({
          conversations: state.conversations.map((conversation) =>
            conversation.id === forkId
              ? {
                  ...conversation,
                  messageCount: forkedMessages.length,
                  model: forkModel ?? conversation.model,
                  provider: providerForExecutionMode(sourceMode),
                  executionMode: sourceMode,
                  updatedAt: new Date(now).toISOString(),
                  parentConversationId: sourceConversationId,
                  forkPointMessageId,
                }
              : conversation,
          ),
          messages: { ...state.messages, [forkId]: forkedMessages },
          currentConversationId: forkId,
        }));

        return forkId;
      },

      deleteConversation: async (id, cloudAccount, onCloudDeleteStarted) => {
        if (cloudAccount && !isCloudAccountEpochCurrent(cloudAccount)) return false;
        const localConversation = cloudAccount
          ? undefined
          : get().conversations.find((c) => c.id === id);
        if (!localConversation) {
          const cloudStore = getCloudStore();
          const cloudConversation = cloudStore.getState().conversations.find((c) => c.id === id);
          if (!cloudConversation && !cloudAccount) return false;
          if (!cloudConversation || shouldSyncConversationRemote(cloudConversation)) {
            const account = cloudAccount ?? captureCloudAccountEpoch();
            if (!account) return false;
            if (await knownOffline()) {
              Alert.alert('Could not delete chat', OFFLINE_DELETE_MESSAGE);
              return false;
            }
            holdUnsentOfflinePrompts(id);
            onCloudDeleteStarted?.();
            let deleted = false;
            try {
              deleted = await deleteCloudConversationWithRetry(
                id,
                account,
                cloudConversation?.organizationId,
              );
            } finally {
              if (!deleted) releaseUnsentOfflinePrompts(id);
            }
            if (!isCloudAccountEpochCurrent(account)) return false;
            if (!deleted) {
              Alert.alert(
                'Could not delete chat',
                'Cloud did not confirm the deletion. Check your connection and try again.',
              );
              return false;
            }
          }
          cloudStore.getState().removeCloudConversation(id);
          useArtifactStore.getState().removeConversationArtifacts(id);
          discardUnsentOfflinePrompts(id);
          releaseUnsentOfflinePrompts(id);
          set((state) => ({
            currentConversationId:
              state.currentConversationId === id &&
              !state.conversations.some((conversation) => conversation.id === id)
                ? null
                : state.currentConversationId,
          }));
          return true;
        }
        const deletedMessages = get().messages[id] ?? [];
        discardUnsentOfflinePrompts(id);
        set((state) => {
          const { [id]: _, ...remainingMessages } = state.messages;
          return {
            conversations: state.conversations.filter((c) => c.id !== id),
            messages: remainingMessages,
            currentConversationId:
              state.currentConversationId === id ? null : state.currentConversationId,
          };
        });
        useArtifactStore.getState().removeConversationArtifacts(
          id,
          deletedMessages.map((message) => message.id),
        );
        await releaseDeletedConversationAttachments(deletedMessages, {
          ...getCloudStore().getState().messages,
          ...get().messages,
        }).catch((error: unknown) => {
          console.warn('[chatMessageStore] Could not remove the files of a deleted chat:', error);
        });
        return true;
      },

      discardUnsentConversation: async (id) => {
        if (get().conversations.some((c) => c.id === id)) {
          if ((get().messages[id] ?? []).length === 0) await get().deleteConversation(id);
          return;
        }
        const cloudStore = getCloudStore();
        const cloudConversation = cloudStore.getState().conversations.find((c) => c.id === id);
        if (!cloudConversation || (cloudStore.getState().messages[id] ?? []).length > 0) return;
        const account = captureCloudAccountEpoch();
        cloudStore.getState().removeCloudConversation(id);
        set((state) =>
          state.currentConversationId === id ? { currentConversationId: null } : state,
        );
        if (account && shouldSyncConversationRemote(cloudConversation)) {
          await deleteCloudConversationWithRetry(id, account, cloudConversation.organizationId);
        }
      },

      loadMessages: async (conversationId) => {
        const localConversation = get().conversations.find((c) => c.id === conversationId);
        if (localConversation) {
          const messages = get().messages[conversationId] ?? [];
          if (!messages.some((message) => message.isStreaming)) {
            captureArtifactsForLoadedMessages(
              messages,
              conversationId,
              localConversation.title,
              'local',
            );
          }
          return;
        }
        const hasLocalOwner = () =>
          get().conversations.some((candidate) => candidate.id === conversationId) ||
          Object.prototype.hasOwnProperty.call(get().messages, conversationId);
        if (hasLocalOwner()) return;
        const cloudStore = getCloudStore();
        const cloudConversation = cloudStore
          .getState()
          .conversations.find((c) => c.id === conversationId);
        if (!shouldLoadRemoteMessages(cloudConversation)) return;
        const accountEpoch = captureCloudAccountEpoch();
        if (!isCloudAccountEpochCurrent(accountEpoch)) return;
        const requestStartMessages = cloudStore.getState().messages[conversationId] ?? [];
        const requestStartById = new Map(
          requestStartMessages.map((message) => [message.id, message]),
        );
        const load = beginCloudHistoryLoad(conversationId);
        const isCurrent = () =>
          isCloudHistoryLoadCurrent(load) &&
          isCloudAccountEpochCurrent(accountEpoch) &&
          shouldLoadRemoteMessages(cloudConversation) &&
          !hasLocalOwner();
        try {
          if (!isCurrent()) return;
          const normalizedMessages: ChatMessage[] = [];
          let loadedConversation: ManagedCloudConversation | undefined;
          let messageOffset = 0;
          let firstTotal: number | undefined;
          let readAgain = true;
          let missesMessages = false;
          let hasMoreMessages = true;
          while (hasMoreMessages) {
            if (!isCurrent()) return;
            const page = await managedCloudChat.getConversation(conversationId, {
              limit: CLOUD_MESSAGE_PAGE_SIZE,
              offset: messageOffset,
            });
            if (!isCurrent()) return;
            if (page.conversation.id !== conversationId) {
              throw new Error('Cloud message history returned a different conversation.');
            }
            normalizedMessages.push(
              ...(page.messages as ChatMessage[]).map((message) =>
                hydrateStoredCloudMessage(message, requestStartById.get(message.id)),
              ),
            );
            loadedConversation = page.conversation;
            hasMoreMessages = page.hasMore;
            const nextOffset = messageOffset + page.messages.length;
            if (hasMoreMessages && nextOffset <= messageOffset) {
              throw new Error('Cloud message pagination did not advance.');
            }
            firstTotal ??= page.total;
            // Pages are counted from the start, so a message deleted elsewhere between
            // two of them moves a live one into neither.
            missesMessages =
              !hasMoreMessages &&
              messageOffset > 0 &&
              (page.total !== firstTotal || nextOffset !== page.total);
            messageOffset = nextOffset;
            if (missesMessages && readAgain) {
              readAgain = false;
              normalizedMessages.length = 0;
              firstTotal = undefined;
              messageOffset = 0;
              hasMoreMessages = true;
            }
          }
          if (!isCurrent() || !loadedConversation) return;
          // A second read that also moved cannot say which messages are gone, so the
          // copy here stays until the next one.
          if (missesMessages && cloudStore.getState().messages[conversationId]?.length) return;
          if (!cloudConversation) {
            if (
              cloudStore
                .getState()
                .conversations.some((candidate) => candidate.id === conversationId)
            ) {
              return;
            }
            cloudStore
              .getState()
              .admitCloudHistoryConversation(
                normalizeManagedCloudConversationForMobile(loadedConversation),
                load,
              );
          } else {
            if (!load.leafChanged && loadedConversation.activeLeafMessageId !== undefined) {
              cloudStore
                .getState()
                .patchCloudConversation(
                  conversationId,
                  { activeLeafMessageId: loadedConversation.activeLeafMessageId },
                  { reported: true },
                );
            }
            const continuation = continuationPatch(loadedConversation);
            if (continuation) {
              cloudStore.getState().patchCloudConversation(conversationId, continuation);
            }
          }
          if (!isCurrent()) return;
          const currentState = cloudStore.getState();
          if (!currentState.conversations.some((candidate) => candidate.id === conversationId))
            return;
          const dirtyMessageIds = new Set(
            useCloudSyncStateStore
              .getState()
              .dirtyMessages.filter((dirty) => dirty.conversationId === conversationId)
              .map((dirty) => dirty.messageId),
          );
          currentState.setCloudMessages(
            conversationId,
            reconcileLoadedCloudMessages({
              serverMessages: normalizedMessages,
              requestStartMessages,
              currentMessages: currentState.messages[conversationId] ?? [],
              dirtyMessageIds,
            }),
          );
          if (!isCurrent()) return;
          const committedState = cloudStore.getState();
          const committedConversation = committedState.conversations.find(
            (candidate) => candidate.id === conversationId,
          );
          if (!committedConversation) return;
          captureArtifactsForLoadedMessages(
            committedState.messages[conversationId] ?? [],
            conversationId,
            committedConversation.title,
            'cloud',
          );
          if (!isCurrent()) return;
          set((state) =>
            state.messageLoadErrorConversationId === conversationId
              ? { messageLoadErrorConversationId: null }
              : state,
          );
        } catch (error) {
          if (!isCurrent()) return;
          if (error instanceof ManagedCloudChatHttpError && error.status === NOT_FOUND_STATUS) {
            set({ missingConversationId: conversationId });
            return;
          }
          console.warn('[chatMessageStore] Messages could not be loaded:', error);
          set({ messageLoadErrorConversationId: conversationId });
        } finally {
          finishCloudHistoryLoad(load);
        }
      },

      renameConversation: async (id, requestedTitle) => {
        const title = requestedTitle.slice(0, CONVERSATION_TITLE_MAX_LENGTH);
        const localConversation = get().conversations.find((c) => c.id === id);
        if (!localConversation) {
          const cloudStore = getCloudStore();
          cloudStore.getState().patchCloudConversation(id, { title, userTitlePending: true });
          if (
            shouldSyncConversationRemote(
              cloudStore.getState().conversations.find((c) => c.id === id),
            )
          ) {
            markConversationForSync(id);
            try {
              await managedCloudChat.updateConversation(id, { title });
            } catch {
              // Optimistic rename stands; the dirty-queue retry (push) persists it.
            }
          }
          return;
        }
        set((state) => ({
          conversations: state.conversations.map((c) => (c.id === id ? { ...c, title } : c)),
        }));
      },

      setConversationModel: async (id, model) => {
        const localConversation = get().conversations.find(
          (conversation) => conversation.id === id,
        );
        if (localConversation) {
          if (!isConversationModelSelectionAllowed(localConversation, model)) return false;
          set((state) => ({
            conversations: state.conversations.map((conversation) =>
              conversation.id === id ? { ...conversation, model } : conversation,
            ),
          }));
          return true;
        }

        const cloudStore = getCloudStore();
        const cloudConversation = cloudStore
          .getState()
          .conversations.find((conversation) => conversation.id === id);
        if (!cloudConversation) return false;
        if (!isConversationModelSelectionAllowed(cloudConversation, model)) return false;

        cloudStore.getState().patchCloudConversation(id, { model });
        if (shouldSyncConversationRemote(cloudConversation)) {
          markConversationForSync(id);
          try {
            await managedCloudChat.updateConversation(id, { model });
          } catch {
            // The optimistic row is durable in the Cloud cache and remains in
            // the sync sidecar until a later push confirms it server-side.
          }
        }
        return true;
      },

      pinConversation: async (id) => {
        const localConv = get().conversations.find((c) => c.id === id);
        if (!localConv) {
          const cloudStore = getCloudStore();
          const cloudConv = cloudStore.getState().conversations.find((c) => c.id === id);
          if (!cloudConv) return;
          const pinned = !cloudConv.pinned;
          cloudStore.getState().patchCloudConversation(id, { pinned });
          if (shouldSyncConversationRemote(cloudConv)) {
            try {
              await managedCloudChat.updateConversation(id, { pinned });
            } catch {
              // The row visibly flips back; without a word for it the user is
              // left thinking they mis-tapped.
              cloudStore.getState().patchCloudConversation(id, { pinned: !pinned });
              Alert.alert(
                pinned ? 'Could not pin conversation' : 'Could not unpin conversation',
                'The change has been undone. Check your connection and try again.',
              );
            }
          }
          return;
        }
        const pinned = !localConv.pinned;
        set((state) => ({
          conversations: state.conversations.map((c) => (c.id === id ? { ...c, pinned } : c)),
        }));
      },

      moveConversationToProject: async (id, projectId) => {
        const localConv = get().conversations.find((c) => c.id === id);
        if (localConv) {
          set((state) => ({
            conversations: state.conversations.map((c) =>
              c.id === id ? { ...c, projectId: projectId ?? undefined } : c,
            ),
          }));
          return true;
        }
        const cloudStore = getCloudStore();
        const cloudConv = cloudStore.getState().conversations.find((c) => c.id === id);
        if (!cloudConv) return false;
        const previous = cloudConv.projectId;
        cloudStore.getState().patchCloudConversation(id, { projectId: projectId ?? undefined });
        if (!shouldSyncConversationRemote(cloudConv)) return true;
        try {
          await managedCloudChat.updateConversation(id, { projectId });
          return true;
        } catch {
          cloudStore.getState().patchCloudConversation(id, { projectId: previous });
          return false;
        }
      },

      makeConversationPermanent: (id) => {
        if (get().conversations.find((c) => c.id === id)) {
          set((state) => ({
            conversations: state.conversations.map((c) =>
              c.id === id ? { ...c, temporary: false } : c,
            ),
          }));
        } else {
          getCloudStore().getState().patchCloudConversation(id, { temporary: false });
        }
        useArtifactStore.getState().keepConversationArtifacts(id);
      },

      keepTemporaryConversation: async (id) => {
        const cloudState = getCloudStore().getState();
        const conversation = cloudState.conversations.find((c) => c.id === id);
        const kept = (cloudState.messages[id] ?? []).filter(
          (message) =>
            (message.role === 'user' || message.role === 'assistant') &&
            !message.isStreaming &&
            message.content.trim().length > 0,
        );
        const title = conversation?.title?.trim().slice(0, KEPT_CHAT_TITLE_MAX_LENGTH);
        await api.post(`/api/chat/conversations/${encodeURIComponent(id)}/keep`, {
          ...(title ? { title } : {}),
          messages: kept.map((message) => ({
            ...(UUID_PATTERN.test(message.id) ? { id: message.id } : {}),
            role: message.role,
            content: message.content,
            ...(message.model ? { model: message.model } : {}),
          })),
        });
        get().makeConversationPermanent(id);
      },

      markConversationRead: (id) => setConversationUnread(id, false),

      markConversationUnread: (id) => setConversationUnread(id, true),

      deleteMessage: (conversationId, messageId) => {
        const ownerStore = getConversationMessageStore(conversationId);
        const { messages, conversations } = ownerStore.getState();
        const rows = messages[conversationId];
        const removed = rows?.find((m) => m.id === messageId);
        if (!rows || !removed) return;
        const heir = removed.parentId ?? null;
        const handedDown = rows.map((m) =>
          m.parentId === messageId ? { ...m, parentId: heir } : m,
        );
        const leaf =
          conversations.find((c) => c.id === conversationId)?.activeLeafMessageId ?? null;
        const kept = handedDown.filter((m) => m.id !== messageId);
        const left = lineAfterRemoval(rows, leaf, kept) ?? {
          rows: kept,
          activeLeafId: leaf === messageId ? resolveSurvivingLeaf(handedDown, messageId) : leaf,
        };
        const leafMoved = left.activeLeafId !== leaf;
        const cloudStore = getCloudStore();
        if (ownerStore === cloudStore) {
          ownerStore.setState((state) => ({
            messages: { ...state.messages, [conversationId]: left.rows },
          }));
          if (leafMoved) {
            cloudStore
              .getState()
              .patchCloudConversation(conversationId, { activeLeafMessageId: left.activeLeafId });
          }
          return;
        }
        ownerStore.setState((state) => ({
          messages: { ...state.messages, [conversationId]: left.rows },
          ...(leafMoved
            ? {
                conversations: state.conversations.map((c) =>
                  c.id === conversationId ? { ...c, activeLeafMessageId: left.activeLeafId } : c,
                ),
              }
            : {}),
        }));
      },

      rememberFollowUpSuggestions: (conversationId, messageId, suggestions) => {
        const ownerStore = getConversationMessageStore(conversationId);
        ownerStore.setState((state) => {
          const msgs = state.messages[conversationId];
          if (!msgs?.some((m) => m.id === messageId)) return state;
          return {
            messages: {
              ...state.messages,
              [conversationId]: msgs.map((m) =>
                m.id === messageId
                  ? {
                      ...m,
                      metadata: { ...m.metadata, followUpSuggestions: [...suggestions] },
                    }
                  : m,
              ),
            },
          };
        });
      },

      setMessageReaction: (conversationId, messageId, reaction) =>
        rateMessage(conversationId, messageId, reaction),

      submitResponseRatingDetails: async (conversationId, messageId, details) => {
        const ownerState = getConversationMessageStore(conversationId).getState();
        const conversation = ownerState.conversations.find(
          (candidate) => candidate.id === conversationId,
        );
        if (!conversation || executionModeForConversation(conversation) !== 'cloud') {
          throw new ResponseRatingError(RATING_DETAILS_CLOUD_ONLY);
        }
        if (!ownerState.messages[conversationId]?.some((message) => message.id === messageId)) {
          throw new ResponseRatingError(RESPONSE_RATING_SEND_FAILED);
        }
        const comment = details.comment.trim().slice(0, RESPONSE_RATING_COMMENT_MAX_CHARS);
        if (details.reason === null && comment.length === 0) {
          throw new ResponseRatingError(RATING_DETAILS_EMPTY);
        }
        await rateMessage(conversationId, messageId, 'thumbsDown', {
          reason: details.reason,
          comment,
        });
      },

      enqueueOfflineMessage: (conversationId, content, model, queueId) => {
        const ownerStore = getConversationMessageStore(conversationId);
        ownerStore.setState((state) => {
          const existing = state.messages[conversationId] ?? [];
          if (existing.some((message) => message.offlineQueueId === queueId)) return state;
          const userMessage: ChatMessage = {
            id: generateMessageId(),
            conversationId,
            role: 'user',
            content,
            createdAt: new Date().toISOString(),
            model,
            isQueued: true,
            offlineQueueId: queueId,
          };
          return {
            messages: { ...state.messages, [conversationId]: [...existing, userMessage] },
          };
        });
      },

      appendVoiceTurn: (conversationId, turn) => {
        const ownerStore = getConversationMessageStore(conversationId);
        const isCloudConversation = ownerStore
          .getState()
          .conversations.some(
            (conversation) =>
              conversation.id === conversationId &&
              executionModeForConversation(conversation) === 'cloud',
          );
        const now = new Date().toISOString();
        const message: ChatMessage = {
          id: turn.id,
          conversationId,
          role: turn.role,
          content: turn.content,
          createdAt: now,
          model: turn.model,
        };
        ownerStore.setState((state) => {
          const existing = state.messages[conversationId] ?? [];
          if (existing.some((m) => m.id === turn.id)) return state;
          const thread = continuedThread(state.conversations, conversationId, existing, [message]);
          return {
            messages: { ...state.messages, [conversationId]: thread.rows },
            conversations: state.conversations.map((conversation) =>
              conversation.id === conversationId
                ? {
                    ...conversation,
                    ...thread.leaf,
                    lastMessage: turn.content,
                    messageCount: (conversation.messageCount ?? 0) + 1,
                    updatedAt: now,
                    model: conversation.model ?? turn.model,
                  }
                : conversation,
            ),
          };
        });
        if (isCloudConversation) {
          markConversationForSync(conversationId);
          markMessageForSync(conversationId, message.id);
        }
      },

      beginImageGeneration: (conversationId, commandContent, prompt, model, attachments) => {
        const ownerStore = getConversationMessageStore(conversationId);
        const isCloudConversation = ownerStore
          .getState()
          .conversations.some(
            (conversation) =>
              conversation.id === conversationId &&
              executionModeForConversation(conversation) === 'cloud',
          );
        const newMessageId = () => (isCloudConversation ? uuidv7() : generateMessageId());
        const userCreatedAt = new Date();
        const now = userCreatedAt.toISOString();
        const assistantCreatedAt = new Date(userCreatedAt.getTime() + 1).toISOString();
        const assistantMessageId = newMessageId();
        const userMessage: ChatMessage = {
          id: newMessageId(),
          conversationId,
          role: 'user',
          content: commandContent,
          createdAt: now,
          model,
          ...(attachments?.length ? { attachments } : {}),
        };
        const assistantMessage: ChatMessage = {
          id: assistantMessageId,
          conversationId,
          role: 'assistant',
          content: '',
          createdAt: assistantCreatedAt,
          model,
          isGeneratingImage: true,
          imageGenStatus: 'generating',
          imageGenPrompt: prompt,
        };

        ownerStore.setState((state) => {
          const thread = continuedThread(
            state.conversations,
            conversationId,
            state.messages[conversationId] ?? [],
            [userMessage, assistantMessage],
          );
          return {
            messages: { ...state.messages, [conversationId]: thread.rows },
            conversations: state.conversations.map((conversation) =>
              conversation.id === conversationId
                ? {
                    ...conversation,
                    ...thread.leaf,
                    lastMessage: commandContent,
                    messageCount: (conversation.messageCount ?? 0) + 2,
                    updatedAt: now,
                    model: conversation.model ?? model,
                    provider: conversation.provider ?? providerForExecutionMode('cloud'),
                    executionMode: conversation.executionMode ?? 'cloud',
                  }
                : conversation,
            ),
          };
        });

        if (isCloudConversation) {
          markConversationForSync(conversationId);
          markMessageForSync(conversationId, userMessage.id);
          markMessageForSync(conversationId, assistantMessage.id);
        }

        return assistantMessageId;
      },

      completeImageGeneration: (conversationId, assistantMessageId, result) => {
        if (!isImageGenerationLive(conversationId, assistantMessageId)) return;
        const now = new Date().toISOString();
        const finalContent = result.revisedPrompt
          ? `Generated image: ${result.revisedPrompt}`
          : 'Generated image';

        const ownerStore = getConversationMessageStore(conversationId);
        const isCloudConversation = ownerStore
          .getState()
          .conversations.some(
            (conversation) =>
              conversation.id === conversationId &&
              executionModeForConversation(conversation) === 'cloud',
          );
        ownerStore.setState((state) => {
          const messages = state.messages[conversationId];
          if (!messages) return state;
          return {
            messages: {
              ...state.messages,
              [conversationId]: messages.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      type: 'image',
                      imageUrl: result.imageUrl,
                      imageGenPersisted: result.persisted !== false,
                      revisedPrompt: result.revisedPrompt,
                      imageAspectRatio: result.aspectRatio,
                      content: finalContent,
                      isGeneratingImage: false,
                      imageGenStatus: 'completed',
                      imageGenProgress: 100,
                      imageGenError: result.persistenceWarning,
                      model: result.model ?? message.model,
                    }
                  : message,
              ),
            },
            conversations: state.conversations.map((conversation) =>
              conversation.id === conversationId
                ? {
                    ...conversation,
                    lastMessage: finalContent,
                    updatedAt: now,
                    provider: conversation.provider ?? providerForExecutionMode('cloud'),
                    executionMode: conversation.executionMode ?? 'cloud',
                  }
                : conversation,
            ),
          };
        });
        const durableImagePath =
          result.persisted === false
            ? null
            : getDurableGeneratedImagePath({ url: result.imageUrl });
        const cloudOwnerId = isCloudConversation
          ? useAuthStore.getState().clerkUserId?.trim()
          : null;
        if (durableImagePath && cloudOwnerId) {
          const conversationTitle =
            ownerStore
              .getState()
              .conversations.find((conversation) => conversation.id === conversationId)?.title ??
            'AGI Cloud';
          useArtifactStore.getState().addArtifacts([
            generatedImageToMobileArtifact({
              messageId: assistantMessageId,
              conversationId,
              imagePath: durableImagePath,
              prompt: result.revisedPrompt,
              createdAt: now,
              conversationTitle,
              provenance: { scope: 'cloud', ownerId: cloudOwnerId },
              accentColor: agiNativeColors.dark.terraCotta,
            }),
          ]);
        }
        if (isCloudConversation) {
          markConversationForSync(conversationId);
          markMessageForSync(conversationId, assistantMessageId);
          void syncNow();
        }
      },

      reopenMediaGeneration: (conversationId, messageId) => {
        const message = videoGenerationMessage(conversationId, messageId);
        if (!message) return;
        patchGenerationMessage(
          conversationId,
          messageId,
          message.videoTaskId
            ? {
                content: '',
                isGeneratingVideo: true,
                videoGenStatus: 'processing',
                videoGenError: undefined,
              }
            : {
                content: '',
                isGeneratingImage: true,
                imageGenStatus: 'generating',
                imageGenProgress: undefined,
                imageGenError: undefined,
                imageGenRetryAt: undefined,
              },
        );
      },

      failImageGeneration: (conversationId, assistantMessageId, errorMessage, retryAt) => {
        if (!isImageGenerationLive(conversationId, assistantMessageId)) return;
        const now = new Date().toISOString();
        const finalContent = `Image generation failed: ${presentableMediaError(errorMessage)}`;

        const ownerStore = getConversationMessageStore(conversationId);
        const isCloudConversation = ownerStore
          .getState()
          .conversations.some(
            (conversation) =>
              conversation.id === conversationId &&
              executionModeForConversation(conversation) === 'cloud',
          );
        ownerStore.setState((state) => {
          const messages = state.messages[conversationId];
          if (!messages) return state;
          return {
            messages: {
              ...state.messages,
              [conversationId]: messages.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      content: finalContent,
                      isGeneratingImage: false,
                      imageGenStatus: 'failed',
                      imageGenProgress: 100,
                      imageGenError: errorMessage,
                      imageGenRetryAt:
                        retryAt !== undefined && Number.isFinite(retryAt) ? retryAt : undefined,
                    }
                  : message,
              ),
            },
            conversations: state.conversations.map((conversation) =>
              conversation.id === conversationId
                ? {
                    ...conversation,
                    lastMessage: finalContent,
                    updatedAt: now,
                  }
                : conversation,
            ),
          };
        });
        if (isCloudConversation) {
          markConversationForSync(conversationId);
          markMessageForSync(conversationId, assistantMessageId);
          void syncNow();
        }
      },

      stopImageGeneration: (conversationId, assistantMessageId) => {
        if (!isImageGenerationLive(conversationId, assistantMessageId)) return;
        void cancelImageGeneration(assistantMessageId)
          .then((receipt) => {
            const image = receipt?.status === 'completed' ? receipt.images?.[0] : undefined;
            const imageUrl = getDurableGeneratedImagePath(image);
            if (!imageUrl) return;
            patchGenerationMessage(conversationId, assistantMessageId, {
              isGeneratingImage: true,
            });
            get().completeImageGeneration(conversationId, assistantMessageId, {
              imageUrl,
              persisted: true,
              model: receipt?.model,
            });
          })
          .catch(() =>
            patchGenerationMessage(conversationId, assistantMessageId, {
              imageGenError:
                'Stopped on this device, but AGI Cloud could not be reached to stop the job, so it may still finish.',
            }),
          );
        patchGenerationMessage(conversationId, assistantMessageId, {
          content: 'Image generation stopped.',
          isGeneratingImage: false,
          imageGenStatus: 'failed',
          imageGenProgress: 100,
          imageGenError: 'You stopped this image generation. Retry to run it again.',
        });
      },

      beginVideoGeneration: (conversationId, commandContent, prompt, model) => {
        const ownerStore = getConversationMessageStore(conversationId);
        const isCloudConversation = ownerStore
          .getState()
          .conversations.some(
            (conversation) =>
              conversation.id === conversationId &&
              executionModeForConversation(conversation) === 'cloud',
          );
        const newMessageId = () => (isCloudConversation ? uuidv7() : generateMessageId());
        const userCreatedAt = new Date();
        const now = userCreatedAt.toISOString();
        const assistantCreatedAt = new Date(userCreatedAt.getTime() + 1).toISOString();
        const assistantMessageId = newMessageId();
        const userMessage: ChatMessage = {
          id: newMessageId(),
          conversationId,
          role: 'user',
          content: commandContent,
          createdAt: now,
          model,
        };
        const assistantMessage: ChatMessage = {
          id: assistantMessageId,
          conversationId,
          role: 'assistant',
          content: '',
          createdAt: assistantCreatedAt,
          model,
          isGeneratingVideo: true,
          videoGenStatus: 'queued',
          videoGenPrompt: prompt,
        };

        ownerStore.setState((state) => {
          const thread = continuedThread(
            state.conversations,
            conversationId,
            state.messages[conversationId] ?? [],
            [userMessage, assistantMessage],
          );
          return {
            messages: { ...state.messages, [conversationId]: thread.rows },
            conversations: state.conversations.map((conversation) =>
              conversation.id === conversationId
                ? {
                    ...conversation,
                    ...thread.leaf,
                    lastMessage: commandContent,
                    messageCount: (conversation.messageCount ?? 0) + 2,
                    updatedAt: now,
                    model: conversation.model ?? model,
                    provider: conversation.provider ?? providerForExecutionMode('cloud'),
                    executionMode: conversation.executionMode ?? 'cloud',
                  }
                : conversation,
            ),
          };
        });

        if (isCloudConversation) {
          markConversationForSync(conversationId);
          markMessageForSync(conversationId, userMessage.id);
          markMessageForSync(conversationId, assistantMessage.id);
        }

        return assistantMessageId;
      },

      updateVideoGenerationProgress: (conversationId, assistantMessageId, progress, status) => {
        const ownerStore = getConversationMessageStore(conversationId);
        ownerStore.setState((state) => {
          const messages = state.messages[conversationId];
          if (!messages) return state;
          return {
            messages: {
              ...state.messages,
              [conversationId]: messages.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      videoGenStatus: status,
                      ...(progress !== undefined ? { videoGenProgress: progress } : {}),
                    }
                  : message,
              ),
            },
          };
        });
      },

      completeVideoGeneration: (conversationId, assistantMessageId, result) => {
        const now = new Date().toISOString();
        const finalContent = 'Generated video';

        const ownerStore = getConversationMessageStore(conversationId);
        const isCloudConversation = ownerStore
          .getState()
          .conversations.some(
            (conversation) =>
              conversation.id === conversationId &&
              executionModeForConversation(conversation) === 'cloud',
          );
        ownerStore.setState((state) => {
          const messages = state.messages[conversationId];
          if (!messages) return state;
          return {
            messages: {
              ...state.messages,
              [conversationId]: messages.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      type: 'video',
                      videoUrl: result.videoUrl,
                      ...(result.thumbnailUrl ? { videoThumbnailUrl: result.thumbnailUrl } : {}),
                      content: finalContent,
                      isGeneratingVideo: false,
                      videoGenStatus: 'completed',
                      videoGenProgress: 100,
                      model: result.model ?? message.model,
                    }
                  : message,
              ),
            },
            conversations: state.conversations.map((conversation) =>
              conversation.id === conversationId
                ? {
                    ...conversation,
                    lastMessage: finalContent,
                    updatedAt: now,
                    provider: conversation.provider ?? providerForExecutionMode('cloud'),
                    executionMode: conversation.executionMode ?? 'cloud',
                  }
                : conversation,
            ),
          };
        });
        if (isCloudConversation) {
          markConversationForSync(conversationId);
          markMessageForSync(conversationId, assistantMessageId);
          void syncNow();
        }
      },

      failVideoGeneration: (conversationId, assistantMessageId, errorMessage) => {
        const now = new Date().toISOString();
        const finalContent = `Video generation failed: ${presentableMediaError(errorMessage)}`;

        const ownerStore = getConversationMessageStore(conversationId);
        const isCloudConversation = ownerStore
          .getState()
          .conversations.some(
            (conversation) =>
              conversation.id === conversationId &&
              executionModeForConversation(conversation) === 'cloud',
          );
        ownerStore.setState((state) => {
          const messages = state.messages[conversationId];
          if (!messages) return state;
          return {
            messages: {
              ...state.messages,
              [conversationId]: messages.map((message) =>
                message.id === assistantMessageId
                  ? {
                      ...message,
                      content: finalContent,
                      isGeneratingVideo: false,
                      videoGenStatus: 'failed',
                      videoGenProgress: 100,
                      videoGenError: errorMessage,
                    }
                  : message,
              ),
            },
            conversations: state.conversations.map((conversation) =>
              conversation.id === conversationId
                ? {
                    ...conversation,
                    lastMessage: finalContent,
                    updatedAt: now,
                  }
                : conversation,
            ),
          };
        });
        if (isCloudConversation) {
          markConversationForSync(conversationId);
          markMessageForSync(conversationId, assistantMessageId);
          void syncNow();
        }
      },

      recordVideoGenerationTask: (conversationId, assistantMessageId, taskId) => {
        patchGenerationMessage(conversationId, assistantMessageId, { videoTaskId: taskId });
      },

      isVideoGenerationCancelRequested: (conversationId, assistantMessageId) =>
        videoGenerationMessage(conversationId, assistantMessageId)?.videoGenCancelRequested ===
        true,

      stopVideoGeneration: async (conversationId, assistantMessageId) => {
        const target = videoGenerationMessage(conversationId, assistantMessageId);
        if (!target?.videoTaskId || target.isGeneratingVideo !== true) return;
        if (target.videoGenCancelRequested === true) return;

        patchGenerationMessage(conversationId, assistantMessageId, {
          videoGenCancelRequested: true,
          videoGenCancelError: undefined,
        });

        try {
          const outcome = await cancelVideoGeneration(target.videoTaskId);
          if (
            outcome.cancel_requested !== true &&
            (outcome.status === 'completed' ||
              outcome.status === 'failed' ||
              outcome.status === 'timeout')
          ) {
            const finished = await getVideoStatus(target.videoTaskId);
            if (
              videoGenerationMessage(conversationId, assistantMessageId)?.isGeneratingVideo !== true
            ) {
              return;
            }
            if (finished.status === 'completed') {
              const video = generatedVideoFromStatus(finished);
              get().completeVideoGeneration(conversationId, assistantMessageId, {
                videoUrl: video.videoUrl,
                ...(video.thumbnailUrl ? { thumbnailUrl: video.thumbnailUrl } : {}),
              });
              return;
            }
            if (finished.status === 'failed' || finished.status === 'timeout') {
              get().failVideoGeneration(
                conversationId,
                assistantMessageId,
                finished.error || `Video generation ${finished.status}`,
              );
              return;
            }
            patchGenerationMessage(conversationId, assistantMessageId, {
              videoGenCancelRequested: false,
            });
            return;
          }
          patchGenerationMessage(conversationId, assistantMessageId, {
            content: outcome.message ?? 'Video generation stopped.',
            isGeneratingVideo: false,
            videoGenStatus: 'cancelled',
            videoGenProgress: 100,
          });
        } catch (error) {
          patchGenerationMessage(conversationId, assistantMessageId, {
            videoGenCancelRequested: false,
            videoGenCancelError: presentableMediaError(
              error instanceof Error ? error.message : String(error),
            ),
          });
        }
      },

      resolveOfflineMessage: (conversationId, queueId) => {
        const ownerStore = getConversationMessageStore(conversationId);
        ownerStore.setState((state) => {
          const msgs = state.messages[conversationId];
          if (!msgs) return state;
          return {
            messages: {
              ...state.messages,
              [conversationId]: msgs.filter((m) => m.offlineQueueId !== queueId),
            },
          };
        });
      },

      failOfflineMessage: (conversationId, queueId) => {
        const ownerStore = getConversationMessageStore(conversationId);
        ownerStore.setState((state) => {
          const msgs = state.messages[conversationId];
          if (!msgs?.some((m) => m.offlineQueueId === queueId && m.isQueued)) return state;
          return {
            messages: {
              ...state.messages,
              [conversationId]: msgs.map((m) =>
                m.offlineQueueId === queueId ? { ...m, isQueued: false, queueFailed: true } : m,
              ),
            },
          };
        });
      },
    }),
    {
      name: 'chat-message-store-local',
      storage: createJSONStorage(() => mmkvStorage),
      skipHydration: true,
      merge: (persistedState, currentState) => {
        const persisted = (persistedState ?? {}) as Partial<typeof currentState>;
        const messages = storableMessageMap(persisted.messages);
        return { ...currentState, ...persisted, ...(messages ? { messages } : {}) };
      },
      onRehydrateStorage: () => (_state, error) => {
        if (error) console.warn('[chatMessageStore] Hydration failed:', error);
      },
      partialize: (state) => {
        const conversations = state.conversations.filter(
          (c) => executionModeForConversation(c) === 'local' && !c.temporary,
        );
        const conversationIds = new Set(conversations.map((c) => c.id));
        const messages: Record<string, ChatMessage[]> = {};
        for (const [id, msgs] of Object.entries(state.messages)) {
          if (conversationIds.has(id)) {
            messages[id] = msgs
              .filter((m) => !m.isStreaming || m.role === 'assistant')
              .map((m) =>
                storableMessage(
                  resolveInterruptedGeneration(m.isStreaming ? stoppedByAppExit(m) : m),
                ),
              );
          }
        }
        return { conversations, messages, currentConversationId: state.currentConversationId };
      },
    },
  ),
);

provideChatLookup({
  isTemporary: (id) =>
    [
      ...useChatMessageStore.getState().conversations,
      ...getCloudStore().getState().conversations,
    ].some((conversation) => conversation.id === id && conversation.temporary === true),
  holdsLocalAnswer: ({ conversationId, messageId }) => {
    const { conversations, messages } = useChatMessageStore.getState();
    return conversationId
      ? conversations.some((conversation) => conversation.id === conversationId)
      : Object.values(messages).some((rows) => rows.some((message) => message.id === messageId));
  },
});

subscribeCloudHistoryLoading((isLoadingMessages) => {
  if (useChatMessageStore.getState().isLoadingMessages === isLoadingMessages) return;
  useChatMessageStore.setState({ isLoadingMessages });
});

subscribeCloudAccountEpochChange(() => {
  invalidateAllCloudHistoryLoads();
  publishCloudHistoryLoading();
});

export function clearCloudConversationPagination(): void {
  invalidateAllCloudHistoryLoads();
  publishCloudHistoryLoading();
  conversationListRequestVersion += 1;
  cloudConversationPagination = null;
  useChatMessageStore.setState({
    isLoadingConversations: false,
    isLoadingMoreConversations: false,
    hasMoreCloudConversations: false,
    conversationLoadError: null,
    messageLoadErrorConversationId: null,
    missingConversationId: null,
  });
}

function isCloudChatEnabled(): boolean {
  return FEATURES.cloudChat;
}

function generateMessageId(): string {
  return `msg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function isImageGenerationLive(conversationId: string, assistantMessageId: string): boolean {
  return (
    getConversationMessageStore(conversationId)
      .getState()
      .messages[conversationId]?.find((message) => message.id === assistantMessageId)
      ?.isGeneratingImage === true
  );
}

function videoGenerationMessage(
  conversationId: string,
  assistantMessageId: string,
): ChatMessage | undefined {
  return getConversationMessageStore(conversationId)
    .getState()
    .messages[conversationId]?.find((message) => message.id === assistantMessageId);
}

function patchGenerationMessage(
  conversationId: string,
  assistantMessageId: string,
  changes: Partial<ChatMessage>,
): void {
  getConversationMessageStore(conversationId).setState((state) => {
    const messages = state.messages[conversationId];
    if (!messages) return state;
    return {
      messages: {
        ...state.messages,
        [conversationId]: messages.map((message) =>
          message.id === assistantMessageId ? { ...message, ...changes } : message,
        ),
      },
    };
  });
}

function presentableMediaError(errorMessage: string): string {
  if (/cancell?ed/i.test(errorMessage)) return 'the request was cancelled.';
  if (/timed?\s*out|timeout/i.test(errorMessage)) return 'the request timed out. Try again.';
  if (/network|offline|internet|ENOTFOUND|ECONNREFUSED/i.test(errorMessage)) {
    return 'no network connection. Reconnect and try again.';
  }
  return errorMessage.replace(/\s*\(at\s+[^)]*\)\s*$/, '').trim() || 'please try again.';
}

function httpStatusFromError(error: unknown): number | null {
  if (error instanceof ManagedCloudChatHttpError) return error.status;
  const match = error instanceof Error ? error.message.match(/HTTP (\d{3})/) : null;
  return match ? Number(match[1]) : null;
}

// Required on use: the queue restores itself from storage when first loaded,
// which every importer of this store would otherwise trigger.
function offlineQueueModule(): typeof import('@/services/offlineQueue') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('@/services/offlineQueue') as typeof import('@/services/offlineQueue');
}

function discardUnsentOfflinePrompts(conversationId: string): void {
  offlineQueueModule().offlineQueue.discardConversation(conversationId);
}

function holdUnsentOfflinePrompts(conversationId: string): void {
  offlineQueueModule().offlineQueue.holdConversation(conversationId);
}

function releaseUnsentOfflinePrompts(conversationId: string): void {
  offlineQueueModule().offlineQueue.releaseConversation(conversationId);
}

export const OFFLINE_DELETE_MESSAGE = "You're offline. Try again when you're back online.";

async function knownOffline(): Promise<boolean> {
  try {
    const state = await NetInfo.fetch();
    return state.isConnected === false || state.isInternetReachable === false;
  } catch {
    return false;
  }
}

async function deleteCloudConversationWithRetry(
  id: string,
  account: CloudAccountEpoch,
  organizationId: string | null | undefined,
): Promise<boolean> {
  const controller = new AbortController();
  const stop = subscribeCloudAccountEpochChange(() => controller.abort());
  const maxAttempts = 3;
  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      if (!isCloudAccountEpochCurrent(account)) return false;
      try {
        await managedCloudChat.deleteConversation(id, {
          signal: controller.signal,
          ...(organizationId === undefined ? {} : { organizationId }),
        });
        return isCloudAccountEpochCurrent(account);
      } catch (error) {
        if (!isCloudAccountEpochCurrent(account)) return false;
        const status = httpStatusFromError(error);
        if (status === 404) return true;
        if (status !== null && status >= 400 && status < 500) return false;
        if (attempt < maxAttempts) {
          await new Promise((resolve) => setTimeout(resolve, 300 * attempt));
        }
      }
    }
    return false;
  } finally {
    stop();
  }
}

function captureArtifactsForLoadedMessages(
  messages: ChatMessage[],
  conversationId: string,
  conversationTitle: string,
  scope: 'local' | 'cloud',
): void {
  const ownerId = captureCloudAccountEpoch()?.ownerId ?? null;
  if (scope === 'cloud' && !ownerId) return;
  const provenance: MobileArtifactProvenance =
    scope === 'cloud' ? { scope: 'cloud', ownerId: ownerId as string } : { scope: 'local' };

  try {
    const artifacts = messages
      .filter((message) => message.role === 'assistant' && message.content.trim().length > 0)
      .flatMap((message) =>
        deriveAndMapToMobileArtifacts(
          message.content,
          conversationId,
          message.id,
          message.createdAt,
          conversationTitle,
          provenance,
        ),
      );
    if (artifacts.length > 0) useArtifactStore.getState().addArtifacts(artifacts);
  } catch (error) {
    console.warn('[chatMessageStore] Artifacts could not be read from loaded messages:', error);
  }
}

function shouldLoadCloudConversationList(): boolean {
  return (
    isCloudChatEnabled() &&
    useChatAppModeStore.getState().appMode === 'cloud' &&
    useAuthStore.getState().isClerkSignedIn
  );
}

export const PROJECT_UNAVAILABLE_MESSAGE =
  'That project is no longer available, so it was removed from this chat. Send again to start the chat without it.';

/** The project a new Cloud chat goes into: the one named, or the one that is open. */
export function resolveCloudProjectId(explicit?: string): string | undefined {
  const { activeProjectId, projects } = useCloudProjectStore.getState();
  const candidate = explicit ?? activeProjectId ?? undefined;
  if (!candidate) return undefined;
  return projects.some((p) => p.id === candidate && p.deletedAt === null) ? candidate : undefined;
}

function isCloudConversation(conversation: ConversationSummary | undefined): boolean {
  return Boolean(conversation && executionModeForConversation(conversation) === 'cloud');
}

function shouldSyncConversationRemote(conversation: ConversationSummary | undefined): boolean {
  return isCloudChatEnabled() && isCloudConversation(conversation);
}

function isConversationModelSelectionAllowed(
  conversation: ConversationSummary,
  model: string,
): boolean {
  const executionMode = executionModeForConversation(conversation);
  if (
    !isSelectableModelIdForAccess(
      model,
      useWaitlistStore.getState().cloudUnlocked,
      useTierStore.getState().tier,
    )
  ) {
    return false;
  }
  return executionModeForSelection(model, executionMode) === executionMode;
}

function shouldLoadRemoteMessages(conversation: ConversationSummary | undefined): boolean {
  if (!isCloudChatEnabled()) return false;
  if (conversation) return isCloudConversation(conversation);
  return useChatAppModeStore.getState().appMode === 'cloud';
}

async function createConversationForMode(
  set: (
    partial: Partial<MessageState> | ((state: MessageState) => Partial<MessageState>),
    replace?: false,
  ) => void,
  title: string | undefined,
  projectId: string | undefined,
  model: string | undefined,
  executionMode: ConversationExecutionMode,
): Promise<string> {
  if (executionMode === 'local') {
    return createStoredConversation(set, title, projectId, model, executionMode);
  }

  if (!isCloudChatEnabled()) {
    throw new Error('AGI Cloud chat is not enabled in this mobile build.');
  }

  const account = captureCloudAccountEpoch();
  assertCloudAccountEpochCurrent(account);
  try {
    const id = uuidv7();
    const isTemporary = useSettingsStore.getState().isTemporaryChat;
    const normalizedCloudConversation = await managedCloudChat.createConversation({
      id,
      title: title ?? 'New Chat',
      projectId,
      isTemporary,
      ...(model ? { model } : {}),
    });
    assertCloudAccountEpochCurrent(account);
    const conversation: ConversationSummary = {
      ...normalizeManagedCloudConversationForMobile(normalizedCloudConversation),
      projectId,
      model: normalizedCloudConversation.model ?? model,
      provider: providerForExecutionMode('cloud'),
      executionMode: 'cloud',
      temporary: isTemporary,
    };
    getCloudStore().getState().addCloudConversation(conversation);
    markConversationForSync(conversation.id);
    set(() => ({ currentConversationId: conversation.id }));
    return conversation.id;
  } catch (error) {
    if (projectId && error instanceof ManagedCloudChatHttpError && error.status === 404) {
      if (useCloudProjectStore.getState().activeProjectId === projectId) {
        useCloudProjectStore.getState().setActiveCloudProject(null);
      }
      throw new Error('AGI Cloud conversation could not be created.', {
        cause: new ApiHttpError(PROJECT_UNAVAILABLE_MESSAGE, 404, 'project_not_found'),
      });
    }
    throw new Error('AGI Cloud conversation could not be created.', { cause: error });
  }
}

/** The link is resolved live on each read, so a deleted original shows up here as nulls. */
function continuationPatch(
  conversation: ManagedCloudConversation,
): Partial<ConversationSummary> | null {
  const patch: Partial<ConversationSummary> = {};
  if (conversation.continuedFrom !== undefined) patch.continuedFrom = conversation.continuedFrom;
  if (conversation.continuationSummary !== undefined) {
    patch.continuationSummary = conversation.continuationSummary;
  }
  return Object.keys(patch).length > 0 ? patch : null;
}

async function createCloudBranch(
  sourceConversationId: string,
  messageId: string,
  kind: ConversationCopyKind,
): Promise<string> {
  const response = ManagedCloudCreateConversationBranchResponseSchema.parse(
    await api.post<unknown>(managedCloudConversationBranchesPath(sourceConversationId), {
      messageId,
      requestId: uuidv7(),
      kind,
    }),
  );
  const branch = normalizeManagedCloudConversation(response.conversation);
  getCloudStore()
    .getState()
    .addCloudConversation({
      ...normalizeManagedCloudConversationForMobile(branch),
      parentConversationId: sourceConversationId,
      forkPointMessageId: messageId,
    });
  return branch.id;
}

function createStoredConversation(
  set: (
    partial: Partial<MessageState> | ((state: MessageState) => Partial<MessageState>),
    replace?: false,
  ) => void,
  title: string | undefined,
  projectId: string | undefined,
  model: string | undefined,
  executionMode: ConversationExecutionMode,
): string {
  const localId = `conv_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
  const now = new Date().toISOString();
  const localConversation: ConversationSummary = {
    id: localId,
    title: title ?? 'New Chat',
    updatedAt: now,
    createdAt: now,
    messageCount: 0,
    pinned: false,
    projectId,
    model,
    provider: providerForExecutionMode(executionMode),
    executionMode,
    temporary: useSettingsStore.getState().isTemporaryChat,
  };
  set((state) => ({
    conversations: [localConversation, ...state.conversations],
    currentConversationId: localId,
    messages: { ...state.messages, [localId]: [] },
  }));
  return localId;
}

rehydrateWhenMmkvReady(useChatMessageStore, 'chat-message-store-local');
