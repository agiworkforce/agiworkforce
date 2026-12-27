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

jest.mock('../services/streaming', () => ({
  streamChat: jest.fn(),
  cancelMobileCloudSend: jest.fn(async () => undefined),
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
import { ensureCloudSendConsent } from '../services/llmGate';
import { useChatExecutionStore } from '../stores/chat/chatExecutionStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '../stores/chat/cloudSyncStateStore';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useChatMessageStore } from '../stores/chat/chatMessageStore';
import { requireMobileCloudModel } from '../test-utils/modelFixtures';
import { useTierStore } from '../src/features/billing/store';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
} from '../src/features/auth/services/cloudAccountSession';

const mockStreamChat = streamChat as jest.MockedFunction<typeof streamChat>;
const mockEnsureCloudSendConsent = ensureCloudSendConsent as jest.MockedFunction<
  typeof ensureCloudSendConsent
>;

const CONV_ID = '0190a000-0000-7000-8000-0000000000c1';
const CLOUD_PROVIDER = 'anthropic';
const ENTITLED_TIER = 'max';

function cloudModelForProvider(provider: string): string {
  return requireMobileCloudModel(
    (model) => model.provider === provider,
    `Mobile Cloud model served by ${provider}`,
  ).id;
}

beforeEach(() => {
  jest.clearAllMocks();
  __resetCloudAccountSessionForTests();
  activateCloudAccount('cn-hq-consent-test-user');
  useCloudSyncStateStore.getState().reset();
  useChatCloudMessageStore.getState().clearCloudData();
  useChatMessageStore.setState({ conversations: [], messages: {} });
  useChatExecutionStore.setState({ error: null, paywallError: null, providerConsentError: null });
  useChatAppModeStore.getState().setAppMode('local');
  useTierStore.setState({ tier: ENTITLED_TIER, billingTier: ENTITLED_TIER });
});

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

describe('a send in flight before its stream opens', () => {
  it('counts as streaming from the moment it starts until it settles', async () => {
    const model = cloudModelForProvider(CLOUD_PROVIDER);
    seedConversation(model);
    let grantConsent: () => void = () => undefined;
    mockEnsureCloudSendConsent.mockImplementationOnce(
      () => new Promise<void>((resolve) => (grantConsent = resolve)),
    );
    mockStreamChat.mockImplementation(async (_body, callbacks: StreamCallbacks) => {
      callbacks.onError(new Error('stream refused'));
    });

    const sending = useChatExecutionStore.getState().sendMessage(CONV_ID, 'hello', model);

    expect(mockStreamChat).not.toHaveBeenCalled();
    expect(useChatExecutionStore.getState().streamingConversationIds).toContain(CONV_ID);
    expect(useChatExecutionStore.getState().isStreaming).toBe(true);

    grantConsent();
    await sending;

    expect(useChatExecutionStore.getState().streamingConversationIds).not.toContain(CONV_ID);
    expect(useChatExecutionStore.getState().isStreaming).toBe(false);
  });

  it('stops counting a send the person stopped before its stream opened', async () => {
    const model = cloudModelForProvider(CLOUD_PROVIDER);
    seedConversation(model);
    useChatMessageStore.setState({ currentConversationId: CONV_ID });
    let grantConsent: () => void = () => undefined;
    mockEnsureCloudSendConsent.mockImplementationOnce(
      () => new Promise<void>((resolve) => (grantConsent = resolve)),
    );

    const sending = useChatExecutionStore.getState().sendMessage(CONV_ID, 'hello', model);
    expect(useChatExecutionStore.getState().streamingConversationIds).toContain(CONV_ID);

    useChatExecutionStore.getState().stopStreaming();
    expect(useChatExecutionStore.getState().streamingConversationIds).not.toContain(CONV_ID);

    grantConsent();
    await expect(sending).resolves.toBe(true);
    expect(mockStreamChat).not.toHaveBeenCalled();
    const rows = useChatCloudMessageStore.getState().messages[CONV_ID] ?? [];
    expect(rows.map((row) => row.role)).toEqual(['user']);
    expect(rows[0]?.metadata?.finishReason).toBe('stopped');
    expect(useChatExecutionStore.getState().streamingConversationIds).not.toContain(CONV_ID);
  });
});
