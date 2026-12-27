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
    await expect(failure.laterAnswer).resolves.toBe('ended');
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

  it('fails for a session that is not the active one when the request never arrived', async () => {
    const { clerk, state, move } = signOutSdk(['session-1', 'session-2']);
    state.line = 'blocked';
    await failureOf(endSession(clerk, { sessionId: 'session-2', stayOnPage: true }));
    expect(state.alive).toEqual(['session-1', 'session-2']);

    state.line = 'open';
    await endSession(clerk, { sessionId: 'session-2', stayOnPage: true });
    expect(state.alive).toEqual(['session-1']);
    expect(clerk.session).toEqual({ id: 'session-1' });
    expect(move).not.toHaveBeenCalled();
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
    await expect(ended).resolves.toBe('ended');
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

describe('what is found out after a log out failed', () => {
  const token = (sid: string) => `h.${btoa(JSON.stringify({ sid }))}.s`;

  it('says the session is alive when the service answers at last, and stops watching', async () => {
    const { clerk, state, move, answer } = signOutSdk();
    state.line = 'blocked';
    const failure = await failureOf(endSession(clerk, TO_LOGIN));
    void answer();
    await expect(failure.laterAnswer).resolves.toBe('alive');

    await clerk.client!.removeSessions();
    expect(move).not.toHaveBeenCalled();
  });

  it('waits no longer than for the request, which can fail as well', async () => {
    const { clerk, state, move } = signOutSdk();
    state.line = 'blocked';
    const reload = vi.spyOn(clerk.client!, 'reload');
    reload.mockImplementation(
      () => new Promise((_, reject) => setTimeout(() => reject(new Error('down')), 5_000)),
    );
    const failure = await failureOf(endSession(clerk, TO_LOGIN));
    const asked = reload.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5 * 60_000);
    expect(reload).toHaveBeenCalledTimes(asked);
    await expect(failure.laterAnswer).resolves.toBe('unknown');
    expect(move).not.toHaveBeenCalled();
  });

  it('knows that somebody else signed in, also when only the cookie shows it', async () => {
    const { clerk, state, move, answer } = signOutSdk();
    document.cookie = `__session=${token('session-1')}; path=/`;
    state.line = 'silent';
    const onEnded = vi.fn();
    const failure = await failureOf(endSession(clerk, { ...TO_LOGIN, onEnded }));
    document.cookie = `__session=${token('session-b')}; path=/`;
    void answer();
    await expect(failure.laterAnswer).resolves.toBe('taken-over');
    expect(document.cookie).toContain(token('session-b'));
    expect(onEnded).not.toHaveBeenCalled();
    expect(move).not.toHaveBeenCalled();
  });
});

describe('one log out at a time', () => {
  it('gives a second call for the same session the answer of the first', async () => {
    const { clerk, move } = signOutSdk();
    const send = vi.spyOn(clerk.client!, 'removeSessions');
    const onEnded = vi.fn();
    await Promise.all([endSession(clerk, TO_LOGIN), endSession(clerk, { ...TO_LOGIN, onEnded })]);
    expect(send).toHaveBeenCalledOnce();
    expect(move).toHaveBeenCalledOnce();
    expect(onEnded).toHaveBeenCalledOnce();
  });

  it('still lets go of a session our server ended while the first call fails', async () => {
    const { clerk, state } = signOutSdk();
    state.line = 'refused';
    const first = expect(endSession(clerk, TO_LOGIN)).rejects.toThrow();
    await expect(endSession(clerk, { ...TO_LOGIN, alreadyEnded: true })).resolves.toBe(
      'unconfirmed',
    );
    await first;
  });
});

it('moves inside the app when our server ended a session the SDK has let go of already', async () => {
  const { clerk, move } = signOutSdk([]);
  await expect(endSession(clerk, { ...TO_LOGIN, alreadyEnded: true })).resolves.toBe('ended');
  expect(move).toHaveBeenCalledExactlyOnceWith('/login');
});

it('makes the router forget the pages of the account, after the move', async () => {
  const { clerk, move } = signOutSdk();
  const setActive = vi.spyOn(clerk, 'setActive');
  await endSession(clerk, TO_LOGIN);
  expect(setActive).toHaveBeenCalledExactlyOnceWith({ session: null });
  expect(setActive.mock.invocationCallOrder[0]).toBeGreaterThan(move.mock.invocationCallOrder[0]!);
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
    await expect(authService.logout()).resolves.toMatchObject({ error: null });
    document.cookie = '__client_uat=1760000000; path=/';
    const result = authService.logout();
    await vi.advanceTimersByTimeAsync(10_000);
    await expect(result).resolves.toMatchObject({ error: expect.any(String) });
  });

  it('waits for an identity client that has not arrived with the page yet', async () => {
    const { clerk, state } = signOutSdk();
    document.cookie = '__client_uat=1760000000; path=/';
    const result = authService.logout();
    await vi.advanceTimersByTimeAsync(1_000);
    Reflect.set(window, 'Clerk', clerk);
    await vi.advanceTimersByTimeAsync(1_000);
    await expect(result).resolves.toMatchObject({ error: null });
    expect(state.alive).toEqual([]);
  });
});
