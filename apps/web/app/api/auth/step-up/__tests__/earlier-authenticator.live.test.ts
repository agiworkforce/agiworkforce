import { createHash, createHmac, randomUUID } from 'node:crypto';
import { NextRequest } from 'next/server';
import { PostgresDatabaseAdapter, type DatabaseAdapter } from '@agiworkforce/data-layer';
import { IdentityRequestRejectedError } from '@agiworkforce/identity';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type CsrfModule = typeof import('@/lib/csrf');
type RateLimitModule = typeof import('@/lib/rate-limit');
type SecurityAuditModule = typeof import('@/lib/security-audit');
type SessionAccountModule = typeof import('@/lib/server/session-account');
type SessionProofModule = typeof import('@/lib/server/step-up/session-proof');
type IdentityModule = typeof import('@/lib/server/identity');
type SessionAgeModule = typeof import('@/lib/auth/session-age');
type PolicyGateModule = typeof import('@/lib/mfa-policy-gate');

const mocks = vi.hoisted(() => ({
  db: null as DatabaseAdapter | null,
  userId: '',
  firstFactorMinutes: 0 as number | null,
  registerSecondFactor: vi.fn(),
  removeSecondFactor: vi.fn(),
  announce: vi.fn(async () => undefined),
  audit: vi.fn(async (_event: { eventType: string }) => undefined),
  limits: vi.fn(async (..._args: unknown[]) => null),
}));

vi.mock('server-only', () => ({}));
vi.mock('@/lib/csrf', async (importOriginal) => ({
  ...(await importOriginal<CsrfModule>()),
  requireCsrfToken: vi.fn(async () => null),
}));
vi.mock('@/lib/rate-limit', async (importOriginal) => ({
  ...(await importOriginal<RateLimitModule>()),
  withRateLimit: mocks.limits,
}));
// The audit trail is append-only, so rows written here could not be cleaned up.
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<SecurityAuditModule>()),
  recordAuditEvent: mocks.audit,
}));
vi.mock('@/lib/server/session-account', async (importOriginal) => ({
  ...(await importOriginal<SessionAccountModule>()),
  getSessionAccountDb: vi.fn(async () => ({
    db: mocks.db,
    userId: mocks.userId,
    organizationId: null,
    sessionIdentity: { subject: mocks.userId, sessionId: 'session-1' },
  })),
}));
vi.mock('@/lib/server/step-up/session-proof', async (importOriginal) => ({
  ...(await importOriginal<SessionProofModule>()),
  readSessionFactorAge: vi.fn(async () => ({
    firstFactorMinutes: mocks.firstFactorMinutes,
    secondFactorMinutes: null,
  })),
}));
vi.mock('@/lib/auth/session-age', async (importOriginal) => ({
  ...(await importOriginal<SessionAgeModule>()),
  readSessionStarts: vi.fn(async () => ({ startedAt: 0, effectiveStartedAt: 0 })),
}));
vi.mock('@/lib/server/identity', async (importOriginal) => ({
  ...(await importOriginal<IdentityModule>()),
  getIdentityProvider: () => ({
    getUser: async () => ({
      id: mocks.userId,
      totpEnabled: false,
      twoFactorEnabled: false,
      backupCodesEnabled: false,
    }),
    registerSecondFactor: mocks.registerSecondFactor,
    removeSecondFactor: mocks.removeSecondFactor,
  }),
}));
vi.mock('@/lib/mfa-policy-gate', async (importOriginal) => ({
  ...(await importOriginal<PolicyGateModule>()),
  rememberMfaEnrollment: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/two-factor-security-events', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  announceTwoFactorChange: mocks.announce,
  emailChangeHeldUntil: vi.fn(),
}));

const PEPPER = randomUUID() + randomUUID();
process.env['TOTP_ENCRYPTION_KEY'] = PEPPER;
process.env['CSRF_SECRET'] = 'earlier-authenticator-secret-that-is-long-enough';

import {
  generateTOTPCode,
  generateTOTPSecret,
} from '@/features/settings/services/user-preferences';
import { sealTotpSecret } from '@/lib/crypto/totp-envelope';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { resetStepUpSigningKeyCache } from '@/lib/server/step-up/grant-token';
import { DELETE, GET as readTwoFactor } from '@/app/api/settings/2fa/route';
import { POST } from '../route';

// An authenticator from the earlier scheme that the sign-in provider refuses to take over, against
// PostgreSQL with row security. Runs only against a loopback AGI_LIVE_DATABASE_URL at a migrated
// database (CI's test job sets one).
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

const b64 = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
const keyed = (code: string) =>
  `h1.${createHmac('sha256', PEPPER).update(code.toUpperCase()).digest('hex')}`;
const unkeyed = (code: string) => createHash('sha256').update(code.toUpperCase()).digest('hex');
let secret = '';

