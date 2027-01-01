import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NO_PENDING_ACCOUNT_DELETION } from '@agiworkforce/cloud-contracts';
import { queryKeys } from '@shared/stores/query-client';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
vi.mock('sonner', () => ({ toast: { error: mockNoticeError, dismiss: vi.fn() } }));

import { AccountSection } from './AccountSection';

const { mockNoticeError, mockLogout, mockAddCsrfHeaders } = vi.hoisted(() => ({
  mockNoticeError: vi.fn(),
  mockLogout: vi.fn(),
  mockAddCsrfHeaders: vi.fn(async () => ({ 'x-csrf-token': 'csrf' })),
}));

vi.mock('@clerk/nextjs', () => ({
  useClerk: () => ({}),
}));

vi.mock('@shared/stores/authentication-store', () => ({
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ user: { id: 'user-1' }, logout: mockLogout }),
}));

vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal()),
  addCsrfHeaders: mockAddCsrfHeaders,
}));

vi.mock('../components/Settings/ApiKeys', () => ({
  ApiKeysManager: () => <div>Scoped API key manager</div>,
}));

vi.mock('../hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal()),
  useOrganizationOverview: () => ({ data: undefined }),
  useUserActivity: () => ({ data: [], isPending: false, error: null, refetch: vi.fn() }),
  useDeleteAccount: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    isPending: false,
    isSuccess: false,
    error: null,
    data: undefined,
    signOutAfterDeletion: vi.fn(async () => {}),
  }),
  useAccountDeletionStatus: () => ({
    data: { pending: false, canCancel: false, requestedAt: null, scheduledFor: null },
    isError: false,
    error: null,
    refetch: vi.fn(),
  }),
  useCancelAccountDeletion: () => ({
    mutate: vi.fn(),
    reset: vi.fn(),
    isPending: false,
    error: null,
  }),
}));

