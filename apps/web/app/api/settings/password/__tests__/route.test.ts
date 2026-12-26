import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import type { AuthResult } from '@/lib/api-auth';
import { IdentityRequestRejectedError } from '@agiworkforce/identity';
type ScanModule0 = typeof import('@/lib/server/session-revocation');

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  authenticate: vi.fn(),
  getNeonDb: vi.fn(),
  resolveOrganization: vi.fn(),
  claimScope: vi.fn(),
  requireCsrfToken: vi.fn(),
  withRateLimit: vi.fn(),
  getUser: vi.fn(),
  verifyPassword: vi.fn(),
  setPassword: vi.fn(),
  requireStepUp: vi.fn(),
  factors: vi.fn(),
  revoke: vi.fn(),
  finishIntent: vi.fn(),
  revokeDevices: vi.fn(),
  announce: vi.fn(),
  logAuthFailure: vi.fn(),
}));

vi.mock('@/lib/server/refresh-token-family', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule1>()),
  REFRESH_FAMILY_COMPROMISE_REASONS: ['replayed', 'device_lost', 'admin_revoked'],
  finishFamilyAsCompromised: vi.fn(),
  revokeDeviceRefreshCredentials: vi.fn(),
  revokeEveryDeviceRefreshCredential: mocks.revokeDevices,
}));

vi.mock('@/lib/rate-limit', () => ({
  REDIS_OUTAGE_POLICY_ENV: 'AGI_RATE_LIMIT_REDIS_OUTAGE_POLICY',
  acquireManagedTurnSlot: vi.fn(),
  checkRateLimit: vi.fn(),
  clientIpRateLimitIdentifier: vi.fn(),
  getClientIpForRateLimit: vi.fn(),
  isSharedStoreQuotaExhausted: vi.fn(),
  rateLimitConfigs: vi.fn(),
  readManagedTurnSlots: vi.fn(),
  resolveRedisOutagePolicy: vi.fn(),
  resolveTierRateLimit: vi.fn(),
  withRateLimitHandler: vi.fn(),
  withRateLimit: mocks.withRateLimit,
}));
vi.mock('@/lib/csrf', () => ({
  generateCsrfToken: vi.fn(),
  getOrCreateAnonSession: vi.fn(),
  getSessionIdFromRequest: vi.fn(),
  isBearerTokenValid: vi.fn(),
  readCookie: vi.fn(),
  resetCsrfCache: vi.fn(),
  validateCsrfFromRequest: vi.fn(),
  verifyCsrfToken: vi.fn(),
  requireCsrfToken: mocks.requireCsrfToken,
}));
vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', () => ({
  getClerkAuthUser: mocks.authenticate,
  getClerkAuthorizedParties: vi.fn(),
  isAccountUnavailableError: vi.fn(),
  assertAccountActive: vi.fn(),
  getCookieSessionAuthUser: vi.fn(),
  getOptionalAuthUser: vi.fn(),
  getSuspendedAccountUser: vi.fn(),
  getSessionHolder: vi.fn(),
}));
vi.mock('@/lib/server/neon-db', () => ({
  getNeonDb: mocks.getNeonDb,
  getStripeWebhookDb: vi.fn(),
}));
vi.mock('@/lib/services/active-workspace-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  resolveActiveOrganizationId: mocks.resolveOrganization,
}));
vi.mock('@/lib/server/claimed-user-scope-db', () => ({
  createClaimedUserScopedDb: mocks.claimScope,
}));
vi.mock('@/lib/server/identity', () => ({
  getIdentityAuthorizedParties: vi.fn(),
  getIdentityUser: vi.fn(),
  getRequestIdentity: vi.fn(),
  verifyIdentitySessionToken: vi.fn(),
  getIdentityProvider: () => ({
    getUser: mocks.getUser,
    verifyPassword: mocks.verifyPassword,
    setPassword: mocks.setPassword,
  }),
}));
vi.mock('@/lib/server/step-up-auth', () => ({
  STEP_UP_TOKEN_HEADER: 'x-step-up-token',
  StepUpRequiredError: class StepUpRequiredError extends Error {},
  isStepUpRequiredError: vi.fn(),
  requireStepUp: mocks.requireStepUp,
}));
vi.mock('@/lib/server/step-up/second-factor', () => ({
  stepUpLevelFor: vi.fn(),
  readSecondFactorStatus: mocks.factors,
}));
vi.mock('@/lib/server/session-revocation', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  revokeEveryOtherSession: mocks.revoke,
  finishIntentRevocation: mocks.finishIntent,
}));
vi.mock('@/lib/server/two-factor-security-events', () => ({
  announceTwoFactorChange: mocks.announce,
  emailChangeHeldUntil: vi.fn(),
}));
vi.mock('@/lib/security-audit', () => ({
  SECURITY_EVENT_ACTIVITY_REDIS_KEY: 'agi-security-audit:pending-anomaly-check',
  auditEnvelopeFields: vi.fn(),
  auditRetentionClassFor: vi.fn(),
  consumePendingSecurityAnomalyCheck: vi.fn(),
  getClientIp: vi.fn(),
  logAuthorizationFailure: vi.fn(),
  logCsrfFailure: vi.fn(),
  logInvalidSignature: vi.fn(),
  logSecurityEvent: vi.fn(),
  logSuspiciousActivity: vi.fn(),
  recordAuditEvent: vi.fn(),
  sanitizeAuditDetail: vi.fn(),
  logAuthFailure: mocks.logAuthFailure,
  BLOCK_APPEAL_PATH: '/support',
  logRateLimitExceeded: vi.fn(),
}));

