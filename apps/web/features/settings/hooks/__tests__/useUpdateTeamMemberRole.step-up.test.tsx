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

import { useUpdateTeamMemberRole } from '../use-settings-queries';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  mocks.signedIn = true;
  vi.stubGlobal('fetch', mocks.fetch);
  mocks.fetch.mockResolvedValue(new Response('{}', { status: 200 }));
  // The real hook replays the request with a proof; stand in for it.
  mocks.withStepUp.mockImplementation(
    async (send: (headers: Record<string, string>) => Promise<Response>) =>
      send({ 'x-step-up-token': 'fresh-proof' }),
  );
});

describe('useUpdateTeamMemberRole', () => {
  it('sends the role change through step-up, naming the member the proof must be for', async () => {
    const { result } = renderHook(() => useUpdateTeamMemberRole(), { wrapper });

    await act(async () => {
      result.current.mutate({ memberId: 'org-1:user-9', organizationId: 'org-1', role: 'admin' });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mocks.withStepUp).toHaveBeenCalledTimes(1);
    expect(mocks.withStepUp.mock.calls[0]?.[1]).toBe('user-9');
    const [url, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/settings/team/org-1%3Auser-9');
    expect(init.method).toBe('PATCH');
    expect(new Headers(init.headers).get('x-step-up-token')).toBe('fresh-proof');
    expect(new Headers(init.headers).get('x-csrf-token')).toBe('csrf-token');
    expect(JSON.parse(String(init.body))).toEqual({ role: 'admin' });
  });

  it('sends nothing once another account has signed in while the proof was asked for', async () => {
    mocks.withStepUp.mockImplementation(
      async (send: (headers: Record<string, string>) => Promise<Response>) => {
        mocks.signedIn = false;
        return send({ 'x-step-up-token': 'fresh-proof' });
      },
    );
    const { result } = renderHook(() => useUpdateTeamMemberRole(), { wrapper });

    await act(async () => {
      result.current.mutate({ memberId: 'org-1:user-9', organizationId: 'org-1', role: 'admin' });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));

    expect(mocks.fetch).not.toHaveBeenCalled();
  });

  it('exposes the step-up dialog so the challenge can reach the page', () => {
    const { result } = renderHook(() => useUpdateTeamMemberRole(), { wrapper });

    expect('stepUpDialog' in result.current).toBe(true);
  });
});
