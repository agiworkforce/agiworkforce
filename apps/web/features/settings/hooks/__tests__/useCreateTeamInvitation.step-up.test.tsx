import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  withStepUp: vi.fn(),
  fetch: vi.fn(),
  signedIn: true,
}));

vi.mock('@/lib/identity/useSessionSnapshot', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  useSessionSnapshot: () => () => ({
    userId: 'user-1',
    sessionId: 'session-1',
    isCurrent: () => mocks.signedIn,
    getToken: async () => 'session-token',
  }),
}));
vi.mock('@/lib/client/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getCsrfToken: vi.fn(async () => 'csrf-token'),
}));
vi.mock('../useStepUp', () => ({
  useStepUp: () => ({ withStepUp: mocks.withStepUp, dialog: null }),
}));
vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { useCreateTeamInvitation } from '../use-settings-queries';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

const credential = {
  invitation: {
    id: '33333333-3333-4333-8333-333333333333',
    email: 'new@acme.test',
    role: 'admin',
    status: 'pending',
    expiresAt: '2026-10-01T00:00:00.000Z',
    resentAt: null,
    resendCount: 0,
    createdAt: '2026-09-20T00:00:00.000Z',
  },
  inviteToken: 'token',
  delivery: { emailSent: true },
};

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.signedIn = true;
  vi.stubGlobal('fetch', mocks.fetch);
  mocks.fetch.mockResolvedValue(new Response(JSON.stringify(credential), { status: 201 }));
  mocks.withStepUp.mockImplementation(
    async (send: (headers: Record<string, string>) => Promise<Response>) =>
      send({ 'x-step-up-token': 'fresh-proof' }),
  );
});

describe('useCreateTeamInvitation', () => {
  it('sends the invitation through step-up, naming the normalised address the proof must be for', async () => {
    const { result } = renderHook(() => useCreateTeamInvitation(), { wrapper });

    await act(async () => {
      result.current.mutate({
        organizationId: 'org-1',
        email: ' New@Acme.test ',
        role: 'admin',
      });
    });
    await waitFor(() => expect(mocks.fetch).toHaveBeenCalled());

    expect(mocks.withStepUp).toHaveBeenCalledTimes(1);
    expect(mocks.withStepUp.mock.calls[0]?.[1]).toBe('new@acme.test');
    const [url, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/settings/team/invitations');
    expect(init.method).toBe('POST');
    expect(new Headers(init.headers).get('x-step-up-token')).toBe('fresh-proof');
    expect(new Headers(init.headers).get('x-csrf-token')).toBe('csrf-token');
  });

  it('sends nothing once another account has signed in while the proof was asked for', async () => {
    mocks.withStepUp.mockImplementation(
      async (send: (headers: Record<string, string>) => Promise<Response>) => {
        mocks.signedIn = false;
        return send({ 'x-step-up-token': 'fresh-proof' });
      },
    );
    const { result } = renderHook(() => useCreateTeamInvitation(), { wrapper });

    await act(async () => {
      result.current.mutate({ organizationId: 'org-1', email: 'new@acme.test', role: 'admin' });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('exposes the step-up dialog so the challenge can reach the page', () => {
    const { result } = renderHook(() => useCreateTeamInvitation(), { wrapper });

    expect('stepUpDialog' in result.current).toBe(true);
  });
});
