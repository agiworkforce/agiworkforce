import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { mmkvStorage, rehydrateWhenMmkvReady } from '@/lib/mmkv';
import { providerForExecutionMode } from '@/src/features/chat/utils/conversationMode';
import { useCloudSyncStateStore } from '@/stores/chat/cloudSyncStateStore';
import {
  lineAfterRemoval,
  resolveSurvivingLeaf,
  type ManagedCloudConversationHistoryStats,
} from '@agiworkforce/cloud-contracts';
import type { ChatMessage, ConversationSummary } from '@/types/chat';
import {
  invalidateAllCloudHistoryLoads,
  invalidateCloudHistoryLoad,
  isCloudHistoryLoadCurrent,
  publishCloudHistoryLoading,
  recordCloudHistoryLeafWrite,
  type CloudHistoryLoad,
} from './cloudHistoryLoad';
import { settleRunningSteps } from './conversationTurnState';
import { storableMessage, storableMessageMap } from './storableMessage';

interface CloudMessageState {
  conversations: ConversationSummary[];
  messages: Record<string, ChatMessage[]>;
  historyStats: ManagedCloudConversationHistoryStats | null;

  setCloudConversations: (
    cloudConversations: ConversationSummary[],
    historyStats?: ManagedCloudConversationHistoryStats,
  ) => void;
  setCloudMessages: (conversationId: string, messages: ChatMessage[]) => void;
  deleteCloudMessage: (conversationId: string, messageId: string) => void;
  addCloudConversation: (conversation: ConversationSummary) => void;
  admitCloudHistoryConversation: (
    conversation: ConversationSummary,
    load: CloudHistoryLoad,
  ) => void;
  patchCloudConversation: (
    id: string,
    patch: Partial<ConversationSummary>,
    source?: { reported: boolean },
  ) => void;
  removeCloudConversation: (id: string) => void;
  /**
   * Put back a conversation an optimistic delete removed, at the position it
   * held, together with any messages that were dropped with it. Appending
   * instead would silently reorder the list after a failed delete.
   */
  restoreCloudConversation: (
    conversation: ConversationSummary,
    index: number,
    messages?: ChatMessage[],
  ) => void;
  clearCloudData: () => void;
}

const INTERRUPTED_IMAGE_MESSAGE =
  'Image generation stopped when the app closed. Retry to generate it again.';
const INTERRUPTED_VIDEO_MESSAGE =
  'Video generation stopped when the app closed. Retry to generate it again.';

export function resolveInterruptedGeneration(message: ChatMessage): ChatMessage {
  return settleRunningSteps(resolveInterruptedMedia(message));
}

function resolveInterruptedMedia(message: ChatMessage): ChatMessage {
  if (message.isGeneratingImage === true) {
    return {
      ...message,
      isGeneratingImage: false,
      imageGenStatus: 'failed',
      imageGenProgress: 100,
      imageGenError: message.imageGenError ?? INTERRUPTED_IMAGE_MESSAGE,
    };
  }
  if (message.isGeneratingVideo === true) {
    return {
      ...message,
      isGeneratingVideo: false,
      videoGenStatus: 'failed',
      videoGenProgress: 100,
      videoGenCancelRequested: false,
      videoGenError: message.videoGenError ?? INTERRUPTED_VIDEO_MESSAGE,
    };
  }
  return message;
}

/**
 * A picture, or a video the server gave a task, goes on being made while the app is closed, so in
 * a Cloud chat it stays open and `resumeGeneratedMedia` asks the server how it ended.
 */
function goesOnWithoutTheApp(message: ChatMessage): boolean {
  return (
    message.isGeneratingImage === true ||
    (message.isGeneratingVideo === true &&
      Boolean(message.videoTaskId) &&
      message.videoGenCancelRequested !== true)
  );
}

