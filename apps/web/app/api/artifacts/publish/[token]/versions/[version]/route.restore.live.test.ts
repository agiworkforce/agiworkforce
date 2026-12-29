import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type PolicyModule = typeof import('@/lib/services/published-artifact-publication-policy');

const scope = vi.hoisted(() => ({
  owner: null as DatabaseAdapter | null,
  db: null as DatabaseAdapter | null,
  userId: '',
  beforeWrite: null as (() => Promise<unknown>) | null,
}));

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
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
// The audit trail is append-only, so rows written here could not be cleaned up.
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));
// The real check runs; the hook lets another request act between it and the write.
vi.mock('@/lib/services/published-artifact-publication-policy', async (importOriginal) => {
  const real = await importOriginal<PolicyModule>();
  return {
    ...real,
    preparePublishedArtifactPublication: vi.fn(
      async (...args: Parameters<PolicyModule['preparePublishedArtifactPublication']>) => {
        const prepared = await real.preparePublishedArtifactPublication(...args);
        await scope.beforeWrite?.();
        return prepared;
      },
    ),
  };
});

// Restoring an earlier version of a published page against PostgreSQL with row security. Runs only
// against a loopback AGI_LIVE_DATABASE_URL at a migrated database (CI's test job sets one).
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

async function signInAs(userId: string) {
  scope.userId = userId;
  scope.db = rlsPool.withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`).withOrg(null);
}

async function person(): Promise<string> {
  const userId = `site-${randomUUID()}`;
  people.push(userId);
  await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
    userId,
    `${userId}@example.test`,
  ]);
  return userId;
}

async function publishTwice(userId: string): Promise<string> {
  const { publishArtifactRecord } = await import('@/lib/services/published-artifact-service');
  const publish = (content: string) =>
    publishArtifactRecord(scope.db!, {
      userId,
      artifactId: `page-${userId}`,
      conversationId: null,
      title: 'Plan',
      kind: 'html',
      language: null,
      content,
    });
  await publish('<p>first</p>');
  return (await publish('<p>second</p>')).token;
}

async function restore(token: string, version: number): Promise<Response> {
  const { POST } = await import('./route');
  return POST(
    new NextRequest(`https://app.test/api/artifacts/publish/${token}/versions/${version}`, {
      method: 'POST',
    }),
    { params: Promise.resolve({ token, version: String(version) }) },
  );
}

const publications = (userId: string) =>
  db.query<{ token: string; content: string; visibility: string }>(
    `select token, content, visibility from public.published_artifacts where user_id = $1`,
    [userId],
  );

const unpublish = (userId: string) =>
  db.execute(`delete from public.published_artifacts where user_id = $1`, [userId]);

beforeEach(() => {
  scope.beforeWrite = null;
});
afterEach(async () => {
  for (const userId of people.splice(0)) {
    await unpublish(userId);
    await db.execute(`delete from public.profiles where id = $1`, [userId]);
  }
});
afterAll(async () => {
  await Promise.all([db?.dispose(), rlsPool?.dispose()]);
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('restoring an earlier version of a published page', () => {
  it('puts the earlier page back under the same link and audience', async () => {
    const userId = await person();
    await signInAs(userId);
    const token = await publishTwice(userId);
    await db.execute(
      `update public.published_artifacts set visibility = 'invited' where token = $1`,
      [token],
    );

    expect((await restore(token, 1)).status).toBe(200);

    expect(await publications(userId)).toEqual([
      { token, content: '<p>first</p>', visibility: 'invited' },
    ]);
  });

  it.each([
    ['before the request', false, 404],
    ['between the check and the write', true, 409],
  ])('never publishes again a page that was taken down %s', async (_label, late, status) => {
    const userId = await person();
    await signInAs(userId);
    const token = await publishTwice(userId);
    if (late) scope.beforeWrite = () => unpublish(userId);
    else await unpublish(userId);

    expect((await restore(token, 1)).status).toBe(status);
    expect(await publications(userId)).toEqual([]);
  });

  it('refuses somebody else', async () => {
    const [userId, stranger] = [await person(), await person()];
    await signInAs(userId);
    const token = await publishTwice(userId);

    await signInAs(stranger);
    expect((await restore(token, 1)).status).toBe(404);
    expect((await publications(userId))[0]?.content).toBe('<p>second</p>');
  });

  it('keeps one page when two versions are restored at once', async () => {
    const userId = await person();
    await signInAs(userId);
    const token = await publishTwice(userId);

    const results = await Promise.all([restore(token, 1), restore(token, 2)]);

    expect(results.map((response) => response.status).every((code) => code === 200)).toBe(true);
    expect(await publications(userId)).toHaveLength(1);
    const versions = await db.query<{ version: number }>(
      `select version from public.published_artifact_versions where user_id = $1 order by version`,
      [userId],
    );
    expect(new Set(versions.map((row) => Number(row.version))).size).toBe(versions.length);
  });
});
