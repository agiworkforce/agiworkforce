import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { ENTERPRISE_SSO_COMING_SOON_CODE, enterpriseSsoReleased } from '@agiworkforce/types';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type ApiAuthModule = typeof import('@/lib/api-auth');
type StepUpAuthModule = typeof import('@/lib/server/step-up-auth');
type OrgEntitlementsModule = typeof import('@/lib/services/org-entitlements');
type DomainVerificationModule = typeof import('@/lib/server/sso/domain-verification');
type ClerkConnectionsModule = typeof import('@/lib/server/sso/clerk-enterprise-connections');
type NoticesModule = typeof import('@/lib/services/account-activity-notifications');

const scope = vi.hoisted(() => ({
  owner: null as DatabaseAdapter | null,
  db: null as DatabaseAdapter | null,
  userId: '',
}));
const verifyDomainOwnership = vi.hoisted(() => vi.fn());
const provisionConnection = vi.hoisted(() => vi.fn());

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => scope.owner),
}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: scope.db,
    userId: scope.userId,
    organizationId: null,
  })),
}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: vi.fn(async () => ({ userId: scope.userId })),
}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/server/step-up-auth', async (importOriginal) => ({
  ...(await importOriginal<StepUpAuthModule>()),
  requireStepUp: vi.fn(async () => undefined),
}));
// The audit trail is append-only, so rows written here could not be cleaned up.
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
  logSecurityEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/services/account-activity-notifications', async (importOriginal) => ({
  ...(await importOriginal<NoticesModule>()),
  notifyAccountCompromiseContained: vi.fn(async () => undefined),
  notifyIdentitySecurityEvent: vi.fn(async () => undefined),
}));
// The plan comes from the billing provider's subscription rows; it is not this test's subject.
vi.mock('@/lib/services/org-entitlements', async (importOriginal) => ({
  ...(await importOriginal<OrgEntitlementsModule>()),
  resolveOrganizationEntitlementPlan: vi.fn(async () => 'enterprise'),
}));
// The DNS lookup and the identity provider are outside this process.
vi.mock('@/lib/server/sso/domain-verification', async (importOriginal) => ({
  ...(await importOriginal<DomainVerificationModule>()),
  verifyDomainOwnership,
}));
vi.mock('@/lib/server/sso/clerk-enterprise-connections', async (importOriginal) => ({
  ...(await importOriginal<ClerkConnectionsModule>()),
  provisionConnection,
}));

// A new Enterprise workspace verifies its domain and lets its directory add people, while single
// sign-on is coming soon. Runs only against a loopback AGI_LIVE_DATABASE_URL at a migrated
// database (CI's test job sets one); every case removes the rows it made.
const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = liveDatabaseUrl !== '' && LOOPBACK_HOSTS.has(new URL(liveDatabaseUrl).hostname);
const db = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null!;
const rlsPool = live
  ? new PostgresDatabaseAdapter({
      connectionString: liveDatabaseUrl,
      unsafeAllowUnverifiedJwtSubject: true,
    })
  : null!;
scope.owner = db;

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const people: string[] = [];
const workspaces: string[] = [];

async function person(email: string): Promise<string> {
  const userId = `scim-${randomUUID()}`;
  people.push(userId);
  await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [userId, email]);
  return userId;
}

async function workspaceOf(ownerId: string): Promise<string> {
  const id = randomUUID();
  workspaces.push(id);
  await db.execute(
    `insert into public.organizations (id, name, slug, licensed_seats)
     values ($1::uuid, 'Directory probe', $2, 5)`,
    [id, `scim-${id}`],
  );
  await db.execute(
    `insert into public.organization_members (organization_id, user_id, role)
     values ($1, $2, 'owner')`,
    [id, ownerId],
  );
  return id;
}

