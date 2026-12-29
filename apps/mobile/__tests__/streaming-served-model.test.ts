import {
  RESOLVED_MODEL_HEADER,
  SERVED_MODEL_DELTA_KEY,
  getDefaultAutoRoutingProfile,
} from '@agiworkforce/types';
import { requireMobileCloudModel } from '../test-utils/modelFixtures';

type AccountSessionModule = typeof import('../src/features/auth/services/cloudAccountSession');
type StreamingModule = typeof import('../services/streaming');

const guardedFetchMock = jest.fn();
const ensureLlmGateOpenMock = jest.fn();
const AUTO = getDefaultAutoRoutingProfile().id;
const FIRST_MODEL = requireMobileCloudModel().id;
const LATER_MODEL = 'later-model';

function loadStreamingService(): StreamingModule {
  jest.resetModules();
  jest.doMock('@/lib/constants', () => ({
    API_URL: 'https://api.agi.test',
    WS_URL: 'wss://api.agi.test',
    TIMEOUTS: { STREAMING: 60_000 },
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
    ensureLlmGateOpen: ensureLlmGateOpenMock,
  }));
  jest.doMock('../services/remoteChatGate', () => ({ assertRemoteChatAllowed: jest.fn() }));
  jest.doMock('@/src/features/waitlist/store', () => ({
    useWaitlistStore: { getState: () => ({ cloudUnlocked: true }) },
  }));
  jest
    .requireActual<AccountSessionModule>('../src/features/auth/services/cloudAccountSession')
    .activateCloudAccount('stream-account-a');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../services/streaming') as StreamingModule;
}

function sse(...payloads: readonly unknown[]): string {
  return [...payloads.map((payload) => `data: ${JSON.stringify(payload)}`), 'data: [DONE]', '']
    .join('\n\n')
    .concat('\n');
}

describe('a Cloud turn sent as Auto', () => {
  afterEach(() => jest.resetModules());

  it('goes out as Auto and reports each model the server says is answering', async () => {
    const { streamChat } = loadStreamingService();
    const text = sse(
      { choices: [{ delta: { content: 'One' } }] },
      { choices: [{ delta: { [SERVED_MODEL_DELTA_KEY]: { model: LATER_MODEL } } }] },
      { choices: [{ delta: { content: ' two' }, finish_reason: 'stop' }] },
    );
    guardedFetchMock.mockResolvedValue(
      new Response(text, {
        status: 200,
        headers: { 'content-type': 'text/event-stream', [RESOLVED_MODEL_HEADER]: FIRST_MODEL },
      }),
    );
    const callbacks = {
      onDelta: jest.fn(),
      onDone: jest.fn(),
      onError: jest.fn(),
      onServedModel: jest.fn(),
    };

    await streamChat(
      {
        model: AUTO,
        messages: [{ role: 'user', content: 'hi' }],
        stream: true,
        operationId: '0190a000-0000-7000-8000-000000000021',
      },
      callbacks,
    );

    expect(callbacks.onError).not.toHaveBeenCalled();
    expect(callbacks.onDone).toHaveBeenCalledTimes(1);
    const init = guardedFetchMock.mock.calls[0]?.[1] as { body: string };
    expect(JSON.parse(init.body)).toMatchObject({ model: AUTO });
    expect(ensureLlmGateOpenMock).toHaveBeenCalledWith('managed_cloud');
    expect(callbacks.onServedModel.mock.calls).toEqual([[FIRST_MODEL], [LATER_MODEL]]);
  });
});
