import { beforeEach, describe, expect, it, vi } from 'vitest';
import { bypassProfileLookup } from './rls-profile-lookup.fixture';

vi.mock('server-only', () => ({}));
process.env['CSRF_SECRET'] = 'team-add-step-up-secret-long-enough-here';

const permissionRole = vi.hoisted(() => ({ value: 'admin' as string | null }));
vi.mock('@/lib/services/organization-permission-service', async () =>
  (
    await import('@/lib/services/__tests__/organization-permission-service-mock')
  ).organizationPermissionServiceMock(permissionRole),
);

const {
  mockRlsQuery,
  mockRlsExecute,
  mockRlsTransaction,
  mockNeonQuery,
  mockNeonExecute,
  mockNeonTransaction,
  mockRequireTeamAccess,
} = vi.hoisted(() => ({
  mockRlsQuery: vi.fn(),
  mockRlsExecute: vi.fn(),
  mockRlsTransaction: vi.fn(),
  mockNeonQuery: vi.fn(),
  mockNeonExecute: vi.fn(),
  mockNeonTransaction: vi.fn(),
  mockRequireTeamAccess: vi.fn(),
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

  getClerkAuthUser: vi.fn(async () => ({ userId: 'attacker-user' })),
}));
vi.mock('@/lib/security-audit', async () => ({
  ...(await vi.importActual<SecurityAuditModule>('@/lib/security-audit')),

  recordAuditEvent: vi.fn(async () => undefined),
  BLOCK_APPEAL_PATH: '/support',
  logAuthFailure: vi.fn(async () => undefined),
  logRateLimitExceeded: vi.fn(),
}));
vi.mock('@/app/api/settings/team/team-admin-access', async () => ({
  ...(await vi.importActual<TeamAdminAccessModule>('@/app/api/settings/team/team-admin-access')),

  requireTeamAdminAccess: (...args: unknown[]) => mockRequireTeamAccess(...args),
}));
vi.mock('@/lib/server/neon-db', async () => ({
  ...(await vi.importActual<NeonDbModule>('@/lib/server/neon-db')),

  getNeonDb: vi.fn(() => ({
    query: (...args: unknown[]) => mockNeonQuery(...args),
    execute: (...args: unknown[]) => mockNeonExecute(...args),
    transaction: (...args: unknown[]) => mockNeonTransaction(...args),
  })),
}));
vi.mock('@/lib/server/rls-db', async () => ({
  ...(await vi.importActual<RlsDbModule>('@/lib/server/rls-db')),

  getUserScopedDb: vi.fn(async () => ({
    db: {
      query: (...args: unknown[]) => mockRlsQuery(...args),
      execute: (...args: unknown[]) => mockRlsExecute(...args),
      transaction: (...args: unknown[]) => mockRlsTransaction(...args),
    },
    userId: 'attacker-user',
    organizationId: null,
  })),
}));

import { POST } from '../route';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant, resetStepUpSigningKeyCache } from '@/lib/server/step-up/grant-token';
type RateLimitModule = typeof import('@/lib/rate-limit');
type CsrfModule = typeof import('@/lib/csrf');
type LoggerModule = typeof import('@/lib/logger');
type ApiAuthModule = typeof import('@/lib/api-auth');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type TeamAdminAccessModule = typeof import('@/app/api/settings/team/team-admin-access');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type RlsDbModule = typeof import('@/lib/server/rls-db');

const ORGANIZATION_ID = '11111111-1111-4111-8111-111111111111';

const COLLEAGUE = {
  id: 'colleague-user',
  email: 'colleague@owned.example',
  display_name: 'Colleague',
  avatar_url: null,
};

const attackerMembership = {
  organization_id: ORGANIZATION_ID,
  user_id: 'attacker-user',
  role: 'owner',
  provisioning_source: 'manual',
  provisioned_at: null,
  joined_at: '2026-08-01T00:00:00.000Z',
};

function request(body: Record<string, unknown>, proof?: string) {
  return new Request('http://localhost:3000/api/settings/team', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(proof ? { [STEP_UP_TOKEN_HEADER]: proof } : {}),
    },
    body: JSON.stringify(body),
  }) as never;
}

