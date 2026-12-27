// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

const {
  endProviderLiveSession,
  LiveSessionEndError,
  liveSessionSidebandUrl,
  watchProviderLiveSession,
} = await import('../live-voice-provider-session');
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
  const heard: unknown[] = [];
  const promise = endProviderLiveSession({
    provider: 'openai',
    providerSessionId: 'sess_1',
    apiKey: 'sk-test',
    timeoutMs,
    onResponseEvent: (event) => heard.push(event),
    connect: (...args) => {
      seen.push(args);
      return socket;
    },
  });
  return { promise, seen, heard };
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

  it('passes on what a reply finishing after the close used, and waits for the end itself', async () => {
    const socket = new FakeSocket();
    const { promise, heard } = end(socket);
    socket.onopen?.({});
    const finished = { type: 'response.completed', response: { id: 'r1' } };
    socket.onmessage?.({ data: JSON.stringify({ type: 'response.event', event: finished }) });
    expect(heard).toEqual([finished]);
    expect(socket.closed).toBe(false);
    socket.onmessage?.({ data: JSON.stringify({ type: 'session.closed', usage: { seconds: 3 } }) });

    await expect(promise).resolves.toMatchObject({ result: 'closed', usageSeconds: 3 });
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

describe('watchProviderLiveSession', () => {
  function watch() {
    const sockets: FakeSocket[] = [];
    const heard: unknown[] = [];
    const lost = vi.fn();
    const watching = watchProviderLiveSession({
      provider: 'openai',
      providerSessionId: 'sess_1',
      apiKey: 'sk-test',
      onResponseEvent: (event) => heard.push(event),
      onLost: lost,
      connect: () => {
        const socket = new FakeSocket();
        sockets.push(socket);
        return socket;
      },
    });
    const say = (event: unknown) => sockets.at(-1)?.onmessage?.({ data: JSON.stringify(event) });
    return { watching, sockets, heard, lost, say };
  }

  it('passes on the delegated events and nothing else, and never commands the session', () => {
    const { watching, sockets, heard, say } = watch();
    say({ type: 'session.output_audio.delta', delta: 'AAAA' });
    say({ type: 'response.event', event: { type: 'response.completed', response: { id: 'r1' } } });

    expect(heard).toEqual([{ type: 'response.completed', response: { id: 'r1' } }]);
    watching.stop();
    expect(sockets[0]?.closed).toBe(true);
    expect(sockets[0]?.sent).toEqual([]);
  });

  it('attaches again after a dropped connection, a bounded number of times', () => {
    vi.useFakeTimers();
    try {
      const { sockets, heard, lost, say } = watch();
      sockets[0]?.onerror?.({});
      sockets[0]?.onclose?.({});
      vi.advanceTimersByTime(1_000);
      expect(sockets).toHaveLength(2);
      say({ type: 'response.event', event: { type: 'response.completed' } });
      expect(heard).toHaveLength(1);

      for (let drop = 0; drop < 20; drop += 1) {
        sockets.at(-1)?.onclose?.({});
        vi.advanceTimersByTime(1_000);
      }
      expect(sockets).toHaveLength(6);
      expect(lost).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('stops for good once the session is closed', () => {
    vi.useFakeTimers();
    try {
      const { sockets, lost, say } = watch();
      say({ type: 'session.closed', usage: { seconds: 3 } });
      vi.advanceTimersByTime(10_000);
      expect(sockets).toHaveLength(1);
      expect(sockets[0]?.closed).toBe(true);
      expect(lost).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});
