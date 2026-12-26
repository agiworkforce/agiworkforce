import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import type { OrganizationPermission } from '@agiworkforce/types';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type TeamAdminAccessModule = typeof import('@/app/api/settings/team/team-admin-access');

const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);

function isLoopbackDatabase(connectionString: string): boolean {
  try {
    return LOOPBACK_HOSTS.has(new URL(connectionString).hostname);
  } catch {
    return false;
  }
}

const live =
  process.env['AGI_TEST_LIVE_RLS_WRITE_PATHS'] === '1' && isLoopbackDatabase(liveDatabaseUrl);

const scope = vi.hoisted(() => ({
  db: null as DatabaseAdapter | null,
  serviceDb: null as DatabaseAdapter | null,
  userId: '',
  organizationId: null as string | null,
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: scope.db,
    userId: scope.userId,
    organizationId: scope.organizationId,
  })),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => scope.serviceDb),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<LoggerModule>()),
  logger: { debug: vi.fn(), error: vi.fn(), info: vi.fn(), warn: vi.fn() },
}));
// The audit trail is append-only, so rows written here could not be cleaned up.
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));
// The plan gate reads billing state this test does not seed; membership and permissions stay real.
vi.mock('@/app/api/settings/team/team-admin-access', async (importOriginal) => ({
  ...(await importOriginal<TeamAdminAccessModule>()),
  requireTeamAdminAccess: vi.fn(async () => undefined),
}));

const usage = await import('../usage-analytics/route');
const usageExport = await import('../usage-analytics/export/route');
const posture = await import('../posture/route');
const legalHolds = await import('../legal-holds/route');
const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');

const owner = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
scope.serviceDb = owner;

const seededUsers: string[] = [];
const seededOrganizations: string[] = [];

async function newUser(): Promise<string> {
  const userId = `qa-custom-role-${randomUUID()}`;
  seededUsers.push(userId);
  await owner!.execute('insert into public.profiles (id, email) values ($1, $2)', [
    userId,
    `${userId}@example.test`,
  ]);
  return userId;
}

async function newWorkspace(): Promise<{ organizationId: string; ownerId: string }> {
  const organizationId = randomUUID();
  const ownerId = await newUser();
  seededOrganizations.push(organizationId);
  await owner!.execute(
    `insert into public.organizations (id, name, slug, created_by, owner_user_id, licensed_seats)
     values ($1, 'QA custom roles', $2, $3, $3, 9)`,
    [organizationId, `qa-custom-role-${organizationId}`, ownerId],
  );
  await join(organizationId, ownerId, 'owner');
  return { organizationId, ownerId };
}

function join(organizationId: string, userId: string, role: 'owner' | 'member') {
  return owner!.execute(
    `insert into public.organization_members (organization_id, user_id, role, status)
     values ($1, $2, $3, 'active')`,
    [organizationId, userId, role],
  );
}

async function memberWith(
  organizationId: string,
  permissions: OrganizationPermission[],
): Promise<string> {
  const userId = await newUser();
  await join(organizationId, userId, 'member');
  const [role] = await owner!.query<{ id: string }>(
    `insert into public.organization_roles (organization_id, key, name, permissions)
     values ($1, $2, 'QA role', $3::text[]) returning id`,
    [organizationId, `qa_${randomUUID().slice(0, 8)}`, permissions],
  );
  await owner!.execute(
    `insert into public.organization_member_roles (organization_id, user_id, role_id)
     values ($1, $2, $3)`,
    [organizationId, userId, role!.id],
  );
  return userId;
}

function settledRequest(organizationId: string, userId: string, microusd: number) {
  return owner!.execute(
    `insert into public.managed_usage_requests
       (user_id, organization_id, idempotency_key, request_hash, provider, model,
        estimated_cost_cents, actual_cost_microusd, status, lease_token, lease_expires_at, usage)
     values ($1, $2, $3, repeat('a', 64), 'qa-provider', 'qa-model', 1, $4, 'completed', $3,
             now(), '{"inputTokens":10,"outputTokens":5}')`,
    [userId, organizationId, randomUUID(), microusd],
  );
}

function actAs(userId: string, organizationId: string): DatabaseAdapter {
  scope.db = createClaimedUserScopedDb(owner!, { userId, organizationId });
  scope.userId = userId;
  scope.organizationId = organizationId;
  return scope.db;
}

function read(handler: (request: NextRequest) => Promise<Response>, path: string) {
  return handler(new NextRequest(`https://app.test/api/settings/organization/${path}`));
}

const visibleRows = async (db: DatabaseAdapter, table: string, organizationId: string) => {
  const [row] = await db.query<{ count: number }>(
    `select count(*)::int as count from public.${table} where organization_id = $1::uuid`,
    [organizationId],
  );
  return row!.count;
};

afterEach(async () => {
  if (!live) return;
  const userIds = seededUsers.splice(0);
  const organizationIds = seededOrganizations.splice(0);
  scope.db = null;
  await owner!.execute(
    'delete from public.managed_usage_requests where user_id = any($1::text[])',
    [userIds],
  );
  await owner!.execute('delete from public.organizations where id = any($1::uuid[])', [
    organizationIds,
  ]);
  await owner!.execute('delete from public.profiles where id = any($1::text[])', [userIds]);
});

