import { requireMobileCloudModel } from '../test-utils/modelFixtures';

const guardedFetchMock = jest.fn();
const MODEL_ID = requireMobileCloudModel(
  (model) => model.provider === 'anthropic',
  'Anthropic Mobile Cloud model',
).id;

const COMPLETE_SSE = [
  'data: {"choices":[{"delta":{"role":"assistant"}}]}',
  '',
  'data: {"choices":[{"delta":{"content":"61, 62"}}]}',
  '',
  'data: {"choices":[{"finish_reason":"stop"}]}',
  '',
  'data: [DONE]',
  '',
].join('\n');

/** The opening frame names the speaker and carries no answer text, then the connection drops. */
const CUT_AFTER_ROLE_FRAME = ['data: {"choices":[{"delta":{"role":"assistant"}}]}', '', ''].join(
  '\n',
);

const CUT_AFTER_TEXT = ['data: {"choices":[{"delta":{"content":"61"}}]}', '', ''].join('\n');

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
  session.activateCloudAccount('stream-cut-before-text');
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
  operationId: '0190a000-0000-7000-8000-0000000000e2',
};

function idempotencyKeys(): unknown[] {
  return guardedFetchMock.mock.calls.map(
    ([, init]) => (init as { headers: Record<string, string> }).headers['Idempotency-Key'],
  );
}

describe('a completions stream cut before any answer text', () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  it('reconnects with the same request when only the role frame arrived', async () => {
    const { streamChat } = await loadStreamingService();
    guardedFetchMock
      .mockResolvedValueOnce(sseResponse(CUT_AFTER_ROLE_FRAME))
      .mockResolvedValueOnce(sseResponse(COMPLETE_SSE));
    const { deltas, callbacks } = makeCallbacks();

    await settle(streamChat(REQUEST, callbacks));

    expect(guardedFetchMock).toHaveBeenCalledTimes(2);
    const keys = idempotencyKeys();
    expect(keys[1]).toBe(keys[0]);
    expect(deltas).toEqual(['61, 62']);
    expect(callbacks.onDone).toHaveBeenCalledTimes(1);
    expect(callbacks.onError).not.toHaveBeenCalled();
  });

  it('keeps the partial answer and reports a lost connection once text was shown', async () => {
    const { streamChat } = await loadStreamingService();
    guardedFetchMock.mockResolvedValue(sseResponse(CUT_AFTER_TEXT));
    const { deltas, callbacks } = makeCallbacks();

    await settle(streamChat(REQUEST, callbacks));

    expect(guardedFetchMock).toHaveBeenCalledTimes(1);
    expect(deltas).toEqual(['61']);
    expect(callbacks.onError).toHaveBeenCalledTimes(1);
    expect(callbacks.onError.mock.calls[0]?.[0]).toMatchObject({
      name: 'StreamConnectionLostError',
    });
  });
});