function stripEphemeralGeneratedImage(message: ChatMessage): ChatMessage {
  if (message.imageGenPersisted !== false) return message;
  return {
    ...message,
    imageUrl: undefined,
    imageGenError:
      message.imageGenError ??
      'This image was available for one session only and was not saved to AGI Cloud.',
  };
}

/**
 * The server learns about a new answer only when it is saved, so until then it reports the
 * question above it as the leaf. Adopting that would end the visible thread at the question and
 * hide the answer being written.
 */
function serverLeafHidesAnswerBeingWritten(
  local: ConversationSummary | undefined,
  rows: ChatMessage[] | undefined,
  serverLeaf: string | null | undefined,
): boolean {
  const localLeaf = local?.activeLeafMessageId;
  if (!localLeaf || !serverLeaf || serverLeaf === localLeaf) return false;
  const byId = new Map((rows ?? []).map((row) => [row.id, row]));
  const written = byId.get(localLeaf);
  if (written?.isStreaming !== true) return false;
  const seen = new Set<string>([localLeaf]);
  for (let parent = written.parentId; parent && !seen.has(parent);) {
    if (parent === serverLeaf) return true;
    seen.add(parent);
    parent = byId.get(parent)?.parentId;
  }
  return false;
}

/**
 * The same for a leaf the server reported. A question asked again keeps its earlier answer, and
 * until the new one is saved the server ends the chat on the last turn below that. The person can
 * still open the earlier answer meanwhile, which is why only a report is held back for it.
 */
function reportedLeafHidesAnswerBeingWritten(
  local: ConversationSummary | undefined,
  rows: ChatMessage[] | undefined,
  serverLeaf: string | null | undefined,
): boolean {
  if (serverLeafHidesAnswerBeingWritten(local, rows, serverLeaf)) return true;
  const byId = new Map((rows ?? []).map((row) => [row.id, row]));
  const written = byId.get(local?.activeLeafMessageId ?? '');
  if (written?.isStreaming !== true || !written.parentId || serverLeaf === written.id) return false;
  const seen = new Set<string>();
  for (let id = serverLeaf; id && !seen.has(id); id = byId.get(id)?.parentId) {
    if (id === written.parentId) return true;
    seen.add(id);
  }
  return false;
}

