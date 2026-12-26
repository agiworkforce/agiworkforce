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
type ApiAuthModule = typeof import('@/lib/api-auth');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type ActiveWorkspaceModule = typeof import('@/lib/services/active-workspace-service');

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
  organizationId: null as string | null,
  recordAuditEvent: vi.fn(async (..._args: unknown[]): Promise<void> => undefined),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/rls-db', async (importOriginal) => ({
  ...(await importOriginal<RlsDbModule>()),
  getUserScopedDb: vi.fn(async () => ({
    db: scope.db,
    userId: scope.userId,
    organizationId: scope.organizationId,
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
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: vi.fn(async () => ({ userId: scope.userId })),
}));
// The share routes would write audit rows into the shared database; the event is asserted here.
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: scope.recordAuditEvent,
}));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<ActiveWorkspaceModule>()),
  resolveActiveOrganizationId: vi.fn(async () => null),
}));

const { DELETE } = await import('./route');
const { POST: BULK } = await import('../bulk/route');
const { GET: READ_SHARE, DELETE: REVOKE_LINK } = await import('@/app/api/share/[token]/route');
const { DELETE: REVOKE_ALL } = await import('@/app/api/share/route');
const { POST: PUBLISH } = await import('@/app/api/artifacts/publish/route');
const { getPublishedArtifactByToken } = await import('@/lib/services/published-artifact-service');
const { findPublicTarget } = await import('@/app/api/admin/takedown/lib/public-target');
const { sweepExpiredSharedSessions } = await import('@/lib/services/shared-session-revocation');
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
function cookieSessionDb(userId: string, organizationId: string | null = null): DatabaseAdapter {
  return rlsPool!
    .withUser(`${b64({ alg: 'none' })}.${b64({ sub: userId })}.x`)
    .withOrg(organizationId);
}

/** The API-key path: the service connection narrowed to the claimed user. */
function apiKeyDb(userId: string): DatabaseAdapter {
  return createClaimedUserScopedDb(owner!, { userId, organizationId: null });
}

const seededUsers: string[] = [];
const seededOrganizations: string[] = [];

function newUser(): string {
  const userId = `qa-share-revoke-${randomUUID()}`;
  seededUsers.push(userId);
  return userId;
}

/** A one-seat workspace the user owns, with a legal hold over that member. */
async function seedHeldWorkspace(userId: string): Promise<string> {
  const organizationId = randomUUID();
  seededOrganizations.push(organizationId);
  // A workspace must have an owner by the end of the transaction that creates it.
  await owner!.transaction(async (tx) => {
    await tx.execute(
      `insert into public.organizations (id, name, slug) values ($1::uuid, 'Share hold live test', $2)`,
      [organizationId, `qa-share-hold-${organizationId}`],
    );
    await tx.execute(
      `insert into public.organization_members (organization_id, user_id, role)
       values ($1::uuid, $2, 'owner')`,
      [organizationId, userId],
    );
    await tx.execute(
      `insert into public.legal_holds (organization_id, name, scope, subject_user_id, created_by_user_id)
       values ($1::uuid, 'Share hold live test', 'member', $2, $2)`,
      [organizationId, userId],
    );
  });
  return organizationId;
}

