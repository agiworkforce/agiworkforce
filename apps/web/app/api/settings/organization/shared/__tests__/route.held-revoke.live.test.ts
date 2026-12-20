import { randomBytes, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, describe, expect, it, vi } from 'vitest';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type RateLimitModule = typeof import('@/lib/rate-limit');
type LoggerModule = typeof import('@/lib/logger');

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

const { GET } = await import('../route');
const { revokeShareLink } = await import('@/lib/services/shared-session-revocation');

/** Seeds and revokes as the database owner, the connection the share routes revoke on. */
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
function memberDb(userId: string, organizationId: string): DatabaseAdapter {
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

/** A workspace of three, with a legal hold over the first member only. */
async function seedWorkspace(): Promise<{
  organizationId: string;
  held: string;
  reader: string;
  colleague: string;
}> {
  const organizationId = randomUUID();
  seededOrganizations.push(organizationId);
  const held = newUser();
  const reader = newUser();
  const colleague = newUser();
  // A workspace must have an owner by the end of the transaction that creates it.
  await owner!.transaction(async (tx) => {
    await tx.execute(
      `insert into public.organizations (id, name, slug, licensed_seats)
       values ($1::uuid, 'Held list live test', $2, 3)`,
      [organizationId, `qa-wave3-${organizationId}`],
    );
    await tx.execute(
      `insert into public.organization_members (organization_id, user_id, role)
       values ($1::uuid, $2, 'owner'), ($1::uuid, $3, 'member'), ($1::uuid, $4, 'member')`,
      [organizationId, held, reader, colleague],
    );
    await tx.execute(
      `insert into public.legal_holds (organization_id, name, scope, subject_user_id, created_by_user_id)
       values ($1::uuid, 'Held list live test', 'member', $2, $2)`,
      [organizationId, held],
    );
  });
  return { organizationId, held, reader, colleague };
}

/** A workspace chat shared with the workspace: a share row and its grant row. */
async function seedWorkspaceShare(userId: string, organizationId: string): Promise<string> {
  const conversationId = randomUUID();
  const token = randomBytes(18).toString('base64url');
  await owner!.transaction(async (tx) => {
    await tx.execute(
      `insert into public.web_conversations (id, user_id, organization_id) values ($1, $2, $3::uuid)`,
      [conversationId, userId, organizationId],
    );
    const [share] = await tx.query<{ id: string }>(
      `insert into public.shared_sessions
         (token, owner_id, title, messages, total_messages, expires_at, visibility, conversation_id)
       values ($1, $2, 'Quarterly plan', $3::jsonb, 1, now() + interval '7 days', 'organization', $4)
       returning id`,
      [token, userId, JSON.stringify([{ role: 'user', content: 'private words' }]), conversationId],
    );
    await tx.execute(
      `insert into public.organization_shared_sessions
         (organization_id, shared_session_id, shared_by_user_id)
       values ($1::uuid, $2, $3)`,
      [organizationId, share!.id, userId],
    );
  });
  return token;
}

async function leftovers(userIds: string[], organizationIds: string[]): Promise<number> {
  const [row] = await owner!.query<{ count: number }>(
    `select (select count(*) from public.shared_sessions where owner_id = any($1::text[]))
          + (select count(*) from public.organization_shared_sessions
              where organization_id = any($2::uuid[]))
          + (select count(*) from public.web_conversations where user_id = any($1::text[]))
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
describe.skipIf(!live)('the workspace shared list after a link is revoked', () => {
  // WEB-SHARE-REVOKE-LEGAL-HOLD-01: a held link is kept expired with its grant
  // row, an unheld one is deleted with it; listing the first would tell every
  // member which colleague is under a hold.
  it('shows a member neither a revoked link a hold kept nor one that was deleted', async () => {
    const { organizationId, held, reader, colleague } = await seedWorkspace();
    const heldToken = await seedWorkspaceShare(held, organizationId);
    const deletedToken = await seedWorkspaceShare(colleague, organizationId);
    const liveToken = await seedWorkspaceShare(colleague, organizationId);

    await expect(
      revokeShareLink(owner!, { userId: held, token: heldToken }),
    ).resolves.toMatchObject({ outcome: 'kept' });
    await expect(
      revokeShareLink(owner!, { userId: colleague, token: deletedToken }),
    ).resolves.toMatchObject({ outcome: 'deleted' });

    scope.db = memberDb(reader, organizationId);
    scope.userId = reader;
    scope.organizationId = organizationId;
    const response = await GET(
      new NextRequest('http://localhost/api/settings/organization/shared', { method: 'GET' }),
    );

    expect(response.status).toBe(200);
    const body = (await response.json()) as { sharedConversations: Array<{ token: string }> };
    const listed = body.sharedConversations.map((share) => share.token);
    // The list still reads through row security: a live link is there.
    expect(listed).toContain(liveToken);
    expect(listed).not.toContain(heldToken);
    expect(listed).not.toContain(deletedToken);
  });
});
