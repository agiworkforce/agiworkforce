import { Alert } from 'react-native';

jest.mock('../lib/mmkv', () => {
  const values = new Map<string, string>();
  return {
    __values: values,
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
jest.mock('../services/api', () => ({
  api: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
}));
jest.mock('../services/managedCloudChat', () => ({
  managedCloudChat: {
    listConversations: jest.fn(),
    createConversation: jest.fn(),
    getConversation: jest.fn(),
    updateConversation: jest.fn(),
    deleteConversation: jest.fn(),
  },
}));

import NetInfo from '@react-native-community/netinfo';
import { managedCloudChat } from '../services/managedCloudChat';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const mockStorage: Map<string, string> = require('../lib/mmkv').__values;
import { offlineQueue } from '../services/offlineQueue';
import { OFFLINE_DELETE_MESSAGE, useChatMessageStore } from '../stores/chat/chatMessageStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import {
  activateCloudAccount,
  invalidateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

const OWNER = 'outbox-owner';
const T = '2026-12-13T00:00:00.000Z';

function seedCloud(id: string): void {
  useChatCloudMessageStore.getState().addCloudConversation({
    id,
    title: `Chat ${id}`,
    createdAt: T,
    updatedAt: T,
    messageCount: 0,
    pinned: false,
  });
}

function queue(conversationId: string, content: string) {
  return offlineQueue.enqueue({
    conversationId,
    content,
    model: 'fixture-outbox-model',
    provenance: { scope: 'cloud', ownerId: OWNER },
  });
}

beforeEach(() => {
  mockStorage.clear();
  offlineQueue.clear();
  invalidateCloudAccount();
  activateCloudAccount(OWNER);
  useChatCloudMessageStore.getState().clearCloudData();
  useChatMessageStore.setState({ conversations: [], messages: {}, currentConversationId: null });
  useChatAppModeStore.getState().setAppMode('cloud');
  jest.spyOn(Alert, 'alert').mockImplementation(() => undefined as never);
});

afterEach(() => {
  offlineQueue.clear();
  jest.restoreAllMocks();
});

describe('deleting a chat with unsent offline prompts', () => {
  it('removes the prompts so reconnecting never sends them into a deleted chat', async () => {
    seedCloud('deleted');
    seedCloud('kept');
    queue('deleted', 'first unsent');
    queue('deleted', 'second unsent');
    const kept = queue('kept', 'still wanted');
    (managedCloudChat.deleteConversation as jest.Mock).mockResolvedValueOnce(undefined);

    await expect(useChatMessageStore.getState().deleteConversation('deleted')).resolves.toBe(true);

    expect(offlineQueue.getQueue().map((entry) => entry.id)).toEqual([kept.id]);
    const sent = jest.fn().mockResolvedValue(undefined);
    await offlineQueue.processQueue(sent);
    expect(sent.mock.calls.map(([entry]) => entry.conversationId)).toEqual(['kept']);
  });

  it('names the workspace the chat belongs to, so "not found" there means it is gone', async () => {
    seedCloud('personal-chat');
    useChatCloudMessageStore
      .getState()
      .patchCloudConversation('personal-chat', { organizationId: null });
    const deleteConversation = managedCloudChat.deleteConversation as jest.Mock;
    deleteConversation.mockClear();
    deleteConversation.mockResolvedValueOnce(undefined);

    await expect(useChatMessageStore.getState().deleteConversation('personal-chat')).resolves.toBe(
      true,
    );

    expect(deleteConversation).toHaveBeenCalledWith(
      'personal-chat',
      expect.objectContaining({ organizationId: null }),
    );
  });

  it('keeps the prompts when Cloud did not confirm the delete', async () => {
    seedCloud('still-there');
    const entry = queue('still-there', 'unsent');
    (managedCloudChat.deleteConversation as jest.Mock).mockRejectedValue(new Error('offline'));

    await expect(useChatMessageStore.getState().deleteConversation('still-there')).resolves.toBe(
      false,
    );

    expect(offlineQueue.getQueue()).toEqual([entry]);
  });
});

describe('a reconnect while a chat delete is still waiting on Cloud', () => {
  function pendingDelete() {
    let settle!: (outcome: 'deleted' | 'failed') => void;
    const deleteConversation = managedCloudChat.deleteConversation as jest.Mock;
    deleteConversation.mockImplementationOnce(
      () =>
        new Promise<void>((resolve, reject) => {
          settle = (outcome) => (outcome === 'deleted' ? resolve() : reject(new Error('offline')));
        }),
    );
    return {
      settle: (outcome: 'deleted' | 'failed') => {
        if (outcome === 'failed') deleteConversation.mockRejectedValue(new Error('offline'));
        settle(outcome);
      },
    };
  }

  it('never replays the prompts into the chat being deleted', async () => {
    seedCloud('deleting');
    seedCloud('kept');
    queue('deleting', 'unsent in the deleted chat');
    const kept = queue('kept', 'still wanted');
    const cloud = pendingDelete();

    const deleting = useChatMessageStore.getState().deleteConversation('deleting');
    await Promise.resolve();
    await Promise.resolve();
    const sent = jest.fn().mockResolvedValue(undefined);
    await offlineQueue.processQueue(sent);
    expect(sent.mock.calls.map(([entry]) => entry.conversationId)).toEqual(['kept']);

    cloud.settle('deleted');
    await expect(deleting).resolves.toBe(true);
    expect(offlineQueue.getQueue()).toEqual([]);
    expect(offlineQueue.isHeld('deleting')).toBe(false);
    expect(kept.id).toBeDefined();
  });

  it('puts the prompts back in line when Cloud did not confirm the delete', async () => {
    jest.useFakeTimers();
    try {
      seedCloud('still-there');
      const entry = queue('still-there', 'unsent');
      const cloud = pendingDelete();
      const deleting = useChatMessageStore.getState().deleteConversation('still-there');
      await Promise.resolve();
      await Promise.resolve();
      expect(offlineQueue.isHeld('still-there')).toBe(true);
      const notified = jest.fn();
      const unsubscribe = offlineQueue.subscribe(notified);

      cloud.settle('failed');
      await jest.runAllTimersAsync();
      await expect(deleting).resolves.toBe(false);
      unsubscribe();

      expect(offlineQueue.isHeld('still-there')).toBe(false);
      expect(notified).toHaveBeenCalled();
      const sent = jest.fn().mockResolvedValue(undefined);
      await offlineQueue.processQueue(sent);
      expect(sent.mock.calls.map(([replayed]) => replayed.id)).toEqual([entry.id]);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('deleting a Cloud chat while the phone is offline', () => {
  it('says so at once, keeps the chat and its prompts, and asks Cloud nothing', async () => {
    seedCloud('offline-chat');
    const entry = queue('offline-chat', 'unsent');
    (managedCloudChat.deleteConversation as jest.Mock).mockClear();
    (NetInfo.fetch as jest.Mock).mockResolvedValueOnce({
      isConnected: false,
      isInternetReachable: false,
      type: 'none',
    });

    await expect(useChatMessageStore.getState().deleteConversation('offline-chat')).resolves.toBe(
      false,
    );

    expect(managedCloudChat.deleteConversation).not.toHaveBeenCalled();
    expect(Alert.alert).toHaveBeenCalledWith('Could not delete chat', OFFLINE_DELETE_MESSAGE);
    expect(offlineQueue.getQueue()).toEqual([entry]);
    expect(
      useChatCloudMessageStore.getState().conversations.some((c) => c.id === 'offline-chat'),
    ).toBe(true);
  });
});

describe('deleting every Cloud chat of an account', () => {
  it("drops only that account's unsent Cloud prompts", async () => {
    queue('a', 'unsent in a');
    queue('b', 'unsent in b');
    const local = offlineQueue.enqueue({
      conversationId: 'local-chat',
      content: 'local unsent',
      model: 'fixture-outbox-model',
      provenance: { scope: 'local' },
    });
    invalidateCloudAccount();
    activateCloudAccount('other-owner');
    const otherAccount = offlineQueue.enqueue({
      conversationId: 'c',
      content: 'other account unsent',
      model: 'fixture-outbox-model',
      provenance: { scope: 'cloud', ownerId: 'other-owner' },
    });

    offlineQueue.discardCloudEntries(OWNER);

    expect(offlineQueue.getQueue().map((entry) => entry.id)).toEqual([local.id, otherAccount.id]);
    const saved = JSON.parse(mockStorage.get('offline_queue_v1') ?? '[]') as { id: string }[];
    expect(saved.map((entry) => entry.id)).toEqual([local.id, otherAccount.id]);
  });
});
