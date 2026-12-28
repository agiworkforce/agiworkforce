import { renderHook } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { signOutSdk } from './sign-out-sdk-fixture';

const identity = vi.hoisted(() => ({ clerk: null as unknown }));

vi.mock('@clerk/nextjs', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useClerk: () => identity.clerk,
}));
type WebPushClientModule = typeof import('@/features/notifications/lib/web-push-client');
vi.mock('@/features/notifications/lib/web-push-client', async (importOriginal) => ({
  ...(await importOriginal<WebPushClientModule>()),
  disableWebPush: vi.fn(async () => true),
}));

import { holdsAccountOfEndedSession, isBeingLoggedOut } from '@shared/stores/kept-unsent-work';
import {
  __resetPageAccountForTests,
  notePageAccount,
  onPageLoggedOut,
} from '@shared/stores/page-account';
import { noteSignedInAccount, takeSessionEndedWhileShown } from '@shared/stores/session-note';
import { personIsLoggingOut, personLoggedOut } from '@shared/stores/session-over';
import { useSignOut } from '../client';

const replace = vi.fn();
const listeners = new Set<(status: string) => void>();

function page(sessionIds: string[], loaded = true) {
  const sdk = signOutSdk(sessionIds);
  sdk.clerk.loaded = loaded;
  sdk.clerk.on = (_event, listener) => void listeners.add(listener);
  sdk.clerk.off = (_event, listener) => void listeners.delete(listener);
  identity.clerk = sdk.clerk;
  return { ...sdk, signOut: renderHook(useSignOut).result.current };
}

function settle(status: string) {
  for (const listener of [...listeners]) listener(status);
}

beforeEach(() => {
  replace.mockClear();
  listeners.clear();
  vi.stubGlobal('location', { ...window.location, replace });
});

afterEach(() => {
  vi.unstubAllGlobals();
  __resetPageAccountForTests();
  localStorage.clear();
  sessionStorage.clear();
});

describe('where a sign-out sends the page', () => {
  it('goes to the redirect itself when asked to and there is no session to end', async () => {
    const { signOut, move } = page([]);
    await signOut({
      byPerson: true,
      redirectUrl: '/login?authRetry=1',
      redirectWithoutSession: true,
    });
    expect(replace).toHaveBeenCalledExactlyOnceWith('/login?authRetry=1');
    expect(move).not.toHaveBeenCalled();
  });

  it('stays where it is when nobody asked to go on without a session', async () => {
    const { signOut, move } = page([]);
    await signOut({ byPerson: true, redirectUrl: '/login' });
    expect(replace).not.toHaveBeenCalled();
    expect(move).not.toHaveBeenCalled();
  });

  it('leaves the move to the sign-out that ends a session', async () => {
    const { signOut, move } = page(['session-1']);
    await signOut({ byPerson: true, redirectUrl: '/login', redirectWithoutSession: true });
    expect(move).toHaveBeenCalledExactlyOnceWith('/login');
    expect(replace).not.toHaveBeenCalled();
  });

  it('waits for the identity client, so a stale session is ended before the page moves', async () => {
    const { signOut, clerk, state, move } = page(['stale'], false);
    const signedOut = signOut({
      byPerson: true,
      redirectUrl: '/login',
      redirectWithoutSession: true,
    });
    await vi.waitFor(() => expect(listeners.size).toBe(1));

    settle('loading');
    expect(state.alive).toEqual(['stale']);
    clerk.loaded = true;
    settle('ready');
    await signedOut;

    expect(state.alive).toEqual([]);
    expect(move).toHaveBeenCalledExactlyOnceWith('/login');
    expect(replace).not.toHaveBeenCalled();
    expect(listeners.size).toBe(0);
  });

  it('leaves word that the person logged out, so no sign-in page says that the session ended', async () => {
    localStorage.setItem('agi.cache-scope', 'user-1/personal');
    localStorage.setItem('agi.unsent-work-kept:v1', 'words of an earlier end');
    expect(holdsAccountOfEndedSession()).toBe(true);
    const { signOut } = page(['session-1']);
    await signOut({ byPerson: true, redirectUrl: '/login' });
    expect(isBeingLoggedOut('user-1')).toBe(true);
    expect(holdsAccountOfEndedSession()).toBe(false);
    expect(localStorage.getItem('agi.unsent-work-kept:v1')).not.toBeNull();
  });

  it('tells the other tabs that a person logs out before the session is over, and takes it back when it is not', async () => {
    const { signOut, state } = page(['session-1']);
    state.line = 'refused';
    const refused = signOut({ byPerson: true, redirectUrl: '/login' });
    expect(personIsLoggingOut()).toBe(true);
    await expect(refused).rejects.toThrow();
    expect(personIsLoggingOut()).toBe(false);

    state.line = 'open';
    await signOut({ byPerson: true, redirectUrl: '/login' });
    expect(personLoggedOut()).toBe(true);
  });

  it('covers the page a person left, and not one that clears a session that was over', async () => {
    const covered = vi.fn();
    const stop = onPageLoggedOut(covered);
    localStorage.setItem('agi.cache-scope', 'user-1/personal');
    await page(['session-1']).signOut({ byPerson: false, redirectUrl: '/login' });
    expect(covered).not.toHaveBeenCalled();
    expect(isBeingLoggedOut('user-1')).toBe(false);

    await page(['session-2']).signOut({ byPerson: true, redirectUrl: '/login' });
    expect(covered).toHaveBeenCalledExactlyOnceWith('/login');
    stop();
  });

  describe('when a page on the way out clears a session that was over', () => {
    const clearStale = () =>
      page([]).signOut({ byPerson: false, redirectUrl: '/login', redirectWithoutSession: true });

    beforeEach(() => {
      noteSignedInAccount('user-1');
    });

    it('leaves word for the sign-in page that the session of this tab ended', async () => {
      notePageAccount('user-1');
      notePageAccount(null);
      await clearStale();
      expect(replace).toHaveBeenCalledExactlyOnceWith('/login');
      expect(sessionStorage.getItem('agi.notice.session-ended')).not.toBeNull();
      expect(takeSessionEndedWhileShown()).toBe(true);
    });

    it('leaves none in a tab that showed no account', async () => {
      await clearStale();
      expect(replace).toHaveBeenCalledExactlyOnceWith('/login');
      expect(takeSessionEndedWhileShown()).toBe(false);
    });

    it('leaves none after the person logged out', async () => {
      notePageAccount('user-1');
      await page(['session-1']).signOut({ byPerson: true, redirectUrl: '/login' });
      await clearStale();
      expect(takeSessionEndedWhileShown()).toBe(false);
    });
  });

  it('fails, and goes nowhere, when the identity client cannot load', async () => {
    const { signOut, state, move } = page(['session-1'], false);
    const signedOut = expect(signOut({ byPerson: true, redirectUrl: '/login' })).rejects.toThrow();
    await vi.waitFor(() => expect(listeners.size).toBe(1));
    settle('error');
    await signedOut;
    expect(state.alive).toEqual(['session-1']);
    expect(move).not.toHaveBeenCalled();
    expect(replace).not.toHaveBeenCalled();
  });
});
