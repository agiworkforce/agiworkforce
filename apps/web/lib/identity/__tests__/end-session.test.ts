import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { authService } from '@shared/services/authentication-manager';
import { endSession, SessionNotEndedError, sessionHasEnded } from '../end-session';
import { signOutSdk } from './sign-out-sdk-fixture';

const TO_LOGIN = { redirectUrl: '/login' };

async function failureOf(work: Promise<unknown>): Promise<SessionNotEndedError> {
  const failure = work.then(
    () => null,
    (error: unknown) => error,
  );
  await vi.advanceTimersByTimeAsync(20_000);
  const error = await failure;
  expect(error).toBeInstanceOf(SessionNotEndedError);
  return error as SessionNotEndedError;
}

function goOffline(): void {
  vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  Reflect.deleteProperty(window, 'Clerk');
  for (const name of ['__session', '__session_abc', '__client_uat'])
    document.cookie = `${name}=; expires=${new Date(0).toUTCString()}; path=/`;
});

describe('ending a session', () => {
  it('ends it at the service, then moves the page', async () => {
    const { clerk, state, move } = signOutSdk();
    await endSession(clerk, TO_LOGIN);
    expect(state.alive).toEqual([]);
    expect(clerk.session).toBeNull();
    expect(move).toHaveBeenCalledExactlyOnceWith('/login');
  });

  it('goes where the provider sends a sign-out when no place is named', async () => {
    const { clerk, move } = signOutSdk();
    await endSession(clerk);
    expect(move).toHaveBeenCalledExactlyOnceWith('/');
  });

  it('works when only our own server is gone, where the SDK sign-out never settles', async () => {
    const { clerk, state, move } = signOutSdk();
    state.ourServer = false;
    await endSession(clerk, TO_LOGIN);
    expect(state.alive).toEqual([]);
    expect(move).toHaveBeenCalledExactlyOnceWith('/login');
  });

  it.each(['offline', 'blocked', 'refused'] as const)(
    'changes nothing when the browser or the line is %s, and works on the next try',
    async (how) => {
      const { clerk, state, move } = signOutSdk();
      const shown = clerk.session;
      const seen: unknown[] = [];
      clerk.addListener(() => seen.push(clerk.session));
      const onEnded = vi.fn();
      if (how === 'offline') goOffline();
      else state.line = how;

      await failureOf(endSession(clerk, { ...TO_LOGIN, onEnded }));

      expect(state.alive).toEqual(['session-1']);
      expect(seen).toEqual([shown]);
      expect(onEnded).not.toHaveBeenCalled();
      expect(move).not.toHaveBeenCalled();

      vi.restoreAllMocks();
      state.line = 'open';
      await endSession(clerk, { ...TO_LOGIN, onEnded });
      expect(onEnded).toHaveBeenCalledOnce();
      expect(move).toHaveBeenCalledExactlyOnceWith('/login');
    },
  );

  it('sends nothing from a browser that knows it is offline', async () => {
    const { clerk } = signOutSdk();
    const send = vi.spyOn(clerk.client!, 'removeSessions');
    goOffline();
    await expect(endSession(clerk, TO_LOGIN)).rejects.toBeInstanceOf(SessionNotEndedError);
    expect(send).not.toHaveBeenCalled();
  });

  it('finds out that a request whose answer was lost did end the session', async () => {
    const { clerk, state, move } = signOutSdk();
    state.line = 'answer-lost';
    await endSession(clerk, TO_LOGIN);
    expect(clerk.session).toBeNull();
    expect(move).toHaveBeenCalledExactlyOnceWith('/login');
  });

  it('gives up on a slow answer, and still leaves when it comes', async () => {
    const { clerk, state, move, answer } = signOutSdk();
    state.line = 'silent';
    const onEnded = vi.fn();
    const failure = await failureOf(endSession(clerk, { ...TO_LOGIN, onEnded }));
    expect(clerk.session).toEqual({ id: 'session-1' });
    expect(move).not.toHaveBeenCalled();

    void answer();
    await vi.advanceTimersByTimeAsync(10);
    await failure.endedAfterAll;
    expect(onEnded).toHaveBeenCalledOnce();
    expect(move).toHaveBeenCalledExactlyOnceWith('/login');
  });

  it('leaves once when the slow answer comes during the next try', async () => {
    const { clerk, state, move, answer } = signOutSdk();
    state.line = 'silent';
    await failureOf(endSession(clerk, TO_LOGIN));
    const again = endSession(clerk, TO_LOGIN);
    void answer();
    await vi.advanceTimersByTimeAsync(10);
    await again;
    expect(move).toHaveBeenCalledOnce();
  });

  it('does not take a session that ends much later for the log out nobody answered', async () => {
    const { clerk, state, move, answer } = signOutSdk();
    state.line = 'blocked';
    await failureOf(endSession(clerk, TO_LOGIN));
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    void answer();
    await vi.advanceTimersByTimeAsync(10);
    await clerk.client!.removeSessions();
    expect(move).not.toHaveBeenCalled();
  });

  it('judges only the session it was asked to end', async () => {
    const { clerk, state, move } = signOutSdk(['session-1', 'session-2']);
    await endSession(clerk, { sessionId: 'session-1', ...TO_LOGIN });
    expect(state.alive).toEqual(['session-2']);
    expect(move).toHaveBeenCalledExactlyOnceWith('/login');
  });

  it('stays on the page for a caller that carries on there, and still fails for it', async () => {
    const { clerk, state, move } = signOutSdk();
    state.line = 'refused';
    await failureOf(endSession(clerk, { stayOnPage: true }));
    state.line = 'open';
    await endSession(clerk, { stayOnPage: true });
    expect(state.alive).toEqual([]);
    expect(move).not.toHaveBeenCalled();
  });

  it('does not wait for a page that never comes', async () => {
    const { clerk, move } = signOutSdk();
    move.mockReturnValue(new Promise(() => undefined));
    const ended = endSession(clerk, TO_LOGIN);
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(ended).resolves.toBeUndefined();
  });

  it('fails when the identity client never loads', async () => {
    const { clerk } = signOutSdk();
    clerk.loaded = false;
    await failureOf(endSession(clerk, TO_LOGIN));
  });

  it('takes the session token with it and tells the other tabs, once it is over', async () => {
    const { clerk, state } = signOutSdk();
    document.cookie = '__session=a.b.c; path=/';
    document.cookie = '__session_abc=a.b.c; path=/';
    const told = vi.fn();
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        constructor(readonly name: string) {}
        postMessage = (message: unknown) => told(this.name, message);
        close = () => undefined;
      },
    );
    state.line = 'refused';
    await failureOf(endSession(clerk, TO_LOGIN));
    expect(document.cookie).toContain('__session=a.b.c');
    expect(told).not.toHaveBeenCalled();

    state.line = 'open';
    await endSession(clerk, TO_LOGIN);
    expect(document.cookie).not.toContain('__session');
    expect(told).toHaveBeenCalledExactlyOnceWith('clerk', { type: 'signout' });
    vi.unstubAllGlobals();
  });
});

describe('asking whether a session is over', () => {
  it.each([
    ['open', false],
    ['blocked', false],
    ['answer-lost', true],
  ] as const)('after a request on a line that is %s', async (line, over) => {
    const { clerk, state } = signOutSdk();
    state.line = line;
    if (line === 'answer-lost') await clerk.client!.removeSessions().catch(() => undefined);
    const asked = sessionHasEnded(clerk, 'session-1');
    await vi.advanceTimersByTimeAsync(5_000);
    await expect(asked).resolves.toBe(over);
  });
});

describe('authService.logout', () => {
  it('reports a sign-out whose request never arrived', async () => {
    const { clerk, state, move } = signOutSdk();
    state.line = 'blocked';
    Reflect.set(window, 'Clerk', clerk);
    const result = authService.logout();
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(result).resolves.toEqual({
      error: expect.any(String),
      cause: expect.any(SessionNotEndedError),
    });
    expect(move).not.toHaveBeenCalled();
  });

  it('does not call a session over whose identity client is not on the page', async () => {
    await expect(authService.logout()).resolves.toEqual({ error: null });
    document.cookie = '__client_uat=1760000000; path=/';
    await expect(authService.logout()).resolves.toMatchObject({ error: expect.any(String) });
  });
});