function insertStatements(): string[] {
  return [...mockRlsQuery.mock.calls, ...mockRlsExecute.mock.calls]
    .map(([sql]) => String(sql))
    .filter((sql) => /insert into public\.organization_members/i.test(sql));
}

function proofFor(
  resourceId: string | null,
  options: {
    userId?: string;
    action?: 'organization.member_role_change' | 'api_credential.reveal';
  } = {},
): string {
  return createStepUpGrant({
    userId: options.userId ?? 'attacker-user',
    action: options.action ?? 'organization.member_role_change',
    resourceId,
    method: 'second_factor',
  }).token;
}

describe('POST /api/settings/team step-up for adding an administrator', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetStepUpSigningKeyCache();
    permissionRole.value = 'admin';
    mockRequireTeamAccess.mockResolvedValue({
      plan: 'team',
      canManageTeam: true,
      maxMembers: null,
    });
    mockRlsTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
      callback({
        query: (...args: unknown[]) => mockRlsQuery(...args),
        execute: (...args: unknown[]) => mockRlsExecute(...args),
      }),
    );
    mockRlsExecute.mockResolvedValue(0);
    mockNeonQuery.mockImplementation(async (sql: string, params?: unknown[]) => {
      const profiles = bypassProfileLookup([COLLEAGUE], String(sql), params);
      return profiles !== undefined ? profiles : [];
    });
    mockRlsQuery.mockImplementation(async (sql: string, params?: unknown[]) => {
      const text = String(sql);
      if (text.includes('pg_advisory_xact_lock')) return [];
      if (text.includes('from sso_connections')) return [{ domain: 'owned.example' }];
      if (text.includes('from public.organization_members')) {
        const [, userId] = (params ?? []) as [string, string];
        return userId === 'attacker-user' ? [{ ...attackerMembership, role: 'admin' }] : [];
      }
      if (text.includes('insert into public.organization_members')) {
        const [, , role] = (params ?? []) as [string, string, string];
        return [
          {
            organization_id: ORGANIZATION_ID,
            user_id: 'colleague-user',
            role,
            provisioning_source: 'manual',
            provisioned_at: null,
            joined_at: '2026-09-13T00:00:00.000Z',
            email: COLLEAGUE.email,
            display_name: COLLEAGUE.display_name,
            avatar_url: null,
          },
        ];
      }
      return [];
    });
  });

  const admin = {
    organizationId: ORGANIZATION_ID,
    email: 'Colleague@Owned.example',
    role: 'admin',
  };

  async function expectStepUpRefusal(response: Response) {
    expect(response.status).toBe(403);
    const body = (await response.json()) as {
      error: { code: string; details?: { action?: string } };
    };
    expect(body.error.code).toBe('STEP_UP_REQUIRED');
    expect(body.error.details?.action).toBe('organization.member_role_change');
    expect(insertStatements()).toEqual([]);
  }

  it('refuses with no proof and writes no membership', async () => {
    await expectStepUpRefusal(await POST(request(admin)));
  });

  it('refuses a proof bound to a different address', async () => {
    await expectStepUpRefusal(await POST(request(admin, proofFor('someone@owned.example'))));
  });

  it('refuses a proof for a different action', async () => {
    await expectStepUpRefusal(
      await POST(request(admin, proofFor(COLLEAGUE.email, { action: 'api_credential.reveal' }))),
    );
  });

  it('refuses a proof another administrator minted', async () => {
    await expectStepUpRefusal(
      await POST(request(admin, proofFor(COLLEAGUE.email, { userId: 'other-admin' }))),
    );
  });

  it('adds the administrator with a fresh proof for that address, however it is cased', async () => {
    const response = await POST(request(admin, proofFor(COLLEAGUE.email)));

    expect(response.status).toBe(201);
    expect(insertStatements()).toHaveLength(1);
  });

  it.each(['member', 'viewer'])('still adds a %s with no proof', async (role) => {
    const response = await POST(request({ ...admin, role }));

    expect(response.status).toBe(201);
    expect(insertStatements()).toHaveLength(1);
  });
});
