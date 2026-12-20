import { randomBytes, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');
type CorsModule = typeof import('@/lib/cors');
type E2bRuntimeModule = typeof import('@/lib/e2b/runtime');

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

const scope = vi.hoisted(() => ({
  db: null as DatabaseAdapter | null,
  serviceDb: null as DatabaseAdapter | null,
  userId: '',
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: scope.db,
    userId: scope.userId,
    organizationId: null,
  })),
  getCurrentCookieUserRlsDb: vi.fn(async () => null),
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
vi.mock('@/lib/cors', async (importOriginal) => ({
  ...(await importOriginal<CorsModule>()),
  withCorsRoute: <T>(handler: T) => handler,
  handleCorsPreflightRequest: vi.fn(() => null),
}));
vi.mock('@/lib/e2b/runtime', async (importOriginal) => ({
  ...(await importOriginal<E2bRuntimeModule>()),
  killE2BSession: vi.fn(async () => undefined),
}));

const { DELETE } = await import('./route');
const { POST: BULK } = await import('../bulk/route');
const { GET: READ_SHARE } = await import('@/app/api/share/[token]/route');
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
function cookieSessionDb(userId: string): DatabaseAdapter {
  return rlsPool!.withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`).withOrg(null);
}

/** The API-key path: the service connection narrowed to the claimed user. */
function apiKeyDb(userId: string): DatabaseAdapter {
  return createClaimedUserScopedDb(owner!, { userId, organizationId: null });
}

const seededUsers: string[] = [];

function newUser(): string {
  const userId = `qa-share-revoke-${randomUUID()}`;
  seededUsers.push(userId);
  return userId;
}

async function seedChat(
  userId: string,
  state: { deleted?: boolean; archived?: boolean } = {},
): Promise<string> {
  const conversationId = randomUUID();
  await owner!.execute(
    `insert into public.web_conversations (id, user_id, archived, deleted_at)
     values ($1, $2, $3, case when $4::boolean then now() else null end)`,
    [conversationId, userId, state.archived ?? false, state.deleted ?? false],
  );
  return conversationId;
}

async function seedShare(
  userId: string,
  conversationId: string,
  expiresIn: '7 days' | '-2 days' = '7 days',
): Promise<string> {
  const token = randomBytes(18).toString('base64url');
  await owner!.execute(
    `insert into public.shared_sessions
       (token, owner_id, title, messages, total_messages, expires_at, visibility, conversation_id)
     values ($1, $2, 'Quarterly plan', $3::jsonb, 1, now() + $4::interval, 'public', $5)`,
    [
      token,
      userId,
      JSON.stringify([{ role: 'user', content: 'private words' }]),
      expiresIn,
      conversationId,
    ],
  );
  return token;
}

interface ShareRow {
  expiresAt: string;
  updatedAt: string;
  live: boolean;
}

async function readShare(token: string): Promise<ShareRow | undefined> {
  const [row] = await owner!.query<ShareRow>(
    `select expires_at::text as "expiresAt",
            updated_at::text as "updatedAt",
            expires_at > now() as "live"
       from public.shared_sessions
      where token = $1`,
    [token],
  );
  return row;
}

async function chatIsDeleted(conversationId: string): Promise<boolean> {
  const [row] = await owner!.query<{ deleted: boolean }>(
    'select deleted_at is not null as deleted from public.web_conversations where id = $1',
    [conversationId],
  );
  return row?.deleted ?? false;
}

async function actAs(userId: string, db: DatabaseAdapter): Promise<void> {
  const [session] = await db.query<{ role: string; subject: string }>(
    `select current_user as role, current_setting('request.jwt.claim.sub', true) as subject`,
  );
  expect(session).toEqual({ role: 'app_rls', subject: userId });
  scope.db = db;
  scope.userId = userId;
}

function deleteChat(conversationId: string): Promise<Response> {
  return DELETE(
    new NextRequest(`https://agiworkforce.com/api/chat/conversations/${conversationId}`, {
      method: 'DELETE',
    }),
    { params: Promise.resolve({ id: conversationId }) },
  );
}

