import { randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { ACCOUNT_SECURITY_POLICY } from '@agiworkforce/cloud-contracts/account-security';
import { IdentityRequestRejectedError } from '@agiworkforce/identity';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AccountSecurityCaller } from '../service';

type NeonDbModule = typeof import('@/lib/server/neon-db');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type StepUpAuthModule = typeof import('@/lib/server/step-up-auth');
type IdentityModule = typeof import('@/lib/server/identity');
type NoticesModule = typeof import('@/lib/services/account-activity-notifications');

const scope = vi.hoisted(() => ({ owner: null as DatabaseAdapter | null }));
const provider = vi.hoisted(() => ({
  getUser: vi.fn(),
  setPassword: vi.fn(),
  revokeSession: vi.fn(),
  listUserSessions: vi.fn(),
}));
const notify = vi.hoisted(() =>
  vi.fn(async (_db: unknown, _input: { event: string }) => undefined),
);

vi.mock('server-only', () => ({}));
vi.mock('@/lib/server/neon-db', async (importOriginal) => ({
  ...(await importOriginal<NeonDbModule>()),
  getNeonDb: vi.fn(() => scope.owner),
}));
// The audit trail is append-only, so rows written here could not be cleaned up.
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/step-up-auth', async (importOriginal) => ({
  ...(await importOriginal<StepUpAuthModule>()),
  requireStepUp: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityProvider: () => provider,
}));
vi.mock('@/lib/services/account-activity-notifications', async (importOriginal) => ({
  ...(await importOriginal<NoticesModule>()),
  notifyIdentitySecurityEvent: notify,
  notifyAccountCompromiseContained: vi.fn(async () => undefined),
}));

// Advanced Account Security against PostgreSQL: the emailed link that turns it off, the saved batch
// of recovery keys, and the rule that keeps enough ways to sign in. Runs only against a loopback
// AGI_LIVE_DATABASE_URL at a migrated database (CI's test job sets one).
const liveDatabaseUrl = process.env['AGI_LIVE_DATABASE_URL'] ?? '';
const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]']);
const live = liveDatabaseUrl !== '' && LOOPBACK_HOSTS.has(new URL(liveDatabaseUrl).hostname);
const db = live ? new PostgresDatabaseAdapter({ connectionString: liveDatabaseUrl }) : null!;
scope.owner = db;

const people: string[] = [];
const request = () => new NextRequest('http://localhost/api/account-security');

async function person(): Promise<AccountSecurityCaller> {
  const { createClaimedUserScopedDb } = await import('@/lib/server/claimed-user-scope-db');
  const userId = `secure-${randomUUID()}`;
  people.push(userId);
  await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
    userId,
    `${userId}@example.test`,
  ]);
  return {
    db: createClaimedUserScopedDb(db, { userId, organizationId: null }),
    userId,
    organizationId: null,
    surface: 'web',
    sessionId: `sess_${randomUUID()}`,
  } as AccountSecurityCaller;
}

async function addKeys(caller: AccountSecurityCaller, count: number): Promise<string[]> {
  const { insertCredential } = await import('../store');
  const ids: string[] = [];
  for (let index = 0; index < count; index += 1) {
    const stored = await insertCredential(caller.db, caller.userId, {
      credentialId: randomUUID(),
      publicKey: 'A'.repeat(120),
      signCount: 0,
      transports: ['internal'],
      deviceType: 'multiDevice',
      backedUp: true,
      name: `Key ${index + 1}`,
    });
    ids.push(stored!.id);
  }
  return ids;
}

async function savedBatch(
  caller: AccountSecurityCaller,
): Promise<{ batch: string; keys: string[] }> {
  const { prepareRecoveryKeys } = await import('../service');
  const prepared = await prepareRecoveryKeys(caller);
  return { batch: prepared.recoveryBatchId, keys: [...prepared.recoveryKeys] };
}

async function turnOn(caller: AccountSecurityCaller): Promise<string> {
  const { armEnrollmentUndo, promotePendingRecoveryKeys } = await import('../store');
  const { hashUndoToken } = await import('../secrets');
  const { batch } = await savedBatch(caller);
  await promotePendingRecoveryKeys(caller.db, {
    userId: caller.userId,
    sessionId: caller.sessionId,
    batchId: batch,
    mode: 'enroll',
  });
  const token = `undo-${randomUUID()}`;
  await armEnrollmentUndo(caller.db, {
    userId: caller.userId,
    sessionId: caller.sessionId,
    tokenHash: hashUndoToken(token),
    ttlHours: 24,
  });
  return token;
}

async function openLink(token: string) {
  const { turnOffFromEmailLink } = await import('../undo');
  return turnOffFromEmailLink(db, token, request());
}

async function enrollment(userId: string) {
  const [row] = await db.query<{
    enrolled: boolean;
    open_cleanup: boolean;
    keys: number;
    hashes: string[];
  }>(
    `select enrolled_at is not null as enrolled,
            undo_cleanup_token_hash is not null as open_cleanup,
            recovery_key_hashes as hashes,
            (select count(*)::int from public.account_security_credentials c
              where c.user_id = e.user_id) as keys
       from public.account_security_enrollments e where user_id = $1`,
    [userId],
  );
  return row!;
}