export const useChatCloudMessageStore = create<CloudMessageState>()(
  persist(
    (set, get) => ({
      conversations: [],
      messages: {},
      historyStats: null,

      setCloudConversations: (cloudConversations, historyStats) => {
        const dirtyIds = useCloudSyncStateStore.getState().dirtyConversationIds;
        set((state) => {
          const localById = new Map(state.conversations.map((c) => [c.id, c]));
          const normalized = cloudConversations.map((c) => {
            const local = localById.get(c.id);
            const serverVersion = c.serverVersion ?? local?.serverVersion;
            // The list payload omits the active leaf; only the conversation
            // detail carries it. Dropping a leaf already learned there would
            // silently collapse a branched transcript on the next refresh.
            const activeLeafMessageId =
              c.activeLeafMessageId !== undefined &&
              !reportedLeafHidesAnswerBeingWritten(
                local,
                state.messages[c.id],
                c.activeLeafMessageId,
              )
                ? c.activeLeafMessageId
                : local?.activeLeafMessageId;
            const base: ConversationSummary = {
              ...c,
              provider: c.provider ?? providerForExecutionMode('cloud'),
              executionMode: c.executionMode ?? ('cloud' as const),
              ...(serverVersion !== undefined ? { serverVersion } : {}),
              ...(activeLeafMessageId !== undefined ? { activeLeafMessageId } : {}),
              ...(c.unread === undefined && local?.unread ? { unread: true } : {}),
              // Only the conversation detail carries the continuation link and summary.
              ...(c.continuedFrom === undefined && local?.continuedFrom !== undefined
                ? { continuedFrom: local.continuedFrom }
                : {}),
              ...(c.continuationSummary === undefined && local?.continuationSummary !== undefined
                ? { continuationSummary: local.continuationSummary }
                : {}),
            };
            if (dirtyIds.includes(c.id)) {
              if (local) {
                return {
                  ...base,
                  ...local,
                  ...(local.userTitlePending === true ? {} : { title: base.title }),
                  serverVersion,
                };
              }
            }
            return base;
          });
          const snapshotIds = new Set(normalized.map((conversation) => conversation.id));
          const dirtyOutsideSnapshot = state.conversations.filter(
            (conversation) =>
              (dirtyIds.includes(conversation.id) || conversation.temporary === true) &&
              !snapshotIds.has(conversation.id),
          );
          const conversations = [...dirtyOutsideSnapshot, ...normalized];
          const retainedIds = new Set(conversations.map((conversation) => conversation.id));
          for (const conversation of state.conversations) {
            if (!retainedIds.has(conversation.id)) invalidateCloudHistoryLoad(conversation.id);
          }
          for (const conversation of cloudConversations) {
            if (!localById.has(conversation.id)) invalidateCloudHistoryLoad(conversation.id);
            else if (conversation.activeLeafMessageId !== undefined) {
              recordCloudHistoryLeafWrite(conversation.id);
            }
          }
          return {
            conversations,
            ...(historyStats ? { historyStats } : {}),
          };
        });
        publishCloudHistoryLoading();
      },

      setCloudMessages: (conversationId, messages) => {
        set((state) => ({
          messages: { ...state.messages, [conversationId]: messages },
        }));
      },

      deleteCloudMessage: (conversationId, messageId) => {
        const { messages, conversations } = get();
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
        if (leafMoved) recordCloudHistoryLeafWrite(conversationId);
        set((state) => ({
          messages: {
            ...state.messages,
            [conversationId]: left.rows,
          },
          ...(leafMoved
            ? {
                conversations: state.conversations.map((c) =>
                  c.id === conversationId ? { ...c, activeLeafMessageId: left.activeLeafId } : c,
                ),
              }
            : {}),
        }));
      },

      addCloudConversation: (conversation) => {
        invalidateCloudHistoryLoad(conversation.id);
        const normalized: ConversationSummary = {
          ...conversation,
          provider: conversation.provider ?? providerForExecutionMode('cloud'),
          executionMode: conversation.executionMode ?? 'cloud',
        };
        set((state) => ({
          conversations: [normalized, ...state.conversations],
          messages: { ...state.messages, [normalized.id]: [] },
        }));
        publishCloudHistoryLoading();
      },

      admitCloudHistoryConversation: (conversation, load) => {
        set((state) => {
          if (
            conversation.id !== load.conversationId ||
            !isCloudHistoryLoadCurrent(load) ||
            state.conversations.some((candidate) => candidate.id === conversation.id)
          ) {
            return state;
          }
          return {
            conversations: [
              {
                ...conversation,
                provider: providerForExecutionMode('cloud'),
                executionMode: 'cloud',
              },
              ...state.conversations,
            ],
          };
        });
      },

      patchCloudConversation: (id, patch, source) => {
        const hidesAnswerBeingWritten = source?.reported
          ? reportedLeafHidesAnswerBeingWritten
          : serverLeafHidesAnswerBeingWritten;
        if (Object.prototype.hasOwnProperty.call(patch, 'activeLeafMessageId')) {
          recordCloudHistoryLeafWrite(id);
        }
        set((state) => ({
          conversations: state.conversations.map((c) => {
            if (c.id !== id) return c;
            if (hidesAnswerBeingWritten(c, state.messages[id], patch.activeLeafMessageId)) {
              const { activeLeafMessageId: _hidden, ...kept } = patch;
              return { ...c, ...kept };
            }
            return { ...c, ...patch };
          }),
        }));
      },

      removeCloudConversation: (id) => {
        invalidateCloudHistoryLoad(id);
        set((state) => {
          const { [id]: _, ...remainingMessages } = state.messages;
          return {
            conversations: state.conversations.filter((c) => c.id !== id),
            messages: remainingMessages,
          };
        });
        publishCloudHistoryLoading();
      },

      restoreCloudConversation: (conversation, index, messages) => {
        set((state) => {
          if (state.conversations.some((c) => c.id === conversation.id)) {
            return messages?.length && !state.messages[conversation.id]?.length
              ? { messages: { ...state.messages, [conversation.id]: messages } }
              : state;
          }
          invalidateCloudHistoryLoad(conversation.id);
          const conversations = [...state.conversations];
          const at = Math.max(0, Math.min(index, conversations.length));
          conversations.splice(at, 0, conversation);
          return {
            conversations,
            ...(messages ? { messages: { ...state.messages, [conversation.id]: messages } } : {}),
          };
        });
        publishCloudHistoryLoading();
      },

      clearCloudData: () => {
        invalidateAllCloudHistoryLoads();
        set({ conversations: [], messages: {}, historyStats: null });
        publishCloudHistoryLoading();
      },
    }),
    {
      name: 'chat-message-store-cloud',
      storage: createJSONStorage(() => mmkvStorage),
      skipHydration: true,
      merge: (persistedState, currentState) => {
        invalidateAllCloudHistoryLoads();
        const persisted = (persistedState ?? {}) as Partial<CloudMessageState>;
        const messages = storableMessageMap(persisted.messages);
        return { ...currentState, ...persisted, ...(messages ? { messages } : {}) };
      },
      onRehydrateStorage: () => (_state, error) => {
        publishCloudHistoryLoading();
        if (error) console.warn('[chatCloudMessageStore] Hydration failed:', error);
      },
      partialize: (state) => {
        const MAX_CONVERSATIONS = 200;
        const MAX_MESSAGES_PER_CONVERSATION = 100;
        const syncState = useCloudSyncStateStore.getState();
        const dirtyConversationIds = new Set(syncState.dirtyConversationIds);
        const dirtyMessageIdsByConversation = new Map<string, Set<string>>();
        for (const dirty of syncState.dirtyMessages) {
          const ids = dirtyMessageIdsByConversation.get(dirty.conversationId) ?? new Set<string>();
          ids.add(dirty.messageId);
          dirtyMessageIdsByConversation.set(dirty.conversationId, ids);
        }
        const persistentConversations = state.conversations.filter((c) => !c.temporary);
        const conversations = persistentConversations.slice(0, MAX_CONVERSATIONS);
        const persistedConversationIds = new Set(
          conversations.map((conversation) => conversation.id),
        );
        for (const conversation of persistentConversations) {
          if (
            dirtyConversationIds.has(conversation.id) &&
            !persistedConversationIds.has(conversation.id)
          ) {
            conversations.push(conversation);
            persistedConversationIds.add(conversation.id);
          }
        }
        const conversationIds = new Set(conversations.map((c) => c.id));
        const messages: Record<string, ChatMessage[]> = {};
        for (const [id, msgs] of Object.entries(state.messages)) {
          if (conversationIds.has(id)) {
            const persistentMessages = msgs.filter((message) => !message.isStreaming);
            const selected = persistentMessages.slice(-MAX_MESSAGES_PER_CONVERSATION);
            const selectedIds = new Set(selected.map((message) => message.id));
            const dirtyMessageIds = dirtyMessageIdsByConversation.get(id);
            const dirtyOutsideCap = persistentMessages.filter(
              (message) =>
                dirtyMessageIds?.has(message.id) === true && !selectedIds.has(message.id),
            );
            messages[id] = [...dirtyOutsideCap, ...selected].map((message) =>
              storableMessage(
                stripEphemeralGeneratedImage(
                  goesOnWithoutTheApp(message)
                    ? settleRunningSteps(message)
                    : resolveInterruptedGeneration(message),
                ),
              ),
            );
          }
        }
        return { conversations, messages, historyStats: state.historyStats };
      },
    },
  ),
);

rehydrateWhenMmkvReady(useChatCloudMessageStore, 'chat-message-store-cloud');
