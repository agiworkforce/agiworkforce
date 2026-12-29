import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type RlsDbModule = typeof import('@/lib/server/rls-db');
type NeonDbModule = typeof import('@/lib/server/neon-db');
type ApiAuthModule = typeof import('@/lib/api-auth');
type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type SecurityAuditModule = typeof import('@/lib/security-audit');

const scope = vi.hoisted(() => ({
  db: null as DatabaseAdapter | null,
  service: null as DatabaseAdapter | null,
  userId: '',
}));
const audit = vi.hoisted(() => vi.fn(async (_event: { eventType: string }) => undefined));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ApiAuthModule>()),
  getClerkAuthUser: vi.fn(async () => ({ userId: scope.userId })),
}));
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
  getNeonDb: vi.fn(() => scope.service),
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
  recordAuditEvent: audit,
}));

// Asking for the deletion of an account, asking twice and taking it back, against PostgreSQL with
// row security as in production. Runs only against a loopback AGI_LIVE_DATABASE_URL at a migrated
// database (CI's test job sets one); every case removes the rows it made.
const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = liveDatabaseUrl !== '' && LOOPBACK_HOSTS.has(new URL(liveDatabaseUrl).hostname);
const owner = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null!;
const rlsPool = live
  ? new PostgresDatabaseAdapter({
      connectionString: liveDatabaseUrl,
      unsafeAllowUnverifiedJwtSubject: true,
    })
  : null!;

const URL_BASE = 'http://localhost:3000/api/user/delete-account';
const accounts: string[] = [];
const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');

async function signUp(): Promise<string> {
  const userId = `deletion-${randomUUID()}`;
  accounts.push(userId);
  await owner.execute('insert into public.profiles (id, email) values ($1, $2)', [
    userId,
    `${userId}@example.test`,
  ]);
  return userId;
}

function signIn(userId: string): void {
  scope.userId = userId;
  scope.service = owner;
  scope.db = rlsPool.withUser(`${part({ alg: 'none' })}.${part({ sub: userId })}.x`).withOrg(null);
}

async function ask(userId: string): Promise<Response> {
  const { STEP_UP_TOKEN_HEADER } = await import('@/lib/server/step-up-auth');
  const { createStepUpGrant } = await import('@/lib/server/step-up/grant-token');
  const { DELETE } = await import('./route');
  const { token } = createStepUpGrant({
    userId,
    action: 'account.delete',
    resourceId: null,
    method: 'first_factor',
  });
  return DELETE(
    new NextRequest(URL_BASE, { method: 'DELETE', headers: { [STEP_UP_TOKEN_HEADER]: token } }),
  );
}

async function status() {
  const { GET } = await import('./route');
  return (await GET(new NextRequest(URL_BASE))).json();
}

async function takeBack({
  scheduledFor,
  requestedAt,
}: {
  scheduledFor: string;
  requestedAt: string | null;
}) {
  const { PUT } = await import('./cancel-schedule/route');
  return PUT(
    new NextRequest(`${URL_BASE}/cancel-schedule`, {
      method: 'PUT',
      body: JSON.stringify({ expectedSchedule: { scheduledFor, requestedAt } }),
    }),
  );
}

async function schedule(userId: string) {
  const [row] = await owner.query<{ requested: Date | null; due: Date | null }>(
    `select deletion_requested_at as requested, deletion_scheduled_for as due
       from public.profiles where id = $1`,
    [userId],
  );
  return row!;
}

beforeEach(() => {
  vi.stubEnv('CSRF_SECRET', 'test-only-secret-of-more-than-32-bytes');
});
afterEach(async () => {
  vi.unstubAllEnvs();
  audit.mockClear();
  for (const userId of accounts.splice(0)) {
    await owner.execute('delete from public.profiles where id = $1', [userId]);
  }
});
afterAll(async () => {
  await owner?.dispose();
  await rlsPool?.dispose();
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('asking for the deletion of an account', () => {
  it('keeps one deadline when it is asked twice at once, and only for the one who asked', async () => {
    const asking = await signUp();
    const other = await signUp();
    signIn(asking);

    const answers = await Promise.all([ask(asking), ask(asking)]);
    const bodies = await Promise.all(answers.map((answer) => answer.json()));

    expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
    const { due } = await schedule(asking);
    expect(bodies.map((body) => new Date(body.scheduledFor).getTime())).toEqual([
      due!.getTime(),
      due!.getTime(),
    ]);
    const requests = audit.mock.calls.filter(
      ([event]) => event.eventType === 'account_deletion_requested',
    );
    expect(requests).toHaveLength(1);
    expect(await status()).toMatchObject({ pending: true, canCancel: true, status: 'pending' });
    expect(await schedule(other)).toEqual({ requested: null, due: null });
  });

  it('refuses without a fresh confirmation, or with one that belongs to someone else', async () => {
    const asking = await signUp();
    const other = await signUp();
    signIn(asking);
    const { DELETE } = await import('./route');

    const bare = await DELETE(new NextRequest(URL_BASE, { method: 'DELETE' }));
    const borrowed = await ask(other);

    expect([bare.status, borrowed.status]).toEqual([403, 403]);
    expect(await schedule(asking)).toEqual({ requested: null, due: null });
  });

  it('takes back the deadline that was shown, once, and lets the person ask again', async () => {
    const asking = await signUp();
    signIn(asking);
    await ask(asking);
    const shown = await status();

    const answers = await Promise.all([takeBack(shown), takeBack(shown)]);
    const bodies = await Promise.all(answers.map((answer) => answer.json()));

    expect(answers.map((answer) => answer.status)).toEqual([200, 200]);
    expect(bodies.map((body) => body.cancelled).sort()).toEqual([false, true]);
    expect(await status()).toMatchObject({ pending: false, canCancel: false });

    await ask(asking);
    expect((await takeBack(shown)).status).toBe(409);
    expect((await schedule(asking)).due).not.toBeNull();
  });

  it('moves nothing once the deadline has passed', async () => {
    const asking = await signUp();
    signIn(asking);
    await owner.execute(
      `update public.profiles set deletion_requested_at = now() - interval '2 days',
              deletion_scheduled_for = now() - interval '1 minute' where id = $1`,
      [asking],
    );
    const before = await schedule(asking);
    const shown = await status();

    expect(shown).toMatchObject({ pending: true, canCancel: false, status: 'pending' });
    expect((await ask(asking)).status).toBe(409);
    expect((await takeBack(shown)).status).toBe(409);
    expect(await schedule(asking)).toEqual(before);
  });
});
