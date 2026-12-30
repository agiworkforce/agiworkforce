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

import { Alert } from 'react-native';
import { getProviderOfferings } from '@agiworkforce/types';
import { api } from '../services/api';
import { managedCloudChat } from '../services/managedCloudChat';
import { streamChat, type StreamCallbacks } from '../services/streaming';
import { PLAN_NOT_LOADED_MESSAGE, useChatExecutionStore } from '../stores/chat/chatExecutionStore';
import { useChatCloudMessageStore } from '../stores/chat/chatCloudMessageStore';
import { useCloudSyncStateStore } from '../stores/chat/cloudSyncStateStore';
import { useChatAppModeStore } from '../src/features/chat/store/appModeStore';
import { useChatMessageStore } from '../stores/chat/chatMessageStore';
import { requireAutoMode, requireFreeMobileCloudModel } from '../test-utils/modelFixtures';
import { useTierStore } from '../src/features/billing/store';
import {
  __resetCloudAccountSessionForTests,
  activateCloudAccount,
  captureCloudAccountEpoch,
} from '../src/features/auth/services/cloudAccountSession';
import { useFreeQuotaCatalogueStore } from '../src/features/model-picker/freeQuotaCatalogue';
import { isFreeQuotaTurnModelId } from '../src/features/model-picker/service';
import { resolveMobileCloudDispatch } from '../src/features/chat/utils/cloudDispatchRouting';
import { resolveMobileImageGenerationRequest } from '../src/features/chat/actions/resolveMobileImageGenerationRequest';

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

