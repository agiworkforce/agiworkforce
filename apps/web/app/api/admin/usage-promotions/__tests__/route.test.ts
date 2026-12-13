import { beforeEach, describe, expect, it, vi } from 'vitest';
type ImportedModuleType2 = typeof import('@/lib/logger');
type ImportedModuleType3 = typeof import('@/lib/security-audit');
type ImportedModuleType0 = typeof import('@/lib/api-auth');
type ImportedModuleType1 = typeof import('@/lib/server/staff-access');
import { NextRequest } from 'next/server';
type PromotionModule = typeof import('@/lib/services/usage-limit-promotion-service');
type FlagAdminModule = typeof import('@/lib/feature-flags/flag-admin-service');

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType2>()),
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));
vi.mock('@/lib/rate-limit', () => ({
  REDIS_OUTAGE_POLICY_ENV: vi.fn(),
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
  withRateLimit: vi.fn(async () => null),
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
  requireCsrfToken: vi.fn(async () => null),
}));

const mocks = vi.hoisted(() => ({
  recordAuditEvent: vi.fn(async (..._args: unknown[]) => undefined),
  listUsageLimitPromotions: vi.fn(),
  upsertUsageLimitPromotion: vi.fn(),
  readUsagePromotionsSwitch: vi.fn(),
  setUsagePromotionsOn: vi.fn(async (..._args: unknown[]) => undefined),
  getNeonDb: vi.fn(() => {
    const db: Record<string, unknown> = { query: vi.fn(), execute: vi.fn() };
    db['transaction'] = async (work: (tx: unknown) => Promise<unknown>) => work(db);
    return db;
  }),
}));

vi.mock('@/lib/api-auth', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType0>()),
  getClerkAuthUser: vi.fn(),
  assertAccountActive: vi.fn(async () => undefined),
}));
vi.mock('@/lib/server/staff-access', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType1>()),
  resolveStaffContext: vi.fn(),
}));
vi.mock('@/lib/security-audit', async (importOriginal) => ({
  ...(await importOriginal<ImportedModuleType3>()),
  BLOCK_APPEAL_PATH: '/support',
  getClientIp: vi.fn(() => '127.0.0.1'),
  logAuthFailure: vi.fn(async () => undefined),
  logSecurityEvent: vi.fn(async () => undefined),
  logRateLimitExceeded: vi.fn(async () => undefined),
  recordAuditEvent: (...args: unknown[]) => mocks.recordAuditEvent(...args),
}));
vi.mock('@/lib/server/neon-db', () => ({
  getStripeWebhookDb: vi.fn(),
  getNeonDb: () => mocks.getNeonDb(),
}));
vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<PromotionModule>()),
  listUsageLimitPromotions: (...args: unknown[]) => mocks.listUsageLimitPromotions(...args),
  upsertUsageLimitPromotion: (...args: unknown[]) => mocks.upsertUsageLimitPromotion(...args),
}));

vi.mock('@/features/admin/services/usage-promotions-switch', () => ({
  readUsagePromotionsSwitch: (...args: unknown[]) => mocks.readUsagePromotionsSwitch(...args),
}));
vi.mock('@/lib/feature-flags/flag-admin-service', async (importOriginal) => ({
  ...(await importOriginal<FlagAdminModule>()),
  setUsagePromotionsOn: (...args: unknown[]) => mocks.setUsagePromotionsOn(...args),
}));

import {
  actAs,
  capabilityOf,
  expectCapabilityGate,
  stepUpHeaders,
  userIdOf,
  type ActorName,
} from '../../__tests__/staff-actors';
import { GET, POST, PUT } from '../route';

const UPLIFT = {
  id: 'code-week',
  kind: 'limit_uplift',
  enabled: true,
  startsAt: '2026-10-22T00:00:00Z',
  endsAt: '2026-10-31T00:00:00Z',
  plans: ['premium', 'max'],
  costCeilingCredits: 200_000,
  upliftPercent: 50,
  upliftWindows: ['weekly'],
  upliftWorkloads: ['code'],
};

const STORED = {
  ...UPLIFT,
  description: '',
  startsAt: '2026-10-22T00:00:00.000Z',
  endsAt: '2026-10-31T00:00:00.000Z',
  costCeilingMicrousd: 1_000_000_000,
  committedMicrousd: 5_000_000,
  version: 2,
  updatedAt: '2026-10-22T00:00:00.000Z',
};

