import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@clerk/nextjs', () => ({}));

function setClient(value: unknown): void {
  Object.defineProperty(window, 'Clerk', { configurable: true, writable: true, value });
}

async function loadTokenModule() {
  return import('./token');
}

async function loadSessionFetchModule() {
  return import('./session-fetch');
}

describe('getIdentityToken', () => {
  beforeEach(() => {
    vi.resetModules();
    setClient(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    setClient(undefined);
  });

  it('waits for a delayed signed-in browser client', async () => {
    vi.useFakeTimers();
    const getToken = vi.fn(async () => 'identity-token');
    const { getIdentityToken } = await loadTokenModule();
    const pending = getIdentityToken();

    await vi.advanceTimersByTimeAsync(50);
    setClient({ loaded: true, session: { getToken } });
    await vi.advanceTimersByTimeAsync(25);

    await expect(pending).resolves.toBe('identity-token');
    expect(getToken).toHaveBeenCalledOnce();
  });

  it('deduplicates concurrent readiness waits', async () => {
    vi.useFakeTimers();
    const getToken = vi.fn(async () => 'identity-token');
    const { getIdentityToken } = await loadTokenModule();
    const first = getIdentityToken();
    const second = getIdentityToken();

    await vi.advanceTimersByTimeAsync(50);
    setClient({ loaded: true, session: { getToken } });
    await vi.advanceTimersByTimeAsync(25);

    await expect(Promise.all([first, second])).resolves.toEqual([
      'identity-token',
      'identity-token',
    ]);
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returns promptly when the loaded client is signed out', async () => {
    vi.useFakeTimers();
    setClient({ loaded: true, session: null });
    const { getIdentityToken } = await loadTokenModule();

    await expect(getIdentityToken()).resolves.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('stops waiting after the bounded readiness deadline', async () => {
    vi.useFakeTimers();
    const { getIdentityToken, IDENTITY_CLIENT_READY_TIMEOUT_MS } = await loadTokenModule();
    const pending = getIdentityToken();

    await vi.advanceTimersByTimeAsync(IDENTITY_CLIENT_READY_TIMEOUT_MS);

    await expect(pending).resolves.toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('returns null when token retrieval fails', async () => {
    setClient({
      loaded: true,
      session: { getToken: vi.fn().mockRejectedValue(new Error('session expired')) },
    });
    const { getIdentityToken } = await loadTokenModule();

    await expect(getIdentityToken()).resolves.toBeNull();
  });
});

describe('fetchRefreshingSession', () => {
  beforeEach(() => {
    vi.resetModules();
    setClient(undefined);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    setClient(undefined);
  });

  it('refreshes the session once and retries a request that met an expired cookie', async () => {
    const getToken = vi.fn(async () => 'fresh-token');
    setClient({ loaded: true, session: { getToken } });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(new Response('{"ok":true}', { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const { fetchRefreshingSession } = await loadSessionFetchModule();

    const response = await fetchRefreshingSession('/api/projects');

    expect(response.status).toBe(200);
    expect(getToken).toHaveBeenCalledWith({ skipCache: true });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('returns the 401 when there is no session to refresh', async () => {
    setClient({ loaded: true, session: null });
    const fetchMock = vi.fn().mockResolvedValue(new Response('{}', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);
    const { fetchRefreshingSession } = await loadSessionFetchModule();

    const response = await fetchRefreshingSession('/api/projects');

    expect(response.status).toBe(401);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe('sendForSession', () => {
  const signedOut = (response: Response) => response.status === 404;
  const answer = (status: number) => new Response('{}', { status });
  const tokenFor = (secondsLeft: number) =>
    `h.${btoa(JSON.stringify({ sub: 'user_a', exp: Date.now() / 1000 + secondsLeft }))}.s`;

  function holdSession(secondsLeft: number): void {
    document.cookie = '__client_uat=1700000000; path=/';
    document.cookie = `__session=${tokenFor(secondsLeft)}; path=/`;
  }

  beforeEach(() => {
    vi.resetModules();
    setClient(undefined);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    setClient(undefined);
    document.cookie = '__client_uat=; path=/; max-age=0';
    document.cookie = '__session=; path=/; max-age=0';
  });

  it('believes a visitor’s answer at once and asks for no sign-in client', async () => {
    const { sendForSession } = await loadSessionFetchModule();
    const send = vi.fn(async () => answer(404));
    const result = await sendForSession(send, signedOut);
    expect(result).toMatchObject({ settled: true, response: { status: 404 } });
    expect(send).toHaveBeenCalledOnce();
  });

  it('renews an expired token before the request goes out', async () => {
    holdSession(-30);
    const getToken = vi.fn(async () => 'fresh');
    setClient({ loaded: true, session: { getToken } });
    const { sendForSession } = await loadSessionFetchModule();
    const send = vi.fn(async () => {
      expect(getToken).toHaveBeenCalledOnce();
      return answer(200);
    });
    expect(await sendForSession(send, signedOut)).toMatchObject({ settled: true });
    expect(send).toHaveBeenCalledOnce();
    expect(getToken).toHaveBeenCalledOnce();
  });

  it('renews once and asks again before it believes a signed-out answer', async () => {
    holdSession(50);
    const getToken = vi.fn(async () => 'fresh');
    setClient({ loaded: true, session: { getToken } });
    const { sendForSession } = await loadSessionFetchModule();
    const send = vi
      .fn<() => Promise<Response>>()
      .mockResolvedValueOnce(answer(404))
      .mockResolvedValue(answer(200));
    expect(await sendForSession(send, signedOut)).toMatchObject({
      settled: true,
      response: { status: 200 },
    });
    expect(getToken).toHaveBeenCalledWith({ skipCache: true });
  });

  it('does not mint a token for every read of something that is really not there', async () => {
    holdSession(50);
    const getToken = vi.fn(async () => 'fresh');
    setClient({ loaded: true, session: { getToken } });
    const { sendForSession } = await loadSessionFetchModule();
    const send = vi.fn(async () => answer(404));
    for (let read = 0; read < 5; read += 1) {
      expect(await sendForSession(send, signedOut)).toMatchObject({ settled: true });
    }
    expect(getToken).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledTimes(6);
  });

  it('believes it when the sign-in service says the session is over', async () => {
    holdSession(-30);
    setClient({ loaded: true, session: null });
    const { sendForSession } = await loadSessionFetchModule();
    const send = vi.fn(async () => answer(404));
    expect(await sendForSession(send, signedOut)).toMatchObject({ settled: true });
    expect(send).toHaveBeenCalledOnce();
  });

  it('settles nothing when the sign-in client never loads, and waits for it only once', async () => {
    vi.useFakeTimers();
    holdSession(-30);
    const { sendForSession } = await loadSessionFetchModule();
    const send = vi.fn(async () => answer(404));
    const first = sendForSession(send, signedOut);
    await vi.advanceTimersByTimeAsync(9_000);
    expect(send).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(5_000);
    expect(await first).toMatchObject({ settled: false });
    const second = sendForSession(send, signedOut);
    await vi.advanceTimersByTimeAsync(3_000);
    expect(await second).toMatchObject({ settled: false });
  });

  it('settles nothing when the service cannot be reached, and does not wait minutes for it', async () => {
    vi.useFakeTimers();
    holdSession(-30);
    setClient({ loaded: true, session: { getToken: () => new Promise(() => undefined) } });
    const { sendForSession } = await loadSessionFetchModule();
    const result = sendForSession(async () => answer(404), signedOut);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(await result).toMatchObject({ settled: false });
  });

  it('sends at once when the browser is offline', async () => {
    holdSession(-30);
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    const { sendForSession } = await loadSessionFetchModule();
    await expect(
      sendForSession(() => Promise.reject(new TypeError('Failed to fetch')), signedOut),
    ).rejects.toThrow('Failed to fetch');
  });
});
