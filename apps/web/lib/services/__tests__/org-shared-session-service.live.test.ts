import { randomBytes, randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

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

const { getOrgReadableSessionByToken, getPublicSharedSessionByToken, listSharedSessions } =
  await import('../org-shared-session-service');

/** The owner connection the public read runs on. */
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

function userDb(userId: string, organizationId: string | null): DatabaseAdapter {
  return rlsPool!
    .withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`)
    .withOrg(organizationId);
}

const seededUsers: string[] = [];
const seededOrganizations: string[] = [];

function newUser(): string {
  const userId = `qa-wave3-${randomUUID()}`;
  seededUsers.push(userId);
  return userId;
}

/**
 * `expires_at` is written by the database clock, as revocation writes it. One
 * second in the past is already expired to the database whatever the app clock
 * says, which is the window the app-side check alone leaves open.
 */
async function seedShare(
  userId: string,
  visibility: 'public' | 'organization',
  expiresIn: string,
): Promise<{ id: string; token: string }> {
  const token = randomBytes(18).toString('base64url');
  const [row] = await owner!.query<{ id: string }>(
    `insert into public.shared_sessions
       (token, owner_id, title, messages, total_messages, expires_at, visibility)
     values ($1, $2, 'Quarterly plan', $3::jsonb, 1, now() + $4::interval, $5)
     returning id`,
    [
      token,
      userId,
      JSON.stringify([{ role: 'user', content: 'private words' }]),
      expiresIn,
      visibility,
    ],
  );
  return { id: row!.id, token };
}

afterEach(async () => {
  if (!live) return;
  const userIds = seededUsers.splice(0);
  const organizationIds = seededOrganizations.splice(0);
  try {
    await owner!.execute('delete from public.shared_sessions where owner_id = any($1::text[])', [
      userIds,
    ]);
    await owner!.execute('delete from public.organizations where id = any($1::uuid[])', [
      organizationIds,
    ]);
  } finally {
    const [row] = await owner!.query<{ count: number }>(
      `select (select count(*) from public.shared_sessions where owner_id = any($1::text[]))
            + (select count(*) from public.organizations where id = any($2::uuid[]))
            + (select count(*) from public.organization_members where user_id = any($1::text[]))
            as count`,
      [userIds, organizationIds],
    );
    expect(Number(row?.count ?? -1)).toBe(0);
  }
});

afterAll(async () => {
  await rlsPool?.dispose();
  await owner?.dispose();
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_SHARE_REVOCATION=1 and a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its migrated Postgres.
describe.skipIf(!live)('share readers judge expiry by the database clock', () => {
  it('serves no public row the database already counts as expired', async () => {
    const userId = newUser();
    const expired = await seedShare(userId, 'public', '-1 second');
    const serving = await seedShare(userId, 'public', '7 days');

    await expect(getPublicSharedSessionByToken(owner!, expired.token)).resolves.toBeNull();
    await expect(getPublicSharedSessionByToken(owner!, serving.token)).resolves.toMatchObject({
      token: serving.token,
    });
  });

  it('serves its owner no workspace row the database already counts as expired', async () => {
    const userId = newUser();
    const expired = await seedShare(userId, 'organization', '-1 second');
    const serving = await seedShare(userId, 'organization', '7 days');

    await expect(
      getOrgReadableSessionByToken(userDb(userId, null), expired.token, userId),
    ).resolves.toBeNull();
    await expect(
      getOrgReadableSessionByToken(userDb(userId, null), serving.token, userId),
    ).resolves.toMatchObject({ token: serving.token });
  });

  it('lists to the workspace only the links still serving', async () => {
    const sharer = newUser();
    const organizationId = randomUUID();
    seededOrganizations.push(organizationId);
    await owner!.transaction(async (tx) => {
      await tx.execute(
        `insert into public.organizations (id, name, slug) values ($1::uuid, 'Reader live test', $2)`,
        [organizationId, `qa-wave3-${organizationId}`],
      );
      await tx.execute(
        `insert into public.organization_members (organization_id, user_id, role)
         values ($1::uuid, $2, 'owner')`,
        [organizationId, sharer],
      );
    });
    const expired = await seedShare(sharer, 'organization', '-1 second');
    const serving = await seedShare(sharer, 'organization', '7 days');
    await owner!.execute(
      `insert into public.organization_shared_sessions
         (organization_id, shared_session_id, shared_by_user_id)
       values ($1::uuid, $2, $4), ($1::uuid, $3, $4)`,
      [organizationId, expired.id, serving.id, sharer],
    );

    const listed = await listSharedSessions(userDb(sharer, organizationId), organizationId);

    expect(listed.map((share) => share.token)).toEqual([serving.token]);
  });
});