import { createError } from '@/lib/errors';
import { POST } from '../route';

const DB = { query: vi.fn() };
const SERVICE_DB = { query: vi.fn(), withUser: vi.fn() };

function request(body: unknown, headers: Record<string, string> = {}): NextRequest {
  return new NextRequest('http://localhost/api/settings/password', {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: typeof body === 'string' ? body : JSON.stringify(body),
  });
}

describe('POST /api/settings/password', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.requireCsrfToken.mockResolvedValue(null);
    mocks.withRateLimit.mockResolvedValue(null);
    mocks.authenticate.mockResolvedValue({
      userId: 'user-1',
      sessionIdentity: { subject: 'user-1', sessionId: 'sess-1' },
    });
    mocks.getNeonDb.mockReturnValue(SERVICE_DB);
    mocks.resolveOrganization.mockResolvedValue('org-1');
    mocks.claimScope.mockReturnValue(DB);
    mocks.getUser.mockResolvedValue({ id: 'user-1', passwordEnabled: true });
    mocks.factors.mockResolvedValue({ anySecondFactor: false, earlierEnrollmentPending: false });
    mocks.verifyPassword.mockResolvedValue(true);
    mocks.setPassword.mockResolvedValue(undefined);
    mocks.revoke.mockResolvedValue({
      ended: ['a', 'b'],
      alreadyGone: [],
      failed: [],
      incomplete: false,
      currentSession: undefined,
      targetCount: 2,
    });
    mocks.finishIntent.mockResolvedValue(true);
    mocks.revokeDevices.mockResolvedValue(3);
  });

  it('still ends device sign-ins and tells the owner when the session list cannot be read', async () => {
    mocks.revoke.mockRejectedValue(
      Object.assign(new Error('Service Unavailable'), { status: 503 }),
    );

    const response = await POST(request({ currentPassword: 'old', newPassword: 'longenough' }));

    expect(response.status).toBe(503);
    expect(JSON.stringify(await response.json())).toContain('Your password was changed');
    expect(mocks.revokeDevices).toHaveBeenCalledExactlyOnceWith(DB, 'user-1');
    expect(mocks.announce).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        event: 'password_changed',
        detail: { source: 'current_password', count: 0 },
      }),
    );
  });

  it('returns the CSRF refusal before resolving the caller', async () => {
    mocks.requireCsrfToken.mockResolvedValue(NextResponse.json({}, { status: 403 }));
    const response = await POST(request({ newPassword: 'longenough' }));
    expect(response.status).toBe(403);
    expect(mocks.authenticate).not.toHaveBeenCalled();
  });

  it('returns 401 when the caller has no session', async () => {
    mocks.authenticate.mockRejectedValue(createError.unauthorized());
    const response = await POST(request({ newPassword: 'longenough' }));
    expect(response.status).toBe(401);
    expect(mocks.setPassword).not.toHaveBeenCalled();
  });

  it.each([
    ['bearer', { authorization: 'Bearer native-session-token' }],
    ['cookie', { cookie: '__session=native-session-cookie' }],
  ] satisfies Array<[string, Record<string, string>]>)(
    'keeps mapped account and native identity separate for %s',
    async (_kind, headers) => {
      mocks.authenticate.mockResolvedValue({
        userId: 'product-account-7',
        sessionIdentity: { subject: 'native-subject-9', sessionId: 'sess-native-9' },
      });
      mocks.getUser.mockResolvedValue({ id: 'native-subject-9', passwordEnabled: true });
      mocks.factors.mockResolvedValue({ anySecondFactor: true, earlierEnrollmentPending: false });
      mocks.requireStepUp.mockResolvedValue({ method: 'totp' });
      const incoming = request(
        { currentPassword: 'old', newPassword: 'longenough' },
        {
          ...headers,
          'x-user-id': 'forged-account',
          'x-session-id': 'forged-session',
        },
      );

      const response = await POST(incoming);

      expect(response.status).toBe(200);
      expect(mocks.authenticate).toHaveBeenCalledExactlyOnceWith(incoming, {});
      expect(mocks.resolveOrganization).toHaveBeenCalledExactlyOnceWith(
        SERVICE_DB,
        'product-account-7',
        incoming,
      );
      expect(mocks.claimScope).toHaveBeenCalledExactlyOnceWith(SERVICE_DB, {
        userId: 'product-account-7',
        organizationId: 'org-1',
      });
      expect(SERVICE_DB.withUser).not.toHaveBeenCalled();
      expect(mocks.getUser).toHaveBeenCalledExactlyOnceWith('native-subject-9');
      expect(mocks.factors).toHaveBeenCalledExactlyOnceWith(
        DB,
        'product-account-7',
        'native-subject-9',
      );
      expect(mocks.requireStepUp).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'product-account-7',
          organizationId: 'org-1',
          action: 'password.change',
        }),
      );
      expect(mocks.withRateLimit).toHaveBeenCalledWith(
        incoming,
        'auth-password-reset',
        'user:product-account-7',
      );
      expect(mocks.verifyPassword).toHaveBeenCalledExactlyOnceWith('native-subject-9', 'old');
      expect(mocks.setPassword).toHaveBeenCalledExactlyOnceWith('native-subject-9', 'longenough');
      expect(mocks.revoke).toHaveBeenCalledWith(
        expect.anything(),
        'product-account-7',
        'sess-native-9',
        'native-subject-9',
      );
      expect(mocks.revokeDevices).toHaveBeenCalledExactlyOnceWith(DB, 'product-account-7');
      expect(mocks.finishIntent).toHaveBeenCalledWith(expect.anything(), 'product-account-7');
      expect(mocks.announce).toHaveBeenCalledWith(
        expect.objectContaining({
          userId: 'product-account-7',
          identitySubject: 'native-subject-9',
          event: 'password_changed',
          detail: { source: 'totp', count: 2 },
        }),
      );
    },
  );

  it.each([
    ['API key without native identity', { userId: 'product-account-7', apiKeyId: 'key-1' }],
    ['missing native identity', { userId: 'product-account-7' }],
    [
      'missing native session',
      {
        userId: 'product-account-7',
        sessionIdentity: { subject: 'native-subject-9', sessionId: null },
      },
    ],
    [
      'empty native session',
      {
        userId: 'product-account-7',
        sessionIdentity: { subject: 'native-subject-9', sessionId: '' },
      },
    ],
    [
      'empty native subject',
      {
        userId: 'product-account-7',
        sessionIdentity: { subject: '', sessionId: 'sess-native-9' },
      },
    ],
  ] satisfies Array<[string, AuthResult]>)(
    'refuses %s before password, factor and revocation work',
    async (_kind, auth) => {
      mocks.authenticate.mockResolvedValue(auth);

      const response = await POST(
        request(
          { currentPassword: 'old', newPassword: 'longenough' },
          {
            authorization: 'Bearer credential-without-native-session',
          },
        ),
      );

      expect(response.status).toBe(401);
      expect(mocks.authenticate).toHaveBeenCalledTimes(1);
      expect(mocks.getNeonDb).not.toHaveBeenCalled();
      expect(mocks.claimScope).not.toHaveBeenCalled();
      expect(mocks.getUser).not.toHaveBeenCalled();
      expect(mocks.factors).not.toHaveBeenCalled();
      expect(mocks.verifyPassword).not.toHaveBeenCalled();
      expect(mocks.setPassword).not.toHaveBeenCalled();
      expect(mocks.requireStepUp).not.toHaveBeenCalled();
      expect(mocks.revoke).not.toHaveBeenCalled();
      expect(mocks.revokeDevices).not.toHaveBeenCalled();
      expect(mocks.finishIntent).not.toHaveBeenCalled();
      expect(mocks.announce).not.toHaveBeenCalled();
    },
  );

  it('refuses an authenticated developer credential with 403 before password work', async () => {
    mocks.authenticate.mockResolvedValue({
      userId: 'product-account-7',
      surfaceClass: 'developer',
    });

    const response = await POST(
      request(
        { currentPassword: 'old', newPassword: 'longenough' },
        {
          authorization: 'Bearer verified-device-credential',
        },
      ),
    );

    expect(response.status).toBe(403);
    expect(mocks.authenticate).toHaveBeenCalledTimes(1);
    expect(mocks.getNeonDb).not.toHaveBeenCalled();
    expect(mocks.claimScope).not.toHaveBeenCalled();
    expect(mocks.getUser).not.toHaveBeenCalled();
    expect(mocks.factors).not.toHaveBeenCalled();
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
    expect(mocks.setPassword).not.toHaveBeenCalled();
    expect(mocks.requireStepUp).not.toHaveBeenCalled();
    expect(mocks.revoke).not.toHaveBeenCalled();
    expect(mocks.revokeDevices).not.toHaveBeenCalled();
    expect(mocks.finishIntent).not.toHaveBeenCalled();
    expect(mocks.announce).not.toHaveBeenCalled();
  });

  it('refuses a foreign provider user before factors or password mutation', async () => {
    mocks.getUser.mockResolvedValue({ id: 'foreign-native-subject', passwordEnabled: true });

    const response = await POST(request({ currentPassword: 'old', newPassword: 'longenough' }));

    expect(response.status).toBe(401);
    expect(mocks.factors).not.toHaveBeenCalled();
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
    expect(mocks.setPassword).not.toHaveBeenCalled();
    expect(mocks.revoke).not.toHaveBeenCalled();
    expect(mocks.announce).not.toHaveBeenCalled();
  });

  it('rejects a short password and unknown fields', async () => {
    expect((await POST(request({ newPassword: 'short' }))).status).toBe(400);
    expect((await POST(request({ newPassword: 'longenough', extra: true }))).status).toBe(400);
    expect((await POST(request('not json'))).status).toBe(400);
    expect(mocks.setPassword).not.toHaveBeenCalled();
  });

  it('returns 401 when the identity user is gone', async () => {
    mocks.getUser.mockResolvedValue(null);
    const response = await POST(request({ newPassword: 'longenough' }));
    expect(response.status).toBe(401);
  });

  it('requires the current password when one is set', async () => {
    const response = await POST(request({ newPassword: 'longenough' }));
    expect(response.status).toBe(400);
    expect(mocks.setPassword).not.toHaveBeenCalled();
  });

  it('rejects a wrong current password and logs the failure', async () => {
    mocks.verifyPassword.mockResolvedValue(false);
    const response = await POST(request({ currentPassword: 'wrong', newPassword: 'longenough' }));
    expect(response.status).toBe(400);
    expect(mocks.logAuthFailure).toHaveBeenCalledWith(
      expect.anything(),
      'invalid_current_password',
      'user-1',
    );
    expect(mocks.setPassword).not.toHaveBeenCalled();
  });

  it('returns the rate limit response keyed to the user', async () => {
    mocks.withRateLimit.mockResolvedValue(NextResponse.json({}, { status: 429 }));
    const response = await POST(request({ currentPassword: 'old', newPassword: 'longenough' }));
    expect(response.status).toBe(429);
    expect(mocks.withRateLimit).toHaveBeenCalledWith(
      expect.anything(),
      'auth-password-reset',
      'user:user-1',
    );
    expect(mocks.setPassword).not.toHaveBeenCalled();
  });

  it('demands step-up when a second factor is enrolled and propagates its refusal', async () => {
    mocks.factors.mockResolvedValue({ anySecondFactor: true, earlierEnrollmentPending: false });
    mocks.requireStepUp.mockRejectedValue(createError.forbidden('step up required'));
    const response = await POST(request({ currentPassword: 'old', newPassword: 'longenough' }));
    expect(response.status).toBe(403);
    expect(mocks.requireStepUp).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', action: 'password.change' }),
    );
    expect(mocks.setPassword).not.toHaveBeenCalled();
  });

  it('maps an identity rejection to a 400', async () => {
    mocks.setPassword.mockRejectedValue(
      new IdentityRequestRejectedError('Password has been found in a breach', 'pwned'),
    );
    const response = await POST(request({ currentPassword: 'old', newPassword: 'longenough' }));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      error: { message: 'Password has been found in a breach' },
    });
    expect(mocks.revoke).not.toHaveBeenCalled();
    expect(mocks.revokeDevices).not.toHaveBeenCalled();
  });

  it('changes the password, ends other sessions and announces it', async () => {
    const response = await POST(request({ currentPassword: 'old', newPassword: 'longenough' }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      success: true,
      otherSessionsEnded: 2,
      otherSessionsRemaining: 0,
      deviceCredentialsRevoked: 3,
    });
    expect(mocks.revokeDevices).toHaveBeenCalledWith(DB, 'user-1');
    expect(mocks.verifyPassword).toHaveBeenCalledWith('user-1', 'old');
    expect(mocks.setPassword).toHaveBeenCalledWith('user-1', 'longenough');
    expect(mocks.revoke).toHaveBeenCalledWith(expect.anything(), 'user-1', 'sess-1', 'user-1');
    expect(mocks.requireStepUp).not.toHaveBeenCalled();
    expect(mocks.announce).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'user-1',
        event: 'password_changed',
        organizationId: 'org-1',
        detail: { source: 'current_password', count: 2 },
      }),
    );
  });

  it('refuses to report success while an Ask from Siri token may still be live', async () => {
    mocks.finishIntent.mockResolvedValueOnce(false);
    const response = await POST(request({ currentPassword: 'old', newPassword: 'longenough' }));
    expect(response.status).toBe(503);
    expect(mocks.announce).toHaveBeenCalled();
  });

  it.each([
    { failed: ['c'], incomplete: false },
    { failed: [], incomplete: true },
  ])('does not mask provider cleanup $failed/$incomplete with intent success', async (partial) => {
    const sweep = {
      ended: ['a'],
      alreadyGone: [],
      currentSession: undefined,
      targetCount: 2,
      ...partial,
    };
    mocks.revoke.mockResolvedValue(sweep);
    mocks.finishIntent.mockResolvedValue(true);

    const response = await POST(request({ currentPassword: 'old', newPassword: 'longenough' }));

    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      error: { message: expect.stringContaining('Your password was changed') },
    });
    expect(mocks.setPassword).toHaveBeenCalledTimes(1);
    expect(mocks.revokeDevices).toHaveBeenCalledWith(DB, 'user-1');
    expect(mocks.finishIntent).toHaveBeenCalledWith(sweep, 'user-1');
  });

  it('does not report success when the device credentials could not be revoked', async () => {
    mocks.revokeDevices.mockRejectedValueOnce(new Error('connection reset'));
    const response = await POST(request({ currentPassword: 'old', newPassword: 'longenough' }));
    expect(response.status).toBe(500);
    expect(mocks.announce).not.toHaveBeenCalled();
  });

  it('sets a first password after step-up for an account without one', async () => {
    mocks.getUser.mockResolvedValue({ id: 'user-1', passwordEnabled: false });
    mocks.requireStepUp.mockResolvedValue({ method: 'email_code' });
    const response = await POST(request({ newPassword: 'longenough' }));
    expect(response.status).toBe(200);
    expect(mocks.verifyPassword).not.toHaveBeenCalled();
    expect(mocks.announce).toHaveBeenCalledWith(
      expect.objectContaining({ detail: { source: 'email_code', count: 2 } }),
    );
  });
});

type ImportedModule0 = typeof import('@/lib/services/active-workspace-service');

type ImportedModule1 = typeof import('@/lib/server/refresh-token-family');
