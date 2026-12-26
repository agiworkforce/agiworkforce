import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
// These cases are about who may assign which role; the step-up proof for an
// administrative change has its own file (route.step-up.test.ts).
vi.mock('@/lib/server/step-up-auth', () => ({
  STEP_UP_TOKEN_HEADER: 'x-step-up-token',
  requireStepUp: vi.fn(async () => ({})),
}));

const permissionRole = vi.hoisted(() => ({ value: 'admin' as string | null }));
vi.mock('@/lib/services/organization-permission-service', async () =>
  (
    await import('@/lib/services/__tests__/organization-permission-service-mock')
  ).organizationPermissionServiceMock(permissionRole),
);

const { mockQuery, mockExecute, mockTransaction } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockExecute: vi.fn(),
  mockTransaction: vi.fn(),
}));

vi.mock('@/lib/rate-limit', async () => ({
  ...(await vi.importActual<RateLimitModule>('@/lib/rate-limit')),

  withRateLimit: vi.fn(async () => null),
}));

vi.mock('@/lib/csrf', async () => ({
  ...(await vi.importActual<CsrfModule>('@/lib/csrf')),

  requireCsrfToken: vi.fn(async () => null),
}));

vi.mock('@/lib/logger', async () => ({
  ...(await vi.importActual<LoggerModule>('@/lib/logger')),

  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/api-auth', async () => ({
  ...(await vi.importActual<ApiAuthModule>('@/lib/api-auth')),

  getClerkAuthUser: vi.fn(async () => ({ userId: 'owner-user' })),
}));

vi.mock('@/app/api/settings/team/team-admin-access', async () => ({
  ...(await vi.importActual<TeamAdminAccessModule>('@/app/api/settings/team/team-admin-access')),

  requireTeamAdminAccess: vi.fn(async () => ({
    plan: 'team',
    canManageTeam: true,
    maxMembers: null,
  })),
}));

vi.mock('@/lib/services/deprovision-service', () => ({
  deprovisionMember: vi.fn(async () => ({ errors: [], sessionsRevoked: 1 })),
}));

vi.mock('@/lib/server/neon-db', async () => ({
  ...(await vi.importActual<NeonDbModule>('@/lib/server/neon-db')),

  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mockQuery(...args),
    execute: (...args: unknown[]) => mockExecute(...args),
    transaction: (...args: unknown[]) => mockTransaction(...args),
  })),
}));

vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  getUserScopedDb: vi.fn(async () => ({
    db: {
      query: (...args: unknown[]) => mockQuery(...args),
      execute: (...args: unknown[]) => mockExecute(...args),
      transaction: (...args: unknown[]) => mockTransaction(...args),
    },
    userId: 'owner-user',
    organizationId: null,
  })),
}));

import { AppError } from '@/lib/errors';
import { requireTeamAdminAccess } from '@/app/api/settings/team/team-admin-access';
import { deprovisionMember } from '@/lib/services/deprovision-service';
import { DELETE, PATCH } from '../route';
type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type LoggerModule = typeof import('@/lib/logger');
type ApiAuthModule = typeof import('@/lib/api-auth');
type TeamAdminAccessModule = typeof import('@/app/api/settings/team/team-admin-access');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type RlsDbModule = typeof import('@/lib/server/rls-db');

const organizationId = '11111111-1111-4111-8111-111111111111';
const ownerRow = {
  organization_id: organizationId,
  user_id: 'owner-user',
  role: 'owner',
  status: 'active',
  provisioning_source: 'manual',
  provisioned_at: null,
  joined_at: '2026-07-23T00:00:00.000Z',
};

function request(role: string) {
  return new Request(`http://localhost:3000/api/settings/team/${organizationId}:owner-user`, {
    method: 'PATCH',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ role }),
  }) as never;
}

describe('PATCH /api/settings/team/[memberId] owner invariant', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        query: (...args: unknown[]) => mockQuery(...args),
        execute: (...args: unknown[]) => mockExecute(...args),
      }),
    );
  });

  it('does not allow the last owner to demote themselves', async () => {
    mockQuery
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([ownerRow])
      .mockResolvedValueOnce([ownerRow])
      .mockResolvedValueOnce([{ owner_count: '1' }]);

    const response = await PATCH(request('admin'), {
      params: Promise.resolve({ memberId: `${organizationId}:owner-user` }),
    });

    expect(response.status).toBe(409);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('allows an owner demotion after another owner exists', async () => {
    mockQuery
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([ownerRow])
      .mockResolvedValueOnce([ownerRow])
      .mockResolvedValueOnce([{ owner_count: '2' }]);
    mockExecute.mockResolvedValueOnce(undefined);

    const response = await PATCH(request('admin'), {
      params: Promise.resolve({ memberId: `${organizationId}:owner-user` }),
    });

    expect(response.status).toBe(200);
    expect(mockExecute).toHaveBeenCalledWith(expect.stringContaining('set role = $1'), [
      'admin',
      organizationId,
      'owner-user',
    ]);
  });
});

describe('DELETE /api/settings/team/[memberId] once the workspace plan has lapsed', () => {
  const dismissed = { ...ownerRow, user_id: 'dismissed-user', role: 'member' };
  const params = {
    params: Promise.resolve({ memberId: `${organizationId}:dismissed-user` }),
  };
  const removal = () =>
    new Request(`http://localhost:3000/api/settings/team/${organizationId}:dismissed-user`, {
      method: 'DELETE',
    }) as never;

  beforeEach(() => {
    vi.clearAllMocks();
    mockQuery.mockReset();
    mockExecute.mockReset().mockResolvedValue(1);
    vi.mocked(requireTeamAdminAccess).mockRejectedValue(
      new AppError('SUBSCRIPTION_REQUIRED', 'Team administration requires a plan', 403),
    );
    mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        query: (...args: unknown[]) => mockQuery(...args),
        execute: (...args: unknown[]) => mockExecute(...args),
      }),
    );
  });

  it('still lets the owner remove someone and cuts their access', async () => {
    mockQuery
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([ownerRow])
      .mockResolvedValueOnce([dismissed]);

    const response = await DELETE(removal(), params);

    expect(response.status).toBe(200);
    expect(mockExecute).toHaveBeenCalledWith(
      expect.stringContaining('delete from public.organization_members'),
      [organizationId, 'dismissed-user'],
    );
    expect(deprovisionMember).toHaveBeenCalledOnce();
  });

  it('still refuses someone who is not in the workspace', async () => {
    mockQuery.mockResolvedValueOnce([]).mockResolvedValueOnce([]);

    expect((await DELETE(removal(), params)).status).toBe(403);
    expect(mockExecute).not.toHaveBeenCalled();
  });
});
