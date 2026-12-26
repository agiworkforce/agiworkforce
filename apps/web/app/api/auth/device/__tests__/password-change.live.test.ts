// @vitest-environment node
import { createHash, randomUUID } from 'node:crypto';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { ACCOUNT_MINIMUM_AGE } from '@agiworkforce/types';
import { NextRequest } from 'next/server';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type RateLimitModule = typeof import('@/lib/rate-limit');
type IdentityModule = typeof import('@/lib/server/identity');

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

const service = vi.hoisted(() => ({ db: null as DatabaseAdapter | null }));
const provider = vi.hoisted(() => ({ getIdentityUser: vi.fn() }));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: () => service.db,
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: vi.fn(async () => null),
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityUser: provider.getIdentityUser,
}));

process.env['JWT_SECRET'] ??= 'password-change-live-fixture-secret-long-enough';

const { POST: refresh } = await import('../refresh/route');
const { POST: exchange } = await import('../token/route');
const { endDeviceSignInsOlderThanPassword } = await import('@/lib/server/device-password-change');
const { CURRENT_TERMS_VERSION } = await import('@/lib/server/terms');

const owner = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null;
service.db = owner;

const HOUR_MS = 60 * 60 * 1000;
const hoursAgo = (hours: number) => new Date(Date.now() - hours * HOUR_MS);
const sha256 = (value: string) => createHash('sha256').update(value).digest('hex');
const seeded: string[] = [];

async function newAccount(): Promise<string> {
  const userId = `qa-password-change-${randomUUID()}`;
  seeded.push(userId);
  await owner!.execute(
    `insert into public.profiles
       (id, email, terms_version, terms_accepted_at, adult_eligibility_outcome,
        adult_eligibility_minimum_age, adult_eligibility_method, adult_eligibility_surface,
        adult_eligibility_decided_at)
     values ($1, $2, $3, now(), 'eligible', $4, 'declared_age', 'web', now())`,
    [userId, `${userId}@example.test`, CURRENT_TERMS_VERSION, ACCOUNT_MINIMUM_AGE],
  );
  return userId;
}

async function newToken(
  userId: string,
  createdAt: Date,
  options: { familyId?: string; spent?: boolean } = {},
): Promise<{ token: string; familyId: string }> {
  const token = `${randomUUID()}${randomUUID()}`;
  const familyId = options.familyId ?? randomUUID();
  await owner!.execute(
    `insert into public.device_refresh_tokens
       (family_id, user_id, token_hash, expires_at, created_at, used_at)
     values ($1, $2, $3, now() + interval '30 days', $4, $5)`,
    [familyId, userId, sha256(token), createdAt, options.spent ? createdAt : null],
  );
  return { token, familyId };
}

async function endedFamilies(userId: string): Promise<string[]> {
  const rows = await owner!.query<{ family_id: string }>(
    `select family_id from public.device_refresh_token_families
      where user_id = $1 and revoked_at is not null`,
    [userId],
  );
  return rows.map((row) => row.family_id);
}

function post(path: string, body: unknown): NextRequest {
  return new NextRequest(`https://app.test/api/auth/device/${path}`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

const passwordChanged = (at: Date | null) =>
  provider.getIdentityUser.mockResolvedValue({ passwordUpdatedAt: at?.getTime() ?? null });

// llm-guardrail-allow: requires a local disposable database holding the full chain; removes the accounts it adds.
describe.skipIf(!live)('device sign-ins from before a password change, live PostgreSQL', () => {
  beforeEach(() => provider.getIdentityUser.mockReset());

  afterEach(async () => {
    const accounts = seeded.splice(0);
    for (const table of [
      'device_refresh_tokens',
      'device_refresh_token_families',
      'device_authorization_codes',
    ]) {
      await owner!.execute(`delete from public.${table} where user_id = any($1::text[])`, [
        accounts,
      ]);
    }
    await owner!.execute('delete from public.profiles where id = any($1::text[])', [accounts]);
  });

  afterAll(async () => {
    await owner?.dispose();
  });

  it('refuses to renew one, and renews one started after the change', async () => {
    const userId = await newAccount();
    const before = await newToken(userId, hoursAgo(3));
    const after = await newToken(userId, hoursAgo(1));
    passwordChanged(hoursAgo(2));

    const refused = await refresh(post('refresh', { refresh_token: before.token }));
    const renewed = await refresh(post('refresh', { refresh_token: after.token }));

    expect(refused.status).toBe(400);
    await expect(refused.json()).resolves.toEqual({ error: 'invalid_grant' });
    expect(renewed.status).toBe(200);
    expect(await endedFamilies(userId)).toEqual([before.familyId]);
  });

  it('counts from when the device signed in, not from its latest renewal', async () => {
    const userId = await newAccount();
    const { familyId } = await newToken(userId, hoursAgo(3), { spent: true });
    const renewed = await newToken(userId, hoursAgo(1), { familyId });
    passwordChanged(hoursAgo(2));

    const response = await refresh(post('refresh', { refresh_token: renewed.token }));

    expect(response.status).toBe(400);
    expect(await endedFamilies(userId)).toEqual([familyId]);
  });

  it('keeps the credential usable when the provider cannot be read', async () => {
    const userId = await newAccount();
    const { token } = await newToken(userId, hoursAgo(1));
    provider.getIdentityUser.mockRejectedValueOnce(new Error('provider offline'));

    const unread = await refresh(post('refresh', { refresh_token: token }));
    passwordChanged(null);
    const retried = await refresh(post('refresh', { refresh_token: token }));

    expect(unread.status).toBe(503);
    expect(retried.status).toBe(200);
  });

  it('issues nothing for a code approved before the change', async () => {
    const userId = await newAccount();
    const deviceCode = randomUUID();
    await owner!.execute(
      `insert into public.device_authorization_codes
         (device_id, user_code, user_id, status, expires_at, created_at, authorized_at)
       values ($1, $2, $3, 'approved', now() + interval '10 minutes', $4, $4)`,
      [deviceCode, `LIVE-${deviceCode.slice(0, 4).toUpperCase()}`, userId, hoursAgo(3)],
    );
    passwordChanged(hoursAgo(2));

    const response = await exchange(post('token', { device_code: deviceCode }));

    expect(response.status).toBe(400);
    await expect(
      owner!.query('select id from public.device_refresh_tokens where user_id = $1', [userId]),
    ).resolves.toEqual([]);
  });

  it('ends an Ask from Siri token issued before the change and keeps a later one', async () => {
    const userId = await newAccount();
    for (const [install, at] of [
      ['install-before', hoursAgo(3)],
      ['install-after', hoursAgo(1)],
    ] as const) {
      await owner!.execute(
        `insert into public.mobile_intent_tokens (user_id, install_id, token_hash, created_at)
         values ($1, $2, $3, $4)`,
        [userId, install, sha256(randomUUID()), at],
      );
    }

    await endDeviceSignInsOlderThanPassword(userId, { passwordUpdatedAt: hoursAgo(2).getTime() });

    await expect(
      owner!.query(
        'select install_id from public.mobile_intent_tokens where user_id = $1 and revoked_at is null',
        [userId],
      ),
    ).resolves.toEqual([{ install_id: 'install-after' }]);
  });
});
