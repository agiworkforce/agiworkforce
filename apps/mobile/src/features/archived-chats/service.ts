import { z } from 'zod';
import {
  MANAGED_CLOUD_CHAT_DEFAULT_PAGE_SIZE,
  ManagedCloudConversationListResponseSchema,
  ManagedCloudDeleteConversationResponseSchema,
  ManagedCloudUpdateConversationResponseSchema,
  managedCloudConversationPath,
  normalizeManagedCloudConversation,
} from '@agiworkforce/cloud-contracts';

import { api } from '@/services/api';
import {
  assertCloudAccountEpochCurrent,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';

const PAGE_SIZE = MANAGED_CLOUD_CHAT_DEFAULT_PAGE_SIZE;

// Required on use: the queue restores itself from storage when first loaded.
function offlineOutbox() {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return (require('@/services/offlineQueue') as typeof import('@/services/offlineQueue'))
    .offlineQueue;
}

function hasUnsentCloudPrompts(ownerId: string): boolean {
  return offlineOutbox()
    .getQueue()
    .some((entry) => entry.provenance.scope === 'cloud' && entry.provenance.ownerId === ownerId);
}

const BULK_CONVERSATION_ACTIONS = ['archive_all', 'delete_all', 'delete_archived'] as const;

type BulkConversationAction = (typeof BULK_CONVERSATION_ACTIONS)[number];

const BulkConversationResponseSchema = z.object({
  success: z.literal(true),
  action: z.enum(BULK_CONVERSATION_ACTIONS),
  affectedCount: z.number().int().nonnegative(),
});

async function postBulkConversationAction(
  action: BulkConversationAction,
  account: CloudAccountEpoch,
  signal?: AbortSignal,
): Promise<number> {
  assertCloudAccountEpochCurrent(account);
  const response = await api.post<unknown>(
    '/api/chat/conversations/bulk',
    { action },
    { accountEpoch: account, ...(signal ? { signal } : {}) },
  );
  assertCloudAccountEpochCurrent(account);
  const data = BulkConversationResponseSchema.parse(response);
  return data.affectedCount;
}

export interface ArchivedConversation {
  id: string;
  title: string;
  updatedAt: string;
}

export interface ArchivedConversationPage {
  conversations: ArchivedConversation[];
  hasMore: boolean;
  nextOffset: number;
}

export async function fetchArchivedConversations(
  offset: number,
  account: CloudAccountEpoch,
  signal?: AbortSignal,
  query = '',
): Promise<ArchivedConversationPage> {
  assertCloudAccountEpochCurrent(account);
  const params = new URLSearchParams({
    archived: 'only',
    limit: String(PAGE_SIZE),
    offset: String(Math.max(0, offset)),
  });
  const title = query.trim();
  if (title) params.set('q', title);
  const data = ManagedCloudConversationListResponseSchema.parse(
    await api.get<unknown>(`/api/chat/conversations?${params.toString()}`, {
      accountEpoch: account,
      ...(signal ? { signal } : {}),
    }),
  );

  assertCloudAccountEpochCurrent(account);
  return {
    conversations: data.conversations.map((wire) => {
      const conversation = normalizeManagedCloudConversation(wire);
      return {
        id: conversation.id,
        title: conversation.title,
        updatedAt: conversation.updatedAt,
      };
    }),
    hasMore: data.hasMore,
    nextOffset: data.nextOffset,
  };
}

async function setConversationArchived(
  id: string,
  archived: boolean,
  account: CloudAccountEpoch,
  signal?: AbortSignal,
  repin = false,
): Promise<void> {
  assertCloudAccountEpochCurrent(account);
  const response = await api.put<unknown>(
    managedCloudConversationPath(id),
    repin ? { archived, pinned: true } : { archived },
    { accountEpoch: account, ...(signal ? { signal } : {}) },
  );
  assertCloudAccountEpochCurrent(account);
  ManagedCloudUpdateConversationResponseSchema.parse(response);
}

export async function restoreArchivedConversation(
  id: string,
  account: CloudAccountEpoch,
  signal?: AbortSignal,
  repin = false,
): Promise<void> {
  return setConversationArchived(id, false, account, signal, repin);
}

export async function archiveConversation(id: string, account: CloudAccountEpoch): Promise<void> {
  return setConversationArchived(id, true, account);
}

export async function deleteArchivedConversation(
  id: string,
  account: CloudAccountEpoch,
  signal?: AbortSignal,
): Promise<void> {
  assertCloudAccountEpochCurrent(account);
  const response = await api.delete<unknown>(managedCloudConversationPath(id), {
    accountEpoch: account,
    ...(signal ? { signal } : {}),
  });
  assertCloudAccountEpochCurrent(account);
  ManagedCloudDeleteConversationResponseSchema.parse(response);
  offlineOutbox().discardConversation(id);
}

/** Every archived chat's id, read before they are deleted: the server answers the delete with a count. */
async function archivedConversationIds(
  account: CloudAccountEpoch,
  signal?: AbortSignal,
): Promise<string[]> {
  const ids: string[] = [];
  let offset = 0;
  for (;;) {
    const page = await fetchArchivedConversations(offset, account, signal);
    ids.push(...page.conversations.map((conversation) => conversation.id));
    if (!page.hasMore || page.nextOffset <= offset) return ids;
    offset = page.nextOffset;
  }
}

/** Deleting a chat takes its unsent prompts with it; archiving one keeps them. */
export async function deleteAllArchivedConversations(
  account: CloudAccountEpoch,
  signal?: AbortSignal,
): Promise<number> {
  assertCloudAccountEpochCurrent(account);
  const archivedIds = hasUnsentCloudPrompts(account.ownerId)
    ? await archivedConversationIds(account, signal)
    : [];
  const deleted = await postBulkConversationAction('delete_archived', account, signal);
  for (const id of archivedIds) offlineOutbox().discardConversation(id);
  return deleted;
}

export async function archiveAllConversations(
  account: CloudAccountEpoch,
  signal?: AbortSignal,
): Promise<number> {
  return postBulkConversationAction('archive_all', account, signal);
}

export async function deleteAllConversations(
  account: CloudAccountEpoch,
  signal?: AbortSignal,
): Promise<number> {
  const deleted = await postBulkConversationAction('delete_all', account, signal);
  offlineOutbox().discardCloudEntries(account.ownerId);
  return deleted;
}
