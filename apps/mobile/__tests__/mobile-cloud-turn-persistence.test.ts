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
    ApiPaywallError: MockApiPaywallError,
  };
});

jest.mock('../services/streaming', () => ({ streamChat: jest.fn() }));

const mockCancelCloudRun = jest.fn();
jest.mock('../src/features/tasks/service', () => ({
  ...jest.requireActual('../src/features/tasks/service'),
  cancelCloudRun: (...args: unknown[]) => mockCancelCloudRun(...args),
}));

const mockEnsureCloudSendConsent = jest.fn();
jest.mock('../services/llmGate', () => ({
  ...jest.requireActual('../services/llmGate'),
  ensureCloudSendConsent: (...args: unknown[]) => mockEnsureCloudSendConsent(...args),
}));

const mockUploadWithRetry = jest.fn();
jest.mock('../src/features/chat/upload/uploadAttachment', () => ({
  ...jest.requireActual('../src/features/chat/upload/uploadAttachment'),
  uploadWithRetry: (...args: unknown[]) => mockUploadWithRetry(...args),
}));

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
  storage: {
    getString: jest.fn().mockReturnValue(undefined),
    set: jest.fn(),
    delete: jest.fn(),
  },
  mmkvStorage: {
    getItem: jest.fn().mockReturnValue(null),
    setItem: jest.fn(),
    removeItem: jest.fn(),
  },
}));

import { streamChat, type StreamCallbacks } from '../services/streaming';
import { clearCloudExecutionState, useChatExecutionStore } from '../stores/chat/chatExecutionStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '../stores/chat/cloudSyncStateStore';
import { useChatMessageStore } from '../stores/chat/chatMessageStore';
import { requireMobileCloudModel } from '../test-utils/modelFixtures';
import { useTierStore } from '../src/features/billing/store';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';
import type { ChatMessage } from '../types/chat';

const mockStreamChat = streamChat as jest.MockedFunction<typeof streamChat>;
const MODEL = requireMobileCloudModel().id;
const CONV_A = '0190a000-0000-7000-8000-0000000000c1';

function seedCloudConversation(id: string) {
  useChatCloudMessageStore.getState().addCloudConversation({
    id,
    title: `Chat ${id.slice(-2)}`,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    messageCount: 0,
    pinned: false,
    model: MODEL,
    executionMode: 'cloud',
  });
}

function rowsIn(conversationId: string): ChatMessage[] {
  return useChatCloudMessageStore.getState().messages[conversationId] ?? [];
}

beforeEach(() => {
  jest.clearAllMocks();
  mockEnsureCloudSendConsent.mockReset().mockResolvedValue(undefined);
  __resetCloudAccountSessionForTests();
  activateCloudAccount('cloud-turn-persistence-user');
  useCloudSyncStateStore.getState().reset();
  useChatCloudMessageStore.getState().clearCloudData();
  useChatMessageStore.setState({ conversations: [], messages: {}, currentConversationId: null });
  useChatExecutionStore.setState({ error: null, paywallError: null });
  useTierStore.setState({ tier: 'max', billingTier: 'max' });
  seedCloudConversation(CONV_A);
});

afterEach(() => {
  jest.restoreAllMocks();
  clearCloudExecutionState();
});

function answerThenFinish(callbacks: StreamCallbacks, text: string) {
  callbacks.onDelta({ content: text });
  callbacks.onDelta({ finish_reason: 'stop' });
  callbacks.onDone();
}

