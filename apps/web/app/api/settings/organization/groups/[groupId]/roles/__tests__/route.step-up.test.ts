import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { BUILT_IN_ORGANIZATION_ROLES, expandOrganizationPermissions } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));
process.env['CSRF_SECRET'] = 'group-roles-step-up-secret-long-enough-x';

const ADMIN_ROLE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MEMBER_ROLE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ADMIN_PERMISSIONS = [...BUILT_IN_ORGANIZATION_ROLES.admin.permissions];
const MEMBER_PERMISSIONS = [...BUILT_IN_ORGANIZATION_ROLES.member.permissions];

const world = vi.hoisted(() => ({
  heldRoleIds: [] as string[],
  writes: [] as string[],
}));

const mocks = vi.hoisted(() => ({
  recordAuditEvent: vi.fn(async () => undefined),
  resolveWorkspaceConsoleAccess: vi.fn(),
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
  resolveWorkspaceConsoleAccess: mocks.resolveWorkspaceConsoleAccess,
  requireWorkspaceConsolePermission: vi.fn(),
}));

function role(id: string, permissions: string[]) {
  return {
    id,
    organization_id: null,
    key: id === ADMIN_ROLE ? 'admin' : 'member',
    name: id,
    description: null,
    permissions,
    version: 1,
    member_count: 0,
    group_count: 0,
  };
}

function query(sql: string, params: unknown[] = []): unknown[] {
  if (/from public\.scim_groups/.test(sql)) return [{ id: params[0] }];
  if (/select role_id from public\.organization_group_roles/.test(sql)) {
    return world.heldRoleIds.map((role_id) => ({ role_id }));
  }
  if (/from public\.organization_roles/.test(sql)) {
    const asked = params[0] as string[];
    return [role(ADMIN_ROLE, ADMIN_PERMISSIONS), role(MEMBER_ROLE, MEMBER_PERMISSIONS)].filter(
      (row) => asked.includes(row.id),
    );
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

function put(roleIds: string[], proof?: string) {
  return PUT(
    new NextRequest(`http://localhost/api/settings/organization/groups/${GROUP}/roles`, {
      method: 'PUT',
      headers: {
        'content-type': 'application/json',
        ...(proof ? { [STEP_UP_TOKEN_HEADER]: proof } : {}),
      },
      body: JSON.stringify({ roleIds }),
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
  world.heldRoleIds = [];
  world.writes = [];
  mocks.resolveWorkspaceConsoleAccess.mockResolvedValue({
    userId: 'admin-1',
    organizationId: ORG,
    access: {
      role: 'admin',
      permissions: expandOrganizationPermissions([...ADMIN_PERMISSIONS, 'groups.manage']),
    },
  });
});

describe('PUT /api/settings/organization/groups/[groupId]/roles step-up', () => {
  describe('giving the group a role that carries administration', () => {
    it('refuses with no proof and writes nothing', async () => {
      await expectStepUpRefusal(await put([ADMIN_ROLE]));
    });

    it('refuses a proof bound to a different group', async () => {
      await expectStepUpRefusal(await put([ADMIN_ROLE], proofFor(OTHER_GROUP)));
    });

    it('refuses a proof for a different action', async () => {
      await expectStepUpRefusal(
        await put([ADMIN_ROLE], proofFor(GROUP, { action: 'api_credential.reveal' })),
      );
    });

    it('refuses a proof another administrator minted', async () => {
      await expectStepUpRefusal(
        await put([ADMIN_ROLE], proofFor(GROUP, { userId: 'other-admin' })),
      );
    });

    it('gives the role with a fresh proof for the group', async () => {
      const response = await put([ADMIN_ROLE], proofFor(GROUP));

      expect(response.status).toBe(200);
      expect(world.writes).toEqual(['insert into public.organization_group_roles']);
    });
  });

  it('refuses to take an administrative role away from the group with no proof', async () => {
    world.heldRoleIds = [ADMIN_ROLE];

    await expectStepUpRefusal(await put([]));
  });

  describe('a role that carries no administration', () => {
    it('is still given with no proof', async () => {
      const response = await put([MEMBER_ROLE]);

      expect(response.status).toBe(200);
      expect(world.writes).toEqual(['insert into public.organization_group_roles']);
    });

    it('still replaces another non-administrative role with no proof', async () => {
      world.heldRoleIds = [MEMBER_ROLE];

      expect((await put([])).status).toBe(200);
    });
  });

  it('asks nothing when the group already holds exactly these roles', async () => {
    world.heldRoleIds = [ADMIN_ROLE];

    const response = await put([ADMIN_ROLE]);

    expect(response.status).toBe(200);
    expect(world.writes).toEqual([]);
  });
});
