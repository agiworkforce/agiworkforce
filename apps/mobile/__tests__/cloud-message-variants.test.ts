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

jest.mock('../services/llmGate', () => ({
  ...jest.requireActual('../services/llmGate'),
  ensureCloudSendConsent: jest.fn().mockResolvedValue(undefined),
}));

jest.mock('../services/streaming', () => ({ streamChat: jest.fn() }));

jest.mock('../services/managedCloudChat', () => ({
  managedCloudChat: {
    saveMessage: jest.fn(async () => ({ id: 'saved' })),
    updateConversation: jest.fn(async () => ({})),
  },
}));

jest.mock('../src/features/chat/services/cloudMessageMutations', () => ({
  deleteCloudMessagesRemote: jest.fn(async () => undefined),
  setCloudMessageReactionRemote: jest.fn(async () => undefined),
  recordResponseRatingRemote: jest.fn(async () => undefined),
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

import { Alert } from 'react-native';
import { streamChat, type StreamCallbacks } from '../services/streaming';
import { ensureCloudSendConsent } from '../services/llmGate';
import { useSettingsStore } from '../stores/settingsStore';
import { REDUCED_SENSITIVE_CONTENT_REFUSAL } from '../lib/contentFilter';
import { managedCloudChat } from '../services/managedCloudChat';
import {
  deleteCloudMessagesRemote,
  recordResponseRatingRemote,
  setCloudMessageReactionRemote,
} from '../src/features/chat/services/cloudMessageMutations';
import {
  RESPONSE_RATING_RATE_LIMITED,
  RESPONSE_RATING_REMOVE_FAILED,
  RESPONSE_RATING_SEND_FAILED,
} from '@agiworkforce/cloud-contracts';
import { clearCloudExecutionState, useChatExecutionStore } from '../stores/chat/chatExecutionStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '../stores/chat/cloudSyncStateStore';
import { ApiHttpError } from '../services/apiErrors';
import { visibleThreadFor } from '../src/features/chat/utils/conversationThread';
import { useChatMessageStore } from '../stores/chat/chatMessageStore';
import { ResponseRatingError } from '../stores/chat/responseRatingError';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { requireFreeMobileCloudModel } from '../test-utils/modelFixtures';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';
import type { ChatMessage, ConversationSummary } from '../types/chat';

const mockEnsureConsent = ensureCloudSendConsent as jest.MockedFunction<
  typeof ensureCloudSendConsent
>;
const mockStreamChat = streamChat as jest.MockedFunction<typeof streamChat>;
const mockSaveMessage = managedCloudChat.saveMessage as jest.MockedFunction<
  typeof managedCloudChat.saveMessage
>;
const mockUpdateConversation = managedCloudChat.updateConversation as jest.MockedFunction<
  typeof managedCloudChat.updateConversation
>;
const mockDeleteRemote = deleteCloudMessagesRemote as jest.MockedFunction<
  typeof deleteCloudMessagesRemote
>;
const mockSetReactionRemote = setCloudMessageReactionRemote as jest.MockedFunction<
  typeof setCloudMessageReactionRemote
>;
const mockRecordRatingRemote = recordResponseRatingRemote as jest.MockedFunction<
  typeof recordResponseRatingRemote
>;

const CONV_ID = '0190a000-0000-7000-8000-0000000000d1';
const U1 = '0190a000-0000-7000-8000-000000000091';
const A1 = '0190a000-0000-7000-8000-0000000000a1';
const U2 = '0190a000-0000-7000-8000-0000000000b2';
const A2 = '0190a000-0000-7000-8000-0000000000c2';
const CLOUD_MODEL = requireFreeMobileCloudModel().id;

function message(
  id: string,
  role: 'user' | 'assistant',
  content: string,
  createdAt: string,
  parentId?: string | null,
): ChatMessage {
  return {
    id,
    conversationId: CONV_ID,
    role,
    content,
    createdAt,
    model: CLOUD_MODEL,
    ...(parentId === undefined ? {} : { parentId }),
  };
}

function seedConversation(patch: Partial<ConversationSummary>, messages: ChatMessage[]): void {
  useChatCloudMessageStore.getState().addCloudConversation({
    id: CONV_ID,
    title: 'Cloud Chat',
    createdAt: '2026-06-01T00:00:00.000Z',
    updatedAt: '2026-06-01T00:00:00.000Z',
    messageCount: messages.length,
    pinned: false,
    model: CLOUD_MODEL,
    executionMode: 'cloud',
    ...patch,
  });
  useChatCloudMessageStore.getState().setCloudMessages(CONV_ID, messages);
}

function rows(): ChatMessage[] {
  return useChatCloudMessageStore.getState().messages[CONV_ID] ?? [];
}

function activeLeaf(): string | null | undefined {
  return useChatCloudMessageStore.getState().conversations.find((c) => c.id === CONV_ID)
    ?.activeLeafMessageId;
}

async function waitFor(predicate: () => boolean): Promise<void> {
  const deadline = Date.now() + 5_000;
  while (!predicate()) {
    if (Date.now() > deadline) throw new Error('timed out waiting for the turn to settle');
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
}

const settledAssistants = () => rows().filter((m) => m.role === 'assistant' && !m.isStreaming);

beforeEach(() => {
  jest.clearAllMocks();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('cloud-variants-test-user');
  useCloudSyncStateStore.getState().reset();
  useChatCloudMessageStore.getState().clearCloudData();
  useChatMessageStore.setState({ conversations: [], messages: {} });
  useChatExecutionStore.setState({
    error: null,
    paywallError: null,
    retryAttempts: {},
    isEditing: false,
  });
  useChatAppModeStore.getState().setAppMode('local');
  useSettingsStore.setState({ reduceSensitiveContent: false });
  mockSaveMessage.mockResolvedValue({ id: 'saved' });
  mockStreamChat.mockImplementation(async (_body, callbacks: StreamCallbacks) => {
    callbacks.onDelta({ content: 'regenerated answer' });
    callbacks.onDone();
  });
});

describe('regenerate on a threading-capable server', () => {
  beforeEach(() => {
    seedConversation({ activeLeafMessageId: null }, [
      message(U1, 'user', 'the question', '2026-06-01T00:00:00.000Z'),
      message(A1, 'assistant', 'the first answer', '2026-06-01T00:00:01.000Z'),
    ]);
  });

  it('deletes nothing and keeps the answer it is replacing', async () => {
    useChatExecutionStore.getState().retryMessage(CONV_ID, A1);
    await waitFor(() => settledAssistants().length === 2);

    expect(mockDeleteRemote).not.toHaveBeenCalled();
    expect(rows().some((m) => m.id === A1)).toBe(true);
  });

  it('moves the branch point onto the question rather than writing a second one', async () => {
    useChatExecutionStore.getState().retryMessage(CONV_ID, A1);
    await waitFor(() => settledAssistants().length === 2);

    expect(mockSaveMessage).toHaveBeenCalledTimes(1);
    expect(mockSaveMessage).toHaveBeenCalledWith(CONV_ID, {
      id: U1,
      role: 'user',
      content: 'the question',
      model: CLOUD_MODEL,
      parentId: null,
    });
    expect(rows().filter((m) => m.role === 'user')).toHaveLength(1);
  });

  it('hangs the new answer off the same question and follows it with the visible path', async () => {
    useChatExecutionStore.getState().retryMessage(CONV_ID, A1);
    await waitFor(() => settledAssistants().length === 2);

    const regenerated = settledAssistants().find((m) => m.id !== A1);
    expect(regenerated?.parentId).toBe(U1);
    expect(activeLeaf()).toBe(regenerated?.id);
  });

  it('builds the prompt from the path that ends at the question, without the answer being replaced', async () => {
    useChatExecutionStore.getState().retryMessage(CONV_ID, A1);
    await waitFor(() => settledAssistants().length === 2);

    const sent = mockStreamChat.mock.calls[0]?.[0].messages ?? [];
    expect(sent.map((m) => m.content)).not.toContain('the first answer');
    expect(sent.filter((m) => m.content === 'the question')).toHaveLength(1);
  });

  it('keeps no empty version when the usage limit refuses the new answer', async () => {
    const resetsAt = new Date(Date.now() + (2 * 60 + 10) * 60_000).toISOString();
    mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) => {
      callbacks.onError(
        new ApiHttpError(
          "You've reached your 5-hour usage limit.",
          429,
          'rolling_five_hour_limit_reached',
          {
            body: { error: { code: 'rolling_five_hour_limit_reached', resets_at: resetsAt } },
          },
        ),
      );
    });

    useChatExecutionStore.getState().retryMessage(CONV_ID, A1);
    await waitFor(() => useChatExecutionStore.getState().error !== null);

    expect(
      rows()
        .filter((m) => m.role === 'assistant')
        .map((m) => m.id),
    ).toEqual([A1]);
    expect([null, A1]).toContain(activeLeaf() ?? null);
    expect(useChatExecutionStore.getState().error).toBe(
      "You've reached your 5-hour usage limit. Resets in 2 hr 9 min.",
    );
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(useChatExecutionStore.getState().error).not.toBeNull();
    expect(useChatExecutionStore.getState().errorRetry).toMatchObject({ kind: 'regenerate' });
  });
});

describe('a regenerate the usage limit refuses before any output', () => {
  const U3 = '0190a000-0000-7000-8000-0000000000b3';
  const A3 = '0190a000-0000-7000-8000-0000000000c3';

  function refuseNextTurn(): void {
    mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) => {
      callbacks.onError(
        new ApiHttpError(
          '5-hour limit reached. Wait for the reset.',
          429,
          'rolling_five_hour_limit_reached',
          {
            body: {
              error: {
                code: 'rolling_five_hour_limit_reached',
                resets_at: new Date(Date.now() + 60 * 60_000).toISOString(),
              },
            },
          },
        ),
      );
    });
  }

  // The messages route leaves the server's leaf on the question it stamps, and
  // the next sync brings that leaf to the phone.
  function echoServerLeafOntoBranchPoint(): void {
    mockSaveMessage.mockImplementation(async (_conversationId, input) => {
      useChatCloudMessageStore
        .getState()
        .patchCloudConversation(CONV_ID, { activeLeafMessageId: input.id as string });
      return { id: 'saved' };
    });
  }

  const visibleIds = () =>
    visibleThreadFor(rows(), {
      activeLeafMessageId: activeLeaf() ?? null,
    }).map((m) => m.id);

  const thread = [
    message(U1, 'user', 'tell me a story', '2026-06-01T00:00:00.000Z', null),
    message(A1, 'assistant', 'the story', '2026-06-01T00:00:01.000Z', U1),
    message(U2, 'user', 'name the keeper', '2026-06-01T00:00:02.000Z', A1),
    message(A2, 'assistant', 'the keeper is Ada', '2026-06-01T00:00:03.000Z', U2),
    message(U3, 'user', 'and her dog?', '2026-06-01T00:00:04.000Z', A2),
    message(A3, 'assistant', 'the dog is Rex', '2026-06-01T00:00:05.000Z', U3),
  ];

  it('keeps every later turn in view, here and on the server, when an earlier answer was targeted', async () => {
    seedConversation({ activeLeafMessageId: A3 }, thread);
    echoServerLeafOntoBranchPoint();
    refuseNextTurn();

    useChatExecutionStore.getState().retryMessage(CONV_ID, A1);
    await waitFor(() => useChatExecutionStore.getState().error !== null);

    expect(rows().map((m) => m.id)).toEqual([U1, A1, U2, A2, U3, A3]);
    expect(activeLeaf()).toBe(A3);
    expect(visibleIds()).toEqual([U1, A1, U2, A2, U3, A3]);
    expect(mockUpdateConversation).toHaveBeenCalledWith(CONV_ID, { activeLeafMessageId: A3 });
    expect(useChatExecutionStore.getState().error).toMatch(
      /^5-hour limit reached\. Wait for the reset\. Resets in /,
    );
  });

  it('keeps the answer it targeted in view when that answer was the last one', async () => {
    seedConversation({ activeLeafMessageId: A3 }, thread);
    echoServerLeafOntoBranchPoint();
    refuseNextTurn();

    useChatExecutionStore.getState().retryMessage(CONV_ID, A3);
    await waitFor(() => useChatExecutionStore.getState().error !== null);

    expect(activeLeaf()).toBe(A3);
    expect(visibleIds()).toEqual([U1, A1, U2, A2, U3, A3]);
    expect(mockUpdateConversation).toHaveBeenCalledWith(CONV_ID, { activeLeafMessageId: A3 });
  });

  it('finds the end of the replaced answer when the thread had no recorded leaf', async () => {
    seedConversation({ activeLeafMessageId: null }, thread);
    echoServerLeafOntoBranchPoint();
    refuseNextTurn();

    useChatExecutionStore.getState().retryMessage(CONV_ID, A2);
    await waitFor(() => useChatExecutionStore.getState().error !== null);

    expect(visibleIds()).toEqual([U1, A1, U2, A2, U3, A3]);
    expect(mockUpdateConversation).toHaveBeenCalledWith(CONV_ID, { activeLeafMessageId: A3 });
  });
});