const sessions = [
  {
    id: 'sess_current',
    status: 'active',
    device: 'Mac',
    browser: 'Chrome 140',
    location: 'Austin, US',
    createdAt: '2026-07-01T12:00:00.000Z',
    lastActiveAt: '2026-07-03T12:00:00.000Z',
    expiresAt: '2026-08-01T12:00:00.000Z',
    isCurrent: true,
  },
  {
    id: 'sess_phone',
    status: 'active',
    device: 'iPhone',
    browser: 'Mobile Safari 19',
    location: 'Chicago, US',
    createdAt: '2026-07-02T12:00:00.000Z',
    lastActiveAt: '2026-07-04T12:00:00.000Z',
    expiresAt: '2026-08-02T12:00:00.000Z',
    isCurrent: false,
  },
];

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('AccountSection active sessions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockLogout.mockResolvedValue(undefined);
  });

  it('says how many sessions it is showing when the account has more than it can list', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) === '/api/settings/sessions' && init?.method === 'GET') {
        return jsonResponse({
          sessions,
          totalCount: 2500,
          returnedCount: sessions.length,
          truncated: true,
        });
      }
      throw new Error(`Unexpected request: ${String(input)} ${init?.method ?? 'GET'}`);
    });

    renderAccountSection();

    expect(await screen.findByText(/Showing 2 of 2500 sessions\./)).toBeInTheDocument();
    expect(
      screen.getByText(
        /To end sessions not listed here, use “Sign out of all devices” in Security\./,
      ),
    ).toBeInTheDocument();
    expect(screen.getByText('Mobile Safari 19')).toBeInTheDocument();
  });

  it('says nothing about truncation when every session is listed', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) === '/api/settings/sessions' && init?.method === 'GET') {
        return jsonResponse({
          sessions,
          totalCount: sessions.length,
          returnedCount: sessions.length,
          truncated: false,
        });
      }
      throw new Error(`Unexpected request: ${String(input)} ${init?.method ?? 'GET'}`);
    });

    renderAccountSection();

    await screen.findByText('Mobile Safari 19');
    expect(screen.queryByText(/Showing \d+ of \d+ sessions/)).not.toBeInTheDocument();
  });

  it('keeps session actions reachable while moving table metadata into the mobile device cell', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) === '/api/settings/sessions' && init?.method === 'GET') {
        return jsonResponse({ sessions, totalCount: sessions.length });
      }
      throw new Error(`Unexpected request: ${String(input)} ${init?.method ?? 'GET'}`);
    });

    renderAccountSection();

    await screen.findByText('Mobile Safari 19');
    expect(screen.getByRole('columnheader', { name: 'Location' })).toHaveClass(
      'hidden',
      '@2xl:table-cell',
    );
    expect(screen.getByRole('columnheader', { name: 'Created' })).toHaveClass(
      'hidden',
      '@2xl:table-cell',
    );
    expect(screen.getByRole('columnheader', { name: 'Last active' })).toHaveClass(
      'hidden',
      '@2xl:table-cell',
    );
    const mobileDetails = screen.getByTestId('mobile-session-details-sess_phone');
    expect(mobileDetails).toHaveClass('@2xl:hidden');
    expect(mobileDetails).toHaveTextContent('Chicago, US');
    expect(mobileDetails).toHaveTextContent(/Created Jul 2, 2026/);
    expect(mobileDetails).toHaveTextContent(/Last active Jul 4, 2026/);
    expect(screen.getByRole('button', { name: 'Revoke iPhone session' })).toBeInTheDocument();
  });

  it('shows account-wide device activity and revokes a single non-current session', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) === '/api/settings/sessions' && init?.method === 'GET') {
        return jsonResponse({ sessions, totalCount: sessions.length });
      }
      if (String(input) === '/api/settings/sessions/sess_phone' && init?.method === 'DELETE') {
        return jsonResponse({ message: 'Session revoked', isCurrent: false });
      }
      throw new Error(`Unexpected request: ${String(input)} ${init?.method ?? 'GET'}`);
    });

    renderAccountSection();

    expect(await screen.findByText('Mobile Safari 19')).toBeInTheDocument();
    expect(screen.getAllByText('Chicago, US')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: 'Revoke iPhone session' }));
    // Revoking now asks first: nothing is sent until the dialog is accepted.
    expect(await screen.findByText('Revoke the iPhone session?')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Revoke session' }));

    await waitFor(() => expect(screen.queryByText('Mobile Safari 19')).not.toBeInTheDocument());
    expect(mockAddCsrfHeaders).toHaveBeenCalled();
    expect(mockLogout).not.toHaveBeenCalled();
  });

  describe('logging out the current session', () => {
    async function logOutHere(answer: () => Response) {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        if (String(input) === '/api/settings/sessions' && init?.method === 'GET')
          return jsonResponse({ sessions, totalCount: sessions.length });
        if (String(input) === '/api/settings/sessions/sess_current' && init?.method === 'DELETE')
          return answer();
        throw new Error(`Unexpected request: ${String(input)} ${init?.method ?? 'GET'}`);
      });
      renderAccountSection();
      const [row] = await screen.findAllByRole('button', { name: /log out/i });
      fireEvent.click(row!);
      const buttons = await screen.findAllByRole('button', { name: /log out/i });
      fireEvent.click(buttons.at(-1)!);
    }

    it('forgets the account and goes to the sign-in page once our server ended it', async () => {
      await logOutHere(() => jsonResponse({ message: 'Session revoked', isCurrent: true }));
      await waitFor(() => expect(mockLogout).toHaveBeenCalled());
      expect(mockLogout).toHaveBeenCalledExactlyOnceWith({
        alreadyEnded: true,
        redirectUrl: '/login',
      });
    });

    it('asks the sign-in service when our server does not answer', async () => {
      await logOutHere(() => {
        throw new TypeError('Failed to fetch');
      });
      await waitFor(() =>
        expect(mockLogout).toHaveBeenCalledExactlyOnceWith({
          sessionId: 'sess_current',
          redirectUrl: '/login',
        }),
      );
      expect(mockNoticeError).not.toHaveBeenCalled();
    });

    it.each([500, 504, 401])('asks it also when our server answers %i', async (status) => {
      await logOutHere(() => jsonResponse({}, status));
      await waitFor(() =>
        expect(mockLogout).toHaveBeenCalledExactlyOnceWith({
          sessionId: 'sess_current',
          redirectUrl: '/login',
        }),
      );
    });

    it('says so and offers it again when nobody can be reached', async () => {
      mockLogout.mockRejectedValueOnce(new Error('still active'));
      await logOutHere(() => {
        throw new TypeError('Failed to fetch');
      });
      await waitFor(() => expect(mockNoticeError).toHaveBeenCalledOnce());
      mockNoticeError.mock.calls[0]![1].action.onClick();
      await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(2));
    });
  });

  describe('the device a row names', () => {
    const phoneRow = {
      ...sessions[1]!,
      id: 'sess_app',
      device: 'Mobile device',
      browser: 'OkHttp 5.4.0',
      os: 'android',
      surface: 'mobile',
    };

    function listSessions(rows: unknown[]) {
      vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
        if (String(input) === '/api/settings/sessions' && (init?.method ?? 'GET') === 'GET') {
          return jsonResponse({ sessions: rows, totalCount: rows.length });
        }
        throw new Error(`Unexpected request: ${String(input)} ${init?.method ?? 'GET'}`);
      });
    }

    it('names the phone app and its platform instead of the HTTP library', async () => {
      listSessions([sessions[0], phoneRow]);

      renderAccountSection();

      expect(await screen.findByText('AGI Mobile on Android')).toBeInTheDocument();
      expect(screen.queryByText(/OkHttp/)).toBeNull();
      expect(screen.queryByText('Mobile device')).toBeNull();
      expect(
        screen.getByRole('button', { name: 'Revoke AGI Mobile on Android session' }),
      ).toBeInTheDocument();
    });

    it('names the app on iOS from the library when the surface is not recorded', async () => {
      listSessions([
        sessions[0],
        { ...phoneRow, surface: undefined, os: 'ios', browser: 'CFNetwork/1568.100.1' },
      ]);

      renderAccountSection();

      expect(await screen.findByText('AGI Mobile on iOS')).toBeInTheDocument();
      expect(screen.queryByText(/CFNetwork/)).toBeNull();
    });

    it('names the app without a platform when the operating system is unknown', async () => {
      listSessions([sessions[0], { ...phoneRow, os: null }]);

      renderAccountSection();

      expect(await screen.findByText('AGI Mobile')).toBeInTheDocument();
      expect(screen.queryByText(/OkHttp/)).toBeNull();
    });

    it('leaves a desktop browser row as it is', async () => {
      listSessions([{ ...sessions[0], os: 'macos', surface: 'web' }, phoneRow]);

      renderAccountSection();

      expect(await screen.findByText('Mac')).toBeInTheDocument();
      expect(screen.getByText('Chrome 140')).toBeInTheDocument();
    });

    it('leaves a desktop app row alone even when its browser reads like a library', async () => {
      listSessions([
        sessions[0],
        { ...phoneRow, id: 'sess_desktop', device: 'Mac', os: 'macos', surface: 'desktop' },
      ]);

      renderAccountSection();

      expect(await screen.findByText('OkHttp 5.4.0')).toBeInTheDocument();
      expect(screen.getAllByText('Mac')).toHaveLength(2);
      expect(screen.queryByText(/AGI Mobile/)).toBeNull();
    });
  });

  it('shows the signed-in account identifier with a way to copy it for support', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) === '/api/settings/sessions' && (init?.method ?? 'GET') === 'GET') {
        return jsonResponse({ sessions, totalCount: sessions.length });
      }
      throw new Error(`Unexpected request: ${String(input)} ${init?.method ?? 'GET'}`);
    });

    renderAccountSection();

    expect(await screen.findByDisplayValue('user-1')).toHaveAttribute('readonly');
    expect(screen.getByRole('button', { name: 'Copy user ID' })).toBeEnabled();
  });

  it('points log out of all devices at Security instead of keeping a second copy', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      if (String(input) === '/api/settings/sessions' && (init?.method ?? 'GET') === 'GET') {
        return jsonResponse({ sessions, totalCount: sessions.length });
      }
      throw new Error(`Unexpected request: ${String(input)} ${init?.method ?? 'GET'}`);
    });

    renderAccountSection();
    await screen.findByText('Chrome 140');

    expect(screen.queryByRole('button', { name: 'Sign out of all devices' })).toBeNull();
    expect(screen.getByRole('link', { name: 'Security' })).toHaveAttribute(
      'href',
      '/settings/security',
    );
  });

  it('replaces a timed-out session request with an actionable retry state', async () => {
    const timeoutSignal = AbortSignal.abort(new DOMException('Timed out', 'TimeoutError'));
    const timeoutSpy = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(timeoutSignal);
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new DOMException('Timed out', 'TimeoutError'));

    renderAccountSection();

    expect(
      await screen.findByText('Active sessions took too long to load. Please try again.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('Loading active sessions…')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeInTheDocument();
    timeoutSpy.mockRestore();
  });
});

function renderAccountSection() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  client.setQueryData(queryKeys.settings.accountDeletionStatus(), NO_PENDING_ACCOUNT_DELETION);
  return render(
    <QueryClientProvider client={client}>
      <AccountSection />
    </QueryClientProvider>,
  );
}
