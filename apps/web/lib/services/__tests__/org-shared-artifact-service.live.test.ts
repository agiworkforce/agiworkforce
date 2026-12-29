// @vitest-environment node
import { randomBytes, randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

type EntitlementsModule = typeof import('@/lib/services/org-entitlements');
type PermissionModule = typeof import('@/lib/services/organization-permission-service');
type NeonDbModule = typeof import('@/lib/server/neon-db');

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
  process.env['AGI_TEST_LIVE_SHARE_REVOCATION'] === '1' && isLoopbackDatabase(liveDatabaseUrl);

const scope = vi.hoisted(() => ({ serviceDb: null as DatabaseAdapter | null }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => scope.serviceDb),
}));
// The plan and the role are other tests' subject; here the database answers.
vi.mock('@/lib/services/org-entitlements', async (importOriginal) => ({
  ...(await importOriginal<EntitlementsModule>()),
  organizationCanShareArtifacts: vi.fn(async () => true),
}));
vi.mock('@/lib/services/organization-permission-service', async (importOriginal) => ({
  ...(await importOriginal<PermissionModule>()),
  requireOrganizationPermission: vi.fn(async () => undefined),
}));

const { updatePublishedArtifactAudience } = await import('../org-shared-artifact-service');

const owner = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
const rlsPool = live
  ? new PostgresDatabaseAdapter({
      connectionString: liveDatabaseUrl,
      unsafeAllowUnverifiedJwtSubject: true,
    })
  : null;
scope.serviceDb = owner;

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

function userDb(userId: string, organizationId: string | null): DatabaseAdapter {
  return rlsPool!
    .withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`)
    .withOrg(organizationId);
}

const publisher = `qa-audience-${randomUUID()}`;
const colleague = `qa-audience-member-${randomUUID()}`;
const organizationId = randomUUID();
const token = randomBytes(18).toString('base64url');

beforeAll(async () => {
  if (!live) return;
  await owner!.transaction(async (tx) => {
    await tx.execute(
      `insert into public.organizations (id, name, slug, licensed_seats)
       values ($1::uuid, 'Audience live test', $2, 2)`,
      [organizationId, `qa-audience-${organizationId}`],
    );
    await tx.execute(
      `insert into public.organization_members (organization_id, user_id, role)
       values ($1::uuid, $2, 'owner'), ($1::uuid, $3, 'member')`,
      [organizationId, publisher, colleague],
    );
    await tx.execute(
      `insert into public.published_artifacts
         (token, user_id, artifact_id, title, kind, content, visibility)
       values ($1, $2, 'artifact-1', 'Plan', 'html', '<p>plan</p>', 'public')`,
      [token, publisher],
    );
  });
});

afterAll(async () => {
  try {
    await owner?.execute('delete from public.published_artifacts where user_id = $1', [publisher]);
    await owner?.execute('delete from public.organizations where id = $1::uuid', [organizationId]);
  } finally {
    await rlsPool?.dispose();
    await owner?.dispose();
  }
});

const moveTo = (visibility: 'public' | 'organization' | 'invited', activeOrg: string | null) =>
  updatePublishedArtifactAudience(userDb(publisher, activeOrg), {
    userId: publisher,
    token,
    visibility,
    organizationId: visibility === 'organization' ? organizationId : null,
    authorize: async () => undefined,
  });

const grants = async () =>
  Number(
    (
      await owner!.query<{ count: string }>(
        `select count(*) as count from public.organization_shared_artifacts
          where organization_id = $1::uuid`,
        [organizationId],
      )
    )[0]!.count,
  );

const colleagueReads = async () =>
  (
    await userDb(colleague, organizationId).query(
      `select id from public.published_artifacts where token = $1`,
      [token],
    )
  ).length;

const colleagueRuns = async () =>
  (
    await userDb(colleague, organizationId).query(
      `select * from public.app_runnable_published_artifact($1)`,
      [token],
    )
  ).length;

// llm-guardrail-allow: needs AGI_TEST_LIVE_SHARE_REVOCATION=1 and a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its migrated Postgres.
describe.skipIf(!live)('a published page moved from a workspace to invited people', () => {
  it('is closed to the workspace at once, also when the publisher works outside it', async () => {
    await moveTo('organization', organizationId);
    expect([await grants(), await colleagueReads(), await colleagueRuns()]).toEqual([1, 1, 1]);

    await moveTo('invited', null);
    expect([await grants(), await colleagueReads(), await colleagueRuns()]).toEqual([0, 0, 0]);
  });
});