const noticesOf = (event: string) =>
  notify.mock.calls.filter(([, input]) => input.event === event).length;

beforeEach(() => {
  vi.stubEnv('AGI_KV_PROVIDER', 'none');
  notify.mockClear();
  provider.getUser.mockReset().mockResolvedValue({ passwordEnabled: true });
  provider.setPassword.mockReset().mockResolvedValue(undefined);
  provider.revokeSession.mockReset().mockResolvedValue(undefined);
  provider.listUserSessions.mockReset().mockResolvedValue({ sessions: [], totalCount: 0 });
});
afterEach(async () => {
  vi.unstubAllEnvs();
  for (const userId of people.splice(0)) {
    await db.execute(`delete from public.profiles where id = $1`, [userId]);
  }
});
afterAll(async () => {
  await db?.dispose();
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('turning Advanced Account Security off from the emailed link', () => {
  it('finishes only what is left when half of it failed, and then the link is used up', async () => {
    const caller = await person();
    await addKeys(caller, 2);
    const token = await turnOn(caller);
    provider.listUserSessions.mockRejectedValueOnce(new Error('provider unavailable'));

    await expect(openLink(token)).rejects.toMatchObject({ statusCode: 503 });
    expect(await enrollment(caller.userId)).toMatchObject({
      enrolled: false,
      open_cleanup: true,
      keys: 0,
    });
    expect(provider.setPassword).toHaveBeenCalledTimes(1);

    expect(await openLink(token)).toEqual({ sessionsSignedOut: 1, passwordReset: true });
    expect(provider.setPassword).toHaveBeenCalledTimes(1);
    expect(noticesOf('advanced_security_disabled')).toBe(1);
    expect(await enrollment(caller.userId)).toMatchObject({ open_cleanup: false });

    await expect(openLink(token)).rejects.toMatchObject({ statusCode: 404 });
  });

  it.each([
    ['the session that turned it on is already gone', true, 1],
    ['the provider refuses to end that session', false, 0],
  ])('counts what ended when %s', async (_label, absent, sessionsSignedOut) => {
    const caller = await person();
    const token = await turnOn(caller);
    provider.revokeSession.mockRejectedValue(
      new IdentityRequestRejectedError('Refused', absent ? 'resource_not_found' : 'bad', absent),
    );

    expect(await openLink(token)).toEqual({ sessionsSignedOut, passwordReset: true });
    expect(await enrollment(caller.userId)).toMatchObject({ open_cleanup: !absent });
  });

  it('is carried out once when the link is opened twice at once', async () => {
    const caller = await person();
    const token = await turnOn(caller);

    const results = await Promise.allSettled([openLink(token), openLink(token)]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(provider.setPassword).toHaveBeenCalledTimes(1);
    expect(noticesOf('advanced_security_disabled')).toBe(1);
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('the recovery keys of an account', () => {
  it('are the batch the person saved, never one that a later request replaced', async () => {
    const { confirmReplacementRecoveryKeys } = await import('../service');
    const caller = await person();
    await turnOn(caller);
    const before = (await enrollment(caller.userId)).hashes;
    const first = await savedBatch(caller);
    const second = await savedBatch(caller);

    await expect(
      confirmReplacementRecoveryKeys(caller, first.batch, request()),
    ).rejects.toMatchObject({ statusCode: 409 });
    expect((await enrollment(caller.userId)).hashes).toEqual(before);

    await expect(
      confirmReplacementRecoveryKeys(
        { ...caller, sessionId: 'sess_other' },
        second.batch,
        request(),
      ),
    ).rejects.toMatchObject({ statusCode: 409 });

    const twice = await Promise.allSettled([
      confirmReplacementRecoveryKeys(caller, second.batch, request()),
      confirmReplacementRecoveryKeys(caller, second.batch, request()),
    ]);
    expect(twice.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const { hashes } = await enrollment(caller.userId);
    expect(hashes).toHaveLength(second.keys.length);
    expect(hashes).not.toEqual(before);
  });
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('the passkeys and security keys of an account', () => {
  it('never drop below the minimum when two are removed at once', async () => {
    const { removeCredential } = await import('../service');
    const caller = await person();
    const minimum = ACCOUNT_SECURITY_POLICY.minimumSignInMethods;
    const ids = await addKeys(caller, minimum + 1);
    await turnOn(caller);

    const results = await Promise.allSettled([
      removeCredential(caller, ids[0]!, request()),
      removeCredential(caller, ids[1]!, request()),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(await enrollment(caller.userId)).toMatchObject({ keys: minimum });
  });

  it('cannot be removed by somebody else', async () => {
    const { removeCredential } = await import('../service');
    const [caller, stranger] = [await person(), await person()];
    const [id] = await addKeys(caller, 1);

    await expect(removeCredential(stranger, id!, request())).rejects.toMatchObject({
      statusCode: 404,
    });
    expect(
      await caller.db.query('select id from public.account_security_credentials'),
    ).toHaveLength(1);
  });
});
