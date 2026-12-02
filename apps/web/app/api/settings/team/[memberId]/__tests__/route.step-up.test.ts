import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
process.env['CSRF_SECRET'] = 'team-role-step-up-secret-long-enough-here';

const permissionRole = vi.hoisted(() => ({
  value: 'viewer' as string | null,
  grants: ['members.manage'] as readonly string[],
}));

vi.mock('@/lib/services/organization-permission-service', async () =>
  (
    await import('@/lib/services/__tests__/organization-permission-service-mock')
  ).organizationPermissionServiceMock(permissionRole as never),
);

const { mockQuery, mockExecute, mockTransaction, recordAuditEvent } = vi.hoisted(() => ({
  mockQuery: vi.fn(),
  mockExecute: vi.fn(),
  mockTransaction: vi.fn(),
  recordAuditEvent: vi.fn(async () => undefined),
}));

vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/app/api/settings/team/team-admin-access', () => ({
  requireTeamAdminAccess: vi.fn(async () => ({
    plan: 'team',
    canManageTeam: true,
    maxMembers: null,
  })),
}));
vi.mock('@/lib/security-audit', () => ({
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(async () => undefined),
  recordAuditEvent,
}));
vi.mock('@/lib/services/deprovision-service', () => ({
  deprovisionMember: vi.fn(async () => ({
    sessionsRevoked: 0,
    deviceTokensRevoked: 0,
    apiKeysRevoked: 0,
    errors: [],
  })),
}));
vi.mock('@/lib/server/identity', () => ({
  getRequestIdentity: vi.fn(async () => null),
  getIdentityProvider: vi.fn(() => ({})),
  getIdentityAuthorizedParties: vi.fn(() => []),
}));
vi.mock('@/lib/server/request-context-cache', () => ({
  getCachedActiveOrganizationId: vi.fn(async () => null),
  invalidateActiveOrganizationCache: vi.fn(async () => undefined),
}));

const adapter = {
  query: (...args: unknown[]) => mockQuery(...args),
  execute: (...args: unknown[]) => mockExecute(...args),
  transaction: (...args: unknown[]) => mockTransaction(...args),
};

vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: vi.fn(() => adapter) }));
vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: vi.fn(async () => ({
    db: adapter,
    userId: 'actor-user',
    organizationId: null,
  })),
}));

import { PATCH } from '../route';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant, resetStepUpSigningKeyCache } from '@/lib/server/step-up/grant-token';

const organizationId = '11111111-1111-4111-8111-111111111111';

function member(userId: string, role: string) {
  return {
    organization_id: organizationId,
    user_id: userId,
    role,
    status: 'active',
    provisioning_source: 'manual',
    provisioned_at: null,
    joined_at: '2026-07-23T00:00:00.000Z',
  };
}

function params(targetUserId: string) {
  return { params: Promise.resolve({ memberId: `${organizationId}:${targetUserId}` }) };
}

function proofFor(targetUserId: string, actor = 'actor-user'): string {
  return createStepUpGrant({
    userId: actor,
    action: 'organization.member_role_change',
    resourceId: targetUserId,
    method: 'second_factor',
  }).token;
}

function patchRequest(targetUserId: string, role: string, proof?: string) {
  return new Request(`http://localhost:3000/api/settings/team/${organizationId}:${targetUserId}`, {
    method: 'PATCH',
    headers: {
      'content-type': 'application/json',
      ...(proof ? { [STEP_UP_TOKEN_HEADER]: proof } : {}),
    },
    body: JSON.stringify({ role }),
  }) as never;
}

/** lock, requester lookup, target lookup. */
function transactionRows(requesterRole: string, targetUserId: string, targetRole: string) {
  mockQuery
    .mockResolvedValueOnce([])
    .mockResolvedValueOnce([member('actor-user', requesterRole)])
    .mockResolvedValueOnce([member(targetUserId, targetRole)]);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetStepUpSigningKeyCache();
  permissionRole.value = 'admin';
  permissionRole.grants = [];
  mockExecute.mockResolvedValue(undefined);
  mockTransaction.mockImplementation(async (callback: (tx: unknown) => Promise<unknown>) =>
    callback({
      query: (...args: unknown[]) => mockQuery(...args),
      execute: (...args: unknown[]) => mockExecute(...args),
    }),
  );
});

describe('PATCH /api/settings/team/[memberId] step-up for administrative roles', () => {
  it('refuses to grant admin with no proof and writes nothing', async () => {
    transactionRows('admin', 'target-user', 'member');

    const response = await PATCH(patchRequest('target-user', 'admin'), params('target-user'));

    expect(response.status).toBe(403);
    expect(((await response.json()) as { error: { code: string } }).error.code).toBe(
      'STEP_UP_REQUIRED',
    );
    expect(mockExecute).not.toHaveBeenCalled();
    expect(recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'step_up_challenged', outcome: 'denied' }),
    );
  });

  it('refuses to remove admin with no proof', async () => {
    transactionRows('admin', 'target-user', 'admin');

    const response = await PATCH(patchRequest('target-user', 'member'), params('target-user'));

    expect(response.status).toBe(403);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('refuses a proof minted for a different member', async () => {
    transactionRows('admin', 'target-user', 'member');

    const response = await PATCH(
      patchRequest('target-user', 'admin', proofFor('someone-else')),
      params('target-user'),
    );

    expect(response.status).toBe(403);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('refuses a proof another administrator minted', async () => {
    transactionRows('admin', 'target-user', 'member');

    const response = await PATCH(
      patchRequest('target-user', 'admin', proofFor('target-user', 'other-admin')),
      params('target-user'),
    );

    expect(response.status).toBe(403);
    expect(mockExecute).not.toHaveBeenCalled();
  });

  it('grants admin once the administrator has verified themselves for that member', async () => {
    transactionRows('admin', 'target-user', 'member');

    const response = await PATCH(
      patchRequest('target-user', 'admin', proofFor('target-user')),
      params('target-user'),
    );

    expect(response.status).toBe(200);
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it('still changes a non-administrative role with no proof', async () => {
    transactionRows('admin', 'target-user', 'viewer');

    const response = await PATCH(patchRequest('target-user', 'member'), params('target-user'));

    expect(response.status).toBe(200);
    expect(mockExecute).toHaveBeenCalledTimes(1);
  });

  it('leaves the role ceiling as the first refusal, before any proof is asked for', async () => {
    permissionRole.value = 'viewer';
    permissionRole.grants = ['members.manage'];
    transactionRows('viewer', 'target-user', 'member');

    const response = await PATCH(patchRequest('target-user', 'admin'), params('target-user'));

    expect(response.status).toBe(403);
    expect(JSON.stringify(await response.json())).toContain('policy.manage');
    expect(recordAuditEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'step_up_challenged' }),
    );
  });
});
