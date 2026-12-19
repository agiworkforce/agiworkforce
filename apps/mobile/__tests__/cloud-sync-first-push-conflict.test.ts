import type { ChatMessage } from '../types/chat';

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
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '../stores/chat/cloudSyncStateStore';
import { useArtifactStore } from '../src/features/artifacts/store';
import {
  __resetCloudSyncQuarantineForTests,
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
const CONVERSATION = '00000000-0000-4000-8000-000000000001';
const ANSWER = '00000000-0000-4000-8000-000000000002';

interface PushedMessage {
  id: string;
  content: string;
  baseVersion: string;
  metadata: Record<string, unknown> | null;
}

const PHONE_METADATA = {
  requestedModel: 'auto',
  resolvedModel: 'model-a',
  routingReason: 'quality',
  thinkingDuration: 4,
  webSearchRequested: true,
};

function serverRow(extra: Record<string, unknown> = {}) {
  return {
    id: ANSWER,
    conversation_id: CONVERSATION,
    role: 'assistant' as const,
    content: 'The full answer.',
    model: 'model-a',
    provider: 'provider-a',
    input_tokens: 3,
    output_tokens: 5,
    metadata: { finishReason: 'stop', serverPersisted: true, requestId: 'req-1' },
    created_at: T,
    updated_at: T,
    deleted_at: null,
    server_version: '3',
    ...extra,
  };
}

function conflictResponse(current: ReturnType<typeof serverRow>) {
  return {
    protocolVersion: 2,
    applied: { conversations: [], messages: [], artifacts: [] },
    conflicts: { conversations: [], messages: [{ id: ANSWER, current }], artifacts: [] },
    cursor: '3',
  } as never;
}

function pushedMessages(): PushedMessage[] {
  return mockPost.mock.calls
    .filter(([path]) => path === '/api/chat/sync')
    .flatMap(([, body]) => (body as { messages: PushedMessage[] }).messages);
}

function seedTurn(localAnswer: Partial<ChatMessage>): void {
  useChatCloudMessageStore.getState().addCloudConversation({
    id: CONVERSATION,
    title: 'Chat',
    createdAt: T,
    updatedAt: T,
    messageCount: 1,
    pinned: false,
  });
  useChatCloudMessageStore.getState().setCloudMessages(CONVERSATION, [
    {
      id: ANSWER,
      role: 'assistant',
      content: 'The full answer.',
      createdAt: T,
      ...localAnswer,
    } as ChatMessage,
  ]);
  markMessageForSync(CONVERSATION, ANSWER);
}

function localAnswer(): ChatMessage | undefined {
  return useChatCloudMessageStore.getState().messages[CONVERSATION]?.find((m) => m.id === ANSWER);
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetCloudSyncQuarantineForTests();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('first-push-conflict-user');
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
});

describe('MOBILE-CLOUD-TURN-PERSISTENCE-01, the phone push after the server wrote the turn', () => {
  it('keeps the phone metadata of a finished answer the server already stored, and sends it next', async () => {
    seedTurn({ metadata: { ...PHONE_METADATA, finishReason: 'stop' } });
    mockPost
      .mockImplementationOnce((async () => conflictResponse(serverRow())) as never)
      .mockImplementation((async (_path: string, body: { messages: PushedMessage[] }) => ({
        protocolVersion: 2,
        applied: {
          conversations: [],
          messages: body.messages.map((m) => ({ id: m.id, server_version: '4' })),
          artifacts: [],
        },
        conflicts: { conversations: [], messages: [], artifacts: [] },
        cursor: '4',
      })) as never);

    await syncNow();
    expect(localAnswer()).toMatchObject({
      serverVersion: '3',
      metadata: { ...PHONE_METADATA, finishReason: 'stop' },
    });
    expect(useCloudSyncStateStore.getState().dirtyMessages).toHaveLength(1);
    await syncNow();

    expect(localAnswer()).toMatchObject({
      content: 'The full answer.',
      serverVersion: '4',
      metadata: {
        ...PHONE_METADATA,
        finishReason: 'stop',
        serverPersisted: true,
        requestId: 'req-1',
      },
    });
    const sent = pushedMessages();
    expect(sent).toHaveLength(2);
    expect(sent[0]).toMatchObject({ baseVersion: '0' });
    expect(sent[1]).toMatchObject({
      baseVersion: '3',
      content: 'The full answer.',
      metadata: {
        ...PHONE_METADATA,
        finishReason: 'stop',
        serverPersisted: true,
        requestId: 'req-1',
      },
    });
    expect(useCloudSyncStateStore.getState().dirtyMessages).toEqual([]);
  });

  it('keeps the server text when the phone and the server differ, and still keeps the phone metadata', async () => {
    seedTurn({ content: 'phone text', metadata: { ...PHONE_METADATA, finishReason: 'stop' } });
    mockPost.mockImplementationOnce((async () =>
      conflictResponse(serverRow({ content: 'server text' }))) as never);

    await syncNow();

    expect(localAnswer()).toMatchObject({
      content: 'server text',
      serverVersion: '3',
      metadata: { ...PHONE_METADATA, finishReason: 'stop' },
    });
    expect(useCloudSyncStateStore.getState().dirtyMessages).toContainEqual({
      conversationId: CONVERSATION,
      messageId: ANSWER,
    });
  });

  it.each([
    ['an interrupted turn', { finishReason: 'stopped' }],
    ['a failed stream', { finishReason: 'stop', streamError: { code: 'upstream', message: 'x' } }],
    ['a turn that never recorded how it ended', {}],
  ])('adopts the server row for %s, which may hold the complete reply', async (_name, ending) => {
    seedTurn({ content: 'The full', metadata: { ...PHONE_METADATA, ...ending } });
    mockPost.mockImplementationOnce((async () => conflictResponse(serverRow())) as never);

    await syncNow();

    expect(localAnswer()).toMatchObject({
      content: 'The full answer.',
      serverVersion: '3',
      metadata: { finishReason: 'stop' },
    });
    expect(useCloudSyncStateStore.getState().dirtyMessages).toEqual([]);
    expect(pushedMessages()).toHaveLength(1);
  });
});