function askFor(earlierCode?: string): Promise<Response> {
  return POST(
    new NextRequest('https://app.test/api/auth/step-up', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action: 'two_factor.disable', ...(earlierCode && { earlierCode }) }),
    }),
  );
}

const enrollment = () =>
  db.query<{ backup_codes_hashed: string[] }>(
    `select backup_codes_hashed from public.user_two_factor where user_id = $1`,
    [mocks.userId],
  );

beforeEach(async () => {
  if (!live) return;
  vi.clearAllMocks();
  resetStepUpSigningKeyCache();
  mocks.registerSecondFactor.mockRejectedValue(
    new IdentityRequestRejectedError('Refused', 'form_param_invalid'),
  );
  mocks.firstFactorMinutes = 0;
  mocks.userId = `earlier-${randomUUID()}`;
  mocks.db = rlsPool
    .withUser(`${b64({ alg: 'none' })}.${b64({ sub: mocks.userId })}.x`)
    .withOrg(null);
  secret = generateTOTPSecret();
  await db.execute(`insert into public.profiles (id, email) values ($1, $2)`, [
    mocks.userId,
    `${mocks.userId}@example.test`,
  ]);
  await db.execute(
    `insert into public.user_two_factor (user_id, totp_secret_enc, backup_codes_hashed, enabled)
     values ($1, $2, $3::text[], true)`,
    [mocks.userId, sealTotpSecret(secret), [keyed('abcd2345'), unkeyed('wxyz6789')]],
  );
});
afterEach(async () => {
  if (!live) return;
  await db.execute(`delete from public.user_two_factor where user_id = $1`, [mocks.userId]);
  await db.execute(`delete from public.profiles where id = $1`, [mocks.userId]);
});
afterAll(async () => {
  await Promise.all([db?.dispose(), rlsPool?.dispose()]);
});

// llm-guardrail-allow: needs a loopback AGI_LIVE_DATABASE_URL at a migrated Postgres, which ci.yml js-verify sets for its test step; every case deletes the rows it made under ids of its own.
describe.skipIf(!live)('an earlier authenticator the provider refuses', () => {
  it('lets the person turn it off with a code from that authenticator', async () => {
    const asked = await askFor();
    expect(asked.status).toBe(403);
    expect((await asked.json()).error.code).toBe('STEP_UP_EARLIER_CODE_REQUIRED');

    const granted = await askFor(await generateTOTPCode(secret));
    expect(granted.status).toBe(200);
    const { token, method } = await granted.json();
    expect(method).toBe('second_factor');

    const url = 'https://app.test/api/settings/2fa';
    const before = await readTwoFactor(new NextRequest(url));
    expect(await before.json()).toMatchObject({ enabled: false, earlier_enrollment: true });
    expect((await DELETE(new NextRequest(url, { method: 'DELETE' }))).status).toBe(403);
    expect(await enrollment()).toHaveLength(1);
    const removed = await DELETE(
      new NextRequest(url, { method: 'DELETE', headers: { [STEP_UP_TOKEN_HEADER]: token } }),
    );
    expect(removed.status).toBe(200);
    expect(await enrollment()).toEqual([]);
    expect(mocks.removeSecondFactor).not.toHaveBeenCalled();
    expect(mocks.announce).toHaveBeenCalledTimes(1);

    expect((await (await askFor()).json()).method).toBe('first_factor');
  });

  it('accepts one authenticator code once, also when it is sent twice at the same moment', async () => {
    const code = await generateTOTPCode(secret);
    const answers = await Promise.all([askFor(code), askFor(code)]);
    expect(answers.map((answer) => answer.status).sort()).toEqual([200, 403]);
    expect((await askFor(code)).status).toBe(403);
  });

  it('spends a backup code, whichever way it was stored', async () => {
    for (const [code, left] of [
      ['ABCD-2345', 1],
      ['wxyz6789', 0],
    ] as const) {
      expect((await askFor(code)).status).toBe(200);
      expect((await enrollment())[0]?.backup_codes_hashed).toHaveLength(left);
      expect((await askFor(code)).status).toBe(403);
    }
  });

  it('refuses a wrong code, counts it and records it', async () => {
    const refused = await askFor('000000x');

    expect(refused.status).toBe(403);
    expect((await refused.json()).error.code).toBe('STEP_UP_EARLIER_CODE_REJECTED');
    expect(mocks.limits).toHaveBeenLastCalledWith(
      expect.anything(),
      '2fa-verify',
      `user:${mocks.userId}`,
    );
    expect(mocks.audit).toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'step_up_failed' }),
    );
  });

  it('never takes the code in place of a fresh sign-in, and leaves the code unspent', async () => {
    mocks.firstFactorMinutes = null;
    const refused = await askFor('ABCD-2345');

    expect((await refused.json()).error).toMatchObject({
      code: 'STEP_UP_VERIFICATION_REQUIRED',
      details: { level: 'first_factor' },
    });
    expect((await enrollment())[0]?.backup_codes_hashed).toHaveLength(2);
  });
});
