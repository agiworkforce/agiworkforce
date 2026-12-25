import { offlineQueue } from '@/services/offlineQueue';
import { clearUnsentCloudWork } from '@/src/features/auth/services/cloudAccountTeardown';
import {
  startKeepingUnsentWork,
  type UnsyncedAccountEdits,
} from '@/src/features/auth/services/keptUnsentWork';
import { useChatCloudMessageStore } from '@/stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '@/stores/chat/cloudSyncStateStore';
import { useCloudMemoryStore } from '@/stores/memory/cloudMemoryStore';
import { useMemorySyncStateStore } from '@/stores/memory/memorySyncStateStore';
import { useCloudProjectStore } from '@/stores/projects/cloudProjectStore';
import { useProjectSyncStateStore } from '@/stores/projects/projectSyncStateStore';
import {
  addToDraft,
  keepDraftsForReturningOwner,
  type DraftProvenance,
} from '@/src/features/chat/draftStore';

function chatsOnlyOnThisPhone(): ReadonlySet<string> {
  const { conversations, messages } = useChatCloudMessageStore.getState();
  const neverPushed = new Set(useCloudSyncStateStore.getState().dirtyConversationIds);
  return new Set(
    conversations
      .filter(
        (conversation) =>
          conversation.serverVersion === undefined &&
          neverPushed.has(conversation.id) &&
          !(messages[conversation.id] ?? []).some((message) => message.serverVersion !== undefined),
      )
      .map((conversation) => conversation.id),
  );
}

function unsyncedAccountEdits(): UnsyncedAccountEdits {
  const { dirtyProjectIds, projectOnlyMemoryPendingIds } = useProjectSyncStateStore.getState();
  const { dirtyMemoryIds } = useMemorySyncStateStore.getState();
  return {
    projects: useCloudProjectStore
      .getState()
      .projects.filter((project) => dirtyProjectIds.includes(project.id)),
    projectOnlyMemoryIds: projectOnlyMemoryPendingIds,
    memories: useCloudMemoryStore
      .getState()
      .entries.filter((entry) => dirtyMemoryIds.includes(entry.id)),
  };
}

/**
 * An account whose session ended without the person asking keeps the words it had
 * not sent. A message waiting to send becomes its chat's draft: its chat copy
 * leaves the phone with the session, and nothing may be sent for the account
 * until the person is back and asks for it.
 */
export function keepUnsentCloudWork(ownerId: string): void {
  if (!startKeepingUnsentWork(ownerId, unsyncedAccountEdits())) {
    clearUnsentCloudWork(ownerId);
    return;
  }
  keepDraftsForReturningOwner(ownerId, chatsOnlyOnThisPhone());
  const provenance: DraftProvenance = { scope: 'cloud', ownerId };
  const waiting = new Map<string, string[]>();
  for (const entry of offlineQueue.getQueue()) {
    if (entry.provenance.scope !== 'cloud' || entry.provenance.ownerId !== ownerId) continue;
    waiting.set(entry.conversationId, [
      ...(waiting.get(entry.conversationId) ?? []),
      entry.content,
    ]);
  }
  if (waiting.size === 0) return;
  const kept = [...waiting].map(([conversationId, texts]) =>
    addToDraft(conversationId, texts.join('\n\n'), provenance),
  );
  if (kept.every(Boolean)) offlineQueue.discardCloudEntries(ownerId);
}
