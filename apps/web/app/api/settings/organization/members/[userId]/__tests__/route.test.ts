import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { isOrganizationPermission, type OrganizationRole } from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/logger');
type ScanModule1 = typeof import('@/lib/rate-limit');
type ScanModule2 = typeof import('@/lib/csrf');
type ScanModule3 = typeof import('@/lib/security-audit');
type ScanModule4 = typeof import('@/lib/server/neon-db');
type ScanModule5 = typeof import('@/lib/server/rls-db');
type ScanModule6 = typeof import('@/lib/server/identity');
type ScanModule7 = typeof import('@/lib/server/request-context-cache');
type ScanModule8 = typeof import('@/lib/services/deprovision-service');
type ScanModule9 = typeof import('@/lib/services/organization-permission-service');

vi.mock('server-only', () => ({}));
process.env['CSRF_SECRET'] = 'member-role-step-up-secret-long-enough-here';

const session = vi.hoisted(() => ({ userId: 'user-admin', role: 'admin' as OrganizationRole }));
const state = vi.hoisted(() => ({ db: null as unknown }));
const mocks = vi.hoisted(() => ({
  getUserScopedDb: vi.fn(),
  csrf: vi.fn(async (_request: unknown): Promise<Response | null> => null),
  recordAuditEvent: vi.fn(async (_event: unknown) => undefined),
  invalidateActiveOrganization: vi.fn(async (_userId: string) => undefined),
  deprovisionMember: vi.fn(),
  teamAccess: vi.fn(async () => ({ plan: 'enterprise', canManageTeam: true })),
}));

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule1>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<ScanModule2>()),
  requireCsrfToken: mocks.csrf,
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ScanModule3>()),
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule4>()),
  getNeonDb: () => state.db,
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<ScanModule5>()),
  getUserScopedDb: mocks.getUserScopedDb,
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<ScanModule6>()),
  getIdentityProvider: () => ({}),
}));
vi.mock('@/lib/server/request-context-cache', async (importOriginal) => ({
  ...(await importOriginal<ScanModule7>()),
  getCachedActiveOrganizationId: vi.fn(async () => undefined),
  setCachedActiveOrganizationId: vi.fn(async () => undefined),
  invalidateActiveOrganizationCache: mocks.invalidateActiveOrganization,
}));
vi.mock('@/lib/services/deprovision-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule8>()),
  deprovisionMember: mocks.deprovisionMember,
}));
vi.mock('@/lib/services/organization-permission-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule9>()),
  ...(await import('../../../__tests__/workspace-admin-api-world')).permissionServiceMock(session),
}));
vi.mock('@/app/api/settings/team/team-admin-access', () => ({
  getTeamAdminAccess: mocks.teamAccess,
  requireTeamAdminAccess: mocks.teamAccess,
}));

import { createError } from '@/lib/errors';
import { requireMemberPermission } from '@/lib/services/organization-permission-service';
import { clearIpAllowListCacheForTests } from '@/lib/services/organization-ip-allow-list-cache';
import {
  KEY_ACTOR,
  KEY_ID,
  ORG,
  createWorkspaceAdminDb,
  defaultWorld,
  heldPermissions,
  keyHeaders,
  member,
  type WorkspaceAdminWorld,
} from '../../../__tests__/workspace-admin-api-world';
import { DELETE, GET, PATCH } from '../route';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant, resetStepUpSigningKeyCache } from '@/lib/server/step-up/grant-token';

const URL_BASE = 'https://app.test/api/settings/organization/members';

let world: WorkspaceAdminWorld;

function context(userId: string) {
  return { params: Promise.resolve({ userId }) };
}

function proofFor(actor: string, target: string): string {
  return createStepUpGrant({
    userId: actor,
    action: 'organization.member_role_change',
    resourceId: target,
    method: 'second_factor',
  }).token;
}

