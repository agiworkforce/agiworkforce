import type { ChatMessage } from '../types/chat';
import { ChatSyncPushRequestSchema } from '@agiworkforce/cloud-contracts';

jest.mock('../lib/mmkv', () => ({
  whenMmkvReady: jest.fn((cb: () => void) => cb()),
  rehydrateWhenMmkvReady: jest.fn(),
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
  storage: {
    getString: jest.fn().mockReturnValue(undefined),
    set: jest.fn(),
    delete: jest.fn(),
  },
}));

jest.mock('../services/api', () => ({
  api: { get: jest.fn(), post: jest.fn() },
}));

import { api } from '../services/api';
import { ApiHttpError } from '../services/apiErrors';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '../stores/chat/cloudSyncStateStore';
import { useArtifactStore } from '../src/features/artifacts/store';
import {
  CHAT_PUSH_CONVERSATIONS_MAX,
  CHAT_PUSH_MESSAGES_MAX,
  __resetCloudSyncQuarantineForTests,
  markConversationForSync,
  markMessageForSync,
  syncNow,
} from '../services/cloudSyncEngine';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

const mockGet = api.get as jest.MockedFunction<typeof api.get>;
const mockPost = api.post as jest.MockedFunction<typeof api.post>;

const T = '2026-06-20T00:00:00.000Z';

interface PushBody {
  conversations: Array<{ id: string }>;
  messages: Array<{ id: string }>;
}

const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

function acknowledge(body: PushBody) {
  return {
    protocolVersion: 2,
    applied: {
      conversations: body.conversations.map((c) => ({ id: c.id, server_version: '1' })),
      messages: body.messages.map((m) => ({ id: m.id, server_version: '1' })),
      artifacts: [],
    },
    conflicts: { conversations: [], messages: [], artifacts: [] },
    cursor: '1',
  };
}

function pushBodies(): PushBody[] {
  return mockPost.mock.calls
    .filter(([path]) => path === '/api/chat/sync')
    .map(([, body]) => body as PushBody);
}

function pullCalls(): number {
  return mockGet.mock.calls.filter(([path]) => String(path).startsWith('/api/chat/sync')).length;
}

function seedConversation(id: string): void {
  useChatCloudMessageStore.getState().addCloudConversation({
    id,
    title: `Chat ${id}`,
    createdAt: T,
    updatedAt: T,
    messageCount: 0,
    pinned: false,
  });
}

function seedMessages(conversationId: string, ids: string[]): void {
  useChatCloudMessageStore.getState().setCloudMessages(
    conversationId,
    ids.map((id) => ({ id, role: 'user', content: `body ${id}`, createdAt: T }) as ChatMessage),
  );
}

function refuse(status: number, message: string): ApiHttpError {
  return new ApiHttpError(message, status);
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetCloudSyncQuarantineForTests();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('push-batching-user');
  useCloudSyncStateStore.getState().reset();
  useChatCloudMessageStore.getState().clearCloudData();
  useArtifactStore.getState().clearArtifacts();
  useArtifactStore.getState().clearCloudArtifacts();
  useChatAppModeStore.getState().setAppMode('cloud');
  mockGet.mockImplementation((async (path: string) => {
    if (path.startsWith('/api/memory/sync')) return { memories: [], cursor: '0', hasMore: false };
    if (path.startsWith('/api/projects/sync')) return { projects: [], cursor: '0', hasMore: false };
    if (path.startsWith('/api/settings/sync')) return { settings: {}, cursor: '0', hasMore: false };
    return { conversations: [], messages: [], artifacts: [], cursor: '0', hasMore: false };
  }) as never);
  mockPost.mockImplementation((async (_path: string, body: PushBody) =>
    acknowledge(body)) as never);
});

