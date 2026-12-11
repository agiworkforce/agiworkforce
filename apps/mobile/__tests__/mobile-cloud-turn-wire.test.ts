import { requireMobileCloudModel } from '../test-utils/modelFixtures';
import { FREE_QUOTA_COMPLETIONS_PATH } from '@agiworkforce/cloud-contracts';
import { getProviderOfferings } from '@agiworkforce/types';

const guardedFetchMock = jest.fn();
const MODEL_ID = requireMobileCloudModel().id;
const FREE_CHAT_MODEL_ID = Object.entries(getProviderOfferings()).find(
  ([, offering]) => offering.category === 'chat' && offering.quotaProbeProtocol === 'chat',
)?.[0];

const SSE = [
  'data: {"choices":[{"delta":{"content":"ok"}}]}',
  '',
  'data: {"choices":[{"finish_reason":"stop"}]}',
  '',
  'data: [DONE]',
  '',
].join('\n');

const CONVERSATION_ID = '0190a000-0000-7000-8000-000000000a01';
const QUESTION_ID = '0190a000-0000-7000-8000-000000000a02';
const ANSWER_ID = '0190a000-0000-7000-8000-000000000a03';

async function loadStreamingService() {
  jest.resetModules();
  guardedFetchMock.mockReset().mockResolvedValue({
    ok: true,
    status: 200,
    body: null,
    text: async () => SSE,
  } as unknown as Response);
  jest.doMock('@/lib/constants', () => ({
    API_URL: 'https://api.agi.test',
    WS_URL: 'wss://api.agi.test',
    TIMEOUTS: { STREAMING: 60_000, STREAM_STALL: 30_000 },
  }));
  jest.doMock('@/lib/egressGuard', () => ({
    guardedFetch: guardedFetchMock,
    EgressBlockedError: class EgressBlockedError extends Error {},
  }));
  jest.doMock('../services/authSession', () => ({
    getAuthToken: jest.fn().mockResolvedValue('cloud-token'),
  }));
  jest.doMock('../services/llmGate', () => ({
    ensureCloudSendConsent: jest.fn().mockResolvedValue(undefined),
    ensureLlmGateOpen: jest.fn(),
  }));
  jest.doMock('../services/remoteChatGate', () => ({
    assertRemoteChatAllowed: jest.fn(),
  }));
  jest.doMock('@/src/features/waitlist/store', () => ({
    useWaitlistStore: { getState: () => ({ cloudUnlocked: true }) },
  }));
  const { activateCloudAccount } = jest.requireActual<
    typeof import('../src/features/auth/services/cloudAccountSession')
  >('../src/features/auth/services/cloudAccountSession');
  activateCloudAccount('cloud-turn-wire-user');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../services/streaming') as typeof import('../services/streaming');
}

function callbacks() {
  return { onDelta: jest.fn(), onDone: jest.fn(), onError: jest.fn() };
}

afterEach(() => {
  jest.dontMock('@/lib/constants');
  jest.dontMock('@/lib/egressGuard');
  jest.dontMock('../services/authSession');
  jest.dontMock('../services/llmGate');
  jest.dontMock('../services/remoteChatGate');
  jest.dontMock('@/src/features/waitlist/store');
});

describe('MOBILE-CLOUD-TURN-PERSISTENCE-01, the wire a Cloud turn is sent on', () => {
  it('sends a Cloud turn that names its answer to the completions route, with the ids in the body', async () => {
    const { streamChat } = await loadStreamingService();
    const handlers = callbacks();

    await streamChat(
      {
        model: MODEL_ID,
        messages: [{ role: 'user', content: 'hi' }],
        stream: true,
        operationId: ANSWER_ID,
        conversation_id: CONVERSATION_ID,
        assistant_message_id: ANSWER_ID,
        assistant_parent_id: QUESTION_ID,
        user_message: { id: QUESTION_ID, metadata: { requestedModel: MODEL_ID } },
      },
      handlers,
    );

    expect(handlers.onError).not.toHaveBeenCalled();
    const [url, init] = guardedFetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).not.toContain(FREE_QUOTA_COMPLETIONS_PATH);
    expect(JSON.parse(init.body as string)).toMatchObject({
      model: MODEL_ID,
      conversation_id: CONVERSATION_ID,
      assistant_message_id: ANSWER_ID,
      assistant_parent_id: QUESTION_ID,
      user_message: { id: QUESTION_ID, metadata: { requestedModel: MODEL_ID } },
      stream: true,
    });
    expect(JSON.parse(init.body as string)).not.toHaveProperty('operationId');
  });

  it('still sends a provider-funded Free turn to the Free route', async () => {
    if (!FREE_CHAT_MODEL_ID) throw new Error('Expected a provider-funded Free chat offering.');
    const { streamChat } = await loadStreamingService();
    const handlers = callbacks();

    await streamChat(
      {
        model: FREE_CHAT_MODEL_ID,
        conversation_id: CONVERSATION_ID,
        assistant_message_id: ANSWER_ID,
        operationId: ANSWER_ID,
        messages: [{ role: 'user', content: 'hi' }],
      },
      handlers,
    );

    const [url] = guardedFetchMock.mock.calls[0] as [string];
    expect(url).toContain(FREE_QUOTA_COMPLETIONS_PATH);
  });
});