/** A person's PATCH carries a fresh proof unless the case says otherwise; a key never presents one. */
function request(
  method: string,
  userId: string,
  options: { body?: unknown; headers?: Record<string, string>; proof?: string | null } = {},
) {
  const proof =
    method === 'PATCH' && options.headers === undefined && options.proof !== null
      ? (options.proof ?? proofFor(session.userId, userId))
      : null;
  return new NextRequest(`${URL_BASE}/${encodeURIComponent(userId)}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(proof ? { [STEP_UP_TOKEN_HEADER]: proof } : {}),
      ...options.headers,
    },
    ...(options.body === undefined ? {} : { body: JSON.stringify(options.body) }),
  });
}

function roleOf(userId: string): string | undefined {
  return world.members.find((entry) => entry.user_id === userId)?.role;
}

function asSession(userId: string) {
  session.userId = userId;
  session.role = world.members.find((entry) => entry.user_id === userId)!.role;
}

async function asMemberManager<T>(run: () => Promise<T>): Promise<T> {
  world.members.push(member('user-delegate', 'member'));
  asSession('user-delegate');
  const permissionCheck = vi.mocked(requireMemberPermission);
  const original = permissionCheck.getMockImplementation();
  permissionCheck.mockImplementation(
    async () =>
      new Set([...heldPermissions('member'), 'members.manage'].filter(isOrganizationPermission)),
  );
  try {
    return await run();
  } finally {
    if (original) permissionCheck.mockImplementation(original);
  }
}

function auditEvents(eventType: string) {
  return mocks.recordAuditEvent.mock.calls
    .map(([event]) => event as { eventType: string; outcome?: string })
    .filter((event) => event.eventType === eventType && event.outcome !== 'denied');
}

beforeEach(() => {
  vi.clearAllMocks();
  resetStepUpSigningKeyCache();
  clearIpAllowListCacheForTests();
  world = defaultWorld();
  state.db = createWorkspaceAdminDb(world);
  asSession('user-admin');
  mocks.getUserScopedDb.mockImplementation(async () => ({
    db: state.db,
    userId: session.userId,
    organizationId: ORG,
  }));
  mocks.csrf.mockResolvedValue(null);
  mocks.teamAccess.mockResolvedValue({ plan: 'enterprise', canManageTeam: true });
  mocks.deprovisionMember.mockResolvedValue({
    userId: 'user-member',
    organizationId: ORG,
    sessionsRevoked: 2,
    sessionsFailed: 0,
    deviceTokensRevoked: 1,
    apiKeysRevoked: 1,
    sharedConnectorsUnshared: 0,
    errors: [],
  });
});

describe('GET /api/settings/organization/members/[userId]', () => {
  it('reads one member for an administrator', async () => {
    const response = await GET(request('GET', 'user-member'), context('user-member'));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      userId: 'user-member',
      email: 'user-member@example.com',
      role: 'member',
      status: 'active',
    });
  });

  it('answers 404 for someone who is not in this workspace', async () => {
    const response = await GET(request('GET', 'user-stranger'), context('user-stranger'));

    expect(response.status).toBe(404);
  });

  it('rejects a blank member id', async () => {
    const response = await GET(request('GET', ' '), context(' '));

    expect(response.status).toBe(400);
  });

  it('serves a workspace API key whose manage scope implies view', async () => {
    const response = await GET(
      request('GET', 'user-viewer', { headers: keyHeaders() }),
      context('user-viewer'),
    );

    expect(response.status).toBe(200);
    expect(mocks.getUserScopedDb).not.toHaveBeenCalled();
  });

  it('refuses an unauthenticated caller', async () => {
    mocks.getUserScopedDb.mockRejectedValueOnce(createError.unauthorized());

    const response = await GET(request('GET', 'user-member'), context('user-member'));

    expect(response.status).toBe(401);
  });
});

describe('PATCH /api/settings/organization/members/[userId]', () => {
  it('changes a member role for an administrator and records who did it', async () => {
    const response = await PATCH(
      request('PATCH', 'user-member', { body: { role: 'viewer' } }),
      context('user-member'),
    );

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ userId: 'user-member', role: 'viewer' });
    expect(roleOf('user-member')).toBe('viewer');
    expect(mocks.invalidateActiveOrganization).toHaveBeenCalledWith('user-member');
    const [event] = auditEvents('member_role_changed') as Array<Record<string, unknown>>;
    expect(event).toMatchObject({
      userId: 'user-admin',
      organizationId: ORG,
      surface: undefined,
      detail: expect.objectContaining({
        targetUserId: 'user-member',
        previousRole: 'member',
        role: 'viewer',
        source: undefined,
      }),
    });
  });

  it('lets a workspace API key move a member to viewer and marks the event as the key', async () => {
    const response = await PATCH(
      request('PATCH', 'user-member', { body: { role: 'viewer' }, headers: keyHeaders() }),
      context('user-member'),
    );

    expect(response.status).toBe(200);
    expect(mocks.csrf).not.toHaveBeenCalled();
    expect(roleOf('user-member')).toBe('viewer');
    const [event] = auditEvents('member_role_changed') as Array<Record<string, unknown>>;
    expect(event).toMatchObject({
      userId: KEY_ACTOR,
      surface: 'api',
      detail: expect.objectContaining({ source: `admin_api_key:${KEY_ID}`, role: 'viewer' }),
    });
  });

  it('never lets a workspace API key grant the admin role', async () => {
    const response = await PATCH(
      request('PATCH', 'user-member', { body: { role: 'admin' }, headers: keyHeaders() }),
      context('user-member'),
    );

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('only the member and viewer roles');
    expect(roleOf('user-member')).toBe('member');
  });

  it('never lets a workspace API key change an admin', async () => {
    const response = await PATCH(
      request('PATCH', 'user-admin', { body: { role: 'viewer' }, headers: keyHeaders() }),
      context('user-admin'),
    );

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('only active members and viewers');
    expect(roleOf('user-admin')).toBe('admin');
  });

  it('never lets a workspace API key change a member whose grants reach admin permissions', async () => {
    world.members.push(
      member('user-delegate', 'member', { permissions: ['content.read', 'members.manage'] }),
    );

    const response = await PATCH(
      request('PATCH', 'user-delegate', { body: { role: 'viewer' }, headers: keyHeaders() }),
      context('user-delegate'),
    );

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('whose roles grant no admin permissions');
    expect(roleOf('user-delegate')).toBe('member');
  });

  it('refuses a workspace API key that may only view members', async () => {
    world.keyScopes = ['admin.members.view'];

    const response = await PATCH(
      request('PATCH', 'user-member', { body: { role: 'viewer' }, headers: keyHeaders() }),
      context('user-member'),
    );

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('not scoped for admin.members.manage');
  });

  it('keeps the last owner: the only owner cannot demote themselves', async () => {
    asSession('user-owner');

    const response = await PATCH(
      request('PATCH', 'user-owner', { body: { role: 'admin' } }),
      context('user-owner'),
    );

    expect(response.status).toBe(409);
    expect(await response.text()).toContain('last owner');
    expect(roleOf('user-owner')).toBe('owner');
  });

  it('refuses an admin who tries to demote the owner', async () => {
    const response = await PATCH(
      request('PATCH', 'user-owner', { body: { role: 'member' } }),
      context('user-owner'),
    );

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('Only a workspace owner');
    expect(roleOf('user-owner')).toBe('owner');
  });

  it('refuses a member whose only grant is members.manage when they try to demote an admin', async () => {
    const response = await asMemberManager(() =>
      PATCH(request('PATCH', 'user-admin', { body: { role: 'member' } }), context('user-admin')),
    );

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('permissions you do not hold');
    expect(roleOf('user-admin')).toBe('admin');
  });

  it('lets a member whose only grant is members.manage move a member to viewer', async () => {
    const response = await asMemberManager(() =>
      PATCH(request('PATCH', 'user-member', { body: { role: 'viewer' } }), context('user-member')),
    );

    expect(response.status).toBe(200);
    expect(roleOf('user-member')).toBe('viewer');
  });

  it('sends ownership changes to the transfer route instead of granting a second owner', async () => {
    asSession('user-owner');

    const response = await PATCH(
      request('PATCH', 'user-admin', { body: { role: 'owner' } }),
      context('user-admin'),
    );

    expect(response.status).toBe(409);
    expect(await response.text()).toContain('transfer-ownership');
    expect(roleOf('user-admin')).toBe('admin');
  });

  it.each([[{ role: 'superuser' }], [{ role: 'viewer', extra: true }], [{}]])(
    'rejects the malformed body %j',
    async (body) => {
      const response = await PATCH(
        request('PATCH', 'user-member', { body }),
        context('user-member'),
      );

      expect(response.status).toBe(400);
      expect(roleOf('user-member')).toBe('member');
    },
  );

  it('answers 404 for someone who is not in this workspace', async () => {
    const response = await PATCH(
      request('PATCH', 'user-stranger', { body: { role: 'viewer' } }),
      context('user-stranger'),
    );

    expect(response.status).toBe(404);
  });

  it('refuses a session request without a CSRF token before changing anything', async () => {
    mocks.csrf.mockResolvedValueOnce(new Response(null, { status: 403 }));

    const response = await PATCH(
      request('PATCH', 'user-member', { body: { role: 'viewer' } }),
      context('user-member'),
    );

    expect(response.status).toBe(403);
    expect(roleOf('user-member')).toBe('member');
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });
});

describe('DELETE /api/settings/organization/members/[userId]', () => {
  it('removes a member, revokes their credentials and records the removal', async () => {
    const response = await DELETE(request('DELETE', 'user-member'), context('user-member'));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      userId: 'user-member',
      removed: true,
      previousRole: 'member',
      revoked: { sessions: 2, deviceTokens: 1, apiKeys: 1 },
      warnings: [],
    });
    expect(roleOf('user-member')).toBeUndefined();
    expect(mocks.deprovisionMember).toHaveBeenCalledWith(expect.anything(), expect.anything(), {
      userId: 'user-member',
      organizationId: ORG,
    });
    expect(mocks.invalidateActiveOrganization).toHaveBeenCalledWith('user-member');
    const [event] = auditEvents('member_removed') as Array<Record<string, unknown>>;
    expect(event).toMatchObject({
      userId: 'user-admin',
      outcome: 'success',
      severity: 'warning',
      detail: expect.objectContaining({ targetUserId: 'user-member', previousRole: 'member' }),
    });
  });

  it('still removes a member once the workspace plan has lapsed', async () => {
    mocks.teamAccess.mockRejectedValue(new Error('Team administration requires a plan'));
    const response = await DELETE(request('DELETE', 'user-member'), context('user-member'));

    expect(response.status).toBe(200);
    expect(roleOf('user-member')).toBeUndefined();
  });

  it('reports what deprovisioning could not reach and records the removal as failed', async () => {
    mocks.deprovisionMember.mockResolvedValueOnce({
      userId: 'user-member',
      organizationId: ORG,
      sessionsRevoked: 0,
      sessionsFailed: 1,
      deviceTokensRevoked: 0,
      apiKeysRevoked: 0,
      sharedConnectorsUnshared: 0,
      errors: ['identity provider unreachable'],
    });

    const response = await DELETE(request('DELETE', 'user-member'), context('user-member'));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      warnings: ['identity provider unreachable'],
    });
    const [event] = auditEvents('member_removed') as Array<Record<string, unknown>>;
    expect(event).toMatchObject({
      outcome: 'failure',
      severity: 'critical',
      detail: expect.objectContaining({ reason: 'identity provider unreachable' }),
    });
  });

  it('refuses to remove the caller themselves', async () => {
    const response = await DELETE(request('DELETE', 'user-admin'), context('user-admin'));

    expect(response.status).toBe(400);
    expect(roleOf('user-admin')).toBe('admin');
    expect(mocks.deprovisionMember).not.toHaveBeenCalled();
  });

  it('refuses an admin who tries to remove the owner', async () => {
    const response = await DELETE(request('DELETE', 'user-owner'), context('user-owner'));

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('Only a workspace owner');
    expect(roleOf('user-owner')).toBe('owner');
  });

  it('refuses a member whose only grant is members.manage when they try to remove an admin', async () => {
    const response = await asMemberManager(() =>
      DELETE(request('DELETE', 'user-admin'), context('user-admin')),
    );

    expect(response.status).toBe(403);
    expect(await response.text()).toContain('permissions you do not hold');
    expect(roleOf('user-admin')).toBe('admin');
    expect(mocks.deprovisionMember).not.toHaveBeenCalled();
  });

  it('lets a workspace API key remove a viewer and marks the event as the key', async () => {
    const response = await DELETE(
      request('DELETE', 'user-viewer', { headers: keyHeaders() }),
      context('user-viewer'),
    );

    expect(response.status).toBe(200);
    expect(roleOf('user-viewer')).toBeUndefined();
    const [event] = auditEvents('member_removed') as Array<Record<string, unknown>>;
    expect(event).toMatchObject({
      userId: KEY_ACTOR,
      surface: 'api',
      detail: expect.objectContaining({ source: `admin_api_key:${KEY_ID}` }),
    });
  });

  it('never lets a workspace API key remove an admin', async () => {
    const response = await DELETE(
      request('DELETE', 'user-admin', { headers: keyHeaders() }),
      context('user-admin'),
    );

    expect(response.status).toBe(403);
    expect(roleOf('user-admin')).toBe('admin');
    expect(mocks.deprovisionMember).not.toHaveBeenCalled();
  });

  it('answers 404 for someone who is not in this workspace', async () => {
    const response = await DELETE(request('DELETE', 'user-stranger'), context('user-stranger'));

    expect(response.status).toBe(404);
    expect(mocks.deprovisionMember).not.toHaveBeenCalled();
  });
});

describe('PATCH /api/settings/organization/members/[userId] step-up', () => {
  const change = (userId: string, role: string, proof?: string | null) =>
    PATCH(request('PATCH', userId, { body: { role }, proof }), context(userId));

  it('refuses to grant admin without a proof and changes nothing', async () => {
    const response = await change('user-member', 'admin', null);

    expect(response.status).toBe(403);
    await expect(response.json()).resolves.toMatchObject({ error: { code: 'STEP_UP_REQUIRED' } });
    expect(roleOf('user-member')).toBe('member');
    expect(mocks.invalidateActiveOrganization).not.toHaveBeenCalled();
    expect(auditEvents('member_role_changed')).toEqual([]);
  });

  it('refuses to remove admin without a proof', async () => {
    world.members.push(member('user-second-admin', 'admin'));

    const response = await change('user-second-admin', 'member', null);

    expect(response.status).toBe(403);
    expect(roleOf('user-second-admin')).toBe('admin');
  });

  it('refuses a proof that was minted for a different member', async () => {
    const response = await change('user-member', 'admin', proofFor('user-admin', 'user-viewer'));

    expect(response.status).toBe(403);
    expect(roleOf('user-member')).toBe('member');
  });

  it('refuses a proof that another administrator minted', async () => {
    const response = await change('user-member', 'admin', proofFor('user-owner', 'user-member'));

    expect(response.status).toBe(403);
    expect(roleOf('user-member')).toBe('member');
  });

  it('grants admin once the administrator has verified themselves for that member', async () => {
    const response = await change('user-member', 'admin', proofFor('user-admin', 'user-member'));

    expect(response.status).toBe(200);
    expect(roleOf('user-member')).toBe('admin');
    expect(auditEvents('member_role_changed')).toHaveLength(1);
  });

  it('still changes a non-administrative role with no proof at all', async () => {
    const response = await change('user-member', 'viewer', null);

    expect(response.status).toBe(200);
    expect(roleOf('user-member')).toBe('viewer');
  });

  it('does not ask a workspace API key for a proof it cannot give', async () => {
    const response = await PATCH(
      request('PATCH', 'user-member', { body: { role: 'viewer' }, headers: keyHeaders() }),
      context('user-member'),
    );

    expect(response.status).toBe(200);
  });
});
