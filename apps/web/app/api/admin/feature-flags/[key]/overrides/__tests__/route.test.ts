import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType0 = typeof import('@/lib/security-audit');
import { NextRequest } from 'next/server';

vi.mock('server-only', () => ({}));

const mocks = vi.hoisted(() => ({
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(),
  withRateLimit: vi.fn(),
  requireCsrfToken: vi.fn(),
  setFlagOverride: vi.fn(),
  removeFlagOverride: vi.fn(),
  recordAuditEvent: vi.fn(async () => undefined),
  logSecurityEvent: vi.fn(async () => undefined),
  listFlagOverrides: vi.fn(),
}));

vi.mock('@/lib/logger', () => ({
  PINO_LEVELS: vi.fn(),
  loggerOptions: vi.fn(),
  resolveLogLevel: vi.fn(),
  shouldUsePrettyLogTransport: vi.fn(),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/api-auth', () => ({
  getCookieSessionAuthUser: vi.fn(),
  getClerkAuthorizedParties: vi.fn(),
  getOptionalAuthUser: vi.fn(),
  getSuspendedAccountUser: vi.fn(),
  isAccountUnavailableError: vi.fn(),
  getClerkAuthUser: mocks.getClerkAuthUser,
  assertAccountActive: mocks.assertAccountActive,
  getSessionHolder: vi.fn(),
}));
vi.mock('@/lib/server/identity', () => ({
  getIdentityAuthorizedParties: vi.fn(),
  getIdentityProvider: vi.fn(),
  getRequestIdentity: vi.fn(),
  verifyIdentitySessionToken: vi.fn(),
  getIdentityUser: vi.fn(),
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
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  recordAuditEvent: mocks.recordAuditEvent,
  logSecurityEvent: mocks.logSecurityEvent,
}));
vi.mock('@/lib/feature-flags/flag-store', () => ({
  UnreadableFlagDefinitionsError: vi.fn(),
  getActiveFlagDefinitions: vi.fn(),
  getSubjectOverrides: vi.fn(),
  heldFlagDefinitions: vi.fn(),
  listFlagDefinitions: vi.fn(),
  resetFlagDefinitionCache: vi.fn(),
  restoreFlagDefinition: vi.fn(),
  archiveFlagDefinition: vi.fn(),
  archiveStaleFlagDefinition: vi.fn(),
  deleteFlagOverride: vi.fn(),
  ensureFlagDefinition: vi.fn(),
  getFlagDefinition: vi.fn(),
  insertFlagDefinition: vi.fn(),
  listFlagOverrides: mocks.listFlagOverrides,
  setFlagKillSwitch: vi.fn(),
  updateFlagDefinition: vi.fn(),
  upsertFlagOverride: vi.fn(),
}));
vi.mock('@/lib/feature-flags/flag-admin-service', () => ({
  KILL_SWITCH_ENGAGED: vi.fn(),
  KILL_SWITCH_RELEASED: vi.fn(),
  BILLING_UPGRADES_CLOSED_STATUS: 'upgrades_closed',
  BILLING_UPGRADES_OPENED_STATUS: 'upgrades_opened',
  archiveFlag: vi.fn(),
  cleanUpStaleFlags: vi.fn(),
  clearFeatureVersionDisable: vi.fn(),
  createFlag: vi.fn(),
  disableFeatureForVersions: vi.fn(),
  engageKillSwitch: vi.fn(),
  setBillingUpgradesOpen: vi.fn(),
  toggleFlagKillSwitch: vi.fn(),
  updateFlag: vi.fn(),
  setFlagOverride: mocks.setFlagOverride,
  removeFlagOverride: mocks.removeFlagOverride,
}));

import { createError } from '@/lib/errors';
import { flagOverrideResource } from '@/features/admin/lib/step-up-resources';
import { STEP_UP_TOKEN_HEADER } from '@/lib/server/step-up-auth';
import { createStepUpGrant } from '@/lib/server/step-up/grant-token';
import { DELETE, PUT } from '../route';

const OPERATOR = 'operator_1';

function proof(resourceId: string): Record<string, string> {
  const { token } = createStepUpGrant({
    userId: OPERATOR,
    action: 'admin.flag_change',
    resourceId,
    method: 'first_factor',
  });
  return { [STEP_UP_TOKEN_HEADER]: token };
}

function request(method: string, body: unknown, proofForOverride?: string | null): NextRequest {
  const { subject, subjectId } = body as { subject: string; subjectId: string };
  // The proof names the flag, whose override and which account, as the page sends it.
  const proofFor =
    proofForOverride === undefined
      ? flagOverrideResource('chat.canvas', subject, subjectId)
      : proofForOverride;
  return new NextRequest('http://localhost/api/admin/feature-flags/chat.canvas/overrides', {
    method,
    headers: {
      'content-type': 'application/json',
      ...(proofFor === null ? {} : proof(proofFor)),
    },
    body: JSON.stringify(body),
  });
}

function context(key = 'chat.canvas') {
  return { params: Promise.resolve({ key }) };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv('AGI_PLATFORM_ADMIN_USER_IDS', OPERATOR);
  vi.stubEnv('CSRF_SECRET', 'overrides-route-test-secret-of-at-least-32-bytes');
  mocks.listFlagOverrides.mockResolvedValue([]);
  mocks.getClerkAuthUser.mockResolvedValue({ userId: OPERATOR });
  mocks.assertAccountActive.mockResolvedValue(undefined);
  mocks.withRateLimit.mockResolvedValue(null);
  mocks.requireCsrfToken.mockResolvedValue(null);
  mocks.setFlagOverride.mockResolvedValue(undefined);
  mocks.removeFlagOverride.mockResolvedValue(undefined);
});

