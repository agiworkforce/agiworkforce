import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type CsrfModule = typeof import('@/lib/csrf');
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
const audit = vi.hoisted(() => ({ recordAuditEvent: vi.fn(async () => undefined) }));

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
  recordAuditEvent: audit.recordAuditEvent,
}));
// The plan gate reads entitlements from billing state this test does not seed;
// membership and the billing.contracts.manage permission stay real.
vi.mock('@/app/api/settings/team/team-admin-access', async (importOriginal) => ({
  ...(await importOriginal<TeamAdminAccessModule>()),
  requireTeamAdminAccess: vi.fn(async () => undefined),
}));

const { POST } = await import('./route');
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

/** The cookie path: the session token's `sub` becomes the row-security subject. */
function cookieSessionDb(userId: string, organizationId: string): DatabaseAdapter {
  return rlsPool!
    .withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`)
    .withOrg(organizationId);
}

/** The API-key path: the service connection narrowed to the claimed user. */
function apiKeyDb(userId: string, organizationId: string): DatabaseAdapter {
  return createClaimedUserScopedDb(owner!, { userId, organizationId });
}

const seededUsers: string[] = [];
const seededOrganizations: string[] = [];

async function newUser(): Promise<string> {
  const userId = `qa-rls-write-${randomUUID()}`;
  seededUsers.push(userId);
  await owner!.execute('insert into public.profiles (id, email) values ($1, $2)', [
    userId,
    `${userId}@example.test`,
  ]);
  return userId;
}

async function newWorkspace(ownerUserId: string): Promise<string> {
  const organizationId = randomUUID();
  seededOrganizations.push(organizationId);
  await owner!.execute(
    `insert into public.organizations (id, name, slug, created_by, owner_user_id, licensed_seats)
     values ($1, 'QA contract workspace', $2, $3, $3, 5)`,
    [organizationId, `qa-rls-write-${organizationId}`, ownerUserId],
  );
  await addMember(organizationId, ownerUserId, 'owner');
  return organizationId;
}

async function addMember(
  organizationId: string,
  userId: string,
  role: 'owner' | 'member',
): Promise<void> {
  await owner!.execute(
    `insert into public.organization_members (organization_id, user_id, role, status)
     values ($1, $2, $3, 'active')`,
    [organizationId, userId, role],
  );
}

async function seedExecutedAgreement(organizationId: string): Promise<string> {
  const [row] = await owner!.query<{ id: string }>(
    `insert into public.organization_commercial_agreements
       (organization_id, version, status, order_form_reference, signature_provider, signed_at,
        customer_legal_entity, committed_seats, billing_cadence, contract_term_start,
        contract_term_end, payment_terms_days, payment_method_policy, tax_exempt_status)
     values ($1, 1, 'executed', 'OF-QA-1', 'docusign', now() - interval '30 days',
             'QA Contract Inc', 10, 'annual', current_date - 30, current_date + 300, 30,
             'invoice_ach_wire', 'none')
     returning id`,
    [organizationId],
  );
  return row!.id;
}

interface StoredAgreement {
  terminated: boolean;
  reason: string | null;
}

async function readAgreement(agreementId: string): Promise<StoredAgreement | undefined> {
  const [row] = await owner!.query<StoredAgreement>(
    `select terminated_at is not null as terminated, termination_reason as reason
       from public.organization_commercial_agreements
      where id = $1`,
    [agreementId],
  );
  return row;
}

/** Binds the route to `db` and answers how many of the workspace's agreements it can see. */
async function actAs(userId: string, organizationId: string, db: DatabaseAdapter): Promise<number> {
  const [session] = await db.query<{ role: string; subject: string; visible: number }>(
    `select current_user as role,
            current_setting('request.jwt.claim.sub', true) as subject,
            (select count(*)::int from public.organization_commercial_agreements
              where organization_id = $1::uuid) as visible`,
    [organizationId],
  );
  expect(session).toMatchObject({ role: 'app_rls', subject: userId });
  scope.db = db;
  scope.userId = userId;
  scope.organizationId = organizationId;
  return session!.visible;
}

function terminate(reason: string): Promise<Response> {
  return POST(
    new NextRequest('https://agiworkforce.com/api/settings/organization/billing-contract', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'terminate', reason }),
    }),
  );
}

async function leftovers(userIds: string[], organizationIds: string[]): Promise<number> {
  const [row] = await owner!.query<{ count: number }>(
    `select (select count(*) from public.organizations where id = any($2::uuid[]))
          + (select count(*) from public.organization_commercial_agreements
              where organization_id = any($2::uuid[]))
          + (select count(*) from public.organization_members where user_id = any($1::text[]))
          + (select count(*) from public.profiles where id = any($1::text[]))
          as count`,
    [userIds, organizationIds],
  );
  return Number(row?.count ?? -1);
}

afterEach(async () => {
  if (!live) return;
  const userIds = seededUsers.splice(0);
  const organizationIds = seededOrganizations.splice(0);
  scope.db = null;
  audit.recordAuditEvent.mockClear();
  try {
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
describe.skipIf(!live)('terminating a commercial agreement on the restricted connection', () => {
  it.each([
    ['a signed-in session', cookieSessionDb],
    ['an API key', apiKeyDb],
  ])('ends the agreement for a contract manager through %s', async (_path, scopedDb) => {
    const userId = await newUser();
    const organizationId = await newWorkspace(userId);
    const agreementId = await seedExecutedAgreement(organizationId);

    expect(await actAs(userId, organizationId, scopedDb(userId, organizationId))).toBe(1);
    const response = await terminate('moved to a reseller');

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      agreement: { state: 'terminated', inForce: false },
    });
    expect(await readAgreement(agreementId)).toEqual({
      terminated: true,
      reason: 'moved to a reseller',
    });
    expect(audit.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId,
        userId,
        detail: expect.objectContaining({ reason: 'commercial_agreement_terminated' }),
      }),
    );
  });

  it('refuses a member without the contract permission and leaves the agreement in force', async () => {
    const ownerId = await newUser();
    const memberId = await newUser();
    const organizationId = await newWorkspace(ownerId);
    await addMember(organizationId, memberId, 'member');
    const agreementId = await seedExecutedAgreement(organizationId);

    await actAs(memberId, organizationId, cookieSessionDb(memberId, organizationId));
    const response = await terminate('not mine to end');

    expect(response.status).toBe(403);
    expect(await readAgreement(agreementId)).toEqual({ terminated: false, reason: null });
    expect(audit.recordAuditEvent).not.toHaveBeenCalled();
  });

  it("leaves another workspace's agreement in force", async () => {
    const userId = await newUser();
    const otherOwnerId = await newUser();
    const organizationId = await newWorkspace(userId);
    const otherOrganizationId = await newWorkspace(otherOwnerId);
    const agreementId = await seedExecutedAgreement(organizationId);
    const otherAgreementId = await seedExecutedAgreement(otherOrganizationId);

    expect(await actAs(userId, organizationId, cookieSessionDb(userId, organizationId))).toBe(1);
    const response = await terminate('ours only');

    expect(response.status).toBe(200);
    expect(await readAgreement(agreementId)).toMatchObject({ terminated: true });
    expect(await readAgreement(otherAgreementId)).toEqual({ terminated: false, reason: null });
  });
});
