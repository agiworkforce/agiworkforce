// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Suspense, use, useState, type ReactNode } from 'react';

// The real hook and the real activity tracker run under fake timers: a guard that is only given a
// mocked "is the person active" answer cannot show that it speaks to someone who has gone idle.
const mocks = vi.hoisted(() => ({
  auth: {
    user: { id: 'u1' },
    logout: vi.fn(async (_scope?: LogoutScope): Promise<void> => undefined),
    isAuthenticated: true,
  },
  settings: { data: { session_timeout: 15 } as Record<string, unknown> },
  warning: vi.fn(),
  info: vi.fn(),
  dismiss: vi.fn(),
  router: { replace: vi.fn(), refresh: vi.fn() },
}));

type NavigationModule = typeof import('next/navigation');
vi.mock('next/navigation', async (importOriginal) => ({
  ...(await importOriginal<NavigationModule>()),
  useRouter: () => mocks.router,
}));

vi.mock('sonner', () => ({
  toast: {
    warning: (...args: unknown[]) => mocks.warning(...args),
    info: (...args: unknown[]) => mocks.info(...args),
    error: vi.fn(),
    dismiss: (...args: unknown[]) => mocks.dismiss(...args),
  },
}));
vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAuthStore: (select: (state: unknown) => unknown = (state) => state) => select(mocks.auth),
}));
vi.mock('@features/settings/hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useUserSettings: () => mocks.settings,
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getCsrfToken: async () => 'csrf-token',
  clearCsrfToken: vi.fn(),
}));

import type { LogoutScope } from '@shared/stores/authentication-store';
import { keepUnsentWork, noteLoggedOutByPerson } from '@shared/stores/kept-unsent-work';
import {
  __resetPageAccountForTests,
  notePageAccount,
  notePageLoggedOut,
} from '@shared/stores/page-account';
import { noteSignedInAccount, takeSessionEndedWhileShown } from '@shared/stores/session-note';
import { SESSION_OVER_KEY } from '@shared/stores/session-over';
import { endedSessionNotice } from '@shared/lib/ended-session-notice';
import { SessionTimeoutGuard } from '../SessionTimeoutGuard';
import { SignedOutNotice } from '../SignedOutNotice';

const MINUTE_MS = 60_000;
const WAITS_TO_BE_READ = {
  id: 'signed-out-inactivity',
  duration: Infinity,
  onDismiss: expect.any(Function),
};
let visibility: DocumentVisibilityState = 'visible';

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function showPage(next: DocumentVisibilityState) {
  visibility = next;
  document.dispatchEvent(new Event('visibilitychange'));
}

const openNextPage = () => render(<main>Log in or sign up</main>);

/** What covers a page whose session is over stays until the next page is there. */
async function leavePage() {
  cleanup();
  openNextPage();
  await Promise.resolve();
  cleanup();
}

beforeEach(() => {
  vi.useFakeTimers();
  // Most tests here hold no session cookie, and without one a product page is covered at once.
  window.history.replaceState(null, '', '/pricing');
  vi.setSystemTime(new Date('2026-12-06T10:00:00Z'));
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response('{"recorded":true}', { status: 200 })),
  );
  visibility = 'visible';
  Object.defineProperty(document, 'visibilityState', {
    configurable: true,
    get: () => visibility,
  });
  localStorage.clear();
  sessionStorage.clear();
  mocks.auth.logout = vi.fn(async (scope?: LogoutScope) => scope?.onEnded?.());
  mocks.dismiss.mockClear();
  mocks.auth.isAuthenticated = true;
  mocks.settings.data = { session_timeout: 15 };
  mocks.warning.mockClear();
  mocks.info.mockClear();
  mocks.router.replace.mockClear();
  mocks.router.refresh.mockClear();
});