function signInAs(userId: string) {
  scope.userId = userId;
  scope.db = rlsPool.withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`).withOrg(null);
}

function call(path: string, method: string, body?: unknown, token?: string): NextRequest {
  return new NextRequest(`https://app.test${path}`, {
    method,
    headers: {
      'content-type': 'application/json',
      ...(token ? { authorization: `Bearer ${token}` } : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

async function draftConnection(organizationId: string, domain: string) {
  const { POST } = await import('../route');
  const response = await POST(
    call('/api/admin/sso', 'POST', {
      organization_id: organizationId,
      provider_type: 'saml',
      domain,
      metadata_url: 'https://idp.example.com/metadata',
    }),
  );
  return {
    status: response.status,
    body: (await response.json()) as { connection: { id: string } },
  };
}

async function verify(connectionId: string) {
  const { POST } = await import('../verify-domain/route');
  return POST(call('/api/admin/sso/verify-domain', 'POST', { connectionId }));
}

async function connectDirectory(organizationId: string): Promise<string> {
  const directory = await import('../../directory-sync/route');
  const tokens = await import('../../directory-sync/tokens/route');
  const created = (await (
    await directory.POST(
      call('/api/admin/directory-sync', 'POST', {
        organizationId,
        provider: 'okta',
        directory_id: `dir-${organizationId}`,
      }),
    )
  ).json()) as { connection: { id: string } };
  const minted = (await (
    await tokens.POST(
      call('/api/admin/directory-sync/tokens', 'POST', {
        organizationId,
        connectionId: created.connection.id,
        name: 'Okta',
      }),
    )
  ).json()) as { raw_token: string };
  return minted.raw_token;
}

async function provision(token: string, email: string): Promise<Response> {
  const { POST } = await import('../../../scim/v2/Users/route');
  return POST(
    call(
      '/api/scim/v2/Users',
      'POST',
      {
        schemas: ['urn:ietf:params:scim:schemas:core:2.0:User'],
        userName: email,
        emails: [{ value: email, primary: true }],
        active: true,
      },
      token,
    ),
  );
}

async function isMember(organizationId: string, userId: string): Promise<boolean> {
  const rows = await db.query(
    `select 1 from public.organization_members
      where organization_id = $1 and user_id = $2 and status = 'active'`,
    [organizationId, userId],
  );
  return rows.length === 1;
}

beforeEach(() => {
  provisionConnection.mockReset();
  verifyDomainOwnership.mockReset().mockResolvedValue({ verified: true });
});
afterEach(async () => {
  const [made, joined] = [people.splice(0), workspaces.splice(0)];
  await db.execute(`delete from public.organizations where id = any($1::uuid[])`, [joined]);
  await db.execute(`delete from public.profiles where id = any($1::text[])`, [made]);
});
afterAll(async () => {
  await Promise.all([db?.dispose(), rlsPool?.dispose()]);
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)(
  'a new workspace and its directory while single sign-on is coming soon',
  () => {
    it('adds people on the domain it verified, and nobody else', async () => {
      expect(enterpriseSsoReleased()).toBe(false);
      const domain = `${randomUUID().slice(0, 8)}.example.com`;
      const colleague = await person(`colleague@${domain}`);
      const outsider = await person(`outsider@other-${domain}`);
      const owner = await person(`owner@${domain}`);
      const workspace = await workspaceOf(owner);
      signInAs(owner);
      const token = await connectDirectory(workspace);
      expect((await provision(token, `colleague@${domain}`)).status).toBe(400);

      const draft = await draftConnection(workspace, domain);
      expect(draft.status).toBe(201);
      expect((await provision(token, `colleague@${domain}`)).status).toBe(400);
      expect((await verify(draft.body.connection.id)).status).toBe(200);

      expect((await provision(token, `colleague@${domain}`)).status).toBe(201);
      expect(await isMember(workspace, colleague)).toBe(true);
      expect((await provision(token, `outsider@other-${domain}`)).status).toBe(400);
      expect(await isMember(workspace, outsider)).toBe(false);
    });

    it('cannot switch the connection on', async () => {
      const domain = `${randomUUID().slice(0, 8)}.example.com`;
      const owner = await person(`owner@${domain}`);
      const workspace = await workspaceOf(owner);
      signInAs(owner);
      const { id } = (await draftConnection(workspace, domain)).body.connection;
      await verify(id);
      const { PATCH } = await import('../[id]/route');

      const response = await PATCH(call(`/api/admin/sso/${id}`, 'PATCH', { is_active: true }), {
        params: Promise.resolve({ id }),
      });

      expect(response.status).toBe(403);
      expect(await response.json()).toMatchObject({ code: ENTERPRISE_SSO_COMING_SOON_CODE });
      expect(provisionConnection).not.toHaveBeenCalled();
    });

    it('cannot verify a domain through the connection of another workspace', async () => {
      const domain = `${randomUUID().slice(0, 8)}.example.com`;
      const [owner, stranger] = [
        await person(`owner@${domain}`),
        await person(`stranger@else-${domain}`),
      ];
      const workspace = await workspaceOf(owner);
      await workspaceOf(stranger);
      signInAs(owner);
      const { id } = (await draftConnection(workspace, domain)).body.connection;

      signInAs(stranger);
      expect((await verify(id)).status).toBe(403);
      expect((await draftConnection(workspace, domain)).status).toBe(403);
    });

    it('gives a domain to the first workspace that proves it', async () => {
      const domain = `${randomUUID().slice(0, 8)}.example.com`;
      const [first, second] = [await person(`a@${domain}`), await person(`b@${domain}`)];
      const claims: string[] = [];
      for (const owner of [first, second]) {
        const workspace = await workspaceOf(owner);
        signInAs(owner);
        claims.push((await draftConnection(workspace, domain)).body.connection.id);
      }

      expect((await verify(claims[1]!)).status).toBe(200);
      signInAs(first);
      expect((await verify(claims[0]!)).status).toBe(409);
    });
  },
);
