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

import { api } from '../services/api';
import { ApiHttpError } from '../services/apiErrors';
import { __resetCloudSyncQuarantineForTests, syncNow } from '../services/cloudSyncEngine';
import { streamChat, type StreamCallbacks } from '../services/streaming';
import { clearCloudExecutionState, useChatExecutionStore } from '../stores/chat/chatExecutionStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '../stores/chat/cloudSyncStateStore';
import { useChatMessageStore } from '../stores/chat/chatMessageStore';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { managedCloudChat } from '../services/managedCloudChat';
import { deleteCloudMessagesRemote } from '../src/features/chat/services/cloudMessageMutations';
import { managedCloudMessagePath } from '@agiworkforce/cloud-contracts';
import { getProviderOfferings } from '@agiworkforce/types';
import { useFreeQuotaCatalogueStore } from '../src/features/model-picker/freeQuotaCatalogue';
import { requireMobileCloudModel } from '../test-utils/modelFixtures';
import { useTierStore } from '../src/features/billing/store';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
  captureCloudAccountEpoch,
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
  useFreeQuotaCatalogueStore.setState({ account: null, catalogue: null, error: null });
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
  const QUESTION = '0190a000-0000-7000-8000-0000000000d0';
  const LEAF = '0190a000-0000-7000-8000-0000000000d1';
  const CREATED = '2026-11-15T00:00:00.000Z';

  function threadRow(
    id: string,
    role: 'user' | 'assistant',
    content: string,
    parentId: string | null,
    serverVersion?: string,
  ): ChatMessage {
    return {
      id,
      role,
      content,
      createdAt: CREATED,
      model: MODEL,
      parentId,
      ...(serverVersion !== undefined ? { serverVersion } : {}),
    } as ChatMessage;
  }

  function seedThreadedChat(leafServerVersion: string | undefined) {
    useChatCloudMessageStore
      .getState()
      .setCloudMessages(CONV_A, [
        threadRow(QUESTION, 'user', 'Earlier question.', null, '3'),
        threadRow(LEAF, 'assistant', 'Earlier answer.', QUESTION, leafServerVersion),
      ]);
    useChatCloudMessageStore
      .getState()
      .patchCloudConversation(CONV_A, { activeLeafMessageId: LEAF });
  }

  function openChatWith(messages: ChatMessage[], activeLeafMessageId: string) {
    jest.spyOn(managedCloudChat, 'getConversation').mockResolvedValue({
      conversation: {
        id: CONV_A,
        title: 'Chat c1',
        createdAt: CREATED,
        updatedAt: CREATED,
        messageCount: messages.length,
        activeLeafMessageId,
      },
      messages,
      hasMore: false,
    } as unknown as Awaited<ReturnType<typeof managedCloudChat.getConversation>>);
    return useChatMessageStore.getState().loadMessages(CONV_A);
  }

  function openChat(laterRows: ChatMessage[] = [], activeLeafMessageId = LEAF) {
    return openChatWith(
      [
        threadRow(QUESTION, 'user', 'Earlier question.', null),
        threadRow(LEAF, 'assistant', 'Earlier answer.', QUESTION),
        ...laterRows,
      ],
      activeLeafMessageId,
    );
  }

  function transcriptCopy(messageId: string): ChatMessage {
    const copy = {
      ...rowsIn(CONV_A).find((message) => message.id === messageId)!,
    };
    delete copy.serverVersion;
    return copy;
  }

  function answerNext() {
    mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) =>
      answerThenFinish(callbacks, 'Next.'),
    );
  }

  function sentBody(index = 0) {
    return mockStreamChat.mock.calls[index]![0] as unknown as Record<string, unknown>;
  }

  function activeLeaf() {
    return useChatCloudMessageStore
      .getState()
      .conversations.find((conversation) => conversation.id === CONV_A)?.activeLeafMessageId;
  }

  function newestRow(role: 'user' | 'assistant'): ChatMessage {
    return [...rowsIn(CONV_A)].reverse().find((message) => message.role === role)!;
  }

  function pendingState(messageId: string) {
    return {
      pending: useCloudSyncStateStore
        .getState()
        .dirtyMessages.some((dirty) => dirty.messageId === messageId),
      serverVersion: rowsIn(CONV_A).find((message) => message.id === messageId)?.serverVersion,
    };
  }

  function expectServerSavesTheTurn(body: Record<string, unknown>, parentId: string) {
    const answer = newestRow('assistant');
    const question = newestRow('user');
    expect(body).toMatchObject({
      conversation_id: CONV_A,
      assistant_message_id: answer.id,
      assistant_parent_id: question.id,
      user_message: { id: question.id, parent_id: parentId, continues: true },
    });
  }

  function expectLeftToSyncPush(body: Record<string, unknown>) {
    expect(body).toMatchObject({ conversation_id: CONV_A, stream: true });
    expect(Object.keys(body)).not.toContain('user_message');
    expect(Object.keys(body)).not.toContain('assistant_message_id');
    expect(Object.keys(body)).not.toContain('assistant_parent_id');
  }

  it('hands the server the question and its parent once the parent is a row the server holds', async () => {
    seedThreadedChat('4');
    answerNext();

    await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

    expectServerSavesTheTurn(sentBody(), LEAF);
  });

  it('hands the server a follow-up in a chat just opened, whose transcript rows carry no version', async () => {
    seedThreadedChat('4');
    await openChat();
    expect(rowsIn(CONV_A).find((message) => message.id === LEAF)?.serverVersion).toBeUndefined();
    answerNext();

    await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

    expectServerSavesTheTurn(sentBody(), LEAF);
  });

  it('hands the server an edit in a chat just opened, which sends no question for the server to refuse', async () => {
    seedThreadedChat('4');
    await openChat();
    jest.spyOn(managedCloudChat, 'saveMessage').mockResolvedValue({ id: 'saved' } as never);
    answerNext();

    await useChatExecutionStore
      .getState()
      .sendMessage(CONV_A, 'Edited question.', MODEL, undefined, {
        branchParentId: LEAF,
      });

    const body = sentBody();
    expect(body).toMatchObject({
      conversation_id: CONV_A,
      assistant_message_id: newestRow('assistant').id,
    });
    expect(Object.keys(body)).toContain('assistant_parent_id');
    expect(Object.keys(body)).not.toContain('user_message');
  });

  it('hands the server a follow-up sent before the push confirms the paid turn the server saved itself', async () => {
    seedThreadedChat('4');
    answerNext();
    await useChatExecutionStore.getState().sendMessage(CONV_A, 'First.', MODEL);
    const firstAnswer = newestRow('assistant');
    expect(pendingState(firstAnswer.id)).toEqual({
      pending: true,
      serverVersion: undefined,
    });
    answerNext();

    await useChatExecutionStore.getState().sendMessage(CONV_A, 'Second.', MODEL);

    expectServerSavesTheTurn(sentBody(1), firstAnswer.id);
  });

  it('hands the server a follow-up to a pending row this run of the app did not leave to the push', async () => {
    seedThreadedChat(undefined);
    useCloudSyncStateStore.getState().markMessageDirty(CONV_A, LEAF);
    answerNext();

    await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

    expectServerSavesTheTurn(sentBody(), LEAF);
  });

  let freeQuotaCatalogue: unknown = null;

  function readyFreeQuotaChatModel(): string {
    const offering = Object.entries(getProviderOfferings()).find(
      ([, candidate]) => candidate.category === 'chat' && candidate.quotaProbeProtocol === 'chat',
    );
    if (!offering) throw new Error('Expected a provider-funded chat offering in the catalog.');
    const model = offering[0];
    useFreeQuotaCatalogueStore.setState({
      account: captureCloudAccountEpoch(),
      catalogue: {
        issuer: 'fixture-issuer',
        observedOn: '2026-12-20',
        evidenceUrl: 'https://example.com/free-quota',
        reportedEligible: 1,
        reportedUnavailable: 0,
        models: [
          {
            key: model,
            displayName: 'Provider-funded chat',
            providerModelId: null,
            category: 'chat',
            limit: 100,
            unit: 'tokens',
            consumedApproximate: 0,
            expiresOn: null,
            status: 'ready',
          },
        ],
      },
      error: null,
      loading: false,
    });
    freeQuotaCatalogue = useFreeQuotaCatalogueStore.getState().catalogue;
    jest.spyOn(managedCloudChat, 'getConversation').mockResolvedValue({
      conversation: { id: CONV_A },
      messages: [],
      total: 0,
    } as unknown as Awaited<ReturnType<typeof managedCloudChat.getConversation>>);
    return model;
  }

  async function runFreeTurn(): Promise<string> {
    seedThreadedChat('4');
    const freeModel = readyFreeQuotaChatModel();
    mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) =>
      answerThenFinish(callbacks, 'Free answer.'),
    );
    await useChatExecutionStore.getState().sendMessage(CONV_A, 'Free question.', freeModel);
    const freeAnswer = newestRow('assistant');
    expect(activeLeaf()).toBe(freeAnswer.id);
    expect(pendingState(freeAnswer.id)).toEqual({
      pending: true,
      serverVersion: undefined,
    });
    return freeAnswer.id;
  }

  // The sync server answers each push the way the test sets; a held push stays
  // in flight until the test releases it.
  type PushAnswer = 'fail' | 'apply' | 'conflict' | 'refuse messages';
  let pushAnswer: PushAnswer = 'fail';
  let holdPushes = false;
  let heldPushes: Array<() => void> = [];
  let serverVersionCounter = 100;

  function syncPull(path: string): unknown {
    if (path.startsWith('/api/memory/sync')) return { memories: [], cursor: '0', hasMore: false };
    if (path.startsWith('/api/projects/sync')) return { projects: [], cursor: '0', hasMore: false };
    if (path.startsWith('/api/settings/sync')) return { settings: {}, cursor: '0', hasMore: false };
    if (path.startsWith('/api/chat/sync')) {
      return {
        conversations: [],
        messages: [],
        artifacts: [],
        cursor: '0',
        hasMore: false,
      };
    }
    return freeQuotaCatalogue;
  }

  type PushedMessage = {
    id: string;
    role: string;
    content: string;
    model?: string | null;
  };
  async function syncPush(
    path: string,
    body: { conversations?: Array<{ id: string }>; messages?: PushedMessage[] },
  ): Promise<unknown> {
    if (path !== '/api/chat/sync') return {};
    if (holdPushes) await new Promise<void>((resolve) => heldPushes.push(resolve));
    const messages = body.messages ?? [];
    if (pushAnswer === 'fail') throw new Error('Network request failed');
    if (pushAnswer === 'refuse messages' && messages.length > 0) {
      throw new ApiHttpError('Message refused', 422, 'validation');
    }
    const applied = {
      conversations: (body.conversations ?? []).map((conversation) => ({
        id: conversation.id,
        server_version: String(++serverVersionCounter),
      })),
      messages: [] as Array<{ id: string; server_version: string }>,
      artifacts: [],
    };
    const conflicts = {
      conversations: [],
      messages: [] as unknown[],
      artifacts: [],
    };
    for (const message of messages) {
      if (pushAnswer === 'conflict') {
        conflicts.messages.push({
          id: message.id,
          current: {
            id: message.id,
            conversation_id: CONV_A,
            role: message.role,
            content: message.content,
            model: message.model ?? null,
            provider: null,
            input_tokens: 1,
            output_tokens: 1,
            metadata: message.role === 'assistant' ? { finishReason: 'stop' } : {},
            created_at: CREATED,
            updated_at: CREATED,
            deleted_at: null,
            server_version: String(++serverVersionCounter),
          },
        });
      } else {
        applied.messages.push({
          id: message.id,
          server_version: String(++serverVersionCounter),
        });
      }
    }
    return {
      protocolVersion: 2,
      applied,
      conflicts,
      cursor: String(serverVersionCounter),
    };
  }

  async function until(condition: () => boolean) {
    for (let tick = 0; tick < 100 && !condition(); tick += 1) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    expect(condition()).toBe(true);
  }

  async function pushNow(answer: PushAnswer) {
    pushAnswer = answer;
    await until(() => useCloudSyncStateStore.getState().status !== 'syncing');
    await syncNow();
  }

  describe('with the sync push running', () => {
    beforeEach(() => {
      pushAnswer = 'fail';
      freeQuotaCatalogue = null;
      holdPushes = false;
      heldPushes = [];
      __resetCloudSyncQuarantineForTests();
      useChatAppModeStore.getState().setAppMode('cloud');
      (api.get as jest.Mock).mockImplementation(async (path: string) => syncPull(path));
      (api.post as jest.Mock).mockImplementation(syncPush);
    });

    afterEach(async () => {
      holdPushes = false;
      for (const release of heldPushes.splice(0)) release();
      await until(() => useCloudSyncStateStore.getState().status !== 'syncing');
      useChatAppModeStore.getState().setAppMode('local');
    });

    it('tells the Free route that a question only follows the last one shown, and that an edit has its own place', async () => {
      await runFreeTurn();
      expect(sentBody()).toMatchObject({ user_message: { parent_id: LEAF, continues: true } });

      jest.spyOn(managedCloudChat, 'saveMessage').mockResolvedValue({ id: 'saved' } as never);
      mockStreamChat.mockImplementationOnce(async (_request, callbacks) =>
        answerThenFinish(callbacks, 'Free answer again.'),
      );
      await useChatExecutionStore
        .getState()
        .sendMessage(CONV_A, 'Edited question.', readyFreeQuotaChatModel(), undefined, {
          branchParentId: LEAF,
        });
      expect(sentBody(1)).toMatchObject({ user_message: { parent_id: LEAF } });
      expect(sentBody(1)['user_message']).not.toHaveProperty('continues');
    });

    it('keeps a paid follow-up to a Free answer with the sync push while that answer waits for its push', async () => {
      await runFreeTurn();
      answerNext();

      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

      expectLeftToSyncPush(sentBody(1));
    });

    it('keeps that follow-up with the sync push when another row is delivered while the Free answer streams', async () => {
      seedThreadedChat('4');
      const freeModel = readyFreeQuotaChatModel();
      mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) => {
        callbacks.onDelta({ content: 'Free answer.' });
        useCloudSyncStateStore.getState().markMessageDirty(CONV_A, QUESTION);
        useCloudSyncStateStore
          .getState()
          .clearDirty([], [{ conversationId: CONV_A, messageId: QUESTION }]);
        callbacks.onDelta({ finish_reason: 'stop' });
        callbacks.onDone();
      });
      await useChatExecutionStore.getState().sendMessage(CONV_A, 'Free question.', freeModel);
      answerNext();

      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

      expectLeftToSyncPush(sentBody(1));
    });

    it('keeps that follow-up with the sync push while the server refuses the Free answer on its own', async () => {
      const freeAnswerId = await runFreeTurn();
      await pushNow('refuse messages');
      expect(pendingState(freeAnswerId)).toEqual({
        pending: true,
        serverVersion: undefined,
      });
      answerNext();

      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

      expectLeftToSyncPush(sentBody(1));
    });

    it('keeps the next follow-up with the sync push too, since the turn before it was left there', async () => {
      await runFreeTurn();
      answerNext();
      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);
      answerNext();

      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And after that?', MODEL);

      expectLeftToSyncPush(sentBody(2));
    });

    it('keeps a follow-up with the sync push after the withheld paid answer is deleted, since its question is now the leaf and waits for the push too', async () => {
      await runFreeTurn();
      answerNext();
      await useChatExecutionStore.getState().sendMessage(CONV_A, 'Paid question.', MODEL);
      expectLeftToSyncPush(sentBody(1));
      const paidQuestionId = newestRow('user').id;
      const paidAnswerId = newestRow('assistant').id;
      (api.delete as jest.Mock).mockRejectedValueOnce(
        new ApiHttpError('Message not found', 404, 'not_found'),
      );

      useChatCloudMessageStore.getState().deleteCloudMessage(CONV_A, paidAnswerId);
      await expect(
        deleteCloudMessagesRemote(CONV_A, [paidAnswerId], captureCloudAccountEpoch()),
      ).resolves.toBeUndefined();

      expect(api.delete).toHaveBeenCalledWith(managedCloudMessagePath(CONV_A, paidAnswerId));
      expect(rowsIn(CONV_A).some((message) => message.id === paidAnswerId)).toBe(false);
      expect(activeLeaf()).toBe(paidQuestionId);
      expect(pendingState(paidQuestionId)).toEqual({
        pending: true,
        serverVersion: undefined,
      });
      answerNext();

      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

      expectLeftToSyncPush(sentBody(2));
    });

    it('hands the server a follow-up in a chat opened before the push, which moves the thread back to the Free question the server holds', async () => {
      const freeAnswerId = await runFreeTurn();
      const freeQuestionId = newestRow('user').id;
      await openChat([threadRow(freeQuestionId, 'user', 'Free question.', LEAF)], freeQuestionId);
      expect(activeLeaf()).toBe(freeQuestionId);
      expect(pendingState(freeAnswerId).pending).toBe(true);
      answerNext();

      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

      expectServerSavesTheTurn(sentBody(1), freeQuestionId);
    });

    it('hands the server a paid follow-up to a Free answer the push has delivered', async () => {
      const freeAnswerId = await runFreeTurn();
      await pushNow('apply');
      expect(pendingState(freeAnswerId)).toEqual({
        pending: false,
        serverVersion: expect.any(String),
      });
      answerNext();

      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

      expectServerSavesTheTurn(sentBody(1), freeAnswerId);
    });

    it('hands the server a paid follow-up to a delivered Free answer in a chat reopened after the push', async () => {
      const freeAnswerId = await runFreeTurn();
      const freeQuestionId = newestRow('user').id;
      await pushNow('apply');
      expect(pendingState(freeAnswerId)).toEqual({
        pending: false,
        serverVersion: expect.any(String),
      });
      await openChat([transcriptCopy(freeQuestionId), transcriptCopy(freeAnswerId)], freeAnswerId);
      expect(pendingState(freeAnswerId)).toEqual({
        pending: false,
        serverVersion: undefined,
      });
      answerNext();

      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

      expectServerSavesTheTurn(sentBody(1), freeAnswerId);
    });

    it('hands the server a follow-up to a Free answer of a temporary chat the person kept and reopened, which the push never queued', async () => {
      useChatCloudMessageStore.getState().patchCloudConversation(CONV_A, { temporary: true });
      const freeModel = readyFreeQuotaChatModel();
      mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) =>
        answerThenFinish(callbacks, 'Free answer.'),
      );
      await useChatExecutionStore.getState().sendMessage(CONV_A, 'Free question.', freeModel);
      const freeAnswerId = newestRow('assistant').id;
      expect(rowsIn(CONV_A).map((message) => message.role)).toEqual(['user', 'assistant']);
      expect(pendingState(freeAnswerId)).toEqual({ pending: false, serverVersion: undefined });
      await useChatMessageStore.getState().keepTemporaryConversation(CONV_A);
      expect(api.post).toHaveBeenCalledWith(
        `/api/chat/conversations/${CONV_A}/keep`,
        expect.objectContaining({
          messages: expect.arrayContaining([expect.objectContaining({ id: freeAnswerId })]),
        }),
      );
      const freeQuestionId = newestRow('user').id;
      await openChatWith(
        [
          threadRow(freeQuestionId, 'user', 'Free question.', null),
          threadRow(freeAnswerId, 'assistant', 'Free answer.', freeQuestionId),
        ],
        freeAnswerId,
      );
      expect(activeLeaf()).toBe(freeAnswerId);
      expect(pendingState(freeAnswerId)).toEqual({ pending: false, serverVersion: undefined });
      answerNext();

      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

      expectServerSavesTheTurn(sentBody(1), freeAnswerId);
    });

    it('hands the server the turn when the push answered that the Free answer is already there but kept it pending', async () => {
      const freeAnswerId = await runFreeTurn();
      await pushNow('conflict');
      expect(pendingState(freeAnswerId)).toEqual({
        pending: true,
        serverVersion: expect.any(String),
      });
      answerNext();

      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

      expectServerSavesTheTurn(sentBody(1), freeAnswerId);
    });

    it('hands the server a follow-up to an answer the push delivered, even after Continue marks it pending again in a reopened chat', async () => {
      await runFreeTurn();
      mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) => {
        callbacks.onDelta({ content: 'Paid answer cut' });
        callbacks.onDelta({ finish_reason: 'length' });
        callbacks.onDone();
      });
      await useChatExecutionStore.getState().sendMessage(CONV_A, 'Paid question.', MODEL);
      expectLeftToSyncPush(sentBody(1));
      const paidQuestionId = newestRow('user').id;
      const paidAnswerId = newestRow('assistant').id;
      const freeRows = rowsIn(CONV_A)
        .filter((message) => ![QUESTION, LEAF, paidQuestionId, paidAnswerId].includes(message.id))
        .map((message) => message.id);
      await pushNow('apply');
      expect(pendingState(paidAnswerId)).toEqual({
        pending: false,
        serverVersion: expect.any(String),
      });
      await openChat([...freeRows, paidQuestionId, paidAnswerId].map(transcriptCopy), paidAnswerId);
      pushAnswer = 'fail';
      mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) =>
        answerThenFinish(callbacks, ' off here.'),
      );
      await useChatExecutionStore.getState().continueCloudAnswer(CONV_A, paidAnswerId);
      expect(mockStreamChat).toHaveBeenCalledTimes(3);
      expect(pendingState(paidAnswerId)).toEqual({
        pending: true,
        serverVersion: undefined,
      });
      answerNext();

      await useChatExecutionStore.getState().sendMessage(CONV_A, 'And then?', MODEL);

      expectServerSavesTheTurn(sentBody(3), paidAnswerId);
    });

    it('still hands the server an edit whose branch parent is a Free answer waiting for its push', async () => {
      const freeAnswerId = await runFreeTurn();
      answerNext();
      await useChatExecutionStore.getState().sendMessage(CONV_A, 'Paid question.', MODEL);
      expectLeftToSyncPush(sentBody(1));
      expect(pendingState(freeAnswerId)).toEqual({
        pending: true,
        serverVersion: undefined,
      });
      jest.spyOn(managedCloudChat, 'saveMessage').mockResolvedValue({ id: 'saved' } as never);
      answerNext();

      await useChatExecutionStore
        .getState()
        .sendMessage(CONV_A, 'Edited paid question.', MODEL, undefined, {
          branchParentId: freeAnswerId,
        });

      const body = sentBody(2);
      expect(body).toMatchObject({
        conversation_id: CONV_A,
        assistant_message_id: newestRow('assistant').id,
        assistant_parent_id: expect.any(String),
      });
      expect(Object.keys(body)).not.toContain('user_message');
    });

    async function followUpQueuedWhileAnswering(firstModel: string, firstText: string) {
      let finishFirst!: () => void;
      mockStreamChat.mockImplementationOnce(
        (_body, callbacks: StreamCallbacks) =>
          new Promise<void>((resolve) => {
            finishFirst = () => {
              answerThenFinish(callbacks, 'First answer.');
              resolve();
            };
          }),
      );
      const firstTurn = useChatExecutionStore.getState().sendMessage(CONV_A, firstText, firstModel);
      await until(() => mockStreamChat.mock.calls.length === 1);
      await expect(
        useChatExecutionStore.getState().sendMessage(CONV_A, 'Follow-up.', MODEL),
      ).resolves.toBe(true);
      expect(mockStreamChat).toHaveBeenCalledTimes(1);
      holdPushes = true;
      answerNext();
      finishFirst();
      await firstTurn;
      await until(() => mockStreamChat.mock.calls.length === 2);
      const firstAnswer = rowsIn(CONV_A).find(
        (message) => message.role === 'assistant' && message.content === 'First answer.',
      )!;
      expect(heldPushes.length).toBeGreaterThan(0);
      expect(pendingState(firstAnswer.id)).toEqual({
        pending: true,
        serverVersion: undefined,
      });
      return firstAnswer.id;
    }

    it('hands the server a follow-up queued during a server-saved answer, released before the push of that answer lands', async () => {
      seedThreadedChat('4');

      const firstAnswerId = await followUpQueuedWhileAnswering(MODEL, 'First.');

      expectServerSavesTheTurn(sentBody(1), firstAnswerId);
    });

    it('keeps a follow-up queued during a Free answer with the sync push, released before the push of that answer lands', async () => {
      seedThreadedChat('4');
      const freeModel = readyFreeQuotaChatModel();

      await followUpQueuedWhileAnswering(freeModel, 'Free question.');

      expectLeftToSyncPush(sentBody(1));
    });
  });
});
