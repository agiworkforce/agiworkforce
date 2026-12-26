import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  const clerk = {
    loaded: true,
    client: { sessions: [{}] },
    user: null as { id: string } | null,
    session: null as Record<string, unknown> | null,
    signOut: vi.fn(async () => undefined),
    addListener: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
  const verification = {
    status: 'needs_first_factor',
    supportedFirstFactors: [{ strategy: 'password' }],
    supportedSecondFactors: null,
  };
  // The identity SDK rebuilds its session object from the client that comes back
  // with every write, so each step of a verification replaces `clerk.session`.
  function publish(sessionId: string) {
    const user = { id: 'user-1' };
    clerk.user = user;
    clerk.session = {
      id: sessionId,
      user,
      getToken: async () => 'token',
      startVerification: async () => {
        publish(sessionId);
        return verification;
      },
      attemptFirstFactorVerification: async () => {
        publish(sessionId);
        return { status: 'complete' };
      },
    };
    for (const listener of listeners) listener();
  }
  return { clerk, publish, logout: vi.fn(async () => undefined), replace: vi.fn() };
});

vi.mock('next/navigation', () => ({ useRouter: () => ({ replace: mocks.replace }) }));
vi.mock('@clerk/nextjs', () => ({
  useAuth: () => ({
    isLoaded: true,
    isSignedIn: true,
    userId: 'user-1',
    sessionId: 'session-1',
    getToken: async () => 'token',
  }),
  useClerk: () => mocks.clerk,
  useSession: () => ({ session: mocks.clerk.session }),
  useUser: () => ({
    isLoaded: true,
    isSignedIn: true,
    user: { id: 'user-1', passwordEnabled: true },
  }),
}));
vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: async () => 'token' }));
vi.mock('@shared/stores/authentication-store', () => ({
  applyCacheScope: vi.fn(),
  cleanupAllStores: vi.fn(),
  useAuthStore: (selector: (state: unknown) => unknown) =>
    selector({ user: { id: 'user-1' }, logout: mocks.logout }),
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  addCsrfHeaders: async () => ({ 'x-csrf-token': 'csrf' }),
  getCsrfToken: async () => 'csrf',
}));
vi.mock('@features/settings/hooks/use-mfa-readers', async (importOriginal) => ({
  ...(await importOriginal<MfaReadersModule>()),
  useMfaStatus: () => ({ data: undefined }),
}));
vi.mock('@features/settings/hooks/use-settings-queries', async (importOriginal) => ({
  ...(await importOriginal<SettingsQueriesModule>()),
  useUserSettings: () => ({ data: undefined, isLoading: true }),
  useUpdateSettings: () => ({ mutate: vi.fn(), isPending: false }),
}));
vi.mock('@features/settings/components/Settings/SignInMethodsPanel', () => ({
  SignInMethodsPanel: () => null,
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
vi.mock('@features/settings/components/AuditLogPanel', () => ({ AuditLogPanel: () => null }));
vi.mock('@features/settings/components/DeviceSignInToggle', () => ({
  DeviceSignInToggle: () => null,
}));

import { SecuritySection } from './SecuritySection';

type CsrfModule = typeof import('@/lib/client/csrf');
type MfaReadersModule = typeof import('@features/settings/hooks/use-mfa-readers');
type SettingsQueriesModule = typeof import('@features/settings/hooks/use-settings-queries');

function json(body: unknown, status: number): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

/** The two routes as they answer a sign-in that is no longer fresh. */
function stubServer() {
  const deletes: Array<string | null> = [];
  let grants = 0;
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url === '/api/settings/sessions' && init?.method === 'DELETE') {
        const proof = new Headers(init.headers).get('x-step-up-token');
        deletes.push(proof);
        if (proof === 'proof') return json({ revokedCount: 2 }, 200);
        return json(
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
      if (url === '/api/auth/step-up') {
        grants += 1;
        if (grants > 1) return json({ token: 'proof' }, 200);
        return json(
          {
            error: {
              code: 'STEP_UP_VERIFICATION_REQUIRED',
              message: 'Confirm it is you to continue.',
              details: { level: 'first_factor' },
            },
          },
          403,
        );
      }
      throw new Error(`Unexpected request: ${url}`);
    }),
  );
  return deletes;
}

async function askToLogOutEverywhere() {
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SecuritySection />
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByRole('button', { name: 'Log out of all devices' }));
  fireEvent.click(await screen.findByRole('button', { name: 'Log out everywhere' }));
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.publish('session-1');
});

describe('SecuritySection log out everywhere when the sign-in is not fresh', () => {
  it('asks who it is and ends every session once that is confirmed', async () => {
    const deletes = stubServer();
    await askToLogOutEverywhere();

    fireEvent.change(await screen.findByLabelText('Password'), { target: { value: 'secret' } });
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

    await waitFor(() => expect(mocks.clerk.signOut).toHaveBeenCalled());
    expect(deletes).toEqual([null, 'proof']);
    expect(mocks.logout).toHaveBeenCalledOnce();
  });

  it('ends nothing when the person closes the question', async () => {
    const deletes = stubServer();
    await askToLogOutEverywhere();

    await screen.findByLabelText('Password');
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Log out of all devices' })).toBeEnabled(),
    );
    expect(deletes).toEqual([null]);
    expect(mocks.logout).not.toHaveBeenCalled();
    expect(mocks.clerk.signOut).not.toHaveBeenCalled();
  });

  it('ends nothing when another sign-in takes over while the question is open', async () => {
    const deletes = stubServer();
    await askToLogOutEverywhere();

    await screen.findByLabelText('Password');
    act(() => mocks.publish('session-2'));

    await waitFor(() => expect(screen.queryByLabelText('Password')).toBeNull());
    expect(deletes).toEqual([null]);
    expect(mocks.logout).not.toHaveBeenCalled();
  });
});