describe('edit on a threading-capable server', () => {
  beforeEach(() => {
    seedConversation({ activeLeafMessageId: A2 }, [
      message(U1, 'user', 'first question', '2026-06-01T00:00:00.000Z', null),
      message(A1, 'assistant', 'first answer', '2026-06-01T00:00:01.000Z', U1),
      message(U2, 'user', 'second question', '2026-06-01T00:00:02.000Z', A1),
      message(A2, 'assistant', 'second answer', '2026-06-01T00:00:03.000Z', U2),
    ]);
  });

  it('deletes nothing and keeps the turn it revises', async () => {
    useChatExecutionStore.getState().editMessage(CONV_ID, U2, 'revised question');
    await waitFor(() => settledAssistants().length === 3);

    expect(mockDeleteRemote).not.toHaveBeenCalled();
    expect(rows().some((m) => m.id === U2)).toBe(true);
    expect(rows().some((m) => m.id === A2)).toBe(true);
  });

  it('writes the revision as a sibling under the parent of the message it revises', async () => {
    useChatExecutionStore.getState().editMessage(CONV_ID, U2, 'revised question');
    await waitFor(() => settledAssistants().length === 3);

    expect(mockSaveMessage).toHaveBeenCalledTimes(1);
    const [conversationId, request] = mockSaveMessage.mock.calls[0] ?? [];
    expect(conversationId).toBe(CONV_ID);
    expect(request).toMatchObject({
      role: 'user',
      content: 'revised question',
      parentId: A1,
    });
    expect(request?.id).not.toBe(U2);
  });

  it('follows the new branch and leaves the old one reachable but hidden', async () => {
    useChatExecutionStore.getState().editMessage(CONV_ID, U2, 'revised question');
    await waitFor(() => settledAssistants().length === 3);

    const revision = rows().find((m) => m.content === 'revised question');
    const answer = settledAssistants().find((m) => m.parentId === revision?.id);
    expect(revision?.parentId).toBe(A1);
    expect(answer).toBeDefined();
    expect(activeLeaf()).toBe(answer?.id);
  });

  it('keeps the abandoned branch out of the prompt', async () => {
    useChatExecutionStore.getState().editMessage(CONV_ID, U2, 'revised question');
    await waitFor(() => settledAssistants().length === 3);

    const sent = mockStreamChat.mock.calls[0]?.[0].messages ?? [];
    const contents = sent.map((m) => m.content);
    expect(contents).not.toContain('second question');
    expect(contents).not.toContain('second answer');
    expect(contents).toContain('revised question');
  });

  it('revises the opening turn into the root sibling group, with nothing before it', async () => {
    useChatExecutionStore.getState().editMessage(CONV_ID, U1, 'revised opening');
    await waitFor(() => settledAssistants().length === 3);

    expect(mockSaveMessage).toHaveBeenCalledWith(
      CONV_ID,
      expect.objectContaining({ content: 'revised opening', parentId: null }),
    );
    const contents = (mockStreamChat.mock.calls[0]?.[0].messages ?? []).map((m) => m.content);
    expect(contents).not.toContain('first question');
    expect(contents).not.toContain('first answer');
    expect(contents).toContain('revised opening');
  });
});

