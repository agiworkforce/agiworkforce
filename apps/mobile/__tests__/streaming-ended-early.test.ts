import { requireMobileCloudModel } from '../test-utils/modelFixtures';

const guardedFetchMock = jest.fn();
const MODEL_ID = requireMobileCloudModel(
  (model) => model.provider === 'anthropic',
  'Anthropic Mobile Cloud model',
).id;

const COMPLETE_SSE = [
  'data: {"choices":[{"delta":{"content":"61, 62"}}]}',
  '',
  'data: {"choices":[{"finish_reason":"stop"}]}',
  '',
  'data: [DONE]',
  '',
].join('\n');

function sseResponse(text: string): Response {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { ReadableStream } = require('node:stream/web');
  const body = new ReadableStream({
    start(controller: { enqueue: (value: Uint8Array) => void; close: () => void }) {
      if (text) controller.enqueue(new TextEncoder().encode(text));
      controller.close();
    },
  });
  return { ok: true, status: 200, body } as unknown as Response;
}

/** What a proxy or network drop leaves: response headers, then a clean close with no event. */
const CUT_BEFORE_ANSWER = '';

async function loadStreamingService() {
  jest.resetModules();
  guardedFetchMock.mockReset();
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
  jest.doMock('../services/remoteChatGate', () => ({ assertRemoteChatAllowed: jest.fn() }));
  jest.doMock('@/src/features/waitlist/store', () => ({
    useWaitlistStore: { getState: () => ({ cloudUnlocked: true }) },
  }));
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const session = require('../src/features/auth/services/cloudAccountSession');
  session.activateCloudAccount('stream-ended-early');
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('../services/streaming') as typeof import('../services/streaming');
}

function makeCallbacks() {
  const deltas: string[] = [];
  return {
    deltas,
    callbacks: {
      onDelta: jest.fn((d: { content?: string }) => {
        if (d.content) deltas.push(d.content);
      }),
      onDone: jest.fn(),
      onError: jest.fn(),
      onReconnecting: jest.fn(),
    },
  };
}

/** Steps fake time until the send settles, since each reconnect schedules its backoff only after the previous attempt's body has been read. */
async function settle(streaming: Promise<void>): Promise<void> {
  let settled = false;
  void streaming.finally(() => {
    settled = true;
  });
  for (let step = 0; step < 100 && !settled; step++) {
    await jest.advanceTimersByTimeAsync(500);
  }
  await streaming;
}

const REQUEST = {
  model: MODEL_ID,
  messages: [{ role: 'user' as const, content: 'Now count from 61 to 80.' }],
  stream: true as const,
  operationId: '0190a000-0000-7000-8000-0000000000e1',
};

describe('a completions stream that closes before its terminal event', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('reconnects with the same request when the body closed before any event', async () => {
    const { streamChat } = await loadStreamingService();
    guardedFetchMock
      .mockResolvedValueOnce(sseResponse(CUT_BEFORE_ANSWER))
      .mockResolvedValueOnce(sseResponse(COMPLETE_SSE));
    const { deltas, callbacks } = makeCallbacks();

    await settle(streamChat(REQUEST, callbacks));

    expect(guardedFetchMock).toHaveBeenCalledTimes(2);
    const keys = guardedFetchMock.mock.calls.map(
      ([, init]) => (init as { headers: Record<string, string> }).headers['Idempotency-Key'],
    );
    expect(keys[1]).toBe(keys[0]);
    expect(deltas).toEqual(['61, 62']);
    expect(callbacks.onDone).toHaveBeenCalledTimes(1);
    expect(callbacks.onError).not.toHaveBeenCalled();
  });

  it('reports a lost connection, not a generic failure, when every attempt is cut', async () => {
    const { streamChat } = await loadStreamingService();
    guardedFetchMock.mockImplementation(async () => sseResponse(CUT_BEFORE_ANSWER));
    const { callbacks } = makeCallbacks();

    await settle(streamChat(REQUEST, callbacks));

    expect(callbacks.onDone).not.toHaveBeenCalled();
    expect(callbacks.onError).toHaveBeenCalledTimes(1);
    expect(callbacks.onError.mock.calls[0]?.[0]).toMatchObject({
      name: 'StreamConnectionLostError',
      message: 'Connection lost.',
    });
  });
});
