import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
process.env['CSRF_SECRET'] = 'directory-mapping-step-up-secret-long-enough';

vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  withRateLimit: vi.fn(async () => null),
}));

vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  requireCsrfToken: vi.fn(async () => null),
}));

vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  logSecurityEvent: vi.fn(async () => undefined),
  recordAuditEvent: vi.fn(async () => undefined),
}));

vi.mock('@/lib/services/org-entitlements', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  resolveOrganizationEntitlementPlan: vi.fn(async () => 'enterprise'),
}));

const { getDb } = vi.hoisted(() => ({ getDb: { current: null as unknown } }));

vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getUserScopedDb: async () => ({ db: getDb.current, userId: 'owner-user', organizationId: null }),
}));

vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  getIdentityProvider: () => ({}),
}));

type DeprovisionInput = { userId: string; organizationId: string };
const { deprovisionMember } = vi.hoisted(() => ({
  deprovisionMember: vi.fn(async (_db: unknown, _identity: unknown, _input: DeprovisionInput) => ({
    errors: [] as string[],
    sessionsRevoked: 0,
  })),
}));

vi.mock('@/lib/services/deprovision-service', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  deprovisionMember,
}));

import { createFakeScimDb, type FakeScimDbState } from '@/app/api/scim/v2/__tests__/fake-scim-db';
import { PATCH } from '../route';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant, resetStepUpSigningKeyCache } from '@/lib/server/step-up/grant-token';

const ORG = '11111111-1111-4111-8111-111111111111';
const CONNECTION = '22222222-2222-4222-8222-222222222222';
const GROUP = '33333333-3333-4333-8333-333333333333';
const SCIM_USER = '44444444-4444-4444-8444-444444444444';
const OWNER = 'owner-user';
const LEAVER = 'clerk_ada';
const OTHER_GROUP = '66666666-6666-4666-8666-666666666666';

function norm(sql: string): string {
  return sql.replace(/\s+/gu, ' ').trim().toLowerCase();
}

function world(options: { memberRole: string; mappedRole: string | null }) {
  const { adapter, state } = createFakeScimDb({
    scim_provisioned_users: [
      {
        id: SCIM_USER,
        connection_id: CONNECTION,
        organization_id: ORG,
        external_id: null,
        user_name: 'ada@example.com',
        email: 'ada@example.com',
        given_name: null,
        family_name: null,
        display_name: null,
        active: true,
        linked_user_id: LEAVER,
        linked_at: '2026-02-01T00:00:00.000Z',
        raw_attributes: null,
        version: 1,
        created_at: '2026-02-01T00:00:00.000Z',
        updated_at: '2026-02-01T00:00:00.000Z',
      },
    ],
    scim_groups: [
      {
        id: GROUP,
        connection_id: CONNECTION,
        organization_id: ORG,
        external_id: null,
        display_name: 'Engineering',
        mapped_role: options.mappedRole,
        version: 1,
        created_at: '2026-02-01T00:00:00.000Z',
        updated_at: '2026-02-01T00:00:00.000Z',
      },
    ],
    scim_group_members: [{ group_id: GROUP, scim_user_id: SCIM_USER, organization_id: ORG }],
    sso_connections: [
      {
        id: '55555555-5555-4555-8555-555555555555',
        organization_id: ORG,
        domain: 'example.com',
        domain_verified_at: '2026-01-01T00:00:00.000Z',
      },
    ],
    organization_members: [
      { organization_id: ORG, user_id: OWNER, role: 'owner', provisioning_source: 'manual' },
      {
        organization_id: ORG,
        user_id: LEAVER,
        role: options.memberRole,
        provisioning_source: 'manual',
      },
    ],
  });

  const groupRow = () => state.scim_groups.find((row) => row['id'] === GROUP)!;
  const routeDb = {
    ...adapter,
    query: async <T>(sql: string, params: unknown[] = []): Promise<T[]> => {
      const q = norm(sql);
      if (q.startsWith('select id, connection_id, display_name, mapped_role from scim_groups')) {
        return (params[0] === GROUP && params[1] === ORG ? [{ ...groupRow() }] : []) as T[];
      }
      if (q.startsWith('select g.id, g.connection_id, g.external_id')) {
        return [{ ...groupRow(), member_count: state.scim_group_members.length }] as T[];
      }
      return adapter.query<T>(sql, params);
    },
    execute: async (sql: string, params: unknown[] = []): Promise<number> => {
      if (norm(sql).startsWith('update scim_groups set mapped_role')) {
        groupRow()['mapped_role'] = params[2];
        return 1;
      }
      return adapter.execute(sql, params);
    },
  };
  routeDb.transaction = async <T>(fn: (tx: unknown) => Promise<T>): Promise<T> => fn(routeDb);
  getDb.current = routeDb;
  return state;
}