describe('a pre-threading server keeps the replacing behaviour', () => {
  it('regenerate still deletes the turn it replaces', async () => {
    seedConversation({}, [
      message(U1, 'user', 'the question', '2026-06-01T00:00:00.000Z'),
      message(A1, 'assistant', 'the first answer', '2026-06-01T00:00:01.000Z'),
    ]);

    useChatExecutionStore.getState().retryMessage(CONV_ID, A1);
    await waitFor(() => mockDeleteRemote.mock.calls.length > 0);

    expect(mockDeleteRemote).toHaveBeenCalledWith(
      CONV_ID,
      [U1, A1],
      expect.objectContaining({ ownerId: 'cloud-variants-test-user' }),
    );
    expect(mockSaveMessage).not.toHaveBeenCalled();
  });

  it('edit still deletes from the revised message onward', async () => {
    seedConversation({}, [
      message(U1, 'user', 'first question', '2026-06-01T00:00:00.000Z'),
      message(A1, 'assistant', 'first answer', '2026-06-01T00:00:01.000Z'),
      message(U2, 'user', 'second question', '2026-06-01T00:00:02.000Z'),
      message(A2, 'assistant', 'second answer', '2026-06-01T00:00:03.000Z'),
    ]);

    useChatExecutionStore.getState().editMessage(CONV_ID, U2, 'revised question');
    await waitFor(() => mockDeleteRemote.mock.calls.length > 0);

    expect(mockDeleteRemote).toHaveBeenCalledWith(
      CONV_ID,
      [U2, A2],
      expect.objectContaining({ ownerId: 'cloud-variants-test-user' }),
    );
    expect(mockSaveMessage).not.toHaveBeenCalled();
  });

  it('sends a question before its answer when only the question carries the later server time', async () => {
    seedConversation({}, [
      message(U1, 'user', 'first question', '2026-06-01T00:01:15.000Z'),
      message(A1, 'assistant', 'first answer', '2026-06-01T00:00:00.010Z'),
      message(U2, 'user', 'second question', '2026-06-01T00:02:00.000Z'),
      message(A2, 'assistant', 'second answer', '2026-06-01T00:02:01.000Z'),
    ]);

    useChatExecutionStore.getState().editMessage(CONV_ID, U2, 'revised question');
    await waitFor(() => mockStreamChat.mock.calls.length > 0);

    const sent = (mockStreamChat.mock.calls[0]?.[0].messages ?? []).map((m) => m.content);
    expect(sent).toEqual(['first question', 'first answer', 'revised question']);
    await waitFor(() => !useChatExecutionStore.getState().isEditing);
  });

  it('sends the model only the trimmed history while the old tail still exists on the server', async () => {
    seedConversation({}, [
      message(U1, 'user', 'first question', '2026-06-01T00:00:00.000Z'),
      message(A1, 'assistant', 'first answer', '2026-06-01T00:00:01.000Z'),
      message(U2, 'user', 'second question', '2026-06-01T00:00:02.000Z'),
      message(A2, 'assistant', 'second answer', '2026-06-01T00:00:03.000Z'),
    ]);
    let finishDelete: (() => void) | undefined;
    mockDeleteRemote.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishDelete = resolve;
        }),
    );

    useChatExecutionStore.getState().editMessage(CONV_ID, U2, 'revised question');
    await waitFor(() => mockStreamChat.mock.calls.length > 0);

    const sent = (mockStreamChat.mock.calls[0]?.[0].messages ?? []).map((m) => m.content);
    expect(sent).toEqual(['first question', 'first answer', 'revised question']);
    expect(mockDeleteRemote).toHaveBeenCalledWith(CONV_ID, [U2, A2], expect.anything());
    finishDelete?.();
    await waitFor(() => !useChatExecutionStore.getState().isEditing);
  });

  it('does not resend or restore into another account when the account changes before the replacement is admitted', async () => {
    seedConversation({}, [
      message(U1, 'user', 'first account prompt', '2026-06-01T00:00:00.000Z'),
      message(A1, 'assistant', 'first account answer', '2026-06-01T00:00:01.000Z'),
    ]);
    let admit: (() => void) | undefined;
    mockEnsureConsent.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          admit = resolve;
        }),
    );

    useChatExecutionStore.getState().editMessage(CONV_ID, U1, 'old account revision');
    await waitFor(() => admit !== undefined);

    activateCloudAccount('cloud-variants-second-user');
    clearCloudExecutionState();
    useChatCloudMessageStore.getState().clearCloudData();
    seedConversation({}, [
      message(U2, 'user', 'second account prompt', '2026-06-01T00:00:02.000Z'),
      message(A2, 'assistant', 'second account answer', '2026-06-01T00:00:03.000Z'),
    ]);
    admit?.();
    await new Promise((resolve) => setTimeout(resolve, 20));

    expect(rows().map((row) => row.content)).toEqual([
      'second account prompt',
      'second account answer',
    ]);
    expect(mockStreamChat).not.toHaveBeenCalled();
    expect(mockDeleteRemote).not.toHaveBeenCalled();
    expect(useChatExecutionStore.getState().error).toBeNull();
    expect(useChatExecutionStore.getState().isEditing).toBe(false);
  });

  it('keeps the original question and the turns after it, and deletes nothing remotely, when the replacement is refused', async () => {
    const original = [
      message(U1, 'user', 'first question', '2026-06-01T00:00:00.000Z'),
      message(A1, 'assistant', 'first answer', '2026-06-01T00:00:01.000Z'),
      message(U2, 'user', 'second question', '2026-06-01T00:00:02.000Z'),
      message(A2, 'assistant', 'second answer', '2026-06-01T00:00:03.000Z'),
    ];
    seedConversation({}, original);
    useSettingsStore.setState({ reduceSensitiveContent: true });
    const alertSpy = jest.spyOn(Alert, 'alert').mockImplementation(() => {});

    try {
      useChatExecutionStore.getState().editMessage(CONV_ID, U1, 'What does NSFW stand for?');
      await waitFor(() => !useChatExecutionStore.getState().isEditing);

      expect(alertSpy).toHaveBeenCalledWith(
        'Content not available',
        REDUCED_SENSITIVE_CONTENT_REFUSAL,
      );
      expect(rows()).toEqual(original);
      expect(mockDeleteRemote).not.toHaveBeenCalled();
      expect(mockStreamChat).not.toHaveBeenCalled();
    } finally {
      alertSpy.mockRestore();
    }
  });

  it('leaves another account alone when it signs in while the replaced response is being deleted', async () => {
    seedConversation({}, [
      message(U1, 'user', 'first account prompt', '2026-06-01T00:00:00.000Z'),
      message(A1, 'assistant', 'first account answer', '2026-06-01T00:00:01.000Z'),
    ]);
    let finishDelete: (() => void) | undefined;
    mockDeleteRemote.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishDelete = resolve;
        }),
    );

    useChatExecutionStore.getState().retryMessage(CONV_ID, A1);
    await waitFor(() => finishDelete !== undefined);
    expect(mockStreamChat).toHaveBeenCalledTimes(1);

    activateCloudAccount('cloud-variants-second-user');
    clearCloudExecutionState();
    useChatCloudMessageStore.getState().clearCloudData();
    seedConversation({}, [
      message(U2, 'user', 'second account prompt', '2026-06-01T00:00:02.000Z'),
      message(A2, 'assistant', 'second account answer', '2026-06-01T00:00:03.000Z'),
    ]);
    finishDelete?.();
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(rows().map((row) => row.content)).toEqual([
      'second account prompt',
      'second account answer',
    ]);
    expect(mockStreamChat).toHaveBeenCalledTimes(1);
    expect(useChatExecutionStore.getState().error).toBeNull();
  });
});