afterEach(async () => {
  await leavePage();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('SessionTimeoutGuard with a person who stopped using the page', () => {
  it('warns them before the limit and tells them why they were signed out', async () => {
    render(<SessionTimeoutGuard />);

    await advance(13 * MINUTE_MS + 31_000);
    expect(mocks.warning).toHaveBeenCalledTimes(1);
    expect(mocks.warning.mock.calls[0]?.[0]).toMatch(
      /You['’]ll be signed out soon for inactivity\. Move the mouse to stay signed in\./,
    );
    expect(mocks.info).not.toHaveBeenCalled();

    await advance(2 * MINUTE_MS);
    expect(mocks.auth.logout).toHaveBeenCalledTimes(1);
    expect(mocks.info).toHaveBeenCalledExactlyOnceWith('Signed out due to inactivity.', {
      ...WAITS_TO_BE_READ,
    });
  });

  it('says that unsent work was kept, when it was', async () => {
    mocks.auth.logout = vi.fn(async (scope?: LogoutScope) => {
      localStorage.setItem('agi.cache-scope', 'user-1/personal');
      localStorage.setItem('agi.session-note', JSON.stringify({ accountId: 'user-1' }));
      localStorage.setItem(
        'agi.artifact-draft:a1',
        JSON.stringify({ accountId: 'user-1', text: 'half a sentence' }),
      );
      keepUnsentWork('user-1', 'inactivity');
      scope?.onEnded?.();
    });
    render(<SessionTimeoutGuard />);
    await advance(16 * MINUTE_MS);

    expect(mocks.auth.logout).toHaveBeenCalledWith({
      endedByItself: true,
      onEnded: expect.any(Function),
    });
    expect(mocks.info.mock.calls[0]?.[0]).toMatch(
      /^Signed out due to inactivity\. Unsent text stays on this device for 7 days/,
    );
  });

  it('warns again in the next session once the person has signed back in', async () => {
    const view = render(<SessionTimeoutGuard />);
    await advance(16 * MINUTE_MS);
    expect(mocks.warning).toHaveBeenCalledTimes(1);

    view.unmount();
    render(<SessionTimeoutGuard />);
    await advance(14 * MINUTE_MS);

    expect(mocks.warning).toHaveBeenCalledTimes(2);
  });

  it('does not toast into a tab nobody is looking at, and gives the reason when it is next shown', async () => {
    visibility = 'hidden';
    render(<SessionTimeoutGuard />);

    await advance(16 * MINUTE_MS);
    expect(mocks.auth.logout).toHaveBeenCalledTimes(1);
    expect(mocks.warning).not.toHaveBeenCalled();
    expect(mocks.info).not.toHaveBeenCalled();

    showPage('visible');
    expect(mocks.info).toHaveBeenCalledExactlyOnceWith('Signed out due to inactivity.', {
      ...WAITS_TO_BE_READ,
    });

    showPage('hidden');
    showPage('visible');
    expect(mocks.info).toHaveBeenCalledTimes(1);
  });

  it('says why on the page that loads after sign-out reloaded the one that timed out', async () => {
    const first = render(<SessionTimeoutGuard />);
    await advance(15 * MINUTE_MS + 5000);
    expect(mocks.auth.logout).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).not.toBeNull();

    first.unmount();
    mocks.info.mockClear();
    render(<SessionTimeoutGuard />);
    await advance(0);

    expect(mocks.info).toHaveBeenCalledExactlyOnceWith('Signed out due to inactivity.', {
      ...WAITS_TO_BE_READ,
    });
    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).not.toBeNull();
  });

  it('waits until the person closes it, and is not repeated after that', async () => {
    const first = render(<SessionTimeoutGuard />);
    await advance(16 * MINUTE_MS);
    expect(mocks.info).toHaveBeenCalledTimes(1);
    await advance(60 * MINUTE_MS);
    expect(mocks.dismiss).not.toHaveBeenCalledWith('signed-out-inactivity');

    mocks.info.mock.calls[0]![1].onDismiss();
    first.unmount();
    mocks.info.mockClear();
    render(<SessionTimeoutGuard />);
    await advance(0);
    expect(mocks.info).not.toHaveBeenCalled();
  });

  it('goes away when somebody signs in, and not while the ended account is still shown', async () => {
    const view = render(<SessionTimeoutGuard />);
    await advance(16 * MINUTE_MS);
    view.unmount();
    const next = render(<SessionTimeoutGuard />);
    expect(mocks.dismiss).not.toHaveBeenCalledWith('signed-out-inactivity');

    document.cookie = '__client_uat=1760000000; path=/';
    mocks.auth.user = { id: 'u2' };
    next.rerender(<SessionTimeoutGuard />);
    expect(mocks.dismiss).toHaveBeenCalledWith('signed-out-inactivity');
    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).toBeNull();
    document.cookie = '__client_uat=; path=/; max-age=0';
    mocks.auth.user = { id: 'u1' };
  });

  it('covers the account from the limit until its page is gone', async () => {
    mocks.auth.logout = vi.fn().mockRejectedValue(new Error('unreachable'));
    const shortcut = vi.fn();
    document.addEventListener('keydown', shortcut, true);
    const view = render(
      <>
        <p>a private chat</p>
        <SessionTimeoutGuard />
      </>,
    );
    expect(screen.queryByRole('alertdialog')).toBeNull();
    await advance(15 * MINUTE_MS + 1000);

    const cover = screen.getByRole('alertdialog', { name: 'We could not log you out yet' });
    expect(document.documentElement).toHaveAttribute('data-account-covered');
    window.dispatchEvent(new Event('mousemove'));
    fireEvent.keyDown(cover, { key: 'Escape' });
    fireEvent.keyDown(cover, { key: 'k', metaKey: true });
    await advance(6_000);
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(shortcut).not.toHaveBeenCalled();
    document.removeEventListener('keydown', shortcut, true);

    const tries = mocks.auth.logout.mock.calls.length;
    fireEvent.click(screen.getByRole('button', { name: 'Retry' }));
    await advance(10);
    expect(mocks.auth.logout).toHaveBeenCalledTimes(tries + 1);

    // Another tab ended the session; this page has yet to move.
    mocks.auth.isAuthenticated = false;
    view.rerender(
      <>
        <p>a private chat</p>
        <SessionTimeoutGuard />
      </>,
    );
    await advance(10);
    expect(screen.getByRole('alertdialog', { name: 'Logging you out' })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('data-account-covered');

    view.unmount();
    openNextPage();
    await advance(0);
    expect(document.documentElement).not.toHaveAttribute('data-account-covered');
  });

  it('stays covered while the tab that ended the session has yet to take its token away', async () => {
    const setCookie = (name: string, value: string) =>
      (document.cookie = `${name}=${value}; path=/`);
    setCookie('__client_uat', '1760000000');
    setCookie('__session', `h.${btoa(JSON.stringify({ sub: 'u1', sid: 'session-1' }))}.s`);
    noteSignedInAccount('u1');
    // This tab's own log out has no answer yet.
    mocks.auth.logout = vi.fn(() => new Promise<void>(() => undefined));
    try {
      const view = render(<SessionTimeoutGuard />);
      await advance(15 * MINUTE_MS + 1000);
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();

      setCookie('__client_uat', '0');
      localStorage.removeItem('agi.session-note');
      mocks.auth.isAuthenticated = false;
      view.rerender(<SessionTimeoutGuard />);
      await advance(10);
      expect(screen.getByRole('alertdialog', { name: 'Logging you out' })).toBeInTheDocument();
      expect(document.documentElement).toHaveAttribute('data-account-covered');

      setCookie('__session', '; max-age=0');
      await advance(5_000);
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
      expect(document.documentElement).toHaveAttribute('data-account-covered');
    } finally {
      document.cookie = '__client_uat=; path=/; max-age=0';
      document.cookie = '__session=; path=/; max-age=0';
    }
  });

  describe('once the session is over and the next page is slow to come', () => {
    const replace = vi.fn();

    beforeEach(() => {
      replace.mockClear();
      vi.stubGlobal('location', { ...window.location, replace });
      document.title = 'A letter to my lawyer';
      mocks.auth.logout = vi.fn(async (scope?: LogoutScope) => {
        scope?.onEnded?.();
        // What the store does with the account while the page is still there.
        mocks.auth.isAuthenticated = false;
      });
    });

    afterEach(() => {
      document.title = '';
    });

    it('keeps the account and the title of its chat out of sight until then', async () => {
      const view = render(<SessionTimeoutGuard />);
      await advance(15 * MINUTE_MS);
      view.rerender(<SessionTimeoutGuard />);
      await advance(10_000);

      expect(mocks.info).toHaveBeenCalledOnce();
      expect(screen.getByRole('alertdialog', { name: 'Logging you out' })).toBeInTheDocument();
      expect(document.documentElement).toHaveAttribute('data-account-covered');
      expect(document.title).not.toContain('lawyer');
      expect(replace).not.toHaveBeenCalled();

      view.unmount();
      openNextPage();
      await advance(0);
      expect(document.documentElement).not.toHaveAttribute('data-account-covered');
      expect(document.title).not.toContain('lawyer');
      document.title = 'The home page';
      await advance(10);
      expect(document.title).toBe('The home page');
    });

    it('loads the next page itself when nothing else moves this one', async () => {
      render(<SessionTimeoutGuard />);
      await advance(15 * MINUTE_MS + 1_000);
      await advance(21_000);
      expect(replace).toHaveBeenCalledExactlyOnceWith('/');
      expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    });

    it('leaves again when Back brings the page up as it was left', async () => {
      render(<SessionTimeoutGuard />);
      await advance(15 * MINUTE_MS + 1_000);
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
      expect(replace).not.toHaveBeenCalled();
      window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
      expect(replace).toHaveBeenCalledExactlyOnceWith('/');
    });
  });

  it('ends the session by itself once the connection is back, and only then says so', async () => {
    mocks.auth.logout.mockRejectedValueOnce(new Error('unreachable'));
    render(<SessionTimeoutGuard />);
    await advance(15 * MINUTE_MS + 1000);
    expect(mocks.info).not.toHaveBeenCalled();

    window.dispatchEvent(new Event('online'));
    await advance(0);
    expect(mocks.auth.logout).toHaveBeenCalledTimes(2);
    expect(mocks.info).toHaveBeenCalledOnce();
  });

  it('does not claim a sign-out on a reload while the request still hangs', async () => {
    mocks.auth.logout = vi.fn(() => new Promise<void>(() => undefined));
    const first = render(<SessionTimeoutGuard />);
    await advance(15 * MINUTE_MS + 5000);
    first.unmount();
    render(<SessionTimeoutGuard />);
    await advance(0);
    expect(mocks.info).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).toBeNull();
  });

  it('says nothing of a sign-out that did not happen', async () => {
    mocks.auth.logout = vi.fn().mockRejectedValue(new Error('unreachable'));
    render(<SessionTimeoutGuard />);
    await advance(16 * MINUTE_MS);
    expect(mocks.info).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).toBeNull();
  });

  it('keeps its reason through the store cleanup that signing out runs', async () => {
    const { cleanupAllStores } = await import('@shared/stores/authentication-store');
    endedSessionNotice('agi.notice.signed-out-inactivity').keep(String(Date.now()), 'session-1');
    sessionStorage.setItem('agi.sidebar.unreadConversationIds', '[]');

    await cleanupAllStores();

    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).not.toBeNull();
    expect(sessionStorage.getItem('agi.sidebar.unreadConversationIds')).toBeNull();
  });

  it('does not announce a sign-out that happened long before this page loaded', async () => {
    endedSessionNotice('agi.notice.signed-out-inactivity').keep(
      String(Date.now() - 13 * 60 * MINUTE_MS),
      'session-1',
    );

    render(<SessionTimeoutGuard />);
    await advance(0);

    expect(mocks.info).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).toBeNull();
  });

  describe('in a second tab', () => {
    const HOME = <SignedOutNotice />;
    const holdSession = (accountId: string, sid: string) => {
      document.cookie = '__client_uat=1760000000; path=/';
      document.cookie = `__session=h.${btoa(JSON.stringify({ sub: accountId, sid }))}.s; path=/`;
    };
    const dropSession = () => {
      document.cookie = '__client_uat=; path=/; max-age=0';
      document.cookie = '__session=; path=/; max-age=0';
    };
    const isShown = () =>
      mocks.info.mock.calls.length > 0 &&
      !mocks.dismiss.mock.calls.some(([id]) => id === 'signed-out-inactivity');

    /** The limit is up for u1, and this tab stands on the home page with the reason. */
    async function openHomeAfterTheLimit() {
      holdSession('u1', 'session-1');
      noteSignedInAccount('u1');
      const chat = render(<SessionTimeoutGuard />);
      await advance(16 * MINUTE_MS);
      chat.unmount();
      dropSession();
      mocks.info.mockClear();
      mocks.dismiss.mockClear();
      const home = render(HOME);
      await advance(10);
      expect(isShown()).toBe(true);
      return home;
    }

    afterEach(dropSession);

    it('takes the notice away once somebody has signed in elsewhere', async () => {
      await openHomeAfterTheLimit();
      holdSession('u2', 'session-2');
      window.dispatchEvent(new Event('online'));
      expect(isShown()).toBe(false);
      expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).toBeNull();
    });

    it('keeps it while a tab that is still cleaning up writes the ended session back', async () => {
      await openHomeAfterTheLimit();
      holdSession('u1', 'session-1');
      noteSignedInAccount('u1');
      window.dispatchEvent(new Event('online'));
      dropSession();
      window.dispatchEvent(new Event('online'));
      expect(isShown()).toBe(true);
    });

    it('takes it away also when that session has come and gone while the tab slept', async () => {
      await openHomeAfterTheLimit();
      showPage('hidden');
      holdSession('u2', 'session-2');
      noteSignedInAccount('u2');
      dropSession();
      window.dispatchEvent(new StorageEvent('storage', { key: 'agi.notice.ended-session' }));
      showPage('visible');
      expect(isShown()).toBe(false);
      expect(localStorage.getItem('agi.notice.ended-session')).toBeNull();
    });

    it('says nothing on a page that opens after such a session', async () => {
      const home = await openHomeAfterTheLimit();
      home.unmount();
      holdSession('u2', 'session-2');
      noteSignedInAccount('u2');
      dropSession();
      mocks.info.mockClear();
      render(HOME);
      await advance(10);
      expect(mocks.info).not.toHaveBeenCalled();
    });

    it('never tells it to the next account, which logs out before its chat has named it', async () => {
      const home = await openHomeAfterTheLimit();
      home.unmount();
      holdSession('u2', 'session-2');
      mocks.auth.user = null as never;
      mocks.info.mockClear();
      const chat = render(<SessionTimeoutGuard />);
      await advance(10);
      chat.unmount();
      dropSession();
      render(HOME);
      await advance(10);
      expect(mocks.info).not.toHaveBeenCalled();
      mocks.auth.user = { id: 'u1' };
    });
  });

  it('stays silent when the person is using the page the whole time', async () => {
    render(<SessionTimeoutGuard />);

    for (let minute = 0; minute < 40; minute += 1) {
      await advance(MINUTE_MS);
      window.dispatchEvent(new Event('mousemove'));
    }

    expect(mocks.warning).not.toHaveBeenCalled();
    expect(mocks.info).not.toHaveBeenCalled();
    expect(mocks.auth.logout).not.toHaveBeenCalled();
  });
});

