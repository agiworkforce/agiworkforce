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
import { useChatExecutionStore } from '../stores/chat/chatExecutionStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '../stores/chat/cloudSyncStateStore';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useChatMessageStore } from '../stores/chat/chatMessageStore';
import { requireAutoMode } from '../test-utils/modelFixtures';
import { useTierStore } from '../src/features/billing/store';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

const mockStreamChat = streamChat as jest.MockedFunction<typeof streamChat>;

const CONV_ID = '0190a000-0000-7000-8000-0000000000d1';
const PICTURE_REQUEST = 'Generate an image of a red bicycle leaning on a brick wall';

function seedConversation(model: string) {
  useChatCloudMessageStore.getState().addCloudConversation({
    id: CONV_ID,
    title: 'Cloud Chat',
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    messageCount: 0,
    pinned: false,
    model,
    executionMode: 'cloud',
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('free-picture-request-test-user');
  useCloudSyncStateStore.getState().reset();
  useChatCloudMessageStore.getState().clearCloudData();
  useChatMessageStore.setState({ conversations: [], messages: {} });
  useChatExecutionStore.setState({ error: null, paywallError: null, providerConsentError: null });
  useChatAppModeStore.getState().setAppMode('local');
});

describe('a typed picture request on a plan without image generation', () => {
  it('goes to the Cloud chat route as an ordinary turn on Free', async () => {
    useTierStore.setState({ tier: 'free', billingTier: 'free', capabilityHandshakeReceived: true });
    const auto = requireAutoMode().id;
    seedConversation(auto);
    mockStreamChat.mockImplementation(async (_body, callbacks: StreamCallbacks) => {
      callbacks.onDone?.();
    });

    const accepted = await useChatExecutionStore
      .getState()
      .sendMessage(CONV_ID, PICTURE_REQUEST, auto);

    expect(accepted).toBe(true);
    expect(useChatExecutionStore.getState().error).toBeNull();
    expect(mockStreamChat).toHaveBeenCalledTimes(1);
    const body = mockStreamChat.mock.calls[0]![0] as {
      messages: Array<{ role: string; content: unknown }>;
    };
    expect(body).toHaveProperty('stream', true);
    expect(body.messages.at(-1)).toMatchObject({ role: 'user', content: PICTURE_REQUEST });
  });

  it('still refuses a chat turn on a plan with image generation, which takes the media path', async () => {
    useTierStore.setState({
      tier: 'premium',
      billingTier: 'premium',
      capabilityHandshakeReceived: true,
    });
    const auto = requireAutoMode().id;
    seedConversation(auto);

    const accepted = await useChatExecutionStore
      .getState()
      .sendMessage(CONV_ID, PICTURE_REQUEST, auto);

    expect(accepted).toBe(false);
    expect(useChatExecutionStore.getState().error).toBe(
      'This request requires the AGI Cloud media workflow.',
    );
    expect(mockStreamChat).not.toHaveBeenCalled();
  });
});