describe('MOB-SYNC-PUSH-HEAD-OF-LINE-01, push batching', () => {
  it('splits an oversized dirty set into requests the contract accepts, conversations first', async () => {
    const conversationIds = Array.from({ length: CHAT_PUSH_CONVERSATIONS_MAX + 1 }, (_, i) =>
      uuid(i + 1),
    );
    const messageIds = Array.from({ length: CHAT_PUSH_MESSAGES_MAX + 1 }, (_, i) =>
      uuid(10_000 + i),
    );
    for (const id of conversationIds) {
      seedConversation(id);
      markConversationForSync(id);
    }
    const owner = conversationIds[0] as string;
    seedMessages(owner, messageIds);
    for (const id of messageIds) markMessageForSync(owner, id);

    await syncNow();

    const bodies = pushBodies();
    expect(bodies.map((b) => [b.conversations.length, b.messages.length])).toEqual([
      [CHAT_PUSH_CONVERSATIONS_MAX, 0],
      [1, CHAT_PUSH_MESSAGES_MAX],
      [0, 1],
    ]);
    for (const body of bodies) {
      expect(ChatSyncPushRequestSchema.safeParse(body).success).toBe(true);
    }
    const sync = useCloudSyncStateStore.getState();
    expect(sync.dirtyConversationIds).toEqual([]);
    expect(sync.dirtyMessages).toEqual([]);
    expect(sync.status).toBe('idle');
  });

  it('keeps a within-limit dirty set as one request', async () => {
    seedConversation(uuid(1));
    seedMessages(uuid(1), [uuid(2), uuid(3)]);
    markConversationForSync(uuid(1));
    markMessageForSync(uuid(1), uuid(2));
    markMessageForSync(uuid(1), uuid(3));

    await syncNow();

    expect(pushBodies()).toHaveLength(1);
  });
});

describe('MOB-SYNC-PUSH-HEAD-OF-LINE-01, a refused item', () => {
  const POISON = uuid(4);

  function seedFiveMessages(): string[] {
    const ids = [uuid(2), uuid(3), POISON, uuid(5), uuid(6)];
    seedConversation(uuid(1));
    seedMessages(uuid(1), ids);
    markConversationForSync(uuid(1));
    for (const id of ids) markMessageForSync(uuid(1), id);
    return ids;
  }

  function refusePoison(): void {
    mockPost.mockImplementation((async (_path: string, body: PushBody) => {
      if (body.messages.some((m) => m.id === POISON)) throw refuse(400, 'Invalid sync payload');
      return acknowledge(body);
    }) as never);
  }

  it('isolates the refused item, settles the rest and still pulls', async () => {
    seedFiveMessages();
    refusePoison();

    await syncNow();

    const sync = useCloudSyncStateStore.getState();
    expect(sync.dirtyMessages).toEqual([{ conversationId: uuid(1), messageId: POISON }]);
    expect(sync.dirtyConversationIds).toEqual([]);
    expect(pullCalls()).toBe(1);
    expect(sync.status).toBe('error');
    expect(sync.lastError).toContain('Invalid sync payload');
  });

  it('does not send an unchanged refused item again, and sends it once it is edited', async () => {
    seedFiveMessages();
    refusePoison();
    await syncNow();
    const postsAfterFirstCycle = mockPost.mock.calls.length;

    await syncNow();

    expect(mockPost.mock.calls.length).toBe(postsAfterFirstCycle);
    expect(useCloudSyncStateStore.getState().status).toBe('error');

    useChatCloudMessageStore
      .getState()
      .setCloudMessages(uuid(1), [
        { id: POISON, role: 'user', content: 'edited', createdAt: T } as ChatMessage,
      ]);
    markMessageForSync(uuid(1), POISON);
    mockPost.mockImplementation((async (_path: string, body: PushBody) =>
      acknowledge(body)) as never);

    await syncNow();

    expect(
      pushBodies()
        .at(-1)
        ?.messages.map((m) => m.id),
    ).toEqual([POISON]);
    expect(useCloudSyncStateStore.getState().dirtyMessages).toEqual([]);
    expect(useCloudSyncStateStore.getState().status).toBe('idle');
  });
});

