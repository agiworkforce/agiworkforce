import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { BUILT_IN_ORGANIZATION_ROLES, expandOrganizationPermissions } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));
process.env['CSRF_SECRET'] = 'custom-role-step-up-secret-long-enough';

const ROLE = '44444444-4444-4444-8444-444444444444';
const OTHER_ROLE = '55555555-5555-4555-8555-555555555555';
const ADMIN_ROLE = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const MEMBER_ROLE = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const ADMIN_PERMISSIONS = [...BUILT_IN_ORGANIZATION_ROLES.admin.permissions];
const MEMBER_PERMISSIONS = [...BUILT_IN_ORGANIZATION_ROLES.member.permissions];

const world = vi.hoisted(() => ({
  permissions: [] as string[],
  holders: 0,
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
vi.mock('@/lib/server/workspace-revision', () => ({
  assertWorkspaceRevisionUnchanged: vi.fn(async () => undefined),
  readExpectedWorkspaceRevision: vi.fn(() => null),
  readWorkspaceRevision: vi.fn(async () => 1),
  withWorkspaceRevisionHeaders: (response: Response) => response,
}));

function roleRow(id: string, permissions: string[], holders = 0) {
  return {
    id,
    organization_id: id === ROLE ? '11111111-1111-4111-8111-111111111111' : null,
    key: id,
    name: id,
    description: null,
    permissions,
    version: 1,
    member_count: holders,
    group_count: 0,
  };
}

function record(sql: string) {
  if (/^\s*(insert|delete|update)/i.test(sql)) {
    world.writes.push(sql.trim().split(/\s+/).slice(0, 3).join(' '));
  }
}

function query(sql: string, params: unknown[] = []): unknown[] {
  record(sql);
  if (/any\(\$1::uuid\[\]\)/.test(sql)) {
    const asked = params[0] as string[];
    return [
      roleRow(ADMIN_ROLE, ADMIN_PERMISSIONS),
      roleRow(MEMBER_ROLE, MEMBER_PERMISSIONS),
    ].filter((row) => asked.includes(row.id));
  }
  if (/^\s*update public\.organization_roles/.test(sql)) {
    return [roleRow(ROLE, params[4] as string[], 0)];
  }
  if (/from public\.organization_roles/.test(sql)) {
    return [roleRow(ROLE, world.permissions, world.holders)];
  }
  return [];
}

const adapter = {
  query: async (sql: string, params?: unknown[]) => query(sql, params),
  execute: async (sql: string) => {
    record(sql);
    return 0;
  },
  transaction: async (callback: (tx: unknown) => Promise<unknown>) => callback(adapter),
};
vi.mock('@/lib/server/neon-db', () => ({ getNeonDb: () => adapter }));

import { DELETE, PATCH } from '../route';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant, resetStepUpSigningKeyCache } from '@/lib/server/step-up/grant-token';

type SecurityAuditModule = typeof import('@/lib/security-audit');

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

function headers(proof?: string) {
  return {
    'content-type': 'application/json',
    ...(proof ? { [STEP_UP_TOKEN_HEADER]: proof } : {}),
  };
}

function patch(permissions: string[], proof?: string) {
  return PATCH(
    new NextRequest(`http://localhost/api/settings/organization/roles/${ROLE}`, {
      method: 'PATCH',
      headers: headers(proof),
      body: JSON.stringify({ name: 'Support lead', permissions }),
    }),
    { params: Promise.resolve({ roleId: ROLE }) },
  );
}

function remove(reassignToRoleId?: string, proof?: string) {
  const query = reassignToRoleId ? `?reassignToRoleId=${reassignToRoleId}` : '';
  return DELETE(
    new NextRequest(`http://localhost/api/settings/organization/roles/${ROLE}${query}`, {
      method: 'DELETE',
      headers: headers(proof),
    }),
    { params: Promise.resolve({ roleId: ROLE }) },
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
  world.permissions = MEMBER_PERMISSIONS;
  world.holders = 3;
  world.writes = [];
  mocks.requireWorkspaceConsolePermission.mockResolvedValue({
    db: adapter,
    userId: 'admin-1',
    organizationId: '11111111-1111-4111-8111-111111111111',
    access: { role: 'admin', permissions: expandOrganizationPermissions(ADMIN_PERMISSIONS) },
  });
});

describe('PATCH /api/settings/organization/roles/[roleId] step-up', () => {
  describe('an edit that gives the role administration', () => {
    it('refuses with no proof and writes nothing', async () => {
      await expectStepUpRefusal(await patch(ADMIN_PERMISSIONS));
    });

    it('refuses a proof bound to a different role', async () => {
      await expectStepUpRefusal(await patch(ADMIN_PERMISSIONS, proofFor(OTHER_ROLE)));
    });

    it('refuses a proof for a different action', async () => {
      await expectStepUpRefusal(
        await patch(ADMIN_PERMISSIONS, proofFor(ROLE, { action: 'api_credential.reveal' })),
      );
    });

    it('refuses a proof another administrator minted', async () => {
      await expectStepUpRefusal(
        await patch(ADMIN_PERMISSIONS, proofFor(ROLE, { userId: 'other-admin' })),
      );
    });

    it('saves the role with a fresh proof for it', async () => {
      const response = await patch(ADMIN_PERMISSIONS, proofFor(ROLE));

      expect(response.status).toBe(200);
      expect(world.writes).toEqual(['update public.organization_roles set']);
    });
  });

  it('refuses an edit that takes administration away from a role its holders use', async () => {
    world.permissions = ADMIN_PERMISSIONS;

    await expectStepUpRefusal(await patch(MEMBER_PERMISSIONS));
  });

  it('still saves an edit between non-administrative permission sets with no proof', async () => {
    const response = await patch(MEMBER_PERMISSIONS.slice(0, 1));

    expect(response.status).toBe(200);
    expect(world.writes).toEqual(['update public.organization_roles set']);
  });

  it('still saves an administrative edit to a role nobody holds yet with no proof', async () => {
    world.holders = 0;

    expect((await patch(ADMIN_PERMISSIONS)).status).toBe(200);
  });
});

describe('DELETE /api/settings/organization/roles/[roleId] step-up', () => {
  describe('a role that carries administration', () => {
    beforeEach(() => {
      world.permissions = ADMIN_PERMISSIONS;
    });

    it('refuses to delete it with no proof', async () => {
      await expectStepUpRefusal(await remove(MEMBER_ROLE));
    });

    it('refuses a proof bound to a different role', async () => {
      await expectStepUpRefusal(await remove(MEMBER_ROLE, proofFor(OTHER_ROLE)));
    });

    it('refuses a proof for a different action', async () => {
      await expectStepUpRefusal(
        await remove(MEMBER_ROLE, proofFor(ROLE, { action: 'api_credential.reveal' })),
      );
    });

    it('deletes it with a fresh proof for the role', async () => {
      const response = await remove(MEMBER_ROLE, proofFor(ROLE));

      expect(response.status).toBe(200);
      expect(world.writes).toContain('delete from public.organization_roles');
    });
  });

  it('refuses to move holders onto an administrative replacement with no proof', async () => {
    await expectStepUpRefusal(await remove(ADMIN_ROLE));
  });

  it('still deletes a non-administrative role onto a non-administrative one with no proof', async () => {
    const response = await remove(MEMBER_ROLE);

    expect(response.status).toBe(200);
    expect(world.writes).toContain('delete from public.organization_roles');
  });
});
