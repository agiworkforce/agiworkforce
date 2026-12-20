import { randomBytes, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import type { IdentitySession } from '@agiworkforce/identity';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type OrgEntitlementsModule = typeof import('@/lib/services/org-entitlements');
type IdentityModule = typeof import('@/lib/server/identity');
type AccountActivityNotificationsModule =
  typeof import('@/lib/services/account-activity-notifications');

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
  sessions: new Map<string, IdentitySession>(),
}));
const spies = vi.hoisted(() => ({
  recordAuditEvent: vi.fn(async () => undefined),
  logSecurityEvent: vi.fn(async () => undefined),
  notifyAccountCompromiseContained: vi.fn(async () => undefined),
  notifyIdentitySecurityEvent: vi.fn(async () => undefined),
  revokeSession: vi.fn(async () => undefined),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: scope.db,
    userId: scope.userId,
    organizationId: null,
  })),
}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => scope.serviceDb),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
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
  recordAuditEvent: spies.recordAuditEvent,
  logSecurityEvent: spies.logSecurityEvent,
}));
// Notices fan out to mail and push; what they send is not this test's subject.
vi.mock('@/lib/services/account-activity-notifications', async (importOriginal) => ({
  ...(await importOriginal<AccountActivityNotificationsModule>()),
  notifyAccountCompromiseContained: spies.notifyAccountCompromiseContained,
  notifyIdentitySecurityEvent: spies.notifyIdentitySecurityEvent,
}));
// The plan comes from the billing provider's subscription rows; the gate is not this test's subject.
vi.mock('@/lib/services/org-entitlements', async (importOriginal) => ({
  ...(await importOriginal<OrgEntitlementsModule>()),
  resolveOrganizationEntitlementPlan: vi.fn(async () => 'enterprise'),
}));
// The identity provider is the hosted sign-in service; each seeded person holds one live session.
vi.mock('@/lib/server/identity', async (importOriginal) => {
  const identity = {
    listUserSessions: vi.fn(async (userId: string) => {
      const session = scope.sessions.get(userId);
      return { sessions: session ? [session] : [], totalCount: session ? 1 : 0 };
    }),
    revokeSession: spies.revokeSession,
  };
  return { ...(await importOriginal<IdentityModule>()), getIdentityProvider: () => identity };
});

const { PATCH } = await import('../route');
const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');

/** Seeds and reads back as the database owner, past row security, the way an operator would. */
const owner = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
/** Configured as production configures its row-security pool in rls-db.ts. */
const rlsPool = live
  ? new PostgresDatabaseAdapter({
      connectionString: liveDatabaseUrl,
      unsafeAllowUnverifiedJwtSubject: true,
    })
  : null;
scope.serviceDb = owner;

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

