// @vitest-environment jsdom
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render } from '@testing-library/react';

// The real hook and the real activity tracker run under fake timers: a guard that is only given a
// mocked "is the person active" answer cannot show that it speaks to someone who has gone idle.
const mocks = vi.hoisted(() => ({
  auth: {
    user: { id: 'u1' },
    logout: vi.fn(async () => undefined),
    isAuthenticated: true,
  },
  settings: { data: { session_timeout: 15 } as Record<string, unknown> },
  warning: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
  dismiss: vi.fn(),
  clerk: { current: null as unknown },
}));

vi.mock('sonner', () => ({
  toast: {
    warning: (...args: unknown[]) => mocks.warning(...args),
    info: (...args: unknown[]) => mocks.info(...args),
    error: (...args: unknown[]) => mocks.error(...args),
    dismiss: (...args: unknown[]) => mocks.dismiss(...args),
  },
}));
vi.mock('@clerk/nextjs', () => ({ useClerk: () => mocks.clerk.current }));
vi.mock('@shared/stores/authentication-store', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useAuthStore: () => mocks.auth,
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

import { keepUnsentWork } from '@shared/stores/kept-unsent-work';
import { signOutSdk } from '@/lib/identity/__tests__/sign-out-sdk-fixture';
import { SessionTimeoutGuard } from '../SessionTimeoutGuard';

const MINUTE_MS = 60_000;
let visibility: DocumentVisibilityState = 'visible';
let sdk: ReturnType<typeof signOutSdk>;

async function advance(ms: number) {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

function showPage(next: DocumentVisibilityState) {
  visibility = next;
  document.dispatchEvent(new Event('visibilitychange'));
}

// Loaded on the first sign-out, which real time spends outside the fake clock.
beforeAll(() => import('@/features/notifications/lib/web-push-client'));

beforeEach(() => {
  vi.useFakeTimers();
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
  mocks.auth.logout = vi.fn(async () => undefined);
  mocks.auth.isAuthenticated = true;
  mocks.settings.data = { session_timeout: 15 };
  mocks.warning.mockClear();
  mocks.info.mockClear();
  mocks.error.mockClear();
  mocks.dismiss.mockClear();
  sdk = signOutSdk();
  mocks.clerk.current = sdk.clerk;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe('SessionTimeoutGuard with a person who stopped using the page', () => {
  it('warns them before the limit and tells them why they were signed out', async () => {
    render(<SessionTimeoutGuard />);

    await advance(13 * MINUTE_MS + 31_000);
    expect(mocks.warning).toHaveBeenCalledTimes(1);
    expect(mocks.warning.mock.calls[0]?.[0]).toMatch(/signed out soon due to inactivity/);
    expect(mocks.info).not.toHaveBeenCalled();

    await advance(2 * MINUTE_MS);
    expect(mocks.auth.logout).toHaveBeenCalledTimes(1);
    expect(mocks.info).toHaveBeenCalledExactlyOnceWith('Signed out due to inactivity.', {
      id: 'signed-out-inactivity',
    });
  });

  it('says that unsent work was kept, when it was', async () => {
    mocks.auth.logout = vi.fn(async () => {
      localStorage.setItem('agi.cache-scope', 'user-1/personal');
      localStorage.setItem('agi.session-note', JSON.stringify({ accountId: 'user-1' }));
      localStorage.setItem(
        'agi.artifact-draft:a1',
        JSON.stringify({ accountId: 'user-1', text: 'half a sentence' }),
      );
      keepUnsentWork('user-1', 'inactivity');
    });
    render(<SessionTimeoutGuard />);
    await advance(16 * MINUTE_MS);

    expect(mocks.auth.logout).toHaveBeenCalledWith({ endedByItself: true });
    expect(mocks.info.mock.calls[0]?.[0]).toMatch(
      /^Signed out due to inactivity\. Anything you had not sent stays on this device for 7 days/,
    );
  });

  it('warns again in the next session once the person has signed back in', async () => {
    const view = render(<SessionTimeoutGuard />);
    await advance(16 * MINUTE_MS);
    expect(mocks.warning).toHaveBeenCalledTimes(1);

    mocks.auth.isAuthenticated = false;
    view.rerender(<SessionTimeoutGuard />);
    await advance(1000);
    mocks.auth.isAuthenticated = true;
    view.rerender(<SessionTimeoutGuard />);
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
      id: 'signed-out-inactivity',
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

    expect(mocks.info).toHaveBeenCalledExactlyOnceWith('Signed out due to inactivity.', {
      id: 'signed-out-inactivity',
    });
    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).toBeNull();
  });

  it('forgets the reason once a page that stayed put has shown it, so a later page load does not repeat it', async () => {
    const first = render(<SessionTimeoutGuard />);
    await advance(16 * MINUTE_MS);
    expect(mocks.info).toHaveBeenCalledTimes(1);

    await advance(20_000);
    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).toBeNull();

    first.unmount();
    mocks.info.mockClear();
    render(<SessionTimeoutGuard />);
    expect(mocks.info).not.toHaveBeenCalled();
  });

  it('keeps its reason through the store cleanup that signing out runs', async () => {
    const { cleanupAllStores } = await import('@shared/stores/authentication-store');
    sessionStorage.setItem('agi.notice.signed-out-inactivity', String(Date.now()));
    sessionStorage.setItem('agi.sidebar.unreadConversationIds', '[]');

    await cleanupAllStores();

    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).not.toBeNull();
    expect(sessionStorage.getItem('agi.sidebar.unreadConversationIds')).toBeNull();
  });

  it('does not announce a sign-out that happened long before this page loaded', async () => {
    sessionStorage.setItem(
      'agi.notice.signed-out-inactivity',
      String(Date.now() - 13 * 60 * MINUTE_MS),
    );

    render(<SessionTimeoutGuard />);

    expect(mocks.info).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).toBeNull();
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

describe('SessionTimeoutGuard when the sign-out request is lost', () => {
  beforeEach(() => {
    sdk.state.requestsArrive = false;
  });

  it('says the session could not be ended instead of that the person was signed out', async () => {
    render(<SessionTimeoutGuard />);
    await advance(15 * MINUTE_MS + 5000);

    expect(mocks.auth.logout).toHaveBeenCalledWith({ endedByItself: true });
    expect(sdk.move).not.toHaveBeenCalled();
    expect(mocks.info).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).toBeNull();
    expect(mocks.error).toHaveBeenCalledWith(
      'We could not log you out. Check your connection and try again.',
      expect.objectContaining({ id: 'sign-out-inactivity-failed', duration: Infinity }),
    );
  });

  it('ends the session by itself once the connection is back, and only then says so', async () => {
    render(<SessionTimeoutGuard />);
    await advance(15 * MINUTE_MS + 5000);

    sdk.state.requestsArrive = true;
    window.dispatchEvent(new Event('online'));
    await advance(0);

    expect(sdk.state.alive).toEqual([]);
    expect(sdk.move).toHaveBeenCalledWith('/login');
    expect(mocks.dismiss).toHaveBeenCalledWith('sign-out-inactivity-failed');
    expect(mocks.info).toHaveBeenCalledExactlyOnceWith('Signed out due to inactivity.', {
      id: 'signed-out-inactivity',
    });
  });

  it('ends it at once when the person presses Retry', async () => {
    render(<SessionTimeoutGuard />);
    await advance(15 * MINUTE_MS + 5000);
    const shown = mocks.error.mock.calls[0]?.[1] as { action: { onClick: () => void } };

    sdk.state.requestsArrive = true;
    shown.action.onClick();
    await advance(0);

    expect(sdk.state.alive).toEqual([]);
  });

  it('does not claim a sign-out on a reload while the request still hangs', async () => {
    sdk.clerk.signOut = () => new Promise(() => undefined);
    document.cookie = '__client_uat=1767000000; path=/';
    const first = render(<SessionTimeoutGuard />);
    await advance(15 * MINUTE_MS + 5000);

    first.unmount();
    render(<SessionTimeoutGuard />);
    document.cookie = '__client_uat=; max-age=0; path=/';

    expect(mocks.info).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('agi.notice.signed-out-inactivity')).toBeNull();
  });

  it('gives up on a request that never settles, says so, and tries again', async () => {
    const signOut = vi.fn(() => new Promise<void>(() => undefined));
    sdk.clerk.signOut = signOut;
    render(<SessionTimeoutGuard />);
    await advance(15 * MINUTE_MS + 40_000);

    expect(mocks.error).toHaveBeenCalledWith(
      'We could not log you out. Check your connection and try again.',
      expect.objectContaining({ id: 'sign-out-inactivity-failed' }),
    );
    await advance(MINUTE_MS);
    expect(signOut.mock.calls.length).toBeGreaterThan(1);
  });

  it('stops trying once somebody else is signed in here', async () => {
    render(<SessionTimeoutGuard />);
    await advance(15 * MINUTE_MS + 5000);

    sdk.state.requestsArrive = true;
    sdk.state.alive = [{ id: 'session-2' }];
    document.cookie = `__session=h.${btoa(JSON.stringify({ sub: 'u2', sid: 'session-2' }))}.s; path=/`;
    await advance(MINUTE_MS);
    document.cookie = '__session=; max-age=0; path=/';

    expect(sdk.state.alive).toEqual([{ id: 'session-2' }]);
    expect(mocks.info).not.toHaveBeenCalled();
  });
});