describe('PUT /api/admin/feature-flags/[key]/overrides', () => {
  const override = { subject: 'user', subjectId: 'user_42', variant: 'on' };

  it('rejects a signed-out caller with 401', async () => {
    mocks.getClerkAuthUser.mockRejectedValue(createError.unauthorized());

    const response = await PUT(request('PUT', override), context());

    expect(response.status).toBe(401);
    expect(mocks.setFlagOverride).not.toHaveBeenCalled();
  });

  it('answers 404 to a signed-in user who is not a platform operator', async () => {
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'org_owner_1' });

    const response = await PUT(request('PUT', override), context());

    expect(response.status).toBe(404);
    expect(mocks.setFlagOverride).not.toHaveBeenCalled();
  });

  it('returns the CSRF refusal before authenticating', async () => {
    mocks.requireCsrfToken.mockResolvedValue(new Response(null, { status: 403 }));

    const response = await PUT(request('PUT', override), context());

    expect(response.status).toBe(403);
    expect(mocks.getClerkAuthUser).not.toHaveBeenCalled();
  });

  it('rejects a malformed flag key', async () => {
    const response = await PUT(request('PUT', override), context('Not A Key'));

    expect(response.status).toBe(400);
    expect(mocks.setFlagOverride).not.toHaveBeenCalled();
  });

  it('rejects a workspace override that does not name a workspace id', async () => {
    const response = await PUT(
      request('PUT', { subject: 'workspace', subjectId: 'acme', variant: 'on' }),
      context(),
    );

    expect(response.status).toBe(400);
    expect(mocks.setFlagOverride).not.toHaveBeenCalled();
  });

  it('writes the override as the operator', async () => {
    const response = await PUT(request('PUT', override), context());

    expect(response.status).toBe(200);
    expect(response.headers.get('Cache-Control')).toBe('private, no-store');
    expect(await response.json()).toEqual({ ok: true });
    expect(mocks.setFlagOverride).toHaveBeenCalledWith(
      expect.objectContaining({ userId: OPERATOR }),
      'chat.canvas',
      { ...override, expiresAt: null },
    );
  });
});

describe('DELETE /api/admin/feature-flags/[key]/overrides', () => {
  it('answers 404 to a non-operator and removes nothing', async () => {
    mocks.getClerkAuthUser.mockResolvedValue({ userId: 'org_admin_1' });

    const response = await DELETE(
      request('DELETE', { subject: 'user', subjectId: 'user_42' }),
      context(),
    );

    expect(response.status).toBe(404);
    expect(mocks.removeFlagOverride).not.toHaveBeenCalled();
  });

  it('rejects a body with unknown fields', async () => {
    const response = await DELETE(
      request('DELETE', { subject: 'user', subjectId: 'user_42', variant: 'on' }),
      context(),
    );

    expect(response.status).toBe(400);
    expect(mocks.removeFlagOverride).not.toHaveBeenCalled();
  });

  it('removes the override for the named subject', async () => {
    const response = await DELETE(
      request('DELETE', { subject: 'user', subjectId: 'user_42' }),
      context(),
    );

    expect(response.status).toBe(200);
    expect(mocks.removeFlagOverride).toHaveBeenCalledWith(
      expect.objectContaining({ userId: OPERATOR }),
      'chat.canvas',
      'user',
      'user_42',
    );
  });
});

describe('step-up on override changes', () => {
  const override = { subject: 'user', subjectId: 'user_42', variant: 'on' };

  it('refuses a set or a removal without a fresh proof and changes nothing', async () => {
    const set = await PUT(request('PUT', override, null), context());
    const remove = await DELETE(
      request('DELETE', { subject: 'user', subjectId: 'user_42' }, null),
      context(),
    );

    expect([set.status, remove.status]).toEqual([403, 403]);
    expect(await set.json()).toMatchObject({ error: { code: 'STEP_UP_REQUIRED' } });
    expect(mocks.setFlagOverride).not.toHaveBeenCalled();
    expect(mocks.removeFlagOverride).not.toHaveBeenCalled();
  });

  it('refuses a proof minted for a different flag', async () => {
    const response = await PUT(
      request('PUT', override, flagOverrideResource('chat.other', 'user', 'user_42')),
      context(),
    );

    expect(response.status).toBe(403);
    expect(mocks.setFlagOverride).not.toHaveBeenCalled();
  });

  it('refuses a proof minted for another account or another kind of subject', async () => {
    for (const resource of [
      flagOverrideResource('chat.canvas', 'user', 'user_43'),
      flagOverrideResource('chat.canvas', 'workspace', 'user_42'),
      'chat.canvas',
    ]) {
      expect((await PUT(request('PUT', override, resource), context())).status).toBe(403);
      expect(
        (
          await DELETE(
            request('DELETE', { subject: 'user', subjectId: 'user_42' }, resource),
            context(),
          )
        ).status,
      ).toBe(403);
    }
    expect(mocks.setFlagOverride).not.toHaveBeenCalled();
    expect(mocks.removeFlagOverride).not.toHaveBeenCalled();
  });

  it('records the variant an override replaced and the one it wrote, with the role', async () => {
    mocks.listFlagOverrides.mockResolvedValue([
      { subject: 'user', subjectId: 'user_42', variant: 'off' },
    ]);

    await PUT(request('PUT', override), context());

    expect(mocks.logSecurityEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: OPERATOR,
        details: expect.objectContaining({
          action: 'flag_override_set',
          actorRole: 'platform_admin',
          before: ['variant="off"'],
          after: ['variant="on"'],
        }),
      }),
      { required: true },
    );
  });
});