describe('Cloud message ratings', () => {
  beforeEach(() => {
    seedConversation({}, [
      message(U1, 'user', 'question', '2026-06-01T00:00:00.000Z'),
      message(A1, 'assistant', 'answer', '2026-06-01T00:00:01.000Z'),
    ]);
  });

  it('persists an optimistic rating under the active account', async () => {
    await useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsUp');

    expect(rows()[1]?.metadata?.reaction).toBe('thumbsUp');
    expect(mockSetReactionRemote).toHaveBeenCalledWith(
      CONV_ID,
      A1,
      'thumbsUp',
      expect.objectContaining({ ownerId: 'cloud-variants-test-user' }),
    );
  });

  it('records the rating as response feedback before saving it on the message', async () => {
    const order: string[] = [];
    mockRecordRatingRemote.mockImplementationOnce(async () => void order.push('feedback'));
    mockSetReactionRemote.mockImplementationOnce(async () => void order.push('message'));

    await useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsDown');

    expect(mockRecordRatingRemote).toHaveBeenCalledWith(
      CONV_ID,
      A1,
      'down',
      expect.objectContaining({ ownerId: 'cloud-variants-test-user' }),
    );
    expect(order).toEqual(['feedback', 'message']);
  });

  it('removes the response feedback when the rating is cleared', async () => {
    await useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsUp');
    await useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, null);

    expect(mockRecordRatingRemote.mock.calls.map((call) => call[2])).toEqual(['up', null]);
    expect(rows()[1]?.metadata?.reaction).toBeNull();
  });

  it('keeps the previous rating and says so when the feedback is not accepted', async () => {
    await useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsUp');
    mockSetReactionRemote.mockClear();
    mockRecordRatingRemote.mockRejectedValueOnce(new ApiHttpError('HTTP 503', 503));

    await expect(
      useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsDown'),
    ).rejects.toThrow(RESPONSE_RATING_SEND_FAILED);

    expect(rows()[1]?.metadata?.reaction).toBe('thumbsUp');
    expect(mockSetReactionRemote).not.toHaveBeenCalled();

    mockRecordRatingRemote.mockRejectedValueOnce(new ApiHttpError('HTTP 503', 503));
    await expect(
      useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, null),
    ).rejects.toThrow(RESPONSE_RATING_REMOVE_FAILED);
    expect(rows()[1]?.metadata?.reaction).toBe('thumbsUp');
  });

  it('tells the person to wait when ratings are rate limited', async () => {
    mockRecordRatingRemote.mockRejectedValueOnce(new ApiHttpError('HTTP 429', 429));

    const failure = useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsUp');

    await expect(failure).rejects.toThrow(RESPONSE_RATING_RATE_LIMITED);
    await expect(failure).rejects.toBeInstanceOf(ResponseRatingError);

    expect(rows()[1]?.metadata?.reaction).toBeNull();
  });

  it('restores the previous rating and reports a failed Cloud write', async () => {
    mockSetReactionRemote.mockRejectedValueOnce(new Error('provider token must not appear'));

    await expect(
      useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsDown'),
    ).rejects.toThrow('Could not save your rating');

    expect(rows()[1]?.metadata?.reaction).toBeNull();
  });

  it('reverts a rating on a response the server no longer has, and says so', async () => {
    useChatCloudMessageStore.setState((state) => ({
      messages: {
        ...state.messages,
        [CONV_ID]: (state.messages[CONV_ID] ?? []).map((row) =>
          row.id === A1 ? { ...row, serverVersion: '7' } : row,
        ),
      },
    }));
    mockSetReactionRemote.mockRejectedValueOnce(new ApiHttpError('Message not found', 404));

    await expect(
      useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsUp'),
    ).rejects.toThrow(
      'This response is no longer saved in AGI Cloud, so your rating was not kept.',
    );

    expect(rows()[1]?.metadata?.reaction).toBeNull();
  });

  it('keeps a rating on a response not yet saved to the server and sends it with the next sync', async () => {
    mockSetReactionRemote.mockRejectedValueOnce(new ApiHttpError('Message not found', 404));

    await useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsUp');

    expect(rows()[1]?.metadata?.reaction).toBe('thumbsUp');
    expect(useCloudSyncStateStore.getState().dirtyMessages).toContainEqual({
      conversationId: CONV_ID,
      messageId: A1,
    });
  });

  it('does not restore an old rating into the next account', async () => {
    let failWrite: ((error: Error) => void) | undefined;
    mockSetReactionRemote.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          failWrite = reject;
        }),
    );
    const pending = useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsUp');
    await waitFor(() => failWrite !== undefined);

    activateCloudAccount('cloud-variants-second-user');
    useChatCloudMessageStore.getState().clearCloudData();
    seedConversation({}, [
      message(U2, 'user', 'new question', '2026-06-01T00:00:02.000Z'),
      message(A2, 'assistant', 'new answer', '2026-06-01T00:00:03.000Z'),
    ]);
    failWrite?.(new Error('old account write failed'));
    await expect(pending).resolves.toBeUndefined();

    expect(rows().map((row) => row.content)).toEqual(['new question', 'new answer']);
  });

  it('does not roll back a newer rating when an older write fails', async () => {
    let failFirstWrite: ((error: Error) => void) | undefined;
    mockSetReactionRemote.mockImplementationOnce(
      () =>
        new Promise<void>((_resolve, reject) => {
          failFirstWrite = reject;
        }),
    );
    const first = useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsUp');
    await waitFor(() => failFirstWrite !== undefined);
    const second = useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsDown');
    failFirstWrite?.(new Error('older write failed'));
    await expect(first).resolves.toBeUndefined();
    await expect(second).resolves.toBeUndefined();
    expect(rows()[1]?.metadata?.reaction).toBe('thumbsDown');
  });

  it('rolls two failed consecutive ratings back to the last confirmed value', async () => {
    let failFirstWrite: ((error: Error) => void) | undefined;
    mockSetReactionRemote
      .mockImplementationOnce(
        () =>
          new Promise<void>((_resolve, reject) => {
            failFirstWrite = reject;
          }),
      )
      .mockRejectedValueOnce(new Error('second write failed'));

    const first = useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsUp');
    await waitFor(() => failFirstWrite !== undefined);
    const second = useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsDown');
    failFirstWrite?.(new Error('first write failed'));

    await expect(first).resolves.toBeUndefined();
    await expect(second).rejects.toThrow('Could not save your rating');
    expect(rows()[1]?.metadata?.reaction).toBeNull();
  });
});