/** The cookie path: requireDirectorySyncAdmin asks for no organization, so the claim is null. */
function cookieSessionDb(userId: string): DatabaseAdapter {
  return rlsPool!.withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`).withOrg(null);
}

/** The API-key path: the service connection narrowed to the claimed user. */
function apiKeyDb(userId: string): DatabaseAdapter {
  return createClaimedUserScopedDb(owner!, { userId, organizationId: null });
}

const hex64 = () => randomBytes(32).toString('hex');

interface World {
  organizationId: string;
  ownerId: string;
  memberId: string;
  groupId: string;
}

const worlds: World[] = [];

async function newProfile(): Promise<string> {
  const userId = `qa-wave3-${randomUUID()}`;
  await owner!.execute('insert into public.profiles (id, email) values ($1, $2)', [
    userId,
    `${userId}@example.test`,
  ]);
  return userId;
}

/**
 * An organization whose owner maps a directory group that holds one member. When the member is
 * deactivated at the directory, reconciling the group ends their membership; they hold one
 * credential of each kind the workspace issued, and their recorded workspace is this one.
 */
async function seedWorld(memberActiveAtDirectory: boolean): Promise<World> {
  const ownerId = await newProfile();
  const memberId = await newProfile();
  const [org] = await owner!.query<{ id: string }>(
    'insert into public.organizations (name, slug, licensed_seats) values ($1, $1, 5) returning id',
    [`qa-wave3-${randomUUID()}`],
  );
  const organizationId = org!.id;
  const world: World = { organizationId, ownerId, memberId, groupId: '' };
  worlds.push(world);

  await owner!.execute(
    `insert into public.organization_members (organization_id, user_id, role, status)
     values ($1, $2, 'owner', 'active'), ($1, $3, 'member', 'active')`,
    [organizationId, ownerId, memberId],
  );
  const [connection] = await owner!.query<{ id: string }>(
    `insert into public.directory_sync_connections (organization_id, provider, directory_id)
     values ($1, 'generic_scim', 'qa-wave3-directory') returning id`,
    [organizationId],
  );
  const [scimUser] = await owner!.query<{ id: string }>(
    `insert into public.scim_provisioned_users
       (connection_id, organization_id, user_name, email, active, linked_user_id, linked_at)
     values ($1, $2, $3, $3, $4, $5, now()) returning id`,
    [connection!.id, organizationId, `${memberId}@example.test`, memberActiveAtDirectory, memberId],
  );
  const [group] = await owner!.query<{ id: string }>(
    `insert into public.scim_groups (connection_id, organization_id, display_name, source)
     values ($1, $2, 'Engineering', 'directory') returning id`,
    [connection!.id, organizationId],
  );
  world.groupId = group!.id;
  await owner!.execute(
    `insert into public.scim_group_members (group_id, scim_user_id, organization_id)
     values ($1, $2, $3)`,
    [group!.id, scimUser!.id, organizationId],
  );

  await owner!.execute(
    `insert into public.user_settings (user_id, server_version, settings)
     values ($1, 1, jsonb_build_object('workspace', jsonb_build_object('activeOrganizationId', $2::text)))`,
    [memberId, organizationId],
  );
  await owner!.execute(
    `insert into public.mobile_intent_tokens (user_id, organization_id, install_id, token_hash)
     values ($1, $2, 'qa-wave3-install', $3)`,
    [memberId, organizationId, hex64()],
  );
  await owner!.execute(
    `insert into public.api_keys (user_id, organization_id, name, key_hash, key_prefix)
     values ($1, $2, 'qa-wave3-key', $3, 'qa-wave3')`,
    [memberId, organizationId, hex64()],
  );
  await owner!.execute(
    `insert into public.device_refresh_tokens
       (family_id, user_id, organization_id, token_hash, expires_at)
     values ($1, $2, $3, $4, now() + interval '30 days')`,
    [randomUUID(), memberId, organizationId, hex64()],
  );

  scope.sessions.set(memberId, {
    id: `sess_${randomUUID()}`,
    userId: memberId,
    status: 'active',
    createdAt: Date.now(),
    lastActiveAt: Date.now(),
    expireAt: null,
    latestActivity: null,
  });
  return world;
}

async function actAs(userId: string, db: DatabaseAdapter): Promise<void> {
  const [session] = await db.query<{ role: string; subject: string }>(
    `select current_user as role, current_setting('request.jwt.claim.sub', true) as subject`,
  );
  expect(session).toEqual({ role: 'app_rls', subject: userId });
  scope.db = db;
  scope.userId = userId;
}

function mapGroup(world: World, mappedRole: string): Promise<Response> {
  return PATCH(
    new NextRequest('https://agiworkforce.com/api/admin/directory-sync/groups', {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        groupId: world.groupId,
        mappedRole,
        organizationId: world.organizationId,
      }),
    }),
  );
}

async function mappingEvents(organizationId: string): Promise<Array<Record<string, unknown>>> {
  const rows = await owner!.query<{ payload: Record<string, unknown> }>(
    `select raw_payload as payload from public.directory_sync_events
      where organization_id = $1 and event_type = 'group.role_mapping_changed'`,
    [organizationId],
  );
  return rows.map((row) => row.payload);
}

interface MemberCredentials {
  member: boolean;
  mobileIntentLive: number;
  apiKeysLive: number;
  deviceRefreshLive: number;
}

async function memberCredentials(world: World): Promise<MemberCredentials> {
  const [row] = await owner!.query<MemberCredentials>(
    `select exists (select 1 from public.organization_members
                     where organization_id = $2 and user_id = $1) as member,
            (select count(*)::int from public.mobile_intent_tokens
              where user_id = $1 and revoked_at is null) as "mobileIntentLive",
            (select count(*)::int from public.api_keys
              where user_id = $1 and revoked_at is null) as "apiKeysLive",
            (select count(*)::int from public.device_refresh_tokens
              where user_id = $1 and revoked_at is null) as "deviceRefreshLive"`,
    [world.memberId, world.organizationId],
  );
  return row!;
}

async function leftovers(userIds: string[], organizationIds: string[]): Promise<number> {
  const [row] = await owner!.query<{ count: number }>(
    `select (select count(*) from public.organizations where id = any($2::uuid[]))
          + (select count(*) from public.directory_sync_events
              where organization_id = any($2::uuid[]))
          + (select count(*) from public.device_refresh_tokens where user_id = any($1::text[]))
          + (select count(*) from public.device_refresh_token_families
              where user_id = any($1::text[]))
          + (select count(*) from public.identity_risk_observations
              where user_id = any($1::text[]))
          + (select count(*) from public.user_settings where user_id = any($1::text[]))
          + (select count(*) from public.profiles where id = any($1::text[]))
          as count`,
    [userIds, organizationIds],
  );
  return Number(row?.count ?? -1);
}

afterEach(async () => {
  if (!live) return;
  const done = worlds.splice(0);
  const userIds = done.flatMap((world) => [world.ownerId, world.memberId]);
  const organizationIds = done.map((world) => world.organizationId);
  scope.db = null;
  scope.sessions.clear();
  for (const spy of Object.values(spies)) spy.mockClear();
  try {
    await owner!.execute(
      'delete from public.directory_sync_events where organization_id = any($1::uuid[])',
      [organizationIds],
    );
    await owner!.execute(
      'delete from public.device_refresh_tokens where user_id = any($1::text[])',
      [userIds],
    );
    await owner!.execute(
      'delete from public.device_refresh_token_families where user_id = any($1::text[])',
      [userIds],
    );
    await owner!.execute(
      'delete from public.identity_risk_observations where user_id = any($1::text[])',
      [userIds],
    );
    await owner!.execute('delete from public.user_settings where user_id = any($1::text[])', [
      userIds,
    ]);
    await owner!.execute('delete from public.organizations where id = any($1::uuid[])', [
      organizationIds,
    ]);
    await owner!.execute('delete from public.profiles where id = any($1::text[])', [userIds]);
  } finally {
    expect(await leftovers(userIds, organizationIds)).toBe(0);
  }
});

afterAll(async () => {
  await rlsPool?.dispose();
  await owner?.dispose();
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_RLS_WRITE_PATHS=1 and a loopback AGI_LIVE_DATABASE_URL pointing at a migrated Postgres.
describe.skipIf(!live)('directory group role mapping on the restricted connection', () => {
  it.each([
    ['a signed-in session', cookieSessionDb],
    ['an API key', apiKeyDb],
  ])('records the mapping change in the directory log through %s', async (_path, scopedDb) => {
    const world = await seedWorld(true);

    await actAs(world.ownerId, scopedDb(world.ownerId));
    const response = await mapGroup(world, 'viewer');

    expect(response.status).toBe(200);
    expect(await mappingEvents(world.organizationId)).toEqual([
      expect.objectContaining({
        scimGroupId: world.groupId,
        previousRole: null,
        mappedRole: 'viewer',
        membersReconciled: 1,
        membershipsRevoked: 0,
      }),
    ]);
  });

  it.each([
    ['a signed-in session', cookieSessionDb],
    ['an API key', apiKeyDb],
  ])(
    'revokes what the workspace issued to a member the mapping removes, through %s',
    async (_path, scopedDb) => {
      const world = await seedWorld(false);
      expect(await memberCredentials(world)).toEqual({
        member: true,
        mobileIntentLive: 1,
        apiKeysLive: 1,
        deviceRefreshLive: 1,
      });

      await actAs(world.ownerId, scopedDb(world.ownerId));
      const response = await mapGroup(world, 'viewer');

      expect(response.status).toBe(200);
      expect(await memberCredentials(world)).toEqual({
        member: false,
        mobileIntentLive: 0,
        apiKeysLive: 0,
        deviceRefreshLive: 0,
      });
      expect(spies.revokeSession).toHaveBeenCalledWith(scope.sessions.get(world.memberId)!.id);
      expect(await mappingEvents(world.organizationId)).toEqual([
        expect.objectContaining({
          membershipsRevoked: 1,
          credentialsRevoked: true,
          revocationWarnings: [],
        }),
      ]);
    },
  );
});