describe('MOB-SYNC-PUSH-HEAD-OF-LINE-01, when a refusal is about the item and when it is not', () => {
  const POISON_CONVERSATION = uuid(1);
  const GOOD_MESSAGE = uuid(2);

  function seedOneConversationAndOneMessage(): void {
    seedConversation(POISON_CONVERSATION);
    seedConversation(uuid(9));
    seedMessages(uuid(9), [GOOD_MESSAGE]);
    markConversationForSync(POISON_CONVERSATION);
    markMessageForSync(uuid(9), GOOD_MESSAGE);
  }

  function refuseThePoisonConversationOnly(): void {
    mockPost.mockImplementation((async (_path: string, body: PushBody) => {
      if (body.conversations.some((c) => c.id === POISON_CONVERSATION)) {
        throw refuse(400, 'Invalid sync payload');
      }
      return acknowledge(body);
    }) as never);
  }

  it('sends a lone refused item again next cycle while no other request was accepted', async () => {
    seedConversation(POISON_CONVERSATION);
    markConversationForSync(POISON_CONVERSATION);
    mockPost.mockRejectedValue(refuse(400, 'Sync protocol is not readable'));

    await syncNow();
    const postsAfterFirstCycle = pushBodies().length;
    await syncNow();

    expect(postsAfterFirstCycle).toBe(1);
    expect(pushBodies()).toHaveLength(2);
    expect(useCloudSyncStateStore.getState().dirtyConversationIds).toEqual([POISON_CONVERSATION]);

    mockPost.mockImplementation((async (_path: string, body: PushBody) =>
      acknowledge(body)) as never);
    await syncNow();

    expect(useCloudSyncStateStore.getState().dirtyConversationIds).toEqual([]);
    expect(useCloudSyncStateStore.getState().status).toBe('idle');
  });

  it('holds a lone refused item back when a request sent after it was accepted', async () => {
    seedOneConversationAndOneMessage();
    refuseThePoisonConversationOnly();

    await syncNow();
    const postsAfterFirstCycle = pushBodies().length;
    await syncNow();

    const sync = useCloudSyncStateStore.getState();
    expect(sync.dirtyMessages).toEqual([]);
    expect(sync.dirtyConversationIds).toEqual([POISON_CONVERSATION]);
    expect(pushBodies()).toHaveLength(postsAfterFirstCycle);
  });

  it('sends a held item again once the hold has lapsed', async () => {
    const now = jest.spyOn(Date, 'now');
    try {
      now.mockReturnValue(1_000_000);
      seedOneConversationAndOneMessage();
      refuseThePoisonConversationOnly();
      await syncNow();
      const postsAfterFirstCycle = pushBodies().length;

      now.mockReturnValue(1_000_000 + 9 * 60_000);
      await syncNow();
      expect(pushBodies()).toHaveLength(postsAfterFirstCycle);

      now.mockReturnValue(1_000_000 + 10 * 60_000 + 1);
      await syncNow();
      const resent = pushBodies().slice(postsAfterFirstCycle);
      expect(resent.flatMap((body) => body.conversations.map((c) => c.id))).toContain(
        POISON_CONVERSATION,
      );
    } finally {
      now.mockRestore();
    }
  });
});

describe('MOB-SYNC-PUSH-HEAD-OF-LINE-01, a refused push', () => {
  it('still pulls when the whole push is refused, such as the Free daily write allowance', async () => {
    seedConversation(uuid(1));
    seedMessages(uuid(1), [uuid(2)]);
    markMessageForSync(uuid(1), uuid(2));
    mockPost.mockRejectedValue(refuse(429, 'Daily message allowance reached'));

    await syncNow();

    expect(pullCalls()).toBe(1);
    expect(pushBodies()).toHaveLength(1);
    const sync = useCloudSyncStateStore.getState();
    expect(sync.dirtyMessages).toEqual([{ conversationId: uuid(1), messageId: uuid(2) }]);
    expect(sync.status).toBe('error');
    expect(sync.lastError).toContain('Daily message allowance reached');
  });

  it('keeps what an earlier request settled when a later request is refused', async () => {
    const conversationIds = Array.from({ length: CHAT_PUSH_CONVERSATIONS_MAX + 1 }, (_, i) =>
      uuid(i + 1),
    );
    for (const id of conversationIds) {
      seedConversation(id);
      markConversationForSync(id);
    }
    mockPost
      .mockImplementationOnce((async (_path: string, body: PushBody) => acknowledge(body)) as never)
      .mockRejectedValueOnce(refuse(429, 'Daily conversation allowance reached'));

    await syncNow();

    expect(pushBodies()).toHaveLength(2);
    expect(useCloudSyncStateStore.getState().dirtyConversationIds).toEqual([
      conversationIds[CHAT_PUSH_CONVERSATIONS_MAX],
    ]);
    expect(pullCalls()).toBe(1);
  });
});

describe('MOB-SYNC-PUSH-HEAD-OF-LINE-01, a refusal of the whole request', () => {
  it('stops bisecting after a bounded number of requests and still pulls', async () => {
    const messageIds = Array.from({ length: 200 }, (_, i) => uuid(100 + i));
    seedConversation(uuid(1));
    seedMessages(uuid(1), messageIds);
    markConversationForSync(uuid(1));
    for (const id of messageIds) markMessageForSync(uuid(1), id);
    mockPost.mockRejectedValue(refuse(400, 'Sync protocol is not readable'));

    await syncNow();

    expect(pushBodies().length).toBeLessThanOrEqual(25);
    expect(pullCalls()).toBe(1);
    expect(useCloudSyncStateStore.getState().dirtyMessages).toHaveLength(200);
    expect(useCloudSyncStateStore.getState().status).toBe('error');
  });
});