function request(
  method: string,
  body?: unknown,
  options: { actor?: ActorName; proofFor?: string | null } = {},
): NextRequest {
  const { actor = 'ceo', proofFor } = options;
  const target =
    proofFor === undefined
      ? ((body as { promotion?: { id?: string } } | undefined)?.promotion?.id ?? 'none')
      : proofFor;
  return new NextRequest('http://localhost:3000/api/admin/usage-promotions', {
    method,
    headers: {
      'content-type': 'application/json',
      ...(method !== 'GET' && target !== null
        ? stepUpHeaders(actor, 'admin.plan_or_pricing_access', target)
        : {}),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  actAs('ceo');
  mocks.listUsageLimitPromotions.mockResolvedValue([STORED]);
  mocks.upsertUsageLimitPromotion.mockResolvedValue(STORED);
  mocks.readUsagePromotionsSwitch.mockResolvedValue({
    on: false,
    targetingRules: 0,
    lastChange: null,
  });
});

describe('admin usage promotions', () => {
  it('lists promotions in credits for platform admins only', async () => {
    const response = await GET(request('GET'));
    expect(response.status).toBe(200);
    const body = await response.json();
    expect(body.promotions[0]).toMatchObject({
      costCeilingCredits: 200_000,
      committedCredits: 1_000,
    });
    expect(body.promotions[0]).not.toHaveProperty('costCeilingMicrousd');
    expect(body.plans).not.toContain('free');

    actAs('nobody');
    expect((await GET(request('GET'))).status).toBe(404);
  });

  it('saves a promotion at the version it was loaded at and records the change', async () => {
    const response = await PUT(request('PUT', { expectedVersion: 1, promotion: UPLIFT }));
    expect(response.status).toBe(200);
    expect(mocks.upsertUsageLimitPromotion).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ id: 'code-week', upliftPercent: 50 }),
      1,
      userIdOf('ceo'),
    );
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: 'usage_promotion_changed',
        detail: expect.objectContaining({ resourceId: 'code-week', status: 'updated' }),
      }),
    );
  });

  it('records which keys changed with their values before and after', async () => {
    mocks.listUsageLimitPromotions.mockResolvedValue([
      { ...STORED, upliftPercent: 25, plans: ['premium'], costCeilingMicrousd: 500_000_000 },
    ]);
    await PUT(request('PUT', { expectedVersion: 2, promotion: UPLIFT }));
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        detail: expect.objectContaining({
          changedKeys: ['costCeilingCredits', 'plans', 'upliftPercent'],
          changesBefore: ['costCeilingCredits:100000', 'plans:premium', 'upliftPercent:25'],
          changesAfter: ['costCeilingCredits:200000', 'plans:premium,max', 'upliftPercent:50'],
        }),
      }),
    );
  });

  it('keeps the changed keys and their values through the audit sanitizer', async () => {
    const { sanitizeAuditDetail } = await vi.importActual<ImportedModule0>('@/lib/security-audit');
    expect(
      sanitizeAuditDetail({
        changedKeys: ['plans'],
        changesBefore: ['plans:premium'],
        changesAfter: ['plans:premium,max'],
      }),
    ).toEqual({
      changedKeys: ['plans'],
      changesBefore: ['plans:premium'],
      changesAfter: ['plans:premium,max'],
    });
  });

  it('reports a stale version as a conflict and records nothing', async () => {
    mocks.upsertUsageLimitPromotion.mockResolvedValueOnce(null);
    const response = await PUT(request('PUT', { expectedVersion: 1, promotion: UPLIFT }));
    expect(response.status).toBe(409);
    expect(mocks.recordAuditEvent).not.toHaveBeenCalledWith(
      expect.objectContaining({ eventType: 'usage_promotion_changed' }),
    );
  });

  it('refuses a promotion with no amounts or a plan without limits', async () => {
    const { upliftPercent: _dropped, ...noPercent } = UPLIFT;
    expect(
      (await PUT(request('PUT', { expectedVersion: null, promotion: noPercent }))).status,
    ).toBe(400);
    expect(
      (
        await PUT(
          request('PUT', { expectedVersion: null, promotion: { ...UPLIFT, plans: ['free'] } }),
        )
      ).status,
    ).toBe(400);
    expect(mocks.upsertUsageLimitPromotion).not.toHaveBeenCalled();
  });

  it('refuses a caller with no staff role before reading the body', async () => {
    actAs('nobody');
    expect((await PUT(request('PUT', { expectedVersion: 1, promotion: UPLIFT }))).status).toBe(404);
    expect(mocks.upsertUsageLimitPromotion).not.toHaveBeenCalled();
  });
});

type ImportedModule0 = typeof import('@/lib/security-audit');