describe('SessionTimeoutGuard on a page loaded again after the limit', () => {
  const cookie = (sid: string) =>
    `__session=h.${btoa(JSON.stringify({ sub: 'u1', sid }))}.s; path=/`;
  const cover = () => screen.queryByRole('alertdialog');

  /** What a page finds that is loaded while the log out has not gone through. */
  async function limitPassedHere() {
    document.cookie = cookie('session-1');
    noteSignedInAccount('u1');
    mocks.auth.logout = vi.fn().mockRejectedValue(new Error('unreachable'));
    const before = render(<SessionTimeoutGuard />);
    await advance(15 * MINUTE_MS + 1000);
    expect(cover()).toBeInTheDocument();
    before.unmount();
    expect(document.documentElement).not.toHaveAttribute('data-account-covered');
    mocks.auth.logout.mockClear();
  }

  beforeEach(() => {
    mocks.auth.user = { id: 'u1' };
  });

  afterEach(() => {
    mocks.auth.user = { id: 'u1' };
    document.cookie = '__session=; path=/; max-age=0';
    document.documentElement.removeAttribute('data-account-covered');
  });

  it('is covered at once, and logs out, while the account lookup has no answer', async () => {
    await limitPassedHere();
    mocks.auth.user = null as never;
    mocks.auth.isAuthenticated = false;
    mocks.settings.data = undefined as never;
    render(<SessionTimeoutGuard />);

    expect(cover()).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('data-account-covered');
    await advance(60_000);
    expect(cover()).toBeInTheDocument();
    expect(mocks.auth.logout.mock.calls.length).toBeGreaterThan(1);
  });

  it('stays covered when the clock was set back', async () => {
    await limitPassedHere();
    vi.setSystemTime(Date.now() - 60 * MINUTE_MS);
    render(<SessionTimeoutGuard />);
    expect(cover()).toBeInTheDocument();
  });

  it('stays covered once that log out went through without a lookup ever answering', async () => {
    await limitPassedHere();
    mocks.auth.isAuthenticated = false;
    mocks.auth.logout = vi.fn(async (scope?: LogoutScope) => scope?.onEnded?.());
    render(<SessionTimeoutGuard />);
    await advance(10);
    expect(mocks.auth.logout).toHaveBeenCalledOnce();
    expect(cover()).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute('data-account-covered');
  });

  it('takes off a cover drawn before it ran, when the session is another one', async () => {
    await limitPassedHere();
    document.cookie = cookie('session-2');
    document.documentElement.setAttribute('data-account-covered', '');
    render(<SessionTimeoutGuard />);
    expect(cover()).toBeNull();
    expect(document.documentElement).not.toHaveAttribute('data-account-covered');
  });

  it('never ends a session that was signed in while it was still trying', async () => {
    await limitPassedHere();
    render(<SessionTimeoutGuard />);
    await advance(10);
    const tries = mocks.auth.logout.mock.calls.length;
    document.cookie = cookie('session-2');
    await advance(MINUTE_MS);
    expect(mocks.auth.logout).toHaveBeenCalledTimes(tries);
    expect(cover()).toBeNull();
  });
});

