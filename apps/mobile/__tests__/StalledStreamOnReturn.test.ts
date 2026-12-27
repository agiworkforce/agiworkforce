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
    api: {
      get: jest.fn(),
      post: jest.fn(),
      put: jest.fn(),
      delete: jest.fn(),
      uploadFile: jest.fn(),
    },
    ApiPaywallError: MockApiPaywallError,
  };
});

jest.mock('../services/streaming', () => ({
  streamChat: jest.fn(),
  cancelMobileCloudAgentRun: jest.fn().mockResolvedValue(undefined),
  cancelMobileCloudSend: jest.fn(async () => undefined),
}));
jest.mock('../services/replyReadyNotice', () => ({
  announceReplyReadyInBackground: jest.fn(),
}));
jest.mock('../services/llmGate', () => ({
  ensureCloudSendConsent: jest.fn().mockResolvedValue(undefined),
  CloudProviderConsentRequiredError: class CloudProviderConsentRequiredError extends Error {},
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

import { AppState } from 'react-native';
import { TIMEOUTS } from '../lib/constants';
import { streamChat, type StreamCallbacks } from '../services/streaming';
import { STREAM_INTERRUPTED_FAILURE_CODE } from '../services/streamConnectionLost';
import { clearCloudExecutionState, useChatExecutionStore } from '../stores/chat/chatExecutionStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '../stores/chat/cloudSyncStateStore';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useChatMessageStore } from '../stores/chat/chatMessageStore';
import { continuableCloudModel } from '../src/features/chat/utils/continuableAnswer';
import { streamFailureNoticeText } from '../src/features/chat/utils/messageStreamError';
import { requireFreeMobileCloudModel } from '../test-utils/modelFixtures';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

const appStateChangeListeners = (AppState.addEventListener as jest.Mock).mock.calls
  .filter(([type]) => type === 'change')
  .map(([, listener]) => listener as (state: string) => void);

const mockStreamChat = streamChat as jest.MockedFunction<typeof streamChat>;

const CONV_ID = '0190a000-0000-7000-8000-000000000081';
const CLOUD_MODEL = requireFreeMobileCloudModel().id;
const WRITTEN = 'The keeper climbed the stairs at dusk, as he had for forty years, and';
const REST = ' lit the lamp.';
const STALL_MS = TIMEOUTS.STREAM_STALL;

interface WritingTurn {
  callbacks: StreamCallbacks;
  signal: AbortSignal;
}

let now = 1_700_000_000_000;

beforeEach(() => {
  jest.clearAllMocks();
  mockStreamChat.mockReset();
  now = 1_700_000_000_000;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  clearCloudExecutionState();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('stalled-stream-user');
  useCloudSyncStateStore.getState().reset();
  useChatCloudMessageStore.getState().clearCloudData();
  useChatMessageStore.setState({ conversations: [], messages: {} });
  useChatExecutionStore.setState({ error: null, paywallError: null });
  useChatAppModeStore.getState().setAppMode('local');
  useChatCloudMessageStore.getState().addCloudConversation({
    id: CONV_ID,
    title: 'Lighthouse',
    createdAt: new Date(now).toISOString(),
    updatedAt: new Date(now).toISOString(),
    messageCount: 0,
    pinned: false,
    model: CLOUD_MODEL,
    executionMode: 'cloud',
  });
  useChatMessageStore.getState().setCurrentConversationId(CONV_ID);
});

afterEach(() => {
  jest.restoreAllMocks();
});

function conversation() {
  return useChatCloudMessageStore
    .getState()
    .conversations.find((candidate) => candidate.id === CONV_ID)!;
}

function answer() {
  return (useChatCloudMessageStore.getState().messages[CONV_ID] ?? []).find(
    (message) => message.role === 'assistant',
  );
}

// A stream with no run to follow that goes silent: the phone suspended the app.
function writeThenGoSilent(text: string): Promise<WritingTurn> {
  return new Promise<WritingTurn>((resolve) => {
    mockStreamChat.mockImplementationOnce(async (_body, callbacks, signal) => {
      callbacks.onDelta({ content: text });
      resolve({ callbacks, signal: signal! });
      await new Promise<void>((settle) =>
        signal?.addEventListener('abort', () => settle(), { once: true }),
      );
    });
  });
}

function returnToTheAppAfter(ms: number) {
  now += ms;
  for (const listener of appStateChangeListeners) listener('background');
  for (const listener of appStateChangeListeners) listener('active');
}

async function stallAnAnswer(): Promise<string> {
  const writing = writeThenGoSilent(WRITTEN);
  const sent = useChatExecutionStore
    .getState()
    .sendMessage(CONV_ID, 'Write a long story about a lighthouse keeper.', CLOUD_MODEL);
  const turn = await writing;
  expect(answer()).toMatchObject({ content: WRITTEN, isStreaming: true });

  returnToTheAppAfter(STALL_MS + 1_000);
  expect(turn.signal.aborted).toBe(true);
  await sent;
  return answer()!.id;
}

describe('an answer that stopped arriving while the phone had the app suspended', () => {
  it('is never shown as the person pressing Stop', async () => {
    await stallAnAnswer();

    expect(answer()).toMatchObject({ content: WRITTEN, isStreaming: false });
    expect(answer()?.metadata?.finishReason).not.toBe('stopped');
  });

  it('says the reply was interrupted and keeps what was written', async () => {
    await stallAnAnswer();

    const settled = answer()!;
    expect(settled.metadata?.streamError).toMatchObject({
      code: STREAM_INTERRUPTED_FAILURE_CODE,
      retryable: true,
    });
    expect(streamFailureNoticeText(settled)).toContain('interrupted');
  });

  it('offers Continue from the text that arrived', async () => {
    await stallAnAnswer();

    expect(continuableCloudModel(conversation(), answer()!)).toBe(CLOUD_MODEL);
  });

  it('continues the cut-off answer when the person asks', async () => {
    const answerId = await stallAnAnswer();
    mockStreamChat.mockImplementationOnce(async (_body, callbacks) => {
      callbacks.onDelta({ content: REST });
      callbacks.onDone();
    });

    await expect(
      useChatExecutionStore.getState().continueCloudAnswer(CONV_ID, answerId),
    ).resolves.toBe(true);

    expect(answer()?.content).toBe(WRITTEN + REST);
    expect(answer()?.metadata?.streamError).toBeUndefined();
  });

  it('says a continuation interrupted the same way was interrupted, not stopped', async () => {
    const answerId = await stallAnAnswer();
    const writing = writeThenGoSilent(REST);
    const continued = useChatExecutionStore.getState().continueCloudAnswer(CONV_ID, answerId);
    const turn = await writing;

    returnToTheAppAfter(STALL_MS + 1_000);
    expect(turn.signal.aborted).toBe(true);
    await continued;

    expect(answer()?.isStreaming).toBe(false);
    expect(answer()?.metadata?.finishReason).not.toBe('stopped');
    expect(answer()?.metadata?.streamError).toMatchObject({
      code: STREAM_INTERRUPTED_FAILURE_CODE,
    });
  });

  it('leaves a quick return alone so the answer keeps streaming', async () => {
    const writing = writeThenGoSilent(WRITTEN);
    const sent = useChatExecutionStore
      .getState()
      .sendMessage(CONV_ID, 'Write a long story about a lighthouse keeper.', CLOUD_MODEL);
    const turn = await writing;

    returnToTheAppAfter(5_000);

    expect(turn.signal.aborted).toBe(false);
    expect(answer()?.isStreaming).toBe(true);
    useChatExecutionStore.getState().stopStreaming();
    await sent;
  });
});

describe('a Stop press after an interrupted answer', () => {
  it('still settles the next answer as stopped by the person', async () => {
    await stallAnAnswer();
    const writing = writeThenGoSilent(WRITTEN);
    const sent = useChatExecutionStore.getState().sendMessage(CONV_ID, 'Again.', CLOUD_MODEL);
    await writing;

    useChatExecutionStore.getState().stopStreaming();
    await sent;

    const rows = (useChatCloudMessageStore.getState().messages[CONV_ID] ?? []).filter(
      (message) => message.role === 'assistant',
    );
    const latest = rows[rows.length - 1];
    expect(latest?.metadata?.finishReason).toBe('stopped');
    expect(latest?.metadata?.streamError).toBeUndefined();
  });
});
