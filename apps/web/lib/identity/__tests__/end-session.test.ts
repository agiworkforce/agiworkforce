import { afterEach, describe, expect, it, vi } from 'vitest';
import { authService } from '@shared/services/authentication-manager';
import { endSession } from '../end-session';
import { signOutSdk } from './sign-out-sdk-fixture';

describe('ending a session', () => {
  it('moves the page once the session has ended', async () => {
    const { clerk, state, move } = signOutSdk();

    await endSession(clerk, { redirectUrl: '/login' });

    expect(state.alive).toEqual([]);
    expect(move).toHaveBeenCalledExactlyOnceWith('/login');
  });

  it('goes where the provider sends a sign-out when no place is named', async () => {
    const { clerk, move } = signOutSdk();

    await endSession(clerk);

    expect(move).toHaveBeenCalledExactlyOnceWith('/');
  });

  it('fails and leaves the page where it is when the request never arrived', async () => {
    const { clerk, state, move } = signOutSdk();
    state.requestsArrive = false;

    await expect(endSession(clerk, { redirectUrl: '/login' })).rejects.toThrow();

    expect(move).not.toHaveBeenCalled();
    state.requestsArrive = true;
    await endSession(clerk, { redirectUrl: '/login' });
    expect(move).toHaveBeenCalledExactlyOnceWith('/login');
  });

  it('judges only the session it was asked to end', async () => {
    const { clerk, state, move } = signOutSdk(['session-1', 'session-2']);

    await endSession(clerk, { sessionId: 'session-1', redirectUrl: '/login' });

    expect(state.alive).toEqual([{ id: 'session-2' }]);
    expect(move).toHaveBeenCalledExactlyOnceWith('/login');
  });

  it('fails for a session that is not the active one when the request never arrived', async () => {
    const { clerk, state } = signOutSdk(['session-1', 'session-2']);
    state.requestsArrive = false;
    await expect(endSession(clerk, { sessionId: 'session-2' })).rejects.toThrow();

    state.requestsArrive = true;
    await endSession(clerk, { sessionId: 'session-2' });
    expect(state.alive).toEqual([{ id: 'session-1' }]);
  });

  it('stays on the page for a caller that carries on there, and still fails for it', async () => {
    const { clerk, state, move } = signOutSdk();
    const onEnded = vi.fn();
    state.requestsArrive = false;
    await expect(endSession(clerk, { onEnded })).rejects.toThrow();
    expect(onEnded).not.toHaveBeenCalled();

    state.requestsArrive = true;
    await endSession(clerk, { onEnded });
    expect(onEnded).toHaveBeenCalledOnce();
    expect(move).not.toHaveBeenCalled();
  });
});

describe('authService.logout', () => {
  afterEach(() => Reflect.deleteProperty(window, 'Clerk'));

  it('reports a sign-out whose request never arrived', async () => {
    const { clerk, state, move } = signOutSdk();
    state.requestsArrive = false;
    Reflect.set(window, 'Clerk', clerk);

    await expect(authService.logout()).resolves.toEqual({ error: expect.any(String) });
    expect(move).not.toHaveBeenCalled();
  });
});