describe('SessionTimeoutGuard once a session is over that did not end by itself', () => {
  const TOKEN = `h.${btoa(JSON.stringify({ sub: 'u1', sid: 'session-1' }))}.s`;
  const replace = vi.fn();
  const reload = vi.fn();
  const SIGN_IN_FROM_CHAT = '/login?redirectTo=%2Fchat%2F1%3Fm%3D1';
  const nameOnCover = () => screen.queryByRole('alertdialog')?.getAttribute('aria-labelledby');
  const isCovered = () => document.documentElement.hasAttribute('data-account-covered');

  function openAt(pathname: string, beside: ReactNode = null) {
    vi.stubGlobal('location', { pathname, search: '?m=1', replace, reload });
    return render(
      <>
        {beside}
        <p>a private chat</p>
        <textarea aria-label="Message" defaultValue="words not sent" />
        <SessionTimeoutGuard />
      </>,
    );
  }

  /** Whoever changed the cookies, the page is told of it as its watch tells it. */
  function cookiesChange(clientUat: string, token: string) {
    document.cookie = `__client_uat=${clientUat}; path=/`;
    document.cookie = `__session=${token}; path=/${token === '' ? '; max-age=0' : ''}`;
    act(() => {
      window.dispatchEvent(new Event('online'));
    });
  }

  /** Another tab has written what it says of the end, which this one hears of. */
  function hearFromAnotherTab() {
    act(() => {
      window.dispatchEvent(
        new StorageEvent('storage', {
          key: SESSION_OVER_KEY,
          newValue: localStorage.getItem(SESSION_OVER_KEY),
          storageArea: localStorage,
        }),
      );
    });
  }

  beforeEach(() => {
    replace.mockClear();
    reload.mockClear();
    mocks.settings.data = { session_timeout: 0 };
    mocks.auth.user = { id: 'u1' };
    document.title = 'A letter to my lawyer';
    noteSignedInAccount('u1');
    cookiesChange('1760000000', TOKEN);
  });

  afterEach(async () => {
    await leavePage();
    __resetPageAccountForTests();
    mocks.auth.user = { id: 'u1' };
    document.title = '';
    document.cookie = '__client_uat=; path=/; max-age=0';
    document.cookie = '__session=; path=/; max-age=0';
  });

  describe('because the person logged out here', () => {
    it('covers the account until the next page is there, and never before the session is over', async () => {
      const view = openAt('/chat/1');
      await advance(30_000);
      expect(isCovered()).toBe(false);
      expect(screen.getByLabelText('Message')).toHaveValue('words not sent');

      act(() => notePageLoggedOut());
      expect(screen.getByRole('alertdialog', { name: 'Logging you out' })).toBeInTheDocument();
      expect(isCovered()).toBe(true);
      expect(document.title).not.toContain('lawyer');
      cookiesChange('0', '');
      await advance(15_000);
      expect(screen.getByRole('alertdialog', { name: 'Logging you out' })).toBeInTheDocument();
      expect(reload).not.toHaveBeenCalled();

      view.unmount();
      openNextPage();
      await advance(0);
      expect(isCovered()).toBe(false);
      expect(document.title).not.toContain('lawyer');
    });

    it.each([
      ['the home page', undefined, '/'],
      ['the page the log out names', '/login', '/login'],
    ])('goes to %s itself when nothing else moves the page', async (_which, named, address) => {
      openAt('/chat/1');
      act(() => notePageLoggedOut(named));
      await advance(21_000);
      expect(replace).toHaveBeenCalledExactlyOnceWith(address);
      expect(isCovered()).toBe(true);
    });
  });

  describe('because it was ended elsewhere', () => {
    it('covers the account, and loads the sign-in page itself when nothing else moves it', async () => {
      openAt('/chat/1');
      cookiesChange('0', '');
      expect(screen.getByRole('alertdialog', { name: 'You are logged out' })).toBeInTheDocument();
      expect(isCovered()).toBe(true);
      await advance(9_000);
      expect(replace).not.toHaveBeenCalled();
      await advance(2_000);
      expect(replace).toHaveBeenCalledExactlyOnceWith(SIGN_IN_FROM_CHAT);
      expect(reload).not.toHaveBeenCalled();
      expect(takeSessionEndedWhileShown()).toBe(true);
    });

    it('does not leave word of an ended session when the person logged out in another tab', async () => {
      openAt('/chat/1');
      noteLoggedOutByPerson('u1', 'session-1');
      cookiesChange('0', '');
      await advance(11_000);
      expect(replace).toHaveBeenCalledExactlyOnceWith(SIGN_IN_FROM_CHAT);
      expect(takeSessionEndedWhileShown()).toBe(false);
    });

    describe('while a slow server has yet to answer the refresh', () => {
      let answer = () => {};

      /** The router draws an answer in the transition that asked for it. */
      function openWithRouter() {
        let ask: (page: Promise<string>) => void = () => undefined;
        function Router() {
          const [page, setPage] = useState<Promise<string> | null>(null);
          ask = setPage;
          return <p>{page && use(page)}</p>;
        }
        mocks.router.refresh.mockImplementationOnce(() => {
          ask(new Promise((resolve) => (answer = () => resolve('next page'))));
        });
        openAt(
          '/chat/1',
          <Suspense fallback={null}>
            <Router />
          </Suspense>,
        );
      }

      it('lets the refresh finish, and does not ask anew', async () => {
        openWithRouter();
        await act(async () => cookiesChange('0', ''));
        await advance(35_000);
        expect(mocks.router.refresh).toHaveBeenCalledOnce();
        expect(replace).not.toHaveBeenCalled();
        expect(reload).not.toHaveBeenCalled();
        await act(async () => answer());
        await advance(0);
        expect(screen.getByText('next page')).toBeInTheDocument();
      });

      it('goes to sign-in when no answer comes at all', async () => {
        openWithRouter();
        await act(async () => cookiesChange('0', ''));
        await advance(41_000);
        expect(replace).toHaveBeenCalledExactlyOnceWith(SIGN_IN_FROM_CHAT);
        await act(async () => answer());
      });
    });

    it('leaves the page alone when it was moved in time', async () => {
      const view = openAt('/chat/1');
      cookiesChange('0', '');
      view.unmount();
      openNextPage();
      await advance(60_000);
      expect(isCovered()).toBe(false);
      expect(replace).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
    });

    it('opens the account again when its session is there again', async () => {
      openAt('/chat/1');
      cookiesChange('0', '');
      await advance(5_000);
      cookiesChange('1760000001', TOKEN);
      await advance(60_000);
      expect(nameOnCover()).toBeUndefined();
      expect(isCovered()).toBe(false);
      expect(replace).not.toHaveBeenCalled();
      expect(reload).not.toHaveBeenCalled();
    });

    it.each([
      ['/', '%2F%3Fm%3D1'],
      ['/agi-work', '%2Fagi-work%3Fm%3D1'],
      ['/agi-code', '%2Fagi-code%3Fm%3D1'],
    ])(
      'asks for a sign-in at %s, where a page load would bring the page for visitors',
      async (address, returnTo) => {
        openAt(address);
        cookiesChange('0', '');
        expect(screen.getByRole('alertdialog', { name: 'You are logged out' })).toBeInTheDocument();
        expect(isCovered()).toBe(true);
        await advance(11_000);
        expect(replace).toHaveBeenCalledExactlyOnceWith(`/login?redirectTo=${returnTo}`);
        expect(reload).not.toHaveBeenCalled();
        expect(takeSessionEndedWhileShown()).toBe(true);
      },
    );

    it.each(['/', '/agi-work', '/agi-code'])(
      'goes there at once from %s, before a refresh can bring the page for visitors',
      async (address) => {
        notePageAccount('u1');
        openAt(address);
        cookiesChange('0', '');
        await advance(0);
        expect(mocks.router.replace).toHaveBeenCalledExactlyOnceWith(
          `/login?redirectTo=${encodeURIComponent(`${address}?m=1`)}`,
        );
        expect(replace).not.toHaveBeenCalled();
        expect(takeSessionEndedWhileShown()).toBe(true);
      },
    );

    it('leaves that address to the page for visitors when the person logged out in another tab', async () => {
      notePageAccount('u1');
      openAt('/');
      noteLoggedOutByPerson('u1', 'session-1');
      cookiesChange('0', '');
      await advance(5_000);
      expect(mocks.router.replace).not.toHaveBeenCalled();
      expect(mocks.router.refresh).toHaveBeenCalledOnce();
      expect(screen.getByRole('alertdialog', { name: 'You are logged out' })).not.toHaveTextContent(
        'sign-in page',
      );
      expect(takeSessionEndedWhileShown()).toBe(false);
      await advance(6_000);
      expect(reload).toHaveBeenCalledOnce();
      expect(replace).not.toHaveBeenCalled();
    });

    it('is covered as soon as another tab says so, before the cookies are gone, and moves then', async () => {
      notePageAccount('u1');
      openAt('/chat/1');
      noteLoggedOutByPerson('u1', 'session-1');
      hearFromAnotherTab();
      expect(isCovered()).toBe(true);
      expect(mocks.router.refresh).not.toHaveBeenCalled();
      cookiesChange('0', '');
      expect(isCovered()).toBe(true);
      expect(mocks.router.refresh).toHaveBeenCalledOnce();
    });

    it('stays open when another tab speaks of a session that is not the one here', async () => {
      openAt('/chat/1');
      noteLoggedOutByPerson('u2', 'session-0');
      hearFromAnotherTab();
      expect(isCovered()).toBe(false);
    });

    describe('while this page was still loading', () => {
      beforeEach(() => {
        cookiesChange('0', '');
      });

      it.each(['/', '/agi-work', '/chat/1'])(
        'brings what a visitor gets at %s at once, without the sentence, after a log out',
        (address) => {
          noteLoggedOutByPerson('u1', 'session-1');
          openAt(address);
          expect(mocks.router.refresh).toHaveBeenCalledOnce();
          expect(mocks.router.replace).not.toHaveBeenCalled();
          expect(takeSessionEndedWhileShown()).toBe(false);
        },
      );

      it('asks for a sign-in at once when nobody logged out', () => {
        openAt('/');
        expect(mocks.router.replace).toHaveBeenCalledExactlyOnceWith(
          '/login?redirectTo=%2F%3Fm%3D1',
        );
        expect(takeSessionEndedWhileShown()).toBe(true);
      });
    });

    describe('and the page after it is slow to come', () => {
      const cover = () => screen.queryByRole('alertdialog', { name: 'You are logged out' });

      it('stays covered from the redirect, which draws nothing, until that page is drawn', async () => {
        const view = openAt('/chat/1');
        cookiesChange('0', '');
        view.unmount();
        await advance(30_000);
        expect(cover()).toHaveTextContent('Taking you to the sign-in page.');
        expect(isCovered()).toBe(true);

        document.title = 'Log in';
        await advance(0);
        openNextPage();
        await advance(0);
        expect(cover()).toBeNull();
        expect(isCovered()).toBe(false);
        expect(document.title).toBe('Log in');
      });

      it('is loaded when it never comes', async () => {
        const view = openAt('/chat/1');
        cookiesChange('0', '');
        view.unmount();
        await advance(60_000);
        expect(replace).toHaveBeenCalledExactlyOnceWith(SIGN_IN_FROM_CHAT);
        expect(reload).not.toHaveBeenCalled();
        openNextPage();
        await advance(0);
      });

      it('is not covered when a page goes away whose session stands', async () => {
        openAt('/chat/1').unmount();
        await advance(0);
        expect(cover()).toBeNull();
        expect(isCovered()).toBe(false);
      });
    });

    it('gives the tab its title back when the session was only gone for a moment', async () => {
      notePageAccount('u1');
      openAt('/chat/1');
      cookiesChange('0', '');
      expect(document.title).not.toContain('lawyer');
      cookiesChange('1760000001', TOKEN);
      await advance(10);
      expect(document.title).toBe('A letter to my lawyer');
    });

    it('keeps that title from another account that signed in meanwhile', async () => {
      notePageAccount('u1');
      openAt('/chat/1');
      cookiesChange('0', '');
      cookiesChange('1760000001', `h.${btoa(JSON.stringify({ sub: 'u2', sid: 'session-2' }))}.s`);
      await advance(10);
      expect(isCovered()).toBe(false);
      expect(document.title).not.toContain('lawyer');
    });

    it('stays on a page that has words of its own for a visitor', async () => {
      openAt('/pricing');
      cookiesChange('0', '');
      mocks.auth.user = null as never;
      await advance(60_000);
      expect(isCovered()).toBe(false);
      expect(reload).not.toHaveBeenCalled();
    });

    describe('and the server refused the account while the cookies still name it', () => {
      function openWithoutAccount(address = '/chat/1') {
        mocks.auth.user = null as never;
        Object.assign(mocks.auth, { initialized: true });
        return openAt(address);
      }

      afterEach(() => {
        Object.assign(mocks.auth, { initialized: undefined });
      });

      it('goes to the page that finds out, which brings the person back or asks for a sign-in', async () => {
        openWithoutAccount();
        await advance(11_000);
        expect(replace).toHaveBeenCalledExactlyOnceWith(
          '/session-expired?redirectTo=%2Fchat%2F1%3Fm%3D1',
        );
        expect(reload).not.toHaveBeenCalled();
      });

      it.each(['/', '/agi-work', '/agi-code'])('goes there from %s too', async (address) => {
        openWithoutAccount(address);
        await advance(11_000);
        expect(replace).toHaveBeenCalledExactlyOnceWith(
          `/session-expired?redirectTo=${encodeURIComponent(`${address}?m=1`)}`,
        );
      });

      it('waits for a tab nobody looks at, whose session may only have to be renewed', async () => {
        visibility = 'hidden';
        openWithoutAccount();
        await advance(60_000);
        expect(replace).not.toHaveBeenCalled();
        visibility = 'visible';
        await advance(11_000);
        expect(replace).toHaveBeenCalledOnce();
      });
    });
  });
});
