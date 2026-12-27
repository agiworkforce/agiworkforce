import { isUuidV7, setUuidV7RandomSource } from '@agiworkforce/utils';

setUuidV7RandomSource((n) => {
  const bytes = new Uint8Array(n);
  for (let i = 0; i < n; i += 1) bytes[i] = (i * 31 + 7) & 0xff;
  return bytes;
});

jest.mock('../services/authSession', () => ({
  getAuthToken: jest.fn(async () => 'test-token'),
  getAuthHeaders: jest.fn(async () => ({})),
  refreshAuthSession: jest.fn(async () => false),
  clearAuthSession: jest.fn(async () => undefined),
  getCurrentUser: jest.fn(async () => null),
  getCurrentUserId: jest.fn(async () => null),
}));

jest.mock('../services/api', () => {
  function MockApiPaywallError(this: { name: string; message: string }, feat: string) {
    this.name = 'ApiPaywallError';
    this.message = `Paywall: ${feat}`;
  }
  MockApiPaywallError.prototype = Object.create(Error.prototype);
  return {
    api: { get: jest.fn(), post: jest.fn(), put: jest.fn(), delete: jest.fn() },
    apiFetch: jest.fn(),
    ApiPaywallError: MockApiPaywallError,
  };
});

jest.mock('../services/llmGate', () => ({
  ...jest.requireActual('../services/llmGate'),
  ensureCloudSendConsent: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../services/streaming', () => ({ streamChat: jest.fn() }));

jest.mock('../services/remoteChatGate', () => {
  class MockRemoteChatDisabledError extends Error {
    readonly code = 'MOBILE_REMOTE_CHAT_DISABLED';
  }
  return {
    getRemoteChatDisabledReason: jest.fn(() => null),
    RemoteChatDisabledError: MockRemoteChatDisabledError,
  };
});

jest.mock('@agiworkforce/local-llm', () => {
  const actual = jest.requireActual('@agiworkforce/local-llm');
  return {
    ...actual,
    localGenerate: jest.fn(),
    getCapabilities: jest.fn().mockResolvedValue({ tier2Available: true, tier3Available: true }),
  };
});

jest.mock('../storage/installedModels', () => ({
  listInstalledModels: jest.fn().mockResolvedValue([]),
  getInstalledModel: jest.fn().mockResolvedValue(null),
  markInstalledModelUsed: jest.fn().mockResolvedValue(undefined),
}));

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

import {
  ManagedCloudChatHttpError,
  managedCloudConversationBranchesPath,
} from '@agiworkforce/cloud-contracts';
import { api } from '../services/api';
import { managedCloudChat } from '../services/managedCloudChat';
import { toUserMessage } from '../services/userMessage';
import { useCloudProjectStore } from '../stores/projects/cloudProjectStore';
import { streamChat, type StreamCallbacks } from '../services/streaming';
import { useChatExecutionStore } from '../stores/chat/chatExecutionStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '../stores/chat/cloudSyncStateStore';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { PROJECT_UNAVAILABLE_MESSAGE, useChatMessageStore } from '../stores/chat/chatMessageStore';
import { useChatStore } from '../stores/chatStore';
import type { ChatMessage } from '../types/chat';
import {
  requireLocalModel,
  requireAutoMode,
  requireMediaSlotModel,
  requireFreeMobileCloudModel,
  requireMobileCloudModel,
} from '../test-utils/modelFixtures';
import { startCloudSyncLoop, stopCloudSyncLoop, syncNow } from '../services/cloudSyncEngine';
import { AppState, type AppStateStatus } from 'react-native';
import { useAuthStore } from '../src/features/auth/store';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

const mockStreamChat = streamChat as jest.MockedFunction<typeof streamChat>;
const mockGet = api.get as jest.MockedFunction<typeof api.get>;
const mockPost = api.post as jest.MockedFunction<typeof api.post>;
const CONV_ID = '0190a000-0000-7000-8000-000000000001';
const CLOUD_MODEL = requireFreeMobileCloudModel().id;
const LOCAL_MODEL = requireLocalModel().id;
const IMAGE_MODEL = requireMediaSlotModel('image').id;
const AUTO_MODEL = requireAutoMode().id;

function streamReplies(text: string) {
  mockStreamChat.mockImplementation(async (_body, callbacks: StreamCallbacks) => {
    callbacks.onDelta({ content: text });
    callbacks.onDone();
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('cloud-sync-wiring-user');
  useAuthStore.setState({
    clerkUserId: 'cloud-sync-wiring-user',
    isClerkLoaded: true,
    isClerkSignedIn: true,
  });
  useCloudSyncStateStore.getState().reset();
  useChatCloudMessageStore.getState().clearCloudData();
  useChatMessageStore.setState({ conversations: [], messages: {} });
  useChatAppModeStore.getState().setAppMode('local');
  mockGet.mockImplementation((async (path: string) => {
    if (path.startsWith('/api/memory/sync')) return { memories: [], cursor: '0', hasMore: false };
    if (path.startsWith('/api/projects/sync')) return { projects: [], cursor: '0', hasMore: false };
    if (path.startsWith('/api/settings/sync')) return { settings: {}, cursor: '0', hasMore: false };
    return { conversations: [], messages: [], artifacts: [], cursor: '0', hasMore: false };
  }) as never);
  mockPost.mockImplementation((async (
    _p: string,
    body: { conversations?: Array<{ id: string }>; messages?: Array<{ id: string }> },
  ) => ({
    protocolVersion: 2,
    applied: {
      conversations: (body?.conversations ?? []).map((c) => ({ id: c.id, server_version: '1' })),
      messages: (body?.messages ?? []).map((m) => ({ id: m.id, server_version: '1' })),
      artifacts: [],
    },
    conflicts: { conversations: [], messages: [], artifacts: [] },
    cursor: '1',
  })) as never);
});

describe('cloud repository authority', () => {
  it('pauses periodic database-backed sync in the background and resumes on foreground', async () => {
    jest.useFakeTimers();
    const previous = Object.getOwnPropertyDescriptor(AppState, 'currentState');
    let resume: ((state: AppStateStatus) => void) | null = null;
    const remove = jest.fn();
    const subscription = jest
      .spyOn(AppState, 'addEventListener')
      .mockImplementation((_event, listener) => {
        resume = listener as (state: AppStateStatus) => void;
        return { remove };
      });
    try {
      Object.defineProperty(AppState, 'currentState', {
        configurable: true,
        writable: true,
        value: 'background',
      });
      useChatAppModeStore.getState().setAppMode('cloud');
      startCloudSyncLoop(1_000);
      await jest.advanceTimersByTimeAsync(5_000);
      expect(mockGet).not.toHaveBeenCalled();
      AppState.currentState = 'active';
      (resume as ((state: AppStateStatus) => void) | null)?.('active');
      await jest.advanceTimersByTimeAsync(0);
      expect(mockGet).toHaveBeenCalled();
      stopCloudSyncLoop();
      expect(remove).toHaveBeenCalledTimes(1);
    } finally {
      stopCloudSyncLoop();
      subscription.mockRestore();
      if (previous) Object.defineProperty(AppState, 'currentState', previous);
      jest.useRealTimers();
    }
  });

  it('ignores legacy Local residue for a Cloud-owned conversation', () => {
    const userMsg: ChatMessage = {
      id: 'msg-user-1',
      conversationId: CONV_ID,
      role: 'user',
      content: 'hi there',
      createdAt: '2026-01-01T00:00:00.000Z',
    };
    const assistantInFlight: ChatMessage = {
      id: 'msg-asst-1',
      conversationId: CONV_ID,
      role: 'assistant',
      content: '',
      isStreaming: true,
      createdAt: '2026-01-01T00:00:01.000Z',
    };

    useChatCloudMessageStore.getState().addCloudConversation({
      id: CONV_ID,
      title: 'Cloud Chat',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      messageCount: 1,
      pinned: false,
      starred: false,
      archived: false,
      model: CLOUD_MODEL,
      executionMode: 'cloud',
    });
    useChatCloudMessageStore.getState().setCloudMessages(CONV_ID, [userMsg]);

    useChatMessageStore.setState({ messages: { [CONV_ID]: [userMsg, assistantInFlight] } });

    const merged = useChatStore.getState().messages[CONV_ID] ?? [];
    expect(merged.map((m) => m.role)).toEqual(['user']);
    expect(merged.find((m) => m.role === 'assistant')).toBeUndefined();
  });
});

describe('cloud send → sync write-through', () => {
  it('keeps image-generation state and UUIDv7 identities only in the Cloud repository', () => {
    useChatCloudMessageStore.getState().addCloudConversation({
      id: CONV_ID,
      title: 'Cloud Image',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messageCount: 0,
      pinned: false,
      starred: false,
      archived: false,
      model: AUTO_MODEL,
      executionMode: 'cloud',
    });

    const assistantId = useChatStore
      .getState()
      .beginImageGeneration(CONV_ID, 'Create an image', 'a blue observatory', IMAGE_MODEL);
    const inFlightMessages = useChatCloudMessageStore.getState().messages[CONV_ID] ?? [];
    expect(
      useCloudSyncStateStore
        .getState()
        .dirtyMessages.map((ref) => ref.messageId)
        .sort(),
    ).toEqual(inFlightMessages.map((message) => message.id).sort());
    useChatStore.getState().completeImageGeneration(CONV_ID, assistantId, {
      imageUrl: 'https://example.com/observatory.png',
      model: IMAGE_MODEL,
    });

    expect(useChatMessageStore.getState().messages[CONV_ID]).toBeUndefined();
    const cloudMessages = useChatCloudMessageStore.getState().messages[CONV_ID] ?? [];
    expect(cloudMessages).toHaveLength(2);
    for (const message of cloudMessages) expect(isUuidV7(message.id)).toBe(true);
    expect(cloudMessages[1]).toEqual(
      expect.objectContaining({
        id: assistantId,
        type: 'image',
        imageUrl: 'https://example.com/observatory.png',
        imageGenStatus: 'completed',
      }),
    );
    expect(
      useChatCloudMessageStore.getState().conversations.find((c) => c.id === CONV_ID)?.model,
    ).toBe(AUTO_MODEL);
  });

  it('branches a Cloud conversation through the server branch API, like web', async () => {
    useChatCloudMessageStore.getState().addCloudConversation({
      id: CONV_ID,
      title: 'Cloud Source',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messageCount: 1,
      pinned: false,
      starred: false,
      archived: false,
      model: CLOUD_MODEL,
      executionMode: 'cloud',
    });
    useChatCloudMessageStore.getState().setCloudMessages(CONV_ID, [
      {
        id: '0190a000-0000-7000-8000-000000000002',
        conversationId: CONV_ID,
        role: 'user',
        content: 'source message',
        createdAt: new Date().toISOString(),
        model: CLOUD_MODEL,
      },
    ]);
    const BRANCH_ID = '0190a000-0000-7000-8000-0000000000b1';
    mockPost.mockResolvedValueOnce({
      conversation: {
        id: BRANCH_ID,
        title: 'Cloud Source (branch)',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        project_id: null,
        pinned: false,
        starred: false,
        archived: false,
        is_temporary: false,
        model: CLOUD_MODEL,
      },
    });

    const forkId = await useChatStore.getState().forkConversation(CONV_ID, {
      forkPointMessageId: '0190a000-0000-7000-8000-000000000002',
    });

    expect(forkId).toBe(BRANCH_ID);
    const [path, body] = mockPost.mock.calls.at(-1) as [
      string,
      { messageId: string; requestId: string; kind: string },
    ];
    expect(path).toBe(managedCloudConversationBranchesPath(CONV_ID));
    expect(body.messageId).toBe('0190a000-0000-7000-8000-000000000002');
    expect(isUuidV7(body.requestId)).toBe(true);
    expect(body.kind).toBe('branch');
    expect(useChatMessageStore.getState().conversations).toHaveLength(0);
    const branch = useChatCloudMessageStore.getState().conversations.find((c) => c.id === forkId);
    expect(branch?.title).toBe('Cloud Source (branch)');
    expect(branch?.parentConversationId).toBe(CONV_ID);
    expect(branch?.forkPointMessageId).toBe('0190a000-0000-7000-8000-000000000002');
    expect(useChatCloudMessageStore.getState().messages[forkId]).toEqual([]);
  });

  it('drops a project the server no longer has and says so in words a person can act on', async () => {
    const PROJECT_ID = '0190a000-0000-7000-8000-0000000000a9';
    useChatAppModeStore.getState().setAppMode('cloud');
    useCloudProjectStore.getState().upsertCloudProject({
      id: PROJECT_ID,
      name: 'Garden',
      description: null,
      instructions: null,
      color: null,
      isArchived: false,
      metadata: null,
      source: 'web',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      deletedAt: null,
    });
    useCloudProjectStore.getState().setActiveCloudProject(PROJECT_ID);
    const createConversation = jest
      .spyOn(managedCloudChat, 'createConversation')
      .mockRejectedValue(new ManagedCloudChatHttpError('Project not found', 404));

    let thrown: unknown;
    try {
      await useChatStore.getState().createConversation('Tulips', PROJECT_ID);
    } catch (error) {
      thrown = error;
    } finally {
      createConversation.mockRestore();
    }

    const cause = thrown instanceof Error ? thrown.cause : undefined;
    expect(toUserMessage(cause, 'fallback')).toBe(PROJECT_UNAVAILABLE_MESSAGE);
    expect(useCloudProjectStore.getState().activeProjectId).toBeNull();
    useCloudProjectStore.getState().clearCloudProjectData();
  });

  it('names a Cloud branch with the title the person gave it', async () => {
    useChatCloudMessageStore.getState().addCloudConversation({
      id: CONV_ID,
      title: 'Cloud Source',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messageCount: 1,
      pinned: false,
      starred: false,
      archived: false,
      model: CLOUD_MODEL,
      executionMode: 'cloud',
    });
    useChatCloudMessageStore.getState().setCloudMessages(CONV_ID, [
      {
        id: '0190a000-0000-7000-8000-000000000002',
        conversationId: CONV_ID,
        role: 'user',
        content: 'source message',
        createdAt: new Date().toISOString(),
        model: CLOUD_MODEL,
      },
    ]);
    const BRANCH_ID = '0190a000-0000-7000-8000-0000000000b2';
    mockPost.mockResolvedValueOnce({
      conversation: {
        id: BRANCH_ID,
        title: 'Cloud Source (branch)',
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        project_id: null,
        pinned: false,
        starred: false,
        archived: false,
        is_temporary: false,
        model: CLOUD_MODEL,
      },
    });
    const updateConversation = jest
      .spyOn(managedCloudChat, 'updateConversation')
      .mockResolvedValue(undefined as never);

    const forkId = await useChatStore.getState().forkConversation(CONV_ID, {
      forkPointMessageId: '0190a000-0000-7000-8000-000000000002',
      title: '  Spring beds plan  ',
    });
    const updates = updateConversation.mock.calls.slice();
    updateConversation.mockRestore();

    expect(updates).toEqual([[BRANCH_ID, { title: 'Spring beds plan' }]]);
    expect(
      useChatCloudMessageStore.getState().conversations.find((c) => c.id === forkId)?.title,
    ).toBe('Spring beds plan');
  });

  it('writes the finalized turn into the cloud store with UUIDv7 ids and marks it dirty', async () => {
    useChatCloudMessageStore.getState().addCloudConversation({
      id: CONV_ID,
      title: 'Cloud Chat',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messageCount: 0,
      pinned: false,
      starred: false,
      archived: false,
      model: CLOUD_MODEL,
      executionMode: 'cloud',
    });
    streamReplies('Hello from cloud');

    await useChatExecutionStore.getState().sendMessage(CONV_ID, 'hi there', CLOUD_MODEL);

    const cloudMsgs = useChatCloudMessageStore.getState().messages[CONV_ID] ?? [];
    expect(cloudMsgs).toHaveLength(2);
    expect(cloudMsgs.map((m) => m.role)).toEqual(['user', 'assistant']);
    expect(cloudMsgs[0]?.content).toBe('hi there');
    expect(cloudMsgs[1]?.content).toBe('Hello from cloud');
    for (const m of cloudMsgs) expect(isUuidV7(m.id)).toBe(true);

    const sync = useCloudSyncStateStore.getState();
    expect(sync.dirtyConversationIds).toContain(CONV_ID);
    expect(sync.dirtyMessages.map((d) => d.messageId).sort()).toEqual(
      cloudMsgs.map((m) => m.id).sort(),
    );
  });

  it('pushes the queued cloud turn to /api/chat/sync on the next syncNow', async () => {
    useChatCloudMessageStore.getState().addCloudConversation({
      id: CONV_ID,
      title: 'Cloud Chat',
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      messageCount: 0,
      pinned: false,
      starred: false,
      archived: false,
      model: CLOUD_MODEL,
      executionMode: 'cloud',
    });
    streamReplies('Reply');
    await useChatExecutionStore.getState().sendMessage(CONV_ID, 'question', CLOUD_MODEL);

    useChatAppModeStore.getState().setAppMode('cloud');
    await syncNow();

    expect(mockPost).toHaveBeenCalled();
    const chatSyncCall = mockPost.mock.calls.find((c) => (c[0] as string) === '/api/chat/sync') as
      | [
          string,
          { conversations: Array<{ id: string }>; messages: Array<{ id: string; role: string }> },
        ]
      | undefined;
    expect(chatSyncCall).toBeDefined();
    expect(chatSyncCall![1].conversations.map((c) => c.id)).toContain(CONV_ID);
    expect(chatSyncCall![1].messages.map((m) => m.role).sort()).toEqual(['assistant', 'user']);
    expect(useCloudSyncStateStore.getState().dirtyMessages).toHaveLength(0);
  });

  it('does NOT touch the cloud store or sync queue for a LOCAL send', async () => {
    useChatMessageStore.setState({
      conversations: [
        {
          id: 'local-1',
          title: 'Local Chat',
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
          messageCount: 0,
          pinned: false,
          starred: false,
          archived: false,
          model: LOCAL_MODEL,
          executionMode: 'local',
        },
      ],
      messages: { 'local-1': [] },
    });
    streamReplies('local reply');

    await useChatExecutionStore
      .getState()
      .sendMessage('local-1', 'hello', LOCAL_MODEL)
      .catch(() => {});

    expect(useChatCloudMessageStore.getState().messages['local-1']).toBeUndefined();
    expect(useCloudSyncStateStore.getState().dirtyMessages).toHaveLength(0);
    expect(useCloudSyncStateStore.getState().dirtyConversationIds).toHaveLength(0);
  });
});

describe('cross-device history continuation', () => {
  it('feeds cloud-store (pulled) history to the LLM when continuing a conversation authored elsewhere', async () => {
    useChatCloudMessageStore.getState().addCloudConversation({
      id: CONV_ID,
      title: 'Started on Web',
      createdAt: '2026-06-20T00:00:00.000Z',
      updatedAt: '2026-06-20T00:00:01.000Z',
      messageCount: 2,
      pinned: false,
      starred: false,
      archived: false,
      model: CLOUD_MODEL,
      executionMode: 'cloud',
    });
    useChatCloudMessageStore.getState().setCloudMessages(CONV_ID, [
      {
        id: '0190a000-0000-7000-8000-00000000aaaa',
        role: 'user',
        content: 'started on web',
        createdAt: '2026-06-20T00:00:00.000Z',
      },
      {
        id: '0190a000-0000-7000-8000-00000000bbbb',
        role: 'assistant',
        content: 'replied on web',
        createdAt: '2026-06-20T00:00:01.000Z',
      },
    ] as never);

    let capturedBody: Parameters<typeof streamChat>[0] | null = null;
    mockStreamChat.mockImplementation(async (body, callbacks: StreamCallbacks) => {
      capturedBody = body;
      callbacks.onDelta({ content: 'continued on mobile' });
      callbacks.onDone();
    });

    await useChatExecutionStore.getState().sendMessage(CONV_ID, 'continue on mobile', CLOUD_MODEL);

    const contents = (capturedBody?.messages ?? []).map((m) =>
      typeof m.content === 'string' ? m.content : JSON.stringify(m.content),
    );
    expect(contents).toEqual(
      expect.arrayContaining(['started on web', 'replied on web', 'continue on mobile']),
    );
    expect(contents.indexOf('replied on web')).toBeLessThan(contents.indexOf('continue on mobile'));
  });
});