async function seedChat(
  userId: string,
  state: { deleted?: boolean; archived?: boolean; organizationId?: string } = {},
): Promise<string> {
  const conversationId = randomUUID();
  await owner!.execute(
    `insert into public.web_conversations (id, user_id, organization_id, archived, deleted_at)
     values ($1, $2, $3::uuid, $4, case when $5::boolean then now() else null end)`,
    [
      conversationId,
      userId,
      state.organizationId ?? null,
      state.archived ?? false,
      state.deleted ?? false,
    ],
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
  keptTranscript: boolean;
}

async function readShare(
  token: string,
  db: DatabaseAdapter = owner!,
): Promise<ShareRow | undefined> {
  const [row] = await db.query<ShareRow>(
    `select expires_at::text as "expiresAt",
            updated_at::text as "updatedAt",
            expires_at > now() as "live",
            messages <> '[]'::jsonb as "keptTranscript"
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

function revokeLink(token: string): Promise<Response> {
  return REVOKE_LINK(
    new NextRequest(`https://agiworkforce.com/api/share/${token}`, { method: 'DELETE' }),
    { params: Promise.resolve({ token }) },
  );
}

function revokeAll(conversationId: string): Promise<Response> {
  return REVOKE_ALL(
    new NextRequest(`https://agiworkforce.com/api/share?conversation_id=${conversationId}`, {
      method: 'DELETE',
    }),
  );
}

interface ReaderAnswer {
  status: number;
  body: unknown;
  publicTarget: unknown;
}

/** What someone who holds the link but does not own it can learn from each reader. */
async function readerAnswer(token: string): Promise<ReaderAnswer> {
  const response = await openShare(token);
  const body: unknown = JSON.parse(await response.text(), (key, value: unknown) =>
    key === 'requestId' ? undefined : value,
  );
  return { status: response.status, body, publicTarget: await findPublicTarget(owner!, token) };
}

/** As a token no link ever had. */
async function missingAnswer(): Promise<ReaderAnswer> {
  return readerAnswer(randomBytes(18).toString('base64url'));
}

class RolledBack extends Error {}

/** Runs the fleet-wide sweep and the checks inside one transaction it rolls back. */
async function insideRolledBackSweep(check: (tx: DatabaseAdapter) => Promise<void>): Promise<void> {
  await expect(
    owner!.transaction(async (tx) => {
      await check(tx);
      throw new RolledBack();
    }),
  ).rejects.toBeInstanceOf(RolledBack);
}

async function leftovers(userIds: string[], organizationIds: string[]): Promise<number> {
  const [row] = await owner!.query<{ count: number }>(
    `select (select count(*) from public.shared_sessions where owner_id = any($1::text[]))
          + (select count(*) from public.web_conversations where user_id = any($1::text[]))
          + (select count(*) from public.retrieval_documents where user_id = any($1::text[]))
          + (select count(*) from public.organizations where id = any($2::uuid[]))
          + (select count(*) from public.organization_members where user_id = any($1::text[]))
          + (select count(*) from public.legal_holds where organization_id = any($2::uuid[]))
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
  scope.organizationId = null;
  scope.recordAuditEvent.mockClear();
  try {
    await owner!.execute('delete from public.shared_sessions where owner_id = any($1::text[])', [
      userIds,
    ]);
    await owner!.execute('delete from public.web_conversations where user_id = any($1::text[])', [
      userIds,
    ]);
    await owner!.execute('delete from public.organizations where id = any($1::uuid[])', [
      organizationIds,
    ]);
  } finally {
    expect(await leftovers(userIds, organizationIds)).toBe(0);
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
      // A reader who is not the owner learns no more than from a link that never was.
      expect(await readerAnswer(token)).toEqual(await missingAnswer());
      expect((await openShare(token)).status).toBe(404);
    });

    it('takes down a page published from the Library with the chat its file came from', async () => {
      const userId = newUser();
      const conversationId = await seedChat(userId);
      const [asset] = await owner!.query<{ id: string }>(
        `insert into public.media_assets (user_id, kind, mime_type, storage_url, conversation_id)
         values ($1, 'file', 'text/html', 'k', $2) returning id`,
        [userId, conversationId],
      );
      try {
        await actAs(userId, cookieSessionDb(userId));
        const published = await PUBLISH(
          new NextRequest('https://agiworkforce.com/api/artifacts/publish', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ artifactId: asset!.id, kind: 'html', content: '<p>page</p>' }),
          }),
        );
        expect(published.status).toBe(201);
        const { token } = (await published.json()) as { token: string };
        expect(await getPublishedArtifactByToken(owner!, token)).not.toBeNull();

        expect((await deleteChat(conversationId)).status).toBe(200);
        expect(await getPublishedArtifactByToken(owner!, token)).toBeNull();
      } finally {
        await owner!.execute('delete from public.published_artifacts where user_id = $1', [userId]);
        await owner!.execute('delete from public.media_assets where user_id = $1', [userId]);
      }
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

// llm-guardrail-allow: needs AGI_TEST_LIVE_SHARE_REVOCATION=1 and a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its migrated Postgres.
describe.skipIf(!live)('a share link under a legal hold', () => {
  // WEB-SHARE-REVOKE-LEGAL-HOLD-01
  it('stops serving when its chat is deleted through the restricted handle, and its copy stays', async () => {
    const userId = newUser();
    const organizationId = await seedHeldWorkspace(userId);
    const conversationId = await seedChat(userId, { organizationId });
    const token = await seedShare(userId, conversationId);
    expect((await openShare(token)).status).toBe(200);

    await actAs(userId, cookieSessionDb(userId, organizationId));
    scope.organizationId = organizationId;
    const response = await deleteChat(conversationId);

    expect(response.status).toBe(200);
    expect(await chatIsDeleted(conversationId)).toBe(true);
    expect(await readShare(token)).toMatchObject({ live: false, keptTranscript: true });
    expect(await readerAnswer(token)).toEqual(await missingAnswer());
  });

  it('Revoke all deletes an unheld link, keeps a held one expired, and readers cannot tell them apart', async () => {
    const userId = newUser();
    const organizationId = await seedHeldWorkspace(userId);
    const heldChat = await seedChat(userId, { organizationId });
    const personalChat = await seedChat(userId);
    const heldToken = await seedShare(userId, heldChat);
    const unheldToken = await seedShare(userId, personalChat);
    scope.userId = userId;

    const heldResponse = await revokeAll(heldChat);
    const unheldResponse = await revokeAll(personalChat);

    expect(await heldResponse.json()).toEqual({ success: true, revoked: 1 });
    expect(await unheldResponse.json()).toEqual({ success: true, revoked: 1 });
    expect(await readShare(heldToken)).toMatchObject({ live: false, keptTranscript: true });
    expect(await readShare(unheldToken)).toBeUndefined();
    const missing = await missingAnswer();
    expect(await readerAnswer(heldToken)).toEqual(missing);
    expect(await readerAnswer(unheldToken)).toEqual(missing);
    const events = scope.recordAuditEvent.mock.calls.map(
      ([event]) => event as { organizationId: string | null; detail: Record<string, unknown> },
    );
    expect(events).toHaveLength(2);
    expect(events.filter((event) => event.detail['reason'] === 'legal_hold')).toEqual([
      expect.objectContaining({ organizationId, detail: expect.objectContaining({ held: 1 }) }),
    ]);
  });

  it('the single-link delete deletes an unheld link, keeps a held one expired, and records a repeat once', async () => {
    const userId = newUser();
    const organizationId = await seedHeldWorkspace(userId);
    const heldToken = await seedShare(userId, await seedChat(userId, { organizationId }));
    const unheldToken = await seedShare(userId, await seedChat(userId));
    scope.userId = userId;

    expect((await revokeLink(heldToken)).status).toBe(200);
    expect((await revokeLink(unheldToken)).status).toBe(200);
    expect(await readShare(heldToken)).toMatchObject({ live: false, keptTranscript: true });
    expect(await readShare(unheldToken)).toBeUndefined();
    const missing = await missingAnswer();
    expect(await readerAnswer(heldToken)).toEqual(missing);
    expect(await readerAnswer(unheldToken)).toEqual(missing);

    const kept = await readShare(heldToken);
    const repeat = await revokeLink(heldToken);
    expect(repeat.status).toBe(200);
    expect(await readShare(heldToken)).toEqual(kept);
    const events = scope.recordAuditEvent.mock.calls.map(
      ([event]) => event as { organizationId: string | null; detail: Record<string, unknown> },
    );
    expect(events).toHaveLength(2);
    expect(events.filter((event) => event.detail['reason'] === 'legal_hold')).toEqual([
      expect.objectContaining({ organizationId, detail: expect.objectContaining({ held: 1 }) }),
    ]);

    // Someone else who holds the link is told nothing and changes nothing.
    scope.userId = newUser();
    expect((await revokeLink(heldToken)).status).toBe(404);
    expect(await readShare(heldToken)).toEqual(kept);
  });
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_SHARE_REVOCATION=1 and a loopback AGI_LIVE_DATABASE_URL, which ci.yml js-verify sets for its migrated Postgres.
describe.skipIf(!live)('the nightly sweep on the owner connection', () => {
  it('expires a live link of a chat already in Recently deleted and leaves a live chat’s link alone', async () => {
    const userId = newUser();
    const deletedChatToken = await seedShare(userId, await seedChat(userId, { deleted: true }));
    const liveChatToken = await seedShare(userId, await seedChat(userId));
    const otherUserId = newUser();
    // A link whose chat in Recently deleted belongs to someone else is not this step's to expire.
    const othersChat = await seedChat(otherUserId, { deleted: true });
    const mismatchedToken = await seedShare(userId, othersChat);
    const liveBefore = await readShare(liveChatToken);
    const mismatchedBefore = await readShare(mismatchedToken);
    expect(await readShare(deletedChatToken)).toMatchObject({ live: true });

    await insideRolledBackSweep(async (tx) => {
      const result = await sweepExpiredSharedSessions(tx, { maxBatches: 5, stepBudgetMs: 60_000 });

      expect(result.revokedForDeletedChats).toBeGreaterThanOrEqual(1);
      expect(await readShare(deletedChatToken, tx)).toMatchObject({ live: false });
      expect(await readShare(liveChatToken, tx)).toEqual(liveBefore);
      expect(await readShare(mismatchedToken, tx)).toEqual(mismatchedBefore);
    });
  });
});
