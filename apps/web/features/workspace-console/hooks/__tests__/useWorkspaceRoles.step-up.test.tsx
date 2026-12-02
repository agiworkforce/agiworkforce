import { act, renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  withStepUp: vi.fn(),
  fetch: vi.fn(),
}));

vi.mock('@shared/lib/get-auth-token', () => ({ getAuthToken: vi.fn(async () => 'session-token') }));
vi.mock('@/lib/client/csrf', () => ({
  addCsrfHeaders: vi.fn(async (headers: Record<string, string>) => ({
    ...headers,
    'x-csrf-token': 'csrf-token',
  })),
}));
vi.mock('@/features/settings/hooks/useStepUp', () => ({
  useStepUp: () => ({ withStepUp: mocks.withStepUp, dialog: null }),
}));

import {
  useDeleteWorkspaceRole,
  useSetGroupRoles,
  useSetMemberRoles,
  useSetWorkspaceGroupMembers,
  useUpdateWorkspaceRole,
} from '../use-workspace-roles';

function wrapper({ children }: { children: ReactNode }) {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
}

afterEach(() => {
  vi.unstubAllGlobals();
});

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal('fetch', mocks.fetch);
  mocks.fetch.mockResolvedValue(new Response('{}', { status: 200 }));
  mocks.withStepUp.mockImplementation(
    async (send: (headers: Record<string, string>) => Promise<Response>) =>
      send({ 'x-step-up-token': 'fresh-proof' }),
  );
});

describe('useSetMemberRoles', () => {
  it('sends the change through step-up, naming the member the proof must be for', async () => {
    const { result } = renderHook(() => useSetMemberRoles(), { wrapper });

    await act(async () => {
      result.current.mutate({ userId: 'user 9', roleIds: ['role-1'] });
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(mocks.withStepUp).toHaveBeenCalledTimes(1);
    expect(mocks.withStepUp.mock.calls[0]?.[1]).toBe('user 9');
    const [url, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('/api/settings/organization/members/user%209/roles');
    expect(init.method).toBe('PUT');
    const headers = new Headers(init.headers);
    expect(headers.get('x-step-up-token')).toBe('fresh-proof');
    expect(headers.get('x-csrf-token')).toBe('csrf-token');
    expect(headers.get('authorization')).toBe('Bearer session-token');
    expect(JSON.parse(String(init.body))).toEqual({ roleIds: ['role-1'] });
  });

  it('turns a refusal into an error the row can show', async () => {
    mocks.fetch.mockResolvedValue(
      new Response(JSON.stringify({ error: { message: 'Not allowed' } }), { status: 403 }),
    );
    const { result } = renderHook(() => useSetMemberRoles(), { wrapper });

    await act(async () => {
      result.current.mutate({ userId: 'user-9', roleIds: [] });
    });
    await waitFor(() => expect(result.current.isError).toBe(true));
  });
});

describe('the bulk administration changes', () => {
  async function run(
    hook: () => { mutate: (input: never) => void; isSuccess: boolean; stepUpDialog: unknown },
    input: unknown,
  ) {
    const { result } = renderHook(hook, { wrapper });
    expect('stepUpDialog' in result.current).toBe(true);
    await act(async () => {
      result.current.mutate(input as never);
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    const [url, init] = mocks.fetch.mock.calls[0] as [string, RequestInit];
    expect(new Headers(init.headers).get('x-step-up-token')).toBe('fresh-proof');
    return { url, init };
  }

  it('sends a group role change through step-up naming the group', async () => {
    const { url, init } = await run(useSetGroupRoles, { groupId: 'group-1', roleIds: ['r-1'] });

    expect(mocks.withStepUp.mock.calls[0]?.[1]).toBe('group-1');
    expect(url).toBe('/api/settings/organization/groups/group-1/roles');
    expect(init.method).toBe('PUT');
  });

  it('sends a group member change through step-up naming the group', async () => {
    const { url, init } = await run(useSetWorkspaceGroupMembers, {
      groupId: 'group-1',
      userIds: ['user-1'],
    });

    expect(mocks.withStepUp.mock.calls[0]?.[1]).toBe('group-1');
    expect(url).toBe('/api/settings/organization/groups/group-1/members');
    expect(init.method).toBe('PUT');
  });

  it('sends a custom role edit through step-up naming the role', async () => {
    const { url, init } = await run(useUpdateWorkspaceRole, {
      roleId: 'role-1',
      draft: { name: 'Lead', description: null, permissions: ['feature.content.view'] },
    });

    expect(mocks.withStepUp.mock.calls[0]?.[1]).toBe('role-1');
    expect(url).toBe('/api/settings/organization/roles/role-1');
    expect(init.method).toBe('PATCH');
  });

  it('sends a custom role delete through step-up naming the role', async () => {
    const { url, init } = await run(useDeleteWorkspaceRole, {
      roleId: 'role-1',
      version: 2,
      reassignToRoleId: 'role-2',
    });

    expect(mocks.withStepUp.mock.calls[0]?.[1]).toBe('role-1');
    expect(url).toBe('/api/settings/organization/roles/role-1?version=2&reassignToRoleId=role-2');
    expect(init.method).toBe('DELETE');
  });
});
