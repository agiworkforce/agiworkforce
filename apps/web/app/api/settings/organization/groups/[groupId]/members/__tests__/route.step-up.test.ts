import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { BUILT_IN_ORGANIZATION_ROLES, expandOrganizationPermissions } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));
process.env['CSRF_SECRET'] = 'group-members-step-up-secret-long-enough';

const world = vi.hoisted(() => ({
  groupRolePermissions: [] as string[][],
  currentMembers: [] as string[],
  workspaceMembers: [] as string[],
  writes: [] as string[],
}));

const mocks = vi.hoisted(() => ({
  recordAuditEvent: vi.fn(async () => undefined),
  requireWorkspaceConsolePermission: vi.fn(),
}));

vi.mock('@/lib/rate-limit', () => ({ withRateLimit: vi.fn(async () => null) }));
vi.mock('@/lib/csrf', () => ({ requireCsrfToken: vi.fn(async () => null) }));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  BLOCK_APPEAL_PATH: '/support',
  recordAuditEvent: mocks.recordAuditEvent,
}));
vi.mock('@/app/api/settings/organization/workspace-access', () => ({
  resolveWorkspaceConsoleAccess: vi.fn(),
  requireWorkspaceConsolePermission: mocks.requireWorkspaceConsolePermission,
}));

function query(sql: string, params: unknown[] = []): unknown[] {
  if (/from public\.scim_groups/.test(sql)) return [{ source: 'workspace' }];
  if (/from public\.organization_members/.test(sql)) {
    const asked = params[1] as string[];
    return world.workspaceMembers
      .filter((id) => asked.includes(id))
      .map((user_id) => ({ user_id }));
  }
  if (/from public\.organization_group_members/.test(sql)) {
    return world.currentMembers.map((user_id) => ({ user_id }));
  }
  if (/from public\.organization_group_roles gr/.test(sql)) {
    return world.groupRolePermissions.map((permissions) => ({ permissions }));
  }
  if (/^\s*(insert|delete)/i.test(sql))
    world.writes.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
  return [];
}

const adapter = {
  query: async (sql: string, params?: unknown[]) => query(sql, params),
  execute: async () => 0,
  transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback(adapter),
};
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => adapter }));

import { PUT } from '../route';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant, resetStepUpSigningKeyCache } from '@/lib/server/step-up/grant-token';

type SecurityAuditModule = typeof import('@/lib/security-audit');

const ORG = '11111111-1111-4111-8111-111111111111';
const GROUP = '22222222-2222-4222-8222-222222222222';
const OTHER_GROUP = '33333333-3333-4333-8333-333333333333';
const ADMIN_PERMISSIONS = [...BUILT_IN_ORGANIZATION_ROLES.admin.permissions];
const MEMBER_PERMISSIONS = [...BUILT_IN_ORGANIZATION_ROLES.member.permissions];

function proofFor(
  resourceId: string,
  options: {
    userId?: string;
    action?: 'organization.admin_access_change' | 'api_credential.reveal';
  } = {},
): string {
  return createStepUpGrant({
    userId: options.userId ?? 'admin-1',
    action: options.action ?? 'organization.admin_access_change',
    resourceId,
    method: 'second_factor',
  }).token;
}

function put(userIds: string[], proof?: string) {
  return PUT(
    new NextRequest(`http://localhost/api/settings/organization/groups/${GROUP}/members`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        ...(proof ? { [STEP_UP_TOKEN_HEADER]: proof } : {}),
      },
      body: JSON.stringify({ userIds }),
    }),
    { params: Promise.resolve({ groupId: GROUP }) },
  );
}

async function expectStepUpRefusal(response: Response) {
  expect(response.status).toBe(403);
  const body = (await response.json()) as {
    error: { code: string; details?: { action?: string } };
  };
  expect(body.error.code).toBe('STEP_UP_REQUIRED');
  expect(body.error.details?.action).toBe('organization.admin_access_change');
  expect(world.writes).toEqual([]);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetStepUpSigningKeyCache();
  world.groupRolePermissions = [ADMIN_PERMISSIONS];
  world.currentMembers = ['member-1'];
  world.workspaceMembers = ['member-1', 'member-2'];
  world.writes = [];
  mocks.requireWorkspaceConsolePermission.mockResolvedValue({
    userId: 'admin-1',
    organizationId: ORG,
    access: {
      role: 'admin',
      permissions: expandOrganizationPermissions(ADMIN_PERMISSIONS),
    },
  });
});

describe('PUT /api/settings/organization/groups/[groupId]/members step-up', () => {
  describe('a group whose roles carry administration', () => {
    it('refuses to add a member with no proof', async () => {
      await expectStepUpRefusal(await put(['member-1', 'member-2']));
    });

    it('refuses to remove a member with no proof', async () => {
      await expectStepUpRefusal(await put([]));
    });

    it('refuses a proof bound to a different group', async () => {
      await expectStepUpRefusal(await put(['member-1', 'member-2'], proofFor(OTHER_GROUP)));
    });

    it('refuses a proof for a different action', async () => {
      await expectStepUpRefusal(
        await put(['member-1', 'member-2'], proofFor(GROUP, { action: 'api_credential.reveal' })),
      );
    });

    it('refuses a proof another administrator minted', async () => {
      await expectStepUpRefusal(
        await put(['member-1', 'member-2'], proofFor(GROUP, { userId: 'other-admin' })),
      );
    });

    it('changes the members with a fresh proof for the group', async () => {
      const response = await put(['member-1', 'member-2'], proofFor(GROUP));

      expect(response.status).toBe(200);
      expect(world.writes).toEqual(['insert into public.organization_group_members']);
    });

    it('asks nothing when the members do not change', async () => {
      const response = await put(['member-1']);

      expect(response.status).toBe(200);
      expect(world.writes).toEqual([]);
    });
  });

  describe('a group whose roles carry no administration', () => {
    it('still changes the members with no proof', async () => {
      world.groupRolePermissions = [MEMBER_PERMISSIONS];

      const response = await put(['member-1', 'member-2']);

      expect(response.status).toBe(200);
      expect(world.writes).toEqual(['insert into public.organization_group_members']);
    });

    it('still changes the members of a group that holds no role', async () => {
      world.groupRolePermissions = [];

      expect((await put([])).status).toBe(200);
    });
  });
});