describe('what an Auto turn asks the server for', () => {
  const ANSWER = 'The plan has two parts, and the first of them';

  async function sentModels(tier: 'free' | 'premium'): Promise<string[]> {
    useTierStore.setState({ tier, billingTier: tier, capabilityHandshakeReceived: true });
    const auto = requireAutoMode().id;
    seedConversation(auto);
    mockStreamChat.mockImplementation(async (_body, callbacks: StreamCallbacks) => {
      callbacks.onDelta({ content: ANSWER });
      callbacks.onDelta({ finish_reason: 'length' });
      callbacks.onDone?.();
    });

    await useChatExecutionStore.getState().sendMessage(CONV_ID, 'Plan the week for me', auto);
    const answer = (useChatCloudMessageStore.getState().messages[CONV_ID] ?? []).find(
      (message) => message.role === 'assistant',
    );
    await useChatExecutionStore.getState().continueCloudAnswer(CONV_ID, answer!.id);

    return mockStreamChat.mock.calls.map(([body]) => body.model);
  }

  it.each(['free', 'premium'] as const)(
    'says Auto on %s, for the turn and its continuation, so the server may move it past an outage',
    async (tier) => {
      const auto = requireAutoMode().id;

      expect(await sentModels(tier)).toEqual([auto, auto]);
    },
  );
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

describe('an Auto message the phone has no route for', () => {
  const NEEDS_TOOLS = 'Create a PDF with three illustrations';
  const send = async (planKnown: boolean) => {
    useTierStore.setState({
      tier: planKnown ? 'premium' : 'free',
      billingTier: planKnown ? 'premium' : 'free',
      capabilityHandshakeReceived: planKnown,
      refreshTier: jest.fn(async () => false),
    });
    const auto = requireAutoMode().id;
    seedConversation(auto);
    mockStreamChat.mockImplementation(async (_body, callbacks: StreamCallbacks) => {
      callbacks.onDone?.();
    });
    const accepted = await useChatExecutionStore.getState().sendMessage(CONV_ID, NEEDS_TOOLS, auto);
    return { accepted, auto };
  };
  const { refreshTier } = useTierStore.getState();
  afterEach(() => useTierStore.setState({ refreshTier }));

  it('has no route on the phone, or the next test proves nothing', () => {
    expect(
      resolveMobileCloudDispatch({
        selection: requireAutoMode().id,
        message: NEEDS_TOOLS,
        subscriptionTier: 'premium',
      }).status,
    ).toBe('unavailable');
  });

  it.each([true, false])('goes to the server, which chooses (plan known: %s)', async (known) => {
    const { accepted, auto } = await send(known);
    expect(useChatExecutionStore.getState().error).toBeNull();
    expect(accepted).toBe(true);
    expect(mockStreamChat).toHaveBeenCalledTimes(1);
    const body = mockStreamChat.mock.calls[0]![0] as { model: string };
    expect(body.model).toBe(auto);
  });
});

describe('a typed picture request with a named model before the plan is known', () => {
  const { refreshTier } = useTierStore.getState();
  const refreshPlan = jest.fn<Promise<boolean>, []>();

  beforeEach(() => {
    useChatAppModeStore.getState().setAppMode('cloud');
    useTierStore.setState({
      tier: 'free',
      billingTier: 'free',
      capabilityHandshakeReceived: false,
      lastRefreshedAt: null,
      isRefreshing: false,
      refreshTier: refreshPlan,
    });
    refreshPlan.mockResolvedValue(false);
    mockStreamChat.mockImplementation(async (_body, callbacks: StreamCallbacks) => {
      callbacks.onDone?.();
    });
  });

  afterEach(() => {
    useTierStore.setState({
      refreshTier,
      capabilityHandshakeReceived: false,
      lastRefreshedAt: null,
    });
  });

  it('is not sent on a guessed plan, and the text stays for Retry', async () => {
    const named = requireFreeMobileCloudModel().id;
    seedConversation(named);

    const accepted = await useChatExecutionStore
      .getState()
      .sendMessage(CONV_ID, PICTURE_REQUEST, named);

    expect(refreshPlan).toHaveBeenCalled();
    expect(accepted).toBe(false);
    expect(mockStreamChat).not.toHaveBeenCalled();
    expect(useChatExecutionStore.getState().error).toBe(PLAN_NOT_LOADED_MESSAGE);
    expect(useChatExecutionStore.getState().planWait).toBeNull();
  });

  it('still sends an ordinary message with that model', async () => {
    const named = requireFreeMobileCloudModel().id;
    seedConversation(named);

    const accepted = await useChatExecutionStore
      .getState()
      .sendMessage(CONV_ID, 'Summarise the plan for the week', named);

    expect(accepted).toBe(true);
    expect(mockStreamChat).toHaveBeenCalledTimes(1);
    expect(useChatExecutionStore.getState().error).toBeNull();
  });

  it('ends a send whose caller found no plan as an Auto send with no plan ends, with no second plan request', async () => {
    const auto = requireAutoMode().id;
    seedConversation(auto);
    const refusal = () => {
      const state = useChatExecutionStore.getState();
      return {
        error: state.error,
        errorRetry: state.errorRetry,
        errorConversationId: state.errorConversationId,
        failureCode: state.failureCode,
        paywallError: state.paywallError,
        providerConsentError: state.providerConsentError,
        freeCapacityError: state.freeCapacityError,
        planWait: state.planWait,
        isStreaming: state.isStreaming,
      };
    };

    const autoAccepted = await useChatExecutionStore
      .getState()
      .sendMessage(CONV_ID, PICTURE_REQUEST, auto);
    const autoRefusal = refusal();
    expect(autoAccepted).toBe(false);
    expect(autoRefusal.error).toBe(PLAN_NOT_LOADED_MESSAGE);

    useChatExecutionStore.getState().clearError();
    refreshPlan.mockReset();
    refreshPlan.mockImplementation(async () => {
      useTierStore.setState({
        tier: 'max',
        billingTier: 'max',
        grantedCapabilities: ['canUseImages'],
        lastRefreshedAt: '2026-12-20T00:00:00.000Z',
      });
      return true;
    });
    const named = requireFreeMobileCloudModel().id;

    const accepted = await useChatExecutionStore
      .getState()
      .sendMessage(CONV_ID, PICTURE_REQUEST, named, undefined, { planNotLoaded: true });

    expect(accepted).toBe(false);
    expect(refreshPlan).not.toHaveBeenCalled();
    expect(mockStreamChat).not.toHaveBeenCalled();
    expect(refusal()).toEqual(autoRefusal);
  });
});

describe('a typed picture request to a provider-funded Free model before the plan is known', () => {
  const { refreshTier } = useTierStore.getState();
  const refreshPlan = jest.fn<Promise<boolean>, []>();

  function readyFreeQuotaChatModel(readsImages = false): string {
    const offering = Object.entries(getProviderOfferings()).find(
      ([, candidate]) =>
        candidate.quotaProbeProtocol === 'chat' &&
        candidate.category === 'chat' &&
        (!readsImages || candidate.quotaChatImageInput === true),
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
    (api.get as jest.Mock).mockResolvedValue(useFreeQuotaCatalogueStore.getState().catalogue);
    jest.spyOn(managedCloudChat, 'getConversation').mockResolvedValue({
      conversation: {
        id: CONV_ID,
        title: 'Cloud Chat',
        projectId: null,
        pinned: false,
        starred: false,
        archived: false,
        isTemporary: false,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      },
      messages: [],
      total: 0,
    });
    return model;
  }

  beforeEach(() => {
    useChatAppModeStore.getState().setAppMode('cloud');
    useTierStore.setState({
      tier: 'free',
      billingTier: 'free',
      capabilityHandshakeReceived: false,
      lastRefreshedAt: null,
      isRefreshing: false,
      refreshTier: refreshPlan,
    });
    refreshPlan.mockResolvedValue(false);
    mockStreamChat.mockImplementation(async (_body, callbacks: StreamCallbacks) => {
      callbacks.onDone?.();
    });
  });

  afterEach(() => {
    useTierStore.setState({
      refreshTier,
      capabilityHandshakeReceived: false,
      lastRefreshedAt: null,
    });
    useFreeQuotaCatalogueStore.setState({ account: null, catalogue: null, error: null });
    jest.restoreAllMocks();
  });

  it('is not sent on a guessed plan, and the text stays for Retry', async () => {
    const model = readyFreeQuotaChatModel();
    expect(isFreeQuotaTurnModelId(model)).toBe(true);
    const onPlan = (subscriptionTier: string, grantedCapabilities: string[]) =>
      resolveMobileImageGenerationRequest({
        executionMode: 'cloud',
        text: PICTURE_REQUEST,
        mediaMode: 'text',
        selection: model,
        subscriptionTier,
        attachments: [],
        globalImageGenerationEnabled: true,
        imageGenerationEnabled: true,
        isClerkSignedIn: true,
        ownerId: 'free-picture-request-test-user',
        grantedCapabilities,
        isOnline: true,
      });
    expect(onPlan('free', [])).toMatchObject({ status: 'blocked', code: 'plan_required' });
    expect(onPlan('max', ['canUseImages'])).toMatchObject({
      status: 'blocked',
      code: 'route_unavailable',
    });
    seedConversation(model);

    const accepted = await useChatExecutionStore
      .getState()
      .sendMessage(CONV_ID, PICTURE_REQUEST, model);

    expect(accepted).toBe(false);
    expect(mockStreamChat).not.toHaveBeenCalled();
    expect(useChatExecutionStore.getState().error).toBe(PLAN_NOT_LOADED_MESSAGE);
    expect(useChatExecutionStore.getState().planWait).toBeNull();
  });

  it('sends a picture-worded message with a photo, which no plan sends anywhere else', async () => {
    const model = readyFreeQuotaChatModel(true);
    seedConversation(model);
    const assetId = '0190a000-0000-7000-8000-0000000000d2';
    jest.spyOn(Alert, 'alert').mockImplementation((_title, _message, buttons) => {
      buttons?.find((button) => button.text === 'Upload & Send')?.onPress?.();
    });
    (api.uploadFile as jest.Mock).mockResolvedValue({
      id: assetId,
      url: 'https://agi.example/bicycle.png',
      mimeType: 'image/png',
      name: 'bicycle.png',
      byteCount: 100,
      type: 'image',
    });

    const accepted = await useChatExecutionStore
      .getState()
      .sendMessage(CONV_ID, PICTURE_REQUEST, model, [
        {
          id: 'bicycle-photo',
          uri: 'file:///bicycle.png',
          mimeType: 'image/png',
          fileName: 'bicycle.png',
        },
      ]);

    expect(useChatExecutionStore.getState().error).toBeNull();
    expect(accepted).toBe(true);
    expect(mockStreamChat).toHaveBeenCalledTimes(1);
    expect(mockStreamChat.mock.calls[0]![0]).toMatchObject({
      model,
      messages: expect.arrayContaining([
        {
          role: 'user',
          content: [
            { type: 'text', text: PICTURE_REQUEST },
            { type: 'file', file: { asset_id: assetId } },
          ],
        },
      ]),
    });
  });

  it('still sends an ordinary message with that model', async () => {
    const model = readyFreeQuotaChatModel();
    seedConversation(model);

    const accepted = await useChatExecutionStore
      .getState()
      .sendMessage(CONV_ID, 'Summarise the plan for the week', model);

    expect(accepted).toBe(true);
    expect(mockStreamChat).toHaveBeenCalledTimes(1);
    expect(useChatExecutionStore.getState().error).toBeNull();
  });
});
