import { randomUUID } from 'node:crypto';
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
type IdentityModule = typeof import('@/lib/server/identity');
type StepUpAuthModule = typeof import('@/lib/server/step-up-auth');
type SecondFactorModule = typeof import('@/lib/server/step-up/second-factor');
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
  session: null as IdentitySession | null,
}));
const spies = vi.hoisted(() => ({
  recordAuditEvent: vi.fn(async () => undefined),
  notifyAccountCompromiseContained: vi.fn(async () => undefined),
  notifyIdentitySecurityEvent: vi.fn(async () => undefined),
  requireStepUp: vi.fn(async () => undefined),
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
}));
// Notices fan out to mail and push; what they send is not this test's subject.
vi.mock('@/lib/services/account-activity-notifications', async (importOriginal) => ({
  ...(await importOriginal<AccountActivityNotificationsModule>()),
  notifyAccountCompromiseContained: spies.notifyAccountCompromiseContained,
  notifyIdentitySecurityEvent: spies.notifyIdentitySecurityEvent,
}));
// The identity provider is the hosted sign-in service; this stands in for an
// account whose only live session is the one making the request.
vi.mock('@/lib/server/identity', async (importOriginal) => {
  const identity = {
    listUserSessions: vi.fn(async () => ({
      sessions: scope.session ? [scope.session] : [],
      totalCount: scope.session ? 1 : 0,
    })),
    revokeSession: vi.fn(async () => undefined),
    getSession: vi.fn(async (id: string) => (scope.session?.id === id ? scope.session : null)),
  };
  return {
    ...(await importOriginal<IdentityModule>()),
    getIdentityProvider: () => identity,
    getRequestIdentity: async () => ({ sessionId: scope.session?.id ?? null }),
  };
});
vi.mock('@/lib/server/step-up/second-factor', async (importOriginal) => ({
  ...(await importOriginal<SecondFactorModule>()),
  readSecondFactorStatus: vi.fn(async () => ({ anySecondFactor: false })),
}));
vi.mock('@/lib/server/step-up-auth', async (importOriginal) => ({
  ...(await importOriginal<StepUpAuthModule>()),
  requireStepUp: spies.requireStepUp,
}));

const { GET, POST, PATCH } = await import('./route');
const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');
const { emitIdentitySecurityEvent } = await import('@/lib/services/identity-events');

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

async function newUser(): Promise<string> {
  const userId = `qa-rls-write-${randomUUID()}`;
  seededUsers.push(userId);
  await owner!.execute('insert into public.profiles (id, email) values ($1, $2)', [
    userId,
    `${userId}@example.test`,
  ]);
  return userId;
}

async function seedOpenResponse(userId: string): Promise<string> {
  const [row] = await owner!.query<{ id: string }>(
    `insert into public.account_compromise_responses (user_id, trigger, opened_at)
     values ($1, 'reported', now() - interval '1 hour')
     returning id`,
    [userId],
  );
  return row!.id;
}

interface StoredResponse {
  id: string;
  trigger: string;
  sessionsRevoked: number;
  resolved: boolean;
  passwordResetRequired: boolean;
}

async function readResponses(userId: string): Promise<StoredResponse[]> {
  return owner!.query<StoredResponse>(
    `select id::text as id, trigger, sessions_revoked as "sessionsRevoked",
            resolved_at is not null as resolved,
            password_reset_required as "passwordResetRequired"
       from public.account_compromise_responses
      where user_id = $1
      order by opened_at`,
    [userId],
  );
}

async function actAs(userId: string, db: DatabaseAdapter): Promise<void> {
  const [session] = await db.query<{ role: string; subject: string }>(
    `select current_user as role, current_setting('request.jwt.claim.sub', true) as subject`,
  );
  expect(session).toEqual({ role: 'app_rls', subject: userId });
  scope.db = db;
  scope.userId = userId;
}

/** A session signed in now, after any response seeded an hour ago was opened. */
function freshSession(userId: string): IdentitySession {
  return {
    id: `sess_${randomUUID()}`,
    userId,
    status: 'active',
    createdAt: Date.now(),
    lastActiveAt: Date.now(),
    expireAt: null,
    latestActivity: null,
  };
}

const URL_PATH = 'https://agiworkforce.com/api/settings/security/compromise';

function report(): Promise<Response> {
  return POST(new NextRequest(URL_PATH, { method: 'POST' }));
}

