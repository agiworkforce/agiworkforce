import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  noticeError: vi.fn(),
  noticeWarning: vi.fn(),
  logout: vi.fn(),
  sessionHasEnded: vi.fn(),
  addCsrfHeaders: vi.fn(async () => ({ 'x-csrf-token': 'csrf' })),
  get2FAStatus: vi.fn(),
  settings: { two_factor_enabled: false, session_timeout: 60 },
  user: { id: 'user-1', passwordEnabled: false },
  captured: true,
  watching: false,
  watched: [] as Array<{ current: boolean }>,
  requestStepUpGrant: vi.fn(),
}));

vi.mock('@clerk/nextjs', async () => {
  const { createClerkSessionFixture } =
    await import('@/lib/identity/__tests__/clerk-session-fixture');
  return {
    ...createClerkSessionFixture(() => ({
      isLoaded: true,
      isSignedIn: true,
      userId: mocks.user.id,
      sessionId: 'session-1',
      getToken: async () => 'token',
    })),
    useUser: () => ({ isLoaded: true, isSignedIn: true, user: mocks.user }),
  };
});

vi.mock('sonner', () => ({
  toast: { error: mocks.noticeError, warning: mocks.noticeWarning, dismiss: vi.fn() },
}));
vi.mock('@/lib/identity/client', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSessionEndCheck: () => mocks.sessionHasEnded,
}));

vi.mock('@/lib/identity/useSessionSnapshot', async (original) => {
  return {
    ...(await original<MockedModule0>()),
    // Each capture is its own session, so a test ends only the one a click captured.
    useSessionSnapshot: () => () => {
      if (!mocks.captured) return null;
      const state = { current: true };
      if (mocks.watching) mocks.watched.push(state);
      return {
        userId: 'user-1',
        sessionId: 'session-1',
        isCurrent: () => state.current,
        getToken: async () => 'token',
      };
    },
  };
});

vi.mock('@/features/auth/step-up-fetch', async (importOriginal) => ({
  ...(await importOriginal<StepUpFetchModule>()),
  requestStepUpGrant: mocks.requestStepUpGrant,
}));

vi.mock('@shared/stores/authentication-store', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ user: { id: 'user-1' }, logout: mocks.logout }),
}));

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: mocks.addCsrfHeaders,
}));

vi.mock('@features/settings/services/user-preferences', async (importOriginal) => ({
  ...(await importOriginal()),
  default: { get2FAStatus: mocks.get2FAStatus },
  settingsService: { get2FAStatus: mocks.get2FAStatus },
}));

vi.mock('@features/settings/hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal()),
  useUserSettings: () => ({ data: mocks.settings, isLoading: false }),
  useUpdateSettings: () => ({ mutate: vi.fn(), isPending: false }),
  useChangePassword: () => ({ mutate: vi.fn(), isPending: false }),
}));

vi.mock('@features/settings/components/Settings/SignInMethodsPanel', () => ({
  SignInMethodsPanel: ({ onOpenPassword }: { onOpenPassword?: () => void }) =>
    onOpenPassword ? (
      <button type="button" onClick={onOpenPassword}>
        Add password
      </button>
    ) : null,
}));
vi.mock('@features/settings/components/Settings/PasskeysPanel', () => ({
  PasskeysPanel: () => null,
}));
vi.mock('@/features/account-security/components/AdvancedAccountSecurityPanel', () => ({
  AdvancedAccountSecurityPanel: () => null,
}));
vi.mock('@features/settings/components/Settings/TwoFactorEnrollment', () => ({
  TwoFactorEnrollmentPanel: () => null,
}));
vi.mock('@features/settings/components/AuditLogPanel', () => ({
  AuditLogPanel: () => null,
}));
vi.mock('@features/settings/components/OpenTakeoverNotice', () => ({
  OpenTakeoverNotice: () => null,
}));
vi.mock('@features/settings/components/DeviceSignInToggle', () => ({
  DeviceSignInToggle: () => null,
}));

import { OtherDevicesNotice, keepOtherDevicesNotice } from '@shared/components/OtherDevicesNotice';
import { noteSignedInAccount } from '@shared/stores/session-note';

function noteSignedInHere(sid: string) {
  document.cookie = `__session=h.${btoa(JSON.stringify({ sub: 'user-1', sid }))}.s; path=/`;
  noteSignedInAccount('user-1');
}
import { SecuritySection } from './SecuritySection';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function endWatchedSessions() {
  for (const state of mocks.watched) state.current = false;
}

function stubSessionsDelete(response: () => Response) {
  const requests: Array<{ url: string; method: string }> = [];
  vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
    const request = { url: String(input), method: init?.method ?? 'GET' };
    if (request.url === '/api/settings/2fa' && request.method === 'GET') {
      return jsonResponse({ enabled: false, backupCodesRemaining: 0 });
    }
    if (request.url === '/api/settings/2fa/requirement' && request.method === 'GET') {
      return jsonResponse({ required: false });
    }
    requests.push(request);
    if (request.url === '/api/settings/sessions' && request.method === 'DELETE') return response();
    throw new Error(`Unexpected request: ${request.url} ${request.method}`);
  });
  return requests;
}

