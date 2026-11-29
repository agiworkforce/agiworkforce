// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const { endProviderLiveSession, LiveSessionEndError, liveSessionSidebandUrl } =
  await import('../live-voice-provider-session');
type Socket = Parameters<NonNullable<Parameters<typeof endProviderLiveSession>[0]['connect']>>;

class FakeSocket {
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: { data: unknown }) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  onclose: ((event: { code?: number; reason?: string }) => void) | null = null;
  sent: string[] = [];
  closed = false;
  send(data: string) {
    this.sent.push(data);
  }
  close() {
    this.closed = true;
  }
}

function end(socket: FakeSocket, timeoutMs = 1_000) {
  const seen: Socket[] = [];
  const promise = endProviderLiveSession({
    provider: 'openai',
    providerSessionId: 'sess_1',
    apiKey: 'sk-test',
    timeoutMs,
    connect: (...args) => {
      seen.push(args);
      return socket;
    },
  });
  return { promise, seen };
}

describe('endProviderLiveSession', () => {
  it('attaches to the session sideband with the account key and sends session.close', async () => {
    const socket = new FakeSocket();
    const { promise, seen } = end(socket);
    socket.onopen?.({});
    socket.onmessage?.({
      data: JSON.stringify({
        type: 'session.closed',
        reason: 'client_requested',
        usage: { seconds: 75.2 },
      }),
    });

    await expect(promise).resolves.toEqual({
      result: 'closed',
      usageSeconds: 76,
      reason: 'client_requested',
    });
    expect(seen[0]?.[0]).toBe(liveSessionSidebandUrl('openai', 'sess_1'));
    expect(seen[0]?.[0]).toMatch(/^wss:\/\/.+\/live\/sessions\/sess_1\/attach$/);
    expect(seen[0]?.[1]).toEqual({ Authorization: 'Bearer sk-test' });
    expect(socket.sent.map((data) => JSON.parse(data) as unknown)).toEqual([
      { type: 'session.close' },
    ]);
    expect(socket.closed).toBe(true);
  });

  it('reports a session the provider does not have as not found', async () => {
    const socket = new FakeSocket();
    const { promise } = end(socket);
    socket.onopen?.({});
    socket.onmessage?.({
      data: JSON.stringify({ type: 'error', error: { code: 'session_not_found' } }),
    });

    await expect(promise).resolves.toEqual({ result: 'not_found' });
  });

  it('ignores replayed events until the close is confirmed', async () => {
    const socket = new FakeSocket();
    const { promise } = end(socket);
    socket.onopen?.({});
    socket.onmessage?.({
      data: JSON.stringify({ type: 'session.usage.updated', usage: { seconds: 12 } }),
    });
    socket.onmessage?.({ data: 'not json' });
    socket.onmessage?.({
      data: JSON.stringify({ type: 'session.closed', usage: { seconds: 13 } }),
    });

    await expect(promise).resolves.toMatchObject({ result: 'closed', usageSeconds: 13 });
  });

  it('calls a close that went out but was never confirmed unconfirmed', async () => {
    const socket = new FakeSocket();
    const { promise } = end(socket);
    socket.onopen?.({});
    socket.onclose?.({ code: 1006 });

    await expect(promise).resolves.toEqual({ result: 'unconfirmed' });
  });

  it('fails so the caller retries when the sideband refuses the attach', async () => {
    const socket = new FakeSocket();
    const { promise } = end(socket);
    socket.onerror?.({});

    await expect(promise).rejects.toBeInstanceOf(LiveSessionEndError);
    expect(socket.sent).toEqual([]);
  });

  it('fails when the sideband never opens in time', async () => {
    const socket = new FakeSocket();
    const { promise } = end(socket, 10);

    await expect(promise).rejects.toBeInstanceOf(LiveSessionEndError);
  });
});