function proofFor(
  resourceId: string,
  options: {
    userId?: string;
    action?: 'organization.admin_access_change' | 'api_credential.reveal';
  } = {},
): string {
  return createStepUpGrant({
    userId: options.userId ?? OWNER,
    action: options.action ?? 'organization.admin_access_change',
    resourceId,
    method: 'second_factor',
  }).token;
}

function changeMapping(mappedRole: string | null, proof?: string) {
  return PATCH(
    new Request('https://app.example.com/api/admin/directory-sync/groups', {
      method: 'PATCH',
      headers: {
        'content-type': 'application/json',
        ...(proof ? { [STEP_UP_TOKEN_HEADER]: proof } : {}),
      },
      body: JSON.stringify({ groupId: GROUP, mappedRole, organizationId: ORG }),
    }) as never,
  );
}

function roleOf(state: FakeScimDbState, userId: string): unknown {
  return state.organization_members.find((row) => row['user_id'] === userId)?.['role'];
}

function mappedRoleOf(state: FakeScimDbState): unknown {
  return state.scim_groups.find((row) => row['id'] === GROUP)?.['mapped_role'];
}

async function expectStepUpRefusal(response: Response, state: FakeScimDbState, before: unknown) {
  expect(response.status).toBe(403);
  const body = (await response.json()) as {
    error: { code: string; details?: { action?: string } };
  };
  expect(body.error.code).toBe('STEP_UP_REQUIRED');
  expect(body.error.details?.action).toBe('organization.admin_access_change');
  expect(mappedRoleOf(state)).toBe(before);
}

beforeEach(() => {
  vi.clearAllMocks();
  resetStepUpSigningKeyCache();
});

describe('PATCH /api/admin/directory-sync/groups step-up for a mapping that touches administration', () => {
  describe('mapping a group to admin', () => {
    it('refuses with no proof and changes neither the mapping nor any role', async () => {
      const state = world({ memberRole: 'member', mappedRole: null });

      await expectStepUpRefusal(await changeMapping('admin'), state, null);
      expect(roleOf(state, LEAVER)).toBe('member');
    });

    it('refuses a proof bound to a different group', async () => {
      const state = world({ memberRole: 'member', mappedRole: null });

      await expectStepUpRefusal(await changeMapping('admin', proofFor(OTHER_GROUP)), state, null);
    });

    it('refuses a proof for a different action', async () => {
      const state = world({ memberRole: 'member', mappedRole: null });

      await expectStepUpRefusal(
        await changeMapping('admin', proofFor(GROUP, { action: 'api_credential.reveal' })),
        state,
        null,
      );
    });

    it('refuses a proof another administrator minted', async () => {
      const state = world({ memberRole: 'member', mappedRole: null });

      await expectStepUpRefusal(
        await changeMapping('admin', proofFor(GROUP, { userId: 'other-owner' })),
        state,
        null,
      );
    });

    it('maps the group and promotes its members with a fresh proof for the group', async () => {
      const state = world({ memberRole: 'member', mappedRole: null });

      const response = await changeMapping('admin', proofFor(GROUP));

      expect(response.status).toBe(200);
      expect(mappedRoleOf(state)).toBe('admin');
      expect(roleOf(state, LEAVER)).toBe('admin');
    });
  });

  it('refuses to take the admin mapping away from a group with no proof', async () => {
    const state = world({ memberRole: 'admin', mappedRole: 'admin' });

    await expectStepUpRefusal(await changeMapping(null), state, 'admin');
  });

  it('refuses a lower mapping that would demote an administrator in the group', async () => {
    const state = world({ memberRole: 'admin', mappedRole: null });

    await expectStepUpRefusal(await changeMapping('viewer'), state, null);
    expect(roleOf(state, LEAVER)).toBe('admin');
  });

  it('still changes a mapping between non-administrative roles with no proof', async () => {
    const state = world({ memberRole: 'member', mappedRole: 'member' });

    const response = await changeMapping('viewer');

    expect(response.status).toBe(200);
    expect(mappedRoleOf(state)).toBe('viewer');
    expect(roleOf(state, LEAVER)).toBe('viewer');
  });
});