describe('SecuritySection sessions', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.clearAllMocks();
    mocks.captured = true;
    mocks.watching = false;
    mocks.watched = [];
    mocks.logout.mockResolvedValue(undefined);
    sessionStorage.clear();
  });

  it('renders a Sessions block that links to the session list in Account', () => {
    renderSecurity();

    expect(screen.getByRole('heading', { level: 2, name: 'Sessions' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Active sessions/ })).toHaveAttribute(
      'href',
      '/settings/account',
    );
    expect(screen.getByRole('button', { name: 'Sign out of all devices' })).toBeEnabled();
  });

  it('asks first, then uses the account-wide endpoint before clearing local state', async () => {
    const requests = stubSessionsDelete(() =>
      jsonResponse({ message: 'All active sessions revoked', revokedCount: 2 }),
    );

    renderSecurity();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
    expect(await screen.findByText('Sign out of all devices?')).toBeInTheDocument();
    expect(requests).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: 'Sign out everywhere' }));

    await waitFor(() =>
      expect(mocks.logout).toHaveBeenCalledWith({ alreadyEnded: true, redirectUrl: '/login' }),
    );
    expect(requests).toContainEqual({ url: '/api/settings/sessions', method: 'DELETE' });
    expect(mocks.addCsrfHeaders).toHaveBeenCalled();
    expect(mocks.logout).toHaveBeenCalledOnce();
  });

  it('ends no session when the confirmation is dismissed', async () => {
    const requests = stubSessionsDelete(() => jsonResponse({}));

    renderSecurity();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
    expect(
      await screen.findByText(/Every signed-in session on every device ends immediately/),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() => expect(screen.queryByText('Sign out of all devices?')).toBeNull());
    expect(requests).toEqual([]);
    expect(mocks.logout).not.toHaveBeenCalled();
  });

  it('surfaces the partial progress a rate limited log out reports', async () => {
    stubSessionsDelete(() =>
      jsonResponse(
        {
          error: 'Ended 120 of 1647 sessions, try again to finish.',
          revokedCount: 120,
          failedCount: 1527,
          currentSessionRevoked: false,
        },
        502,
      ),
    );

    renderSecurity();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));

    const failure = await screen.findByText('Ended 120 of 1647 sessions, try again to finish.');
    expect(failure).toHaveAttribute('role', 'alert');
    expect(mocks.logout).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Sign out of all devices' })).toBeEnabled();
  });

  it('does not replay the revoke-all request once the confirming session is gone', async () => {
    const requests = stubSessionsDelete(() =>
      jsonResponse(
        {
          error: {
            code: 'STEP_UP_REQUIRED',
            message: 'Confirm it is you.',
            details: { action: 'session.revoke_all', freshnessSeconds: 300 },
          },
        },
        403,
      ),
    );
    mocks.requestStepUpGrant.mockImplementation(async () => {
      endWatchedSessions();
      return { kind: 'granted', token: 'proof-for-the-old-session' };
    });

    renderSecurity();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
    mocks.watching = true;
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));

    await waitFor(() => expect(mocks.requestStepUpGrant).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Sign out of all devices' })).toBeEnabled(),
    );
    expect(requests.filter((request) => request.method === 'DELETE')).toHaveLength(1);
    expect(mocks.logout).not.toHaveBeenCalled();
  });

  it('still signs out when ending every session also ends the confirming session', async () => {
    // The route refuses the proofless first send, so the success that ends the
    // confirming session is always the replay that carries the proof.
    let sent = 0;
    stubSessionsDelete(() => {
      sent += 1;
      if (sent === 1) {
        return jsonResponse(
          {
            error: {
              code: 'STEP_UP_REQUIRED',
              message: 'Confirm it is you.',
              details: { action: 'session.revoke_all', freshnessSeconds: 300 },
            },
          },
          403,
        );
      }
      endWatchedSessions();
      return jsonResponse({ message: 'All active sessions revoked', revokedCount: 2 });
    });
    mocks.requestStepUpGrant.mockResolvedValue({ kind: 'granted', token: 'proof' });

    renderSecurity();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
    mocks.watching = true;
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));

    await waitFor(() =>
      expect(mocks.logout).toHaveBeenCalledWith({ alreadyEnded: true, redirectUrl: '/login' }),
    );
    expect(sent).toBe(2);
    expect(mocks.logout).toHaveBeenCalledOnce();
    expect(mocks.watched.length).toBeGreaterThan(0);
  });

  it.each([
    ['was sent but not answered', true, /could not confirm/],
    [
      'never left',
      false,
      /Your other devices weren['’]t logged out\. Sign in and log them out again\./,
    ],
  ])(
    'says what is left to check when this session is over and the request %s',
    async (_, sent, said) => {
      const requests = stubSessionsDelete(() => {
        throw new TypeError('Failed to fetch');
      });
      if (!sent) mocks.addCsrfHeaders.mockRejectedValueOnce(new Error('503'));
      mocks.sessionHasEnded.mockResolvedValue(true);

      renderSecurity();
      fireEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));

      await waitFor(() => expect(mocks.noticeWarning).toHaveBeenCalledOnce());
      expect(mocks.noticeWarning).toHaveBeenCalledWith(
        expect.stringMatching(said),
        expect.objectContaining({ duration: Infinity }),
      );
      expect(mocks.logout).toHaveBeenCalledWith({ alreadyEnded: true, redirectUrl: '/login' });
      expect(requests).toHaveLength(sent ? 1 : 0);
      expect(mocks.noticeError).not.toHaveBeenCalled();
    },
  );

  it.each([
    [500, true, /could not confirm/],
    [504, true, /could not confirm/],
    [401, true, /Your other devices weren['’]t logged out\. Sign in and log them out again\./],
    [500, false, null],
    [401, false, null],
  ])(
    'asks whether this session is over when the server answers %i (over: %s)',
    async (status, over, said) => {
      stubSessionsDelete(() => jsonResponse({}, status));
      mocks.sessionHasEnded.mockResolvedValue(over);

      renderSecurity();
      fireEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
      fireEvent.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));

      if (said === null) {
        expect(await screen.findByText('Unable to log out every device.')).toHaveAttribute(
          'role',
          'alert',
        );
        expect(mocks.logout).not.toHaveBeenCalled();
        expect(mocks.noticeWarning).not.toHaveBeenCalled();
      } else {
        await waitFor(() => expect(mocks.noticeWarning).toHaveBeenCalledOnce());
        expect(mocks.noticeWarning.mock.calls[0]![0]).toMatch(said);
        expect(mocks.logout).toHaveBeenCalledWith({ alreadyEnded: true, redirectUrl: '/login' });
      }
    },
  );

  it('keeps what is left to check for the page that loads next', async () => {
    stubSessionsDelete(() => jsonResponse({ error: 'Internal server error' }, 500));
    mocks.sessionHasEnded.mockResolvedValue(true);
    let keptWhenThePageMoved: string | null = null;
    mocks.logout.mockImplementation(async () => {
      keptWhenThePageMoved = sessionStorage.getItem('agi.notice.other-devices');
    });

    const { unmount } = renderSecurity();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));
    await waitFor(() => expect(mocks.logout).toHaveBeenCalled());
    expect(keptWhenThePageMoved).not.toBeNull();
    unmount();

    mocks.noticeWarning.mockClear();
    render(<OtherDevicesNotice />);
    await waitFor(() => expect(mocks.noticeWarning).toHaveBeenCalledOnce());
    expect(mocks.noticeWarning.mock.calls[0]![0]).toMatch(/could not confirm/);
    mocks.noticeWarning.mock.calls[0]![1].onDismiss();
    expect(sessionStorage.getItem('agi.notice.other-devices')).toBeNull();
  });

  it('does not carry what is left to check over to whoever signs in next', async () => {
    keepOtherDevicesNotice('unconfirmed', 'session-a');
    noteSignedInHere('session-b');
    document.cookie = '__session=; path=/; max-age=0';
    render(<OtherDevicesNotice />);
    await act(() => new Promise((resolve) => setTimeout(resolve, 10)));
    expect(mocks.noticeWarning).not.toHaveBeenCalled();
    expect(sessionStorage.getItem('agi.notice.other-devices')).toBeNull();
  });

  it('changes nothing and offers it again when our server was not reached', async () => {
    const requests = stubSessionsDelete(() => {
      throw new TypeError('Failed to fetch');
    });
    mocks.sessionHasEnded.mockResolvedValue(false);

    renderSecurity();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));

    await waitFor(() => expect(mocks.noticeError).toHaveBeenCalledOnce());
    expect(mocks.logout).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Sign out of all devices' })).toBeEnabled(),
    );

    act(() => mocks.noticeError.mock.calls[0]![1].action.onClick());
    await waitFor(() => expect(requests).toHaveLength(2));
  });

  it('sends nothing when no confirming session can be captured', async () => {
    mocks.captured = false;
    const requests = stubSessionsDelete(() => jsonResponse({}));

    renderSecurity();
    fireEvent.click(screen.getByRole('button', { name: 'Sign out of all devices' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Sign out everywhere' }));

    expect(
      await screen.findByText('You are signed out. Sign in again to continue.'),
    ).toHaveAttribute('role', 'alert');
    expect(requests).toEqual([]);
    expect(mocks.logout).not.toHaveBeenCalled();
  });

  it('moves focus to the password form from the sign-in methods row', async () => {
    renderSecurity();

    fireEvent.click(screen.getByRole('button', { name: 'Add password' }));

    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByPlaceholderText('Enter new password')),
    );
  });
});

type MockedModule0 = typeof import('@/lib/identity/useSessionSnapshot');

function renderSecurity() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <SecuritySection />
    </QueryClientProvider>,
  );
}
type StepUpFetchModule = typeof import('@/features/auth/step-up-fetch');
