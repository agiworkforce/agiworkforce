import { StrictMode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen, waitFor } from '@testing-library/react';
import { renderToString } from 'react-dom/server';

import {
  CLERK_LOAD_TIMEOUT_MS,
  SESSION_RECOVERY_BUDGET_WINDOW_MS,
  SESSION_RECOVERY_STORAGE_KEY,
  SESSION_RECOVERY_WINDOW_MS,
  SessionRecovery,
} from '../SessionRecovery';
import { sameOriginReturnPath } from '../sameOriginReturnPath';
import SessionExpiredPage from '../page';

const EXPIRED_HEADING = { name: 'Your session expired.' } as const;
const RETURN_PATH = '/chat/abc';
const SIGN_IN_AGAIN_HREF = `/login/complete?redirectTo=${encodeURIComponent(RETURN_PATH)}`;

const replace = vi.fn();
const originalLocation = window.location;

beforeEach(() => {
  window.sessionStorage.clear();
  replace.mockReset();
  Object.defineProperty(window, 'location', {
    configurable: true,
    value: { ...originalLocation, replace },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.useRealTimers();
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
});

function arrive(redirectTo: unknown) {
  return render(<SessionRecovery returnPath={sameOriginReturnPath(redirectTo)} />);
}

function recordedAttempts(): unknown {
  return JSON.parse(window.sessionStorage.getItem(SESSION_RECOVERY_STORAGE_KEY) ?? 'null');
}

function leaveAttemptsAt(...ages: number[]): void {
  const now = Date.now();
  window.sessionStorage.setItem(
    SESSION_RECOVERY_STORAGE_KEY,
    JSON.stringify(ages.map((age) => ({ path: RETURN_PATH, at: now - age }))),
  );
}

async function expectTheMessage(): Promise<void> {
  expect(await screen.findByRole('heading', EXPIRED_HEADING)).toBeInTheDocument();
  expect(replace).not.toHaveBeenCalled();
  expect(screen.getByRole('link', { name: 'Sign in again' })).toBeInTheDocument();
}

describe('arriving on the session-expired page', () => {
  it('reloads the requested page once, as a full document load, without saying the session expired', async () => {
    arrive(RETURN_PATH);

    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    expect(replace).toHaveBeenCalledWith(RETURN_PATH);
    expect(screen.queryByRole('heading', EXPIRED_HEADING)).toBeNull();
    expect(screen.getByRole('status', { name: 'Restoring your session' })).toBeInTheDocument();
    expect(recordedAttempts()).toEqual([{ path: RETURN_PATH, at: expect.any(Number) }]);
  });

  it('waits out the short window and retries quietly when it is reached again soon after an attempt', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    arrive(RETURN_PATH);
    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    cleanup();
    replace.mockReset();

    arrive(RETURN_PATH);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(SESSION_RECOVERY_WINDOW_MS / 2);
    });
    expect(replace).not.toHaveBeenCalled();
    expect(screen.queryByRole('heading', EXPIRED_HEADING)).toBeNull();
    expect(screen.getByRole('status', { name: 'Restoring your session' })).toBeInTheDocument();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(SESSION_RECOVERY_WINDOW_MS);
    });
    expect(replace).toHaveBeenCalledWith(RETURN_PATH);
    expect(recordedAttempts()).toHaveLength(2);
  });

  it('refreshes the session token before each retry and says it expired only when the session is gone', async () => {
    const getToken = vi.fn().mockResolvedValue(null);
    Object.defineProperty(window, 'Clerk', {
      configurable: true,
      value: { session: { getToken } },
    });
    try {
      arrive(RETURN_PATH);

      await expectTheMessage();
      expect(getToken).toHaveBeenCalledWith({ skipCache: true });
      expect(window.sessionStorage.getItem(SESSION_RECOVERY_STORAGE_KEY)).toBeNull();
    } finally {
      Reflect.deleteProperty(window, 'Clerk');
    }
  });

  describe('when the identity client can say whether the session is still valid', () => {
    function withClerk(getToken: () => Promise<string | null>) {
      Object.defineProperty(window, 'Clerk', {
        configurable: true,
        value: { session: { getToken } },
      });
    }
    afterEach(() => {
      Reflect.deleteProperty(window, 'Clerk');
    });

    it('goes straight back to the page, with no wait, when a refresh just returned a token', async () => {
      const getToken = vi.fn().mockResolvedValue('fresh-token');
      withClerk(getToken);
      leaveAttemptsAt(5_000);

      arrive(RETURN_PATH);

      await waitFor(() => expect(replace).toHaveBeenCalledWith(RETURN_PATH));
      expect(getToken).toHaveBeenCalledWith({ skipCache: true });
      expect(screen.queryByRole('heading', EXPIRED_HEADING)).toBeNull();
    });

    it('still stops a valid session that keeps being sent back, once the budget is spent', async () => {
      withClerk(vi.fn().mockResolvedValue('fresh-token'));
      leaveAttemptsAt(5_000, 10_000);

      arrive(RETURN_PATH);

      await expectTheMessage();
    });

    it('keeps waiting out the window when the refresh itself fails', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      withClerk(vi.fn().mockRejectedValue(new Error('network')));
      leaveAttemptsAt(5_000);

      arrive(RETURN_PATH);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SESSION_RECOVERY_WINDOW_MS / 2);
      });

      expect(replace).not.toHaveBeenCalled();
      expect(screen.queryByRole('heading', EXPIRED_HEADING)).toBeNull();
    });

    it('says it expired when the refresh finds no session', async () => {
      withClerk(vi.fn().mockResolvedValue(null));
      leaveAttemptsAt(5_000);

      arrive(RETURN_PATH);

      await expectTheMessage();
    });
  });

  describe('when the identity client has not finished loading', () => {
    afterEach(() => {
      Reflect.deleteProperty(window, 'Clerk');
    });

    function installClerk(client: { loaded: boolean; session: unknown }) {
      Object.defineProperty(window, 'Clerk', { configurable: true, value: client });
    }

    it('waits for the client to load instead of reading its empty session as expired', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.spyOn(document, 'hasFocus').mockReturnValue(true);
      const client = { loaded: false, session: null as unknown };
      installClerk(client);
      leaveAttemptsAt(5_000);

      arrive(RETURN_PATH);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
      expect(screen.queryByRole('heading', EXPIRED_HEADING)).toBeNull();
      expect(replace).not.toHaveBeenCalled();

      client.loaded = true;
      client.session = { getToken: vi.fn().mockResolvedValue('fresh-token') };
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(replace).toHaveBeenCalledWith(RETURN_PATH);
      expect(screen.queryByRole('heading', EXPIRED_HEADING)).toBeNull();
    });

    it('says it expired once the loaded client has no session', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.spyOn(document, 'hasFocus').mockReturnValue(true);
      const client = { loaded: false, session: null as unknown };
      installClerk(client);
      leaveAttemptsAt(5_000);

      arrive(RETURN_PATH);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      client.loaded = true;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });

      await expectTheMessage();
    });

    it('does not count the time a tab spends without focus against the client', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      const hasFocus = vi.spyOn(document, 'hasFocus').mockReturnValue(false);
      const client = { loaded: false, session: null as unknown };
      installClerk(client);
      leaveAttemptsAt(5_000);

      arrive(RETURN_PATH);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(CLERK_LOAD_TIMEOUT_MS * 3);
      });
      expect(replace).not.toHaveBeenCalled();
      expect(screen.queryByRole('heading', EXPIRED_HEADING)).toBeNull();

      hasFocus.mockReturnValue(true);
      client.loaded = true;
      client.session = { getToken: vi.fn().mockResolvedValue('fresh-token') };
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(replace).toHaveBeenCalledWith(RETURN_PATH);
    });

    it('sends a valid session back as soon as the client appears, without sitting out the window', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.spyOn(document, 'hasFocus').mockReturnValue(true);
      leaveAttemptsAt(5_000);

      arrive(RETURN_PATH);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(1_000);
      });
      expect(replace).not.toHaveBeenCalled();

      installClerk({
        loaded: true,
        session: { getToken: vi.fn().mockResolvedValue('fresh-token') },
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(500);
      });
      expect(replace).toHaveBeenCalledWith(RETURN_PATH);
    });

    it('falls back to the window when no client ever appears', async () => {
      vi.useFakeTimers({ shouldAdvanceTime: true });
      vi.spyOn(document, 'hasFocus').mockReturnValue(true);
      leaveAttemptsAt(5_000);

      arrive(RETURN_PATH);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(SESSION_RECOVERY_WINDOW_MS + 1_000);
      });

      expect(replace).toHaveBeenCalledWith(RETURN_PATH);
      expect(screen.queryByRole('heading', EXPIRED_HEADING)).toBeNull();
    });
  });

  it('claims one attempt, not two, when React runs the effect twice', async () => {
    render(
      <StrictMode>
        <SessionRecovery returnPath={RETURN_PATH} />
      </StrictMode>,
    );

    await waitFor(() => expect(replace).toHaveBeenCalledTimes(1));
    expect(recordedAttempts()).toEqual([{ path: RETURN_PATH, at: expect.any(Number) }]);
  });

  it('tries again once the last attempt is older than the short window and the budget allows', async () => {
    leaveAttemptsAt(SESSION_RECOVERY_WINDOW_MS + 1);

    arrive(RETURN_PATH);

    await waitFor(() => expect(replace).toHaveBeenCalledWith(RETURN_PATH));
    expect(recordedAttempts()).toHaveLength(2);
  });

  it('stops after two attempts in ten minutes, however far apart they were', async () => {
    leaveAttemptsAt(5 * 60_000, SESSION_RECOVERY_WINDOW_MS + 1);

    arrive(RETURN_PATH);

    await expectTheMessage();
  });

  it('forgets attempts older than ten minutes', async () => {
    leaveAttemptsAt(SESSION_RECOVERY_BUDGET_WINDOW_MS + 1, SESSION_RECOVERY_BUDGET_WINDOW_MS + 2);

    arrive(RETURN_PATH);

    await waitFor(() => expect(replace).toHaveBeenCalledWith(RETURN_PATH));
    expect(recordedAttempts()).toEqual([{ path: RETURN_PATH, at: expect.any(Number) }]);
  });

  it.each([
    ['a missing return path', undefined],
    ['an absolute URL', 'https://evil.example/steal'],
    ['a protocol-relative URL', '//evil.example'],
    ['a repeated parameter', [RETURN_PATH, '/settings']],
    ['a value that is not text', 42],
    ['an API path', '/api/me'],
    ['the API root', '/api'],
    ['this page itself', '/session-expired?redirectTo=%2Fchat'],
  ])('says the session expired, and navigates nowhere, for %s', async (_case, redirectTo) => {
    arrive(redirectTo);

    await expectTheMessage();
    expect(window.sessionStorage.getItem(SESSION_RECOVERY_STORAGE_KEY)).toBeNull();
  });

  it('says the session expired, and navigates nowhere, when session storage throws', async () => {
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('storage disabled');
    });

    arrive(RETURN_PATH);

    await expectTheMessage();
  });

  it('says the session expired, and navigates nowhere, when the stored record is unreadable', async () => {
    window.sessionStorage.setItem(SESSION_RECOVERY_STORAGE_KEY, '{not json');

    arrive(RETURN_PATH);

    await expectTheMessage();
  });

  it('shows only the heading and the sign-in button', () => {
    arrive(undefined);

    expect(screen.getAllByRole('heading')).toHaveLength(1);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.queryByRole('paragraph')).toBeNull();
  });

  it('gives a browser without JavaScript the heading and the sign-in link', () => {
    const html = renderToString(<SessionRecovery returnPath={RETURN_PATH} />);

    expect(html).toContain('<noscript>');
    const noscript = html.slice(html.indexOf('<noscript>'));
    expect(noscript).toContain('Your session expired.');
    expect(noscript).toContain('Sign in again');
    expect(noscript).toContain(SIGN_IN_AGAIN_HREF.replaceAll('&', '&amp;'));
  });

  it('renders the page for a repeated parameter instead of throwing', async () => {
    render(
      await SessionExpiredPage({
        searchParams: Promise.resolve({ redirectTo: [RETURN_PATH, '/settings'] }),
      }),
    );

    await expectTheMessage();
  });
});

describe('unsent work of the session that ended', () => {
  const KEPT = /Anything you had not sent stays on this device for 7 days/;

  beforeEach(() => {
    localStorage.clear();
    localStorage.setItem('agi.cache-scope', 'user-1/personal');
  });

  it('is set aside here, and the page says so', async () => {
    localStorage.setItem(
      'agi.session-note',
      JSON.stringify({ accountId: 'user-1', endsAt: Date.now() - 1_000 }),
    );
    localStorage.setItem(
      'agi.artifact-draft:a1',
      JSON.stringify({
        format: 'agi-artifact-draft/1',
        accountId: 'user-1',
        text: 'half a sentence',
        base: '',
      }),
    );
    arrive(undefined);

    expect(await screen.findByText(KEPT)).toBeInTheDocument();
    expect(localStorage.getItem('agi.artifact-draft:a1')).toBeNull();
    expect(localStorage.getItem('agi.unsent-work-kept:v1')).toContain('half a sentence');
  });

  it('is not promised when there is none', async () => {
    arrive(undefined);
    await expectTheMessage();
    expect(screen.queryByText(KEPT)).toBeNull();
  });
});