afterAll(async () => {
  await owner?.dispose();
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_RLS_WRITE_PATHS=1 and a loopback AGI_LIVE_DATABASE_URL pointing at a migrated Postgres.
describe.skipIf(!live)('what a custom role reads in the workspace console', () => {
  it('gives a billing reader the totals the owner sees, on screen and in the export', async () => {
    const { organizationId, ownerId } = await newWorkspace();
    const other = await newWorkspace();
    const reader = await memberWith(organizationId, ['billing.read']);
    await settledRequest(organizationId, ownerId, 4_000_000);
    await settledRequest(organizationId, ownerId, 2_000_000);
    await settledRequest(organizationId, reader, 1_000_000);
    await settledRequest(other.organizationId, other.ownerId, 9_000_000);

    const figures = async (userId: string) => {
      actAs(userId, organizationId);
      const page = await read(usage.GET, 'usage-analytics');
      const csv = await read(usageExport.GET, 'usage-analytics/export?dimension=member');
      expect([page.status, csv.status]).toEqual([200, 200]);
      const body = (await page.json()) as { usage: { totals: object; byMember: object[] } };
      return {
        totals: body.usage.totals,
        byMember: body.usage.byMember,
        csv: (await csv.text()).split('\n').filter((line) => !line.startsWith('#')),
      };
    };

    const asOwner = await figures(ownerId);
    expect(asOwner.totals).toMatchObject({ requests: 3 });
    expect(await figures(reader)).toEqual(asOwner);
  });

  it('refuses usage to a member without the billing permission', async () => {
    const { organizationId } = await newWorkspace();
    actAs(await memberWith(organizationId, ['audit.read']), organizationId);
    expect((await read(usage.GET, 'usage-analytics')).status).toBe(403);
    expect((await read(usageExport.GET, 'usage-analytics/export')).status).toBe(403);
  });

  it('gives an auditor the security overview the owner sees, and nobody else', async () => {
    const { organizationId, ownerId } = await newWorkspace();
    const auditor = await memberWith(organizationId, ['audit.read']);
    const billing = await memberWith(organizationId, ['billing.read']);
    await owner!.execute(
      `insert into public.sso_connections
         (organization_id, provider_type, domain, is_active, domain_verified_at,
          clerk_connection_id)
       values ($1, 'saml', $2, true, now(), $2)`,
      [organizationId, `${organizationId}.example.test`],
    );
    await owner!.execute(
      `insert into public.legal_holds (organization_id, name, scope, created_by_user_id)
       values ($1, 'Matter', 'organization', $2)`,
      [organizationId, ownerId],
    );

    const overview = async (userId: string) => {
      actAs(userId, organizationId);
      const response = await read(posture.GET, 'posture');
      if (response.status !== 200) return response.status;
      const body = (await response.json()) as { posture: { groups: object[] } };
      return body.posture.groups;
    };

    const asOwner = await overview(ownerId);
    expect(asOwner).toEqual(expect.any(Array));
    expect(await overview(auditor)).toEqual(asOwner);
    expect(await overview(billing)).toBe(403);
  });

  it('shows the legal holds to a role that may place them, and to no other workspace', async () => {
    const { organizationId, ownerId } = await newWorkspace();
    const other = await newWorkspace();
    const counsel = await memberWith(organizationId, ['content.govern']);
    await owner!.execute(
      `insert into public.legal_holds (organization_id, name, scope, created_by_user_id)
       values ($1, 'Matter', 'organization', $2), ($3, 'Not theirs', 'organization', $4)`,
      [organizationId, ownerId, other.organizationId, other.ownerId],
    );

    const db = actAs(counsel, organizationId);
    const response = await read(legalHolds.GET, 'legal-holds');
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ holds: [{ name: 'Matter' }] });
    expect(await visibleRows(db, 'legal_holds', other.organizationId)).toBe(0);
  });

  it('opens the audit destination and the key rotation record to the policy permissions only', async () => {
    const { organizationId, ownerId } = await newWorkspace();
    const manager = await memberWith(organizationId, ['policy.manage']);
    const viewer = await memberWith(organizationId, ['admin.policy.view']);
    const auditor = await memberWith(organizationId, ['audit.read']);
    await owner!.execute(
      `insert into public.organization_audit_destinations
         (organization_id, endpoint_url, secret_hash, secret_prefix, created_by_user_id)
       values ($1, 'https://siem.example.test', 'qa', '0123abcd', $2)`,
      [organizationId, ownerId],
    );
    await owner!.execute(
      `insert into public.organization_key_rewrap_runs
         (organization_id, from_key_version, to_key_version, started_by_user_id)
       values ($1, 'v1', 'v2', $2)`,
      [organizationId, ownerId],
    );

    const sees = async (userId: string) => {
      const db = actAs(userId, organizationId);
      return [
        await visibleRows(db, 'organization_audit_destinations', organizationId),
        await visibleRows(db, 'organization_key_rewrap_runs', organizationId),
      ];
    };
    expect(await sees(ownerId)).toEqual([1, 1]);
    expect(await sees(manager)).toEqual([1, 1]);
    expect(await sees(viewer)).toEqual([0, 1]);
    expect(await sees(auditor)).toEqual([0, 0]);
  });
});
