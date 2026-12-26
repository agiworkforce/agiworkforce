// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createProviderAdapter } from '@agiworkforce/providers-factory';
import { DEFAULT_STREAM_IDLE_TIMEOUT_MS } from '@agiworkforce/provider-runtime';
import type { ProviderAdapter, StreamChunk } from '@agiworkforce/types';
import { PROVIDER_FIRST_TOKEN_DEADLINE_MS } from '@/lib/deadline-policy';
import { toUpstreamError } from '../adapter-errors';
import { startProviderStreamWithinTurnDeadlines } from '../provider-deadlines';
import {
  callWithSameRouteRetry,
  sameRouteRetryDelayMs,
  withSameRouteRetry,
  withShortCallRetry,
} from '../same-route-retry';

vi.mock('server-only', () => ({}));

const REQUEST = { model: 'test-model', messages: [{ role: 'user' as const, content: 'Hello' }] };
const PROVIDERS = ['openai', 'anthropic', 'google'] as const;

function transportFailure(code: string, name: string): TypeError {
  return Object.assign(new TypeError('fetch failed'), {
    cause: Object.assign(new Error(name), { name, code }),
  });
}

const DROPPED = transportFailure('ECONNRESET', 'read ECONNRESET');
const TAKEN_AND_SILENT = transportFailure('UND_ERR_HEADERS_TIMEOUT', 'HeadersTimeoutError');

async function sentThrough(
  providerId: (typeof PROVIDERS)[number],
  failure: Error,
  run: (adapter: ProviderAdapter) => Promise<unknown>,
): Promise<number> {
  const send = vi.fn(async () => {
    throw failure;
  });
  const adapter = createProviderAdapter(providerId, {
    apiKey: 'test-key',
    fetch: send as unknown as typeof fetch,
  });
  const settled = run(adapter).catch(() => undefined);
  await vi.runAllTimersAsync();
  await settled;
  return send.mock.calls.length;
}

/** Takes every request and never says anything until it is hung up on. */
function quietProvider(silent: 'before the headers' | 'after them') {
  const signals: AbortSignal[] = [];
  const fetchImpl = (async (_url: unknown, init?: RequestInit) => {
    const signal = init!.signal!;
    signals.push(signal);
    if (silent === 'after them') {
      return new Response(
        new ReadableStream({
          start: (body) => signal.addEventListener('abort', () => body.error(signal.reason)),
        }),
        { headers: { 'content-type': 'text/event-stream' } },
      );
    }
    return new Promise<Response>((_resolve, reject) =>
      signal.addEventListener('abort', () => reject(signal.reason)),
    );
  }) as typeof fetch;
  return { fetch: fetchImpl, signals };
}

const throughTheTurn = (adapter: ProviderAdapter) =>
  startProviderStreamWithinTurnDeadlines(
    adapter,
    REQUEST,
    new AbortController().signal,
    toUpstreamError,
    { firstTokenMs: PROVIDER_FIRST_TOKEN_DEADLINE_MS },
  );

const drain = async (adapter: ProviderAdapter, signal = new AbortController().signal) => {
  const seen: StreamChunk[] = [];
  for await (const chunk of adapter.stream(REQUEST, signal)) seen.push(chunk);
  return seen;
};

beforeEach(() => void vi.useFakeTimers());
afterEach(() => void vi.useRealTimers());

describe.each(PROVIDERS)('one layer owns a failed connection to %s', (providerId) => {
  it('sends a request whose connection drops twice at most', async () => {
    expect(await sentThrough(providerId, DROPPED, throughTheTurn)).toBe(2);
    expect(
      await sentThrough(providerId, DROPPED, (adapter) => drain(withSameRouteRetry(adapter))),
    ).toBe(2);
  });

  it('sends a request the provider took and never answered once', async () => {
    expect(await sentThrough(providerId, TAKEN_AND_SILENT, throughTheTurn)).toBe(1);
    expect(
      await sentThrough(providerId, TAKEN_AND_SILENT, (adapter) =>
        drain(withSameRouteRetry(adapter)),
      ),
    ).toBe(1);
  });

  it('sends a request that stays quiet once, and hangs up on the provider', async () => {
    const quiet = quietProvider(providerId === 'anthropic' ? 'before the headers' : 'after them');
    const adapter = createProviderAdapter(providerId, { apiKey: 'test-key', fetch: quiet.fetch });
    const pending = drain(withSameRouteRetry(adapter));
    await vi.advanceTimersByTimeAsync(DEFAULT_STREAM_IDLE_TIMEOUT_MS * 2);

    expect((await pending)[0]).toMatchObject({
      type: 'error',
      classification: { category: 'api_timeout', sameRouteSpent: true },
    });
    expect(quiet.signals).toHaveLength(1);
    expect(quiet.signals[0]?.aborted).toBe(true);
  });

  it('sends a request once more whose answer broke off before the first token', async () => {
    const send = vi.fn(
      async () =>
        new Response(
          new ReadableStream({ pull: (body) => body.error(new TypeError('terminated')) }),
          { headers: { 'content-type': 'text/event-stream' } },
        ),
    );
    const adapter = createProviderAdapter(providerId, { apiKey: 'test-key', fetch: send });
    const pending = drain(withSameRouteRetry(adapter));
    await vi.runAllTimersAsync();

    expect((await pending)[0]).toMatchObject({ classification: { category: 'connection' } });
    expect(send).toHaveBeenCalledTimes(2);
  });
});

describe('a wait the provider names', () => {
  const refused = (retryAfterSeconds: number) =>
    Object.assign(new Error('busy'), { status: 429, retryAfterSeconds });

  it.each([
    [0, 2_000, true],
    [19, 25_000, true],
    [21, 25_000, false],
    [4, 10_000, true],
    [6, 10_000, false],
  ])('of %s s with %s ms of room is taken: %s', (wait, roomMs, taken) => {
    const delay = sameRouteRetryDelayMs(refused(wait), { attempt: 1, roomMs });
    expect(delay !== null).toBe(taken);
  });
});

describe('a short call', () => {
  function busyAdapter(retryAfterSeconds: number, calls: { count: number }): ProviderAdapter {
    return {
      stream: async function* () {
        calls.count += 1;
        if (calls.count === 1) {
          yield { type: 'error', code: '429', message: 'busy', retryAfterSeconds } as StreamChunk;
          return;
        }
        yield { type: 'text-delta', delta: 'ok' } as StreamChunk;
      },
    } as unknown as ProviderAdapter;
  }

  it.each([
    [2, 2, 'text-delta'],
    [30, 1, 'error'],
  ])('told to wait %s s is sent %s time(s)', async (wait, times, outcome) => {
    const calls = { count: 0 };
    const pending = drain(withShortCallRetry(busyAdapter(wait, calls)));
    await vi.runAllTimersAsync();

    expect(await pending).toMatchObject([{ type: outcome }]);
    expect(calls.count).toBe(times);
  });

  it('that answers all at once is asked again after an overload, not after a refusal', async () => {
    const busy = Object.assign(new Error('busy'), { status: 529 });
    const call = vi.fn().mockRejectedValueOnce(busy).mockResolvedValue('vectors');
    const pending = callWithSameRouteRetry(call);
    await vi.runAllTimersAsync();
    await expect(pending).resolves.toBe('vectors');
    expect(call).toHaveBeenCalledTimes(2);

    const rejected = vi.fn().mockRejectedValue(Object.assign(new Error('bad'), { status: 400 }));
    await expect(callWithSameRouteRetry(rejected)).rejects.toThrow('bad');
    expect(rejected).toHaveBeenCalledOnce();
  });
});