describe('a reason sent with a thumbs-down', () => {
  beforeEach(() => {
    seedConversation({}, [
      message(U1, 'user', 'question', '2026-06-01T00:00:00.000Z'),
      message(A1, 'assistant', 'answer', '2026-06-01T00:00:01.000Z'),
    ]);
  });

  it('sends the reason and the trimmed details with the down rating, without saving the rating twice', async () => {
    await useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsDown');
    mockSetReactionRemote.mockClear();

    await useChatMessageStore
      .getState()
      .submitResponseRatingDetails(CONV_ID, A1, { reason: 'inaccurate', comment: '  wrong year ' });

    expect(mockRecordRatingRemote).toHaveBeenLastCalledWith(
      CONV_ID,
      A1,
      'down',
      expect.objectContaining({ ownerId: 'cloud-variants-test-user' }),
      { reason: 'inaccurate', comment: 'wrong year' },
    );
    expect(mockSetReactionRemote).not.toHaveBeenCalled();
    expect(rows()[1]?.metadata?.reaction).toBe('thumbsDown');
  });

  it('rates the answer down when the reason is the first thing sent', async () => {
    await useChatMessageStore
      .getState()
      .submitResponseRatingDetails(CONV_ID, A1, { reason: null, comment: 'Too long' });

    expect(mockRecordRatingRemote).toHaveBeenCalledWith(
      CONV_ID,
      A1,
      'down',
      expect.objectContaining({ ownerId: 'cloud-variants-test-user' }),
      { reason: null, comment: 'Too long' },
    );
    expect(mockSetReactionRemote).toHaveBeenCalledWith(
      CONV_ID,
      A1,
      'thumbsDown',
      expect.objectContaining({ ownerId: 'cloud-variants-test-user' }),
    );
    expect(rows()[1]?.metadata?.reaction).toBe('thumbsDown');
  });

  it('keeps the saved down rating and tells the person to wait when the reason is rate limited', async () => {
    await useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsDown');
    mockRecordRatingRemote.mockRejectedValueOnce(new ApiHttpError('HTTP 429', 429));

    await expect(
      useChatMessageStore
        .getState()
        .submitResponseRatingDetails(CONV_ID, A1, { reason: 'style', comment: '' }),
    ).rejects.toThrow(RESPONSE_RATING_RATE_LIMITED);

    expect(rows()[1]?.metadata?.reaction).toBe('thumbsDown');
  });

  it('puts back the earlier rating when a reason sent first is refused', async () => {
    await useChatMessageStore.getState().setMessageReaction(CONV_ID, A1, 'thumbsUp');
    mockRecordRatingRemote.mockRejectedValueOnce(new ApiHttpError('HTTP 503', 503));

    await expect(
      useChatMessageStore
        .getState()
        .submitResponseRatingDetails(CONV_ID, A1, { reason: 'incomplete', comment: '' }),
    ).rejects.toThrow(RESPONSE_RATING_SEND_FAILED);

    expect(rows()[1]?.metadata?.reaction).toBe('thumbsUp');
  });

  it('sends nothing when there is no reason and no details', async () => {
    const refused = useChatMessageStore
      .getState()
      .submitResponseRatingDetails(CONV_ID, A1, { reason: null, comment: '   ' });

    await expect(refused).rejects.toThrow('Choose a reason or add details first.');
    await expect(refused).rejects.toBeInstanceOf(ResponseRatingError);

    expect(mockRecordRatingRemote).not.toHaveBeenCalled();
    expect(rows()[1]?.metadata?.reaction).toBeUndefined();
  });

  it('sends nothing for an answer in a Local chat', async () => {
    const localId = '0190a000-0000-7000-8000-0000000000e1';
    const localAnswer = '0190a000-0000-7000-8000-0000000000e2';
    useChatMessageStore.setState({
      conversations: [
        {
          id: localId,
          title: 'Local Chat',
          createdAt: '2026-06-01T00:00:00.000Z',
          updatedAt: '2026-06-01T00:00:00.000Z',
          messageCount: 1,
          pinned: false,
          executionMode: 'local',
        },
      ],
      messages: {
        [localId]: [
          {
            id: localAnswer,
            conversationId: localId,
            role: 'assistant',
            content: 'local answer',
            createdAt: '2026-06-01T00:00:01.000Z',
          },
        ],
      },
    });

    await expect(
      useChatMessageStore
        .getState()
        .submitResponseRatingDetails(localId, localAnswer, { reason: 'other', comment: 'x' }),
    ).rejects.toThrow('A reason can be sent only for an answer in a Cloud chat.');

    expect(mockRecordRatingRemote).not.toHaveBeenCalled();
    expect(mockSetReactionRemote).not.toHaveBeenCalled();
  });
});

