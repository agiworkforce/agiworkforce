import { api } from '@/services/api';
import { offlineQueue } from '@/services/offlineQueue';
import {
  deleteAllArchivedConversations,
  deleteAllConversations,
  deleteArchivedConversation,
} from '@/src/features/archived-chats/service';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
  captureCloudAccountEpoch,
  type CloudAccountEpoch,
} from '@/src/features/auth/services/cloudAccountSession';

jest.mock('@/services/api', () => ({
  api: { get: jest.fn(), put: jest.fn(), delete: jest.fn(), post: jest.fn() },
}));
jest.mock('@/lib/mmkv', () => {
  const values = new Map<string, string>();
  return {
    whenMmkvReady: jest.fn((cb: () => void) => cb()),
    rehydrateWhenMmkvReady: jest.fn(),
    storage: {
      getString: (key: string) => values.get(key),
      set: (key: string, value: string) => values.set(key, value),
      delete: (key: string) => values.delete(key),
    },
    mmkvStorage: {
      getItem: jest.fn().mockReturnValue(null),
      setItem: jest.fn(),
      removeItem: jest.fn(),
    },
  };
});

const OWNER = 'archived-outbox-owner';

function archivedRow(id: string) {
  return {
    id,
    title: `Archived ${id}`,
    model: null,
    project_id: null,
    pinned: false,
    starred: false,
    archived: true,
    is_temporary: false,
    created_at: '2026-12-13T00:00:00.000Z',
    updated_at: '2026-12-13T00:00:00.000Z',
  };
}

function queue(conversationId: string, ownerId = OWNER) {
  if (ownerId !== OWNER) activateCloudAccount(ownerId);
  const entry = offlineQueue.enqueue({
    conversationId,
    content: `unsent in ${conversationId}`,
    model: 'fixture-outbox-model',
    provenance: { scope: 'cloud', ownerId },
  });
  if (ownerId !== OWNER) {
    activateCloudAccount(OWNER);
    account = captureCloudAccountEpoch()!;
  }
  return entry;
}

function queuedChats(): string[] {
  return offlineQueue.getQueue().map((entry) => entry.conversationId);
}

let account: CloudAccountEpoch;
beforeEach(() => {
  jest.mocked(api.get).mockReset();
  jest.mocked(api.delete).mockReset();
  jest.mocked(api.post).mockReset();
  offlineQueue.clear();
  __resetCloudAccountSessionForTests();
  activateCloudAccount(OWNER);
  const captured = captureCloudAccountEpoch();
  if (!captured) throw new Error('Missing fixture account');
  account = captured;
});

afterEach(() => offlineQueue.clear());

describe('deleting archived chats takes their unsent prompts with them', () => {
  it('drops the prompts of the one archived chat deleted', async () => {
    queue('archived-a');
    queue('kept');
    jest.mocked(api.delete).mockResolvedValueOnce({ success: true });

    await deleteArchivedConversation('archived-a', account);

    expect(queuedChats()).toEqual(['kept']);
  });

  it('keeps the prompts when Cloud refuses the delete', async () => {
    queue('archived-a');
    jest.mocked(api.delete).mockRejectedValueOnce(new Error('offline'));

    await expect(deleteArchivedConversation('archived-a', account)).rejects.toThrow('offline');

    expect(queuedChats()).toEqual(['archived-a']);
  });

  it('drops the prompts of every archived chat, read page by page before the delete', async () => {
    queue('archived-a');
    queue('archived-b');
    queue('active');
    jest
      .mocked(api.get)
      .mockResolvedValueOnce({
        conversations: [archivedRow('archived-a')],
        hasMore: true,
        nextOffset: 1,
      })
      .mockResolvedValueOnce({
        conversations: [archivedRow('archived-b')],
        hasMore: false,
        nextOffset: 2,
      });
    jest
      .mocked(api.post)
      .mockResolvedValueOnce({ success: true, action: 'delete_archived', affectedCount: 2 });

    await expect(deleteAllArchivedConversations(account)).resolves.toBe(2);

    expect(api.get).toHaveBeenCalledTimes(2);
    expect(queuedChats()).toEqual(['active']);
  });

  it('asks for no list when nothing of the account is waiting to send', async () => {
    queue('other-chat', 'someone-else');
    jest
      .mocked(api.post)
      .mockResolvedValueOnce({ success: true, action: 'delete_archived', affectedCount: 3 });

    await deleteAllArchivedConversations(account);

    expect(api.get).not.toHaveBeenCalled();
    expect(queuedChats()).toEqual(['other-chat']);
  });

  it('keeps every prompt when the bulk delete fails', async () => {
    queue('archived-a');
    jest.mocked(api.get).mockResolvedValueOnce({
      conversations: [archivedRow('archived-a')],
      hasMore: false,
      nextOffset: 1,
    });
    jest.mocked(api.post).mockRejectedValueOnce(new Error('offline'));

    await expect(deleteAllArchivedConversations(account)).rejects.toThrow('offline');

    expect(queuedChats()).toEqual(['archived-a']);
  });
});

it("deleting every chat drops only this account's Cloud prompts", async () => {
  queue('a');
  queue('b', 'someone-else');
  jest
    .mocked(api.post)
    .mockResolvedValueOnce({ success: true, action: 'delete_all', affectedCount: 1 });

  await deleteAllConversations(account);

  expect(queuedChats()).toEqual(['b']);
});