function resolve(responseId: string): Promise<Response> {
  return PATCH(
    new NextRequest(URL_PATH, {
      method: 'PATCH',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ responseId }),
    }),
  );
}

async function leftovers(userIds: string[]): Promise<number> {
  const [row] = await owner!.query<{ count: number }>(
    `select (select count(*) from public.account_compromise_responses
              where user_id = any($1::text[]))
          + (select count(*) from public.identity_risk_observations
              where user_id = any($1::text[]))
          + (select count(*) from public.profiles where id = any($1::text[]))
          as count`,
    [userIds],
  );
  return Number(row?.count ?? -1);
}

afterEach(async () => {
  if (!live) return;
  const userIds = seededUsers.splice(0);
  scope.db = null;
  scope.session = null;
  for (const spy of Object.values(spies)) spy.mockClear();
  try {
    await owner!.execute(
      'delete from public.account_compromise_responses where user_id = any($1::text[])',
      [userIds],
    );
    await owner!.execute(
      'delete from public.identity_risk_observations where user_id = any($1::text[])',
      [userIds],
    );
    await owner!.execute('delete from public.profiles where id = any($1::text[])', [userIds]);
  } finally {
    expect(await leftovers(userIds)).toBe(0);
  }
});

afterAll(async () => {
  await rlsPool?.dispose();
  await owner?.dispose();
});

// llm-guardrail-allow: needs AGI_TEST_LIVE_RLS_WRITE_PATHS=1 and a loopback AGI_LIVE_DATABASE_URL pointing at a migrated Postgres.
describe.skipIf(!live)('account compromise on the restricted connection', () => {
  it.each([
    ['a signed-in session', cookieSessionDb],
    ['an API key', apiKeyDb],
  ])('records a reported compromise made through %s', async (_path, scopedDb) => {
    const userId = await newUser();

    await actAs(userId, scopedDb(userId));
    const response = await report();

    expect(response.status).toBe(202);
    const body = (await response.json()) as { responseId: string; passwordResetRequired: boolean };
    expect(body.passwordResetRequired).toBe(true);
    expect(await readResponses(userId)).toEqual([
      {
        id: body.responseId,
        trigger: 'reported',
        sessionsRevoked: 0,
        resolved: false,
        passwordResetRequired: true,
      },
    ]);
    expect(spies.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({ userId, eventType: 'account_compromise_reported' }),
    );

    const open = await GET(new NextRequest(URL_PATH));
    expect(await open.json()).toMatchObject({ response: { responseId: body.responseId } });
  });

  it.each([
    ['a signed-in session', cookieSessionDb],
    ['an API key', apiKeyDb],
  ])(
    'closes an open response through %s once the holder signed in again',
    async (_path, scopedDb) => {
      const userId = await newUser();
      const responseId = await seedOpenResponse(userId);
      scope.session = freshSession(userId);

      await actAs(userId, scopedDb(userId));
      const response = await resolve(responseId);

      expect(response.status).toBe(200);
      expect(await response.json()).toMatchObject({ status: 'resolved', outstanding: [] });
      expect(await readResponses(userId)).toEqual([
        expect.objectContaining({ id: responseId, resolved: true, passwordResetRequired: false }),
      ]);
    },
  );

  it("cannot close another person's response", async () => {
    const userId = await newUser();
    const otherUserId = await newUser();
    const othersResponseId = await seedOpenResponse(otherUserId);
    scope.session = freshSession(userId);

    await actAs(userId, cookieSessionDb(userId));
    const response = await resolve(othersResponseId);

    expect(response.status).toBe(404);
    expect(await readResponses(otherUserId)).toEqual([
      expect.objectContaining({ id: othersResponseId, resolved: false }),
    ]);
  });

  it('records the risk observation of an event emitted on the restricted connection', async () => {
    const userId = await newUser();

    await actAs(userId, cookieSessionDb(userId));
    await emitIdentitySecurityEvent(scope.db!, {
      userId,
      event: 'all_sessions_revoked',
      notify: false,
    });

    const rows = await owner!.query<{ eventKey: string }>(
      `select event_key as "eventKey" from public.identity_risk_observations where user_id = $1`,
      [userId],
    );
    expect(rows).toEqual([{ eventKey: 'all_sessions_revoked' }]);
  });
});
