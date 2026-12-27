import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { classifyError } from '../errors';
import { withReconnect } from '../reconnect';

const URL_UNDER_TEST = 'https://provider.test/v1/chat';

function transportFailure(code: string): TypeError {
  return Object.assign(new TypeError('fetch failed'), {
    cause: Object.assign(new Error(code), { code }),
  });
}

describe('withReconnect', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('opens a connection that dropped before the answer once more', async () => {
    const answer = new Response('ok');
    const send = vi
      .fn()
      .mockRejectedValueOnce(transportFailure('ECONNRESET'))
      .mockResolvedValue(answer);

    const sent = withReconnect(send as unknown as typeof fetch)(URL_UNDER_TEST, {
      method: 'POST',
      body: '{}',
    });
    await vi.runAllTimersAsync();

    await expect(sent).resolves.toBe(answer);
    expect(send).toHaveBeenCalledTimes(2);
    expect(send.mock.calls[1]).toEqual(send.mock.calls[0]);
  });

  it('gives up after one more try', async () => {
    const send = vi.fn().mockRejectedValue(transportFailure('ECONNREFUSED'));

    const sent = withReconnect(send as unknown as typeof fetch)(URL_UNDER_TEST);
    const outcome = expect(sent).rejects.toThrow('fetch failed');
    await vi.runAllTimersAsync();

    await outcome;
    expect(send).toHaveBeenCalledTimes(2);
  });

  it.each([429, 503, 529])('returns a %s as the provider sent it', async (status) => {
    const answer = new Response('busy', { status, headers: { 'retry-after': '30' } });
    const send = vi.fn().mockResolvedValue(answer);

    await expect(withReconnect(send as unknown as typeof fetch)(URL_UNDER_TEST)).resolves.toBe(
      answer,
    );
    expect(send).toHaveBeenCalledOnce();
  });

  it.each([
    ['a connect that already waited its full time', transportFailure('UND_ERR_CONNECT_TIMEOUT')],
    ['an abort', new DOMException('stopped', 'AbortError')],
    ['an error that is not the transport', new Error('bad request body')],
  ])('does not repeat %s', async (_label, error) => {
    const send = vi.fn().mockRejectedValue(error);

    await expect(withReconnect(send as unknown as typeof fetch)(URL_UNDER_TEST)).rejects.toBe(
      error,
    );
    expect(send).toHaveBeenCalledOnce();
  });

  it('does not repeat a request the provider had taken, and says the route is spent', async () => {
    const send = vi.fn().mockRejectedValue(transportFailure('UND_ERR_HEADERS_TIMEOUT'));

    const failure = await withReconnect(send as unknown as typeof fetch)(URL_UNDER_TEST).catch(
      (error: unknown) => error,
    );

    expect(send).toHaveBeenCalledOnce();
    expect(classifyError(failure)).toMatchObject({
      category: 'api_timeout',
      retryable: true,
      sameRouteSpent: true,
    });
  });

  it('says the route is spent after its second try, and not after a first one', async () => {
    const send = vi.fn().mockRejectedValue(transportFailure('ECONNRESET'));
    const sent = withReconnect(send as unknown as typeof fetch)(URL_UNDER_TEST).catch(
      (error: unknown) => error,
    );
    await vi.runAllTimersAsync();

    expect(classifyError(await sent)).toMatchObject({
      category: 'connection',
      sameRouteSpent: true,
    });
    expect(classifyError(transportFailure('ECONNRESET')).sameRouteSpent).toBeUndefined();
  });

  it('does not repeat a body that can only be read once', async () => {
    const send = vi.fn().mockRejectedValue(transportFailure('ECONNRESET'));

    await expect(
      withReconnect(send as unknown as typeof fetch)(URL_UNDER_TEST, {
        method: 'POST',
        body: new Blob(['x']).stream(),
      }),
    ).rejects.toThrow('fetch failed');
    expect(send).toHaveBeenCalledOnce();
  });

  it('stops waiting when the caller leaves', async () => {
    const caller = new AbortController();
    const send = vi.fn().mockRejectedValue(transportFailure('ECONNRESET'));

    const sent = withReconnect(send as unknown as typeof fetch)(URL_UNDER_TEST, {
      signal: caller.signal,
    });
    const outcome = expect(sent).rejects.toThrow('fetch failed');
    await vi.advanceTimersByTimeAsync(1);
    caller.abort();

    await outcome;
    expect(send).toHaveBeenCalledOnce();
  });
});