describe('MOBILE-CLOUD-TURN-PERSISTENCE-01, a Cloud turn names its answer to the server', () => {
  it('sends the answer row id, the question row and the conversation, so a dropped phone cannot lose the reply', async () => {
    mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) =>
      answerThenFinish(callbacks, 'Plant them in October.'),
    );

    await useChatExecutionStore.getState().sendMessage(CONV_A, 'When do I plant?', MODEL);

    const question = rowsIn(CONV_A).find((message) => message.role === 'user')!;
    const answer = rowsIn(CONV_A).find((message) => message.role === 'assistant')!;
    const [body] = mockStreamChat.mock.calls[0]!;
    expect(body).toMatchObject({
      conversation_id: CONV_A,
      assistant_message_id: answer.id,
      user_message: { id: question.id },
    });
    expect(body).toHaveProperty('stream', true);
    expect(Object.keys(body)).not.toContain('assistant_parent_id');
  });

  it('keeps the attachments and routing on the question it hands the server', async () => {
    mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) =>
      answerThenFinish(callbacks, 'Done.'),
    );

    await useChatExecutionStore.getState().sendMessage(CONV_A, 'Hello', MODEL);

    const question = rowsIn(CONV_A).find((message) => message.role === 'user')!;
    const [body] = mockStreamChat.mock.calls[0]!;
    expect((body as { user_message?: { metadata?: unknown } }).user_message?.metadata).toEqual(
      question.metadata,
    );
  });

  it('asks for a continuation without naming the stored answer, so the server cannot replace it with the rest', async () => {
    mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) => {
      callbacks.onDelta({ content: 'Plant them in' });
      callbacks.onDelta({ finish_reason: 'length' });
      callbacks.onDone();
    });
    await useChatExecutionStore.getState().sendMessage(CONV_A, 'When do I plant?', MODEL);
    const answer = rowsIn(CONV_A).find((message) => message.role === 'assistant')!;
    mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) =>
      answerThenFinish(callbacks, ' October.'),
    );

    await useChatExecutionStore.getState().continueCloudAnswer(CONV_A, answer.id);

    const [body, , , options] = mockStreamChat.mock.calls[1]!;
    expect(options).toEqual({ ignorePickerSpeed: true, purpose: 'continue' });
    expect(Object.keys(body)).not.toContain('assistant_message_id');
    expect(Object.keys(body)).not.toContain('user_message');
  });
});

describe('MOBILE-CLOUD-TURN-PERSISTENCE-01, a threaded chat whose last answer the server may not hold', () => {
  const LEAF = '0190a000-0000-7000-8000-0000000000d1';

  function seedThreadedChat(leafServerVersion: string | undefined) {
    useChatCloudMessageStore.getState().setCloudMessages(CONV_A, [
      {
        id: LEAF,
        role: 'assistant',
        content: 'Earlier answer.',
        createdAt: new Date().toISOString(),
        ...(leafServerVersion !== undefined ? { serverVersion: leafServerVersion } : {}),
      } as ChatMessage,
    ]);
    useChatCloudMessageStore
      .getState()
      .patchCloudConversation(CONV_A, { activeLeafMessageId: LEAF });
  }

  it('hands the server the question and its parent once the parent is a row the server holds', async () => {
    seedThreadedChat('4');
    mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) =>
      answerThenFinish(callbacks, 'Next.'),
    );

    await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

    const [body] = mockStreamChat.mock.calls[0]!;
    expect(body).toMatchObject({
      conversation_id: CONV_A,
      user_message: { parent_id: LEAF },
    });
    expect(body).toHaveProperty('assistant_message_id');
  });

  it('leaves saving to the sync push while the parent has not reached the server, so the send is not refused', async () => {
    seedThreadedChat(undefined);
    mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) =>
      answerThenFinish(callbacks, 'Next.'),
    );

    await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

    const [body] = mockStreamChat.mock.calls[0]!;
    expect(body).toMatchObject({ conversation_id: CONV_A, stream: true });
    expect(Object.keys(body)).not.toContain('user_message');
    expect(Object.keys(body)).not.toContain('assistant_message_id');
    expect(Object.keys(body)).not.toContain('assistant_parent_id');
    expect(useCloudSyncStateStore.getState().dirtyMessages.length).toBeGreaterThan(0);
  });
});