function bulkDeleteArchived(): Promise<Response> {
  return BULK(
    new NextRequest('https://agiworkforce.com/api/chat/conversations/bulk', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'delete_archived' }),
    }),
  );
}

function openShare(token: string): Promise<Response> {
  return READ_SHARE(new NextRequest(`https://agiworkforce.com/api/share/${token}`), {
    params: Promise.resolve({ token }),
  });
}

async function leftovers(userIds: string[]): Promise<number> {
  const [row] = await owner!.query<{ count: number }>(
    `select (select count(*) from public.shared_sessions where owner_id = any($1::text[]))
          + (select count(*) from public.web_conversations where user_id = any($1::text[]))
          + (select count(*) from public.retrieval_documents where user_id = any($1::text[]))
          as count`,
    [userIds],
  );
  return Number(row?.count ?? -1);
}

afterEach(async () => {
  if (!live) return;
  const userIds = seededUsers.splice(0);
  scope.db = null;
  try {
    await owner!.execute('delete from public.shared_sessions where owner_id = any($1::text[])', [
      userIds,
    ]);
    await owner!.execute('delete from public.web_conversations where user_id = any($1::text[])', [
      userIds,
    ]);
  } finally {
    expect(await leftovers(userIds)).toBe(0);
  }
});

afterAll(async () => {
  await rlsPool?.dispose();
  await owner?.dispose();
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_SHARE_REVOCATION=1 and a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its migrated Postgres.
describe.skipIf(!live)(
  'deleting a chat revokes its share links on the restricted connection',
  () => {
    it.each([
      ['a signed-in session', cookieSessionDb],
      ['an API key', apiKeyDb],
    ])('stops the public link of a chat deleted through %s', async (_path, scopedDb) => {
      const userId = newUser();
      const conversationId = await seedChat(userId);
      const token = await seedShare(userId, conversationId);
      expect((await openShare(token)).status).toBe(200);

      await actAs(userId, scopedDb(userId));
      const response = await deleteChat(conversationId);

      expect(response.status).toBe(200);
      expect(await chatIsDeleted(conversationId)).toBe(true);
      expect(await readShare(token)).toMatchObject({ live: false });
      const opened = await openShare(token);
      expect(opened.status).toBe(410);
      expect(await opened.json()).toMatchObject({ error: { code: 'SHARE_EXPIRED' } });
    });

    it('leaves a link that had already expired with its original expiry', async () => {
      const userId = newUser();
      const conversationId = await seedChat(userId);
      const expiredToken = await seedShare(userId, conversationId, '-2 days');
      const liveToken = await seedShare(userId, conversationId);
      const before = await readShare(expiredToken);

      await actAs(userId, cookieSessionDb(userId));
      const response = await deleteChat(conversationId);

      expect(response.status).toBe(200);
      expect(await readShare(liveToken)).toMatchObject({ live: false });
      expect(await readShare(expiredToken)).toEqual(before);
    });

    it("touches neither another person's link nor a link to a chat that was not deleted", async () => {
      const userId = newUser();
      const otherUserId = newUser();
      const archivedChat = await seedChat(userId, { archived: true });
      const keptChat = await seedChat(userId);
      const othersDeletedChat = await seedChat(otherUserId, { deleted: true });
      const revokedToken = await seedShare(userId, archivedChat);
      const keptToken = await seedShare(userId, keptChat);
      const othersToken = await seedShare(otherUserId, othersDeletedChat);
      const keptBefore = await readShare(keptToken);
      const othersBefore = await readShare(othersToken);

      await actAs(userId, cookieSessionDb(userId));
      const response = await bulkDeleteArchived();

      expect(response.status).toBe(200);
      expect(await chatIsDeleted(archivedChat)).toBe(true);
      expect(await chatIsDeleted(keptChat)).toBe(false);
      expect(await readShare(revokedToken)).toMatchObject({ live: false });
      expect(await readShare(keptToken)).toEqual(keptBefore);
      expect(await readShare(othersToken)).toEqual(othersBefore);
      expect((await openShare(keptToken)).status).toBe(200);
      expect((await openShare(othersToken)).status).toBe(200);
    });
  },
);