describe('edit acceptance', () => {
  beforeEach(() => {
    seedConversation({ activeLeafMessageId: A1 }, [
      message(U1, 'user', 'first question', '2026-06-01T00:00:00.000Z', null),
      message(A1, 'assistant', 'first answer', '2026-06-01T00:00:01.000Z', U1),
    ]);
  });

  it('reports a started edit as accepted', async () => {
    const accepted = useChatExecutionStore.getState().editMessage(CONV_ID, U1, 'revised question');
    expect(accepted).toBe(true);
    await waitFor(() => !useChatExecutionStore.getState().isEditing);
  });

  it('refuses a message that is not in the conversation', () => {
    expect(useChatExecutionStore.getState().editMessage(CONV_ID, A1, 'not a question')).toBe(false);
    expect(
      useChatExecutionStore.getState().editMessage(CONV_ID, 'missing-message', 'nothing'),
    ).toBe(false);
    expect(rows().map((row) => row.content)).toEqual(['first question', 'first answer']);
  });

  it('refuses while the conversation is still streaming and leaves the conversation untouched', async () => {
    let finishStream: (() => void) | undefined;
    mockStreamChat.mockImplementationOnce(async (_body, callbacks: StreamCallbacks) => {
      await new Promise<void>((resolve) => {
        finishStream = resolve;
      });
      callbacks.onDone();
    });

    useChatExecutionStore.getState().retryMessage(CONV_ID, A1);
    await waitFor(() => finishStream !== undefined);

    const accepted = useChatExecutionStore.getState().editMessage(CONV_ID, U1, 'revised question');
    expect(accepted).toBe(false);
    expect(useChatExecutionStore.getState().isEditing).toBe(false);
    expect(mockDeleteRemote).not.toHaveBeenCalled();
    expect(rows().some((row) => row.content === 'revised question')).toBe(false);

    finishStream?.();
    await waitFor(() => settledAssistants().length === 2);
  });
});