describe('admin usage promotions by staff role', () => {
  const save = { expectedVersion: 1, promotion: UPLIFT };

  it('opens for the CEO and Finance and 404s for everyone else', async () => {
    await expectCapabilityGate(capabilityOf('GET', 'admin/usage-promotions'), () =>
      GET(request('GET')),
    );
    await expectCapabilityGate(capabilityOf('PUT', 'admin/usage-promotions'), () =>
      PUT(request('PUT', { bad: true }, { proofFor: null })),
    );
  });

  it("lets Finance read promotions but not save one: those controls are the CEO's", async () => {
    actAs('finance');
    expect((await GET(request('GET'))).status).toBe(200);

    const response = await PUT(request('PUT', save, { actor: 'finance' }));

    expect(response.status).toBe(404);
    expect(mocks.upsertUsageLimitPromotion).not.toHaveBeenCalled();
    expect(mocks.recordAuditEvent).not.toHaveBeenCalled();
  });

  it('lets the CEO save a promotion and writes its audit record on the same transaction', async () => {
    mocks.listUsageLimitPromotions.mockResolvedValue([{ ...STORED, upliftPercent: 25 }]);

    const response = await PUT(request('PUT', save));

    expect(response.status).toBe(200);
    expect(mocks.recordAuditEvent).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: userIdOf('ceo'),
        eventType: 'usage_promotion_changed',
        required: true,
        db: expect.anything(),
        detail: expect.objectContaining({
          actorRole: 'platform_admin',
          changesBefore: expect.arrayContaining(['upliftPercent:25']),
          changesAfter: expect.arrayContaining(['upliftPercent:50']),
        }),
      }),
    );
    const audited = mocks.recordAuditEvent.mock.calls
      .map((call) => call[0] as { eventType?: string; db?: unknown })
      .find((event) => event.eventType === 'usage_promotion_changed');
    expect(audited?.db).toBeDefined();
    expect(mocks.upsertUsageLimitPromotion.mock.calls[0]?.[0]).toBe(audited?.db);
  });

  it('does not save the promotion when its audit record cannot be written', async () => {
    mocks.recordAuditEvent.mockRejectedValueOnce(new Error('audit table down'));
    const response = await PUT(request('PUT', save));
    expect(response.status).toBeGreaterThanOrEqual(500);
  });

  it('keeps Support, Operations, Engineering and the Analyst out and saves nothing', async () => {
    for (const actor of ['support', 'finance', 'operations', 'engineering', 'analyst'] as const) {
      actAs(actor);
      expect((await PUT(request('PUT', save, { actor }))).status, actor).toBe(404);
    }
    expect(mocks.upsertUsageLimitPromotion).not.toHaveBeenCalled();
  });

  it('refuses a save without a fresh proof or with one for another promotion', async () => {
    const bare = await PUT(request('PUT', save, { proofFor: null }));
    expect(bare.status).toBe(403);
    expect(await bare.json()).toMatchObject({ error: { code: 'STEP_UP_REQUIRED' } });

    expect((await PUT(request('PUT', save, { proofFor: 'other-promotion' }))).status).toBe(403);
    expect(mocks.upsertUsageLimitPromotion).not.toHaveBeenCalled();
  });
});

describe('the usage promotions master switch', () => {
  const OFF = { on: false, targetingRules: 0, lastChange: null };
  const ON = { on: true, targetingRules: 0, lastChange: null };

  beforeEach(() => {
    actAs('ceo');
    mocks.readUsagePromotionsSwitch.mockReset();
    mocks.setUsagePromotionsOn.mockClear();
  });

  it('reports the switch with the promotions it governs', async () => {
    mocks.readUsagePromotionsSwitch.mockResolvedValue(OFF);
    const body = await (await GET(request('GET'))).json();
    expect(body.switch).toEqual(OFF);
  });

  it('lets the CEO turn promotions on with a proof bound to the switch, and records before and after', async () => {
    mocks.readUsagePromotionsSwitch.mockResolvedValueOnce(OFF).mockResolvedValueOnce(ON);
    const response = await POST(request('POST', { on: true }, { proofFor: 'usage_promotions_on' }));
    expect(response.status).toBe(200);
    expect((await response.json()).switch).toEqual(ON);
    expect(mocks.setUsagePromotionsOn).toHaveBeenCalledWith(
      expect.objectContaining({ userId: userIdOf('ceo') }),
      true,
    );
  });

  it('refuses without a proof, or with one for another target, and changes nothing', async () => {
    mocks.readUsagePromotionsSwitch.mockResolvedValue(OFF);
    expect((await POST(request('POST', { on: true }, { proofFor: null }))).status).toBe(403);
    expect((await POST(request('POST', { on: true }, { proofFor: 'code-week' }))).status).toBe(403);
    expect(mocks.setUsagePromotionsOn).not.toHaveBeenCalled();
  });

  it('is the CEO\u2019s: Finance reads the switch but cannot change it', async () => {
    mocks.readUsagePromotionsSwitch.mockResolvedValue(OFF);
    actAs('finance');
    expect((await GET(request('GET'))).status).toBe(200);
    const response = await POST(
      request('POST', { on: true }, { actor: 'finance', proofFor: 'usage_promotions_on' }),
    );
    expect(response.status).toBe(404);
    expect(mocks.setUsagePromotionsOn).not.toHaveBeenCalled();
  });

  it('opens only for the plans.manage capability and 404s for everyone else', async () => {
    mocks.readUsagePromotionsSwitch.mockResolvedValue(OFF);
    await expectCapabilityGate(capabilityOf('POST', 'admin/usage-promotions'), () =>
      POST(request('POST', { bad: true }, { proofFor: null })),
    );
  });
});
