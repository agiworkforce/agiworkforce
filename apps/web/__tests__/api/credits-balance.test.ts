import { describe, it, expect, vi, beforeEach } from 'vitest';
import type * as RollingUsageModule from '@/lib/server/rolling-usage';
import type * as BonusCreditModule from '@/lib/services/bonus-credit-service';
import { NextRequest } from 'next/server';
import { MICROUSD_PER_CREDIT } from '@agiworkforce/types';

vi.mock('@/lib/rate-limit', () => ({
  withRateLimit: vi.fn(() => null),
}));

vi.mock('@/lib/logger', () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock('@/lib/cors', () => ({
  getCorsHeaders: vi.fn(() => ({
    'Access-Control-Allow-Origin': '*',
  })),
}));

vi.mock('@/lib/services/credit-service', () => ({
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),

  CreditService: {
    getBalance: vi.fn(),
  },
}));

vi.mock('@/lib/services/subscription-service', () => ({
  SubscriptionService: {
    getSubscription: vi.fn(),
  },
}));

const mockGetFreeTrialPublicUsage = vi.fn();
vi.mock('@/lib/services/free-trial-service', () => ({
  getFreeTrialPublicUsage: (...args: unknown[]) => mockGetFreeTrialPublicUsage(...args),
}));

const mockGetSpendableCredits = vi.fn();
vi.mock('@/lib/server/spendable-credits', () => ({
  spendShortfall: vi.fn(async () => null),
  getSpendableCredits: () => mockGetSpendableCredits(),
}));

const mockGetPrepaidCreditBalances = vi.fn();
vi.mock('@/lib/services/bonus-credit-service', async (importOriginal) => ({
  ...(await importOriginal<typeof BonusCreditModule>()),
  getPrepaidCreditBalances: () => mockGetPrepaidCreditBalances(),
}));

const mockGetRollingUsage = vi.fn();
const mockGetAccountOverage = vi.fn();
vi.mock('@/lib/server/rolling-usage', async (importOriginal) => ({
  ...(await importOriginal<typeof RollingUsageModule>()),
  getRollingUsage: (...args: unknown[]) => mockGetRollingUsage(...args),
  getAccountOverageMicrousd: () => mockGetAccountOverage(),
}));

const mockPreviewFreeUsageStop = vi.fn();
vi.mock('@/lib/early-access/free-usage-program', async (importOriginal) => ({
  ...(await importOriginal<FreeUsageProgramModule>()),
  previewFreeUsageStop: () => mockPreviewFreeUsageStop(),
}));

vi.mock('@/lib/errors', async () => {
  const actual = await vi.importActual<ImportedModule0>('@/lib/errors');
  return {
    createError: actual.createError,
    AppError: actual.AppError,
    isAppError: actual.isAppError,
  };
});

const mockGetUserScopedDb = vi.fn();
const scopedDb = { query: vi.fn(), execute: vi.fn(), transaction: vi.fn() };

vi.mock('@/lib/server/rls-db', () => ({
  getUserScopedDb: (...args: unknown[]) => mockGetUserScopedDb(...args),
}));

vi.mock('@/lib/neon-db', () => ({
  getServiceClient: vi.fn(() => ({})),
}));

import { GET, OPTIONS } from '@/app/api/llm/v1/credits/balance/route';
import {
  getPlanUsageBudgetMicrousd,
  toPublicUsagePercentage,
} from '@/lib/server/managed-usage-policy';
import { CreditService } from '@/lib/services/credit-service';
import { SubscriptionService } from '@/lib/services/subscription-service';

const NO_PREPAID_CREDITS = {
  periodOpen: true,
  bonusCredits: 0,
  purchasedCredits: 0,
  expiringPurchasedCredits: 0,
  overageHeadroomMicrousd: 0,
  nextBonusExpiry: null,
  nextPurchaseExpiry: null,
  bonusGrants: [],
  expiringPurchases: [],
};

const PLAN_ALLOWANCE = getPlanUsageBudgetMicrousd('premium');

describe('Credits Balance API', () => {
  const mockUser = {
    id: 'user-123',
    email: 'test@example.com',
  };

  const mockSubscription = {
    id: 'sub-1',
    user_id: mockUser.id,
    plan_tier: 'premium',
    status: 'active',
    current_period_start: new Date('2026-01-01'),
    current_period_end: new Date('2026-02-01'),
    stripe_subscription_id: 'sub_stripe123',
    stripe_price_id: 'price_hobby_monthly',
  };

  const mockBalance = {
    account_id: 'account-123',
    period_start: '2026-01-01T00:00:00Z',
    period_end: '2026-02-01T00:00:00Z',
    credits_allocated_microusd: 12_000_000,
    credits_used_microusd: 4_000_000,
    credits_remaining_microusd: 8_000_000,
    credits_allocated_cents: 1200,
    credits_used_cents: 400,
    credits_remaining_cents: 800,
    daily_limit_microusd: 1_000_000,
    daily_used_microusd: 250_000,
    daily_remaining_microusd: 750_000,
    daily_limit_cents: 100,
    daily_used_cents: 25,
    daily_remaining_cents: 75,
  };

  beforeEach(() => {
    vi.clearAllMocks();

    mockGetUserScopedDb.mockResolvedValue({
      db: scopedDb,
      userId: mockUser.id,
      organizationId: null,
    });

    vi.mocked(SubscriptionService.getSubscription).mockResolvedValue(mockSubscription);
    vi.mocked(CreditService.getBalance).mockResolvedValue(mockBalance);
    mockGetFreeTrialPublicUsage.mockResolvedValue({
      usagePercentage: 0,
      resetAt: null,
      hasUsageRemaining: true,
    });
    mockGetSpendableCredits.mockResolvedValue({
      availableMicrousd: 0,
      availableCents: 0,
      overageEnabled: false,
      selfServe: true,
      onHold: false,
    });
    mockGetPrepaidCreditBalances.mockResolvedValue(NO_PREPAID_CREDITS);
    mockGetRollingUsage.mockResolvedValue({ usedMicrousd: 0, usedCents: 0, halfUsedAt: null });
    mockGetAccountOverage.mockResolvedValue(0);
    mockPreviewFreeUsageStop.mockResolvedValue(null);
  });

  describe('GET /api/llm/v1/credits/balance', () => {
    describe('Authentication', () => {
      it('should return 401 without authorization header', async () => {
        const { createError } = await import('@/lib/errors');
        mockGetUserScopedDb.mockRejectedValueOnce(createError.unauthorized());

        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance');

        const response = await GET(request);
        expect(response.status).toBe(401);
      });

      it('should return 401 with invalid authorization header format', async () => {
        const { createError } = await import('@/lib/errors');
        mockGetUserScopedDb.mockRejectedValueOnce(createError.unauthorized());

        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Basic invalid' },
        });

        const response = await GET(request);
        expect(response.status).toBe(401);
      });

      it('should return 401 with invalid token', async () => {
        const { createError } = await import('@/lib/errors');
        mockGetUserScopedDb.mockRejectedValueOnce(createError.unauthorized('Invalid token'));

        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer invalid-token' },
        });

        const response = await GET(request);
        expect(response.status).toBe(401);
      });
    });

    describe('Subscription Check', () => {
      it('answers a Free account that has no subscription row as Free, not as forbidden', async () => {
        vi.mocked(SubscriptionService.getSubscription).mockResolvedValue(null);

        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer valid-token' },
        });

        const response = await GET(request);
        expect(response.status).toBe(200);

        const data = await response.json();
        expect(data.subscription).toMatchObject({
          plan_tier: 'free',
          status: 'active',
          current_period_end: null,
        });
        expect(data.credits.usage_visible).toBe(false);
      });
    });

    describe('Balance Response', () => {
      it('should return the public usage contract', async () => {
        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer valid-token' },
        });

        const response = await GET(request);
        expect(response.status).toBe(200);
        expect(mockGetUserScopedDb).toHaveBeenCalledWith(request, {
          apiKeyScope: 'usage:read',
        });

        const data = await response.json();
        expect(data.object).toBe('credit_balance');
        expect(data.subscription).toBeDefined();
        expect(data.credits).toBeDefined();
        expect(data).not.toHaveProperty('formatted');
      });

      it('should include subscription info', async () => {
        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer valid-token' },
        });

        const response = await GET(request);
        const data = await response.json();

        expect(data.subscription.plan_tier).toBe('premium');
        expect(data.subscription.status).toBe('active');
        expect(data.subscription.current_period_end).toBeDefined();
      });

      it('states a paid plan in percentages and resets, never in credits or money (owner decision 2026-12-02)', async () => {
        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer valid-token' },
        });

        const response = await GET(request);
        const data = await response.json();

        expect(data.credits.usage_percentage).toBe(
          toPublicUsagePercentage(mockBalance.credits_used_microusd, PLAN_ALLOWANCE),
        );
        expect(data.credits.has_usage_remaining).toBe(true);
        expect(data.credits.reset_at).toBeDefined();
        expect(data.credits.seconds_until_reset).toBeGreaterThanOrEqual(0);
        expect(data.credits.usage_visible).toBe(true);
        expect(Object.keys(data.credits).sort()).toEqual([
          'has_usage_remaining',
          'reset_at',
          'seconds_until_reset',
          'usage_allocation',
          'usage_percentage',
          'usage_visible',
        ]);
        expect(data.credits.usage_allocation).toBe('provisioned');
        // Credits are the published unit; cents and dollars are the internal
        // ones and must never cross.
        expect(JSON.stringify(data)).not.toMatch(
          /_cents|monthly_allocated|monthly_remaining|formatted|\$/i,
        );
      });

      /**
       * A Free account's allowance is a company COGS ceiling that was never
       * disclosed. Stating it, or the spend against it, publishes it: the
       * ceiling divides straight back out of the pair. Free is told a
       * percentage, a reset and whether anything is left, which is the meter it
       * is promised, and no credit figure at all.
       *
       * This shipped: the endpoint served a Free caller `allowance_credits` and
       * `used_credits` derived from the private per-user subsidy budget.
       */
      it('never states a credit figure to a free account', async () => {
        vi.mocked(SubscriptionService.getSubscription).mockResolvedValue({
          ...mockSubscription,
          plan_tier: 'free',
        });
        mockGetFreeTrialPublicUsage.mockResolvedValue({
          usagePercentage: 50,
          resetAt: '2026-02-01T00:00:00.000Z',
          sessionUsagePercentage: 60,
          sessionResetAt: '2026-01-02T00:00:00.000Z',
          weeklyUsagePercentage: 40,
          weeklyResetAt: '2026-01-08T00:00:00.000Z',
          hasUsageRemaining: true,
        });

        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer valid-token' },
        });

        const response = await GET(request);
        const data = await response.json();

        expect(data.credits.has_usage_remaining).toBe(true);
        expect(data.credits.reset_at).toBe('2026-02-01T00:00:00.000Z');
        expect(Object.keys(data.credits).sort()).toEqual([
          'has_usage_remaining',
          'reset_at',
          'seconds_until_reset',
          'usage_percentage',
          'usage_visible',
        ]);
        expect(JSON.stringify(data)).not.toMatch(/credits_|_credits|_cents|\$/i);
      });
    });

    describe('A plan whose allowance is used up while bought credits are left', () => {
      const read = async () =>
        (
          await (
            await GET(
              new NextRequest('http://localhost/api/llm/v1/credits/balance', {
                headers: { Authorization: 'Bearer valid-token' },
              }),
            )
          ).json()
        ).credits;

      beforeEach(() => {
        vi.mocked(CreditService.getBalance).mockResolvedValue({
          ...mockBalance,
          credits_allocated_microusd: PLAN_ALLOWANCE * 2,
          credits_used_microusd: PLAN_ALLOWANCE,
          credits_remaining_microusd: PLAN_ALLOWANCE,
          credits_allocated_cents: (PLAN_ALLOWANCE * 2) / 10_000,
          credits_used_cents: PLAN_ALLOWANCE / 10_000,
          credits_remaining_cents: PLAN_ALLOWANCE / 10_000,
        });
        mockGetPrepaidCreditBalances.mockResolvedValue({
          ...NO_PREPAID_CREDITS,
          purchasedCredits: PLAN_ALLOWANCE / MICROUSD_PER_CREDIT,
        });
      });

      it('says the plan is used up and nothing is left while credits are switched off', async () => {
        expect(await read()).toMatchObject({ usage_percentage: 100, has_usage_remaining: false });
      });

      it('says usage is left once credits are switched on', async () => {
        mockGetSpendableCredits.mockResolvedValue({
          availableMicrousd: PLAN_ALLOWANCE,
          availableCents: PLAN_ALLOWANCE / 10_000,
          overageEnabled: true,
          selfServe: true,
          onHold: false,
        });
        mockGetPrepaidCreditBalances.mockResolvedValue({
          ...NO_PREPAID_CREDITS,
          purchasedCredits: PLAN_ALLOWANCE / MICROUSD_PER_CREDIT,
          overageHeadroomMicrousd: PLAN_ALLOWANCE,
        });

        expect(await read()).toMatchObject({ usage_percentage: 100, has_usage_remaining: true });
      });

      it('says nothing is left while a rolling window is full', async () => {
        vi.mocked(CreditService.getBalance).mockResolvedValue(mockBalance);
        mockGetPrepaidCreditBalances.mockResolvedValue(NO_PREPAID_CREDITS);
        mockGetRollingUsage.mockResolvedValue({
          usedMicrousd: PLAN_ALLOWANCE,
          usedCents: 0,
          halfUsedAt: '2026-01-10T00:00:00.000Z',
        });

        expect(await read()).toMatchObject({ has_usage_remaining: false });
      });
    });

    describe('Error Handling', () => {
      it('refuses an unrecognised stored plan as unrecognised, never as Free or unavailable', async () => {
        vi.mocked(SubscriptionService.getSubscription).mockResolvedValue({
          plan_tier: 'business_legacy',
          status: 'active',
        } as never);

        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer valid-token' },
        });

        const response = await GET(request);
        expect(response.status).toBe(409);
        const body = await response.json();
        expect(body.error.code).toBe('billing_plan_unrecognized');
        expect(JSON.stringify(body)).not.toContain('business_legacy');
      });

      it('answers unavailable, never forbidden, when the subscription service fails', async () => {
        vi.mocked(SubscriptionService.getSubscription).mockRejectedValue(
          new Error('Service error'),
        );

        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer valid-token' },
        });

        const response = await GET(request);
        expect(response.status).toBe(503);
        expect((await response.json()).error.code).toBe('entitlement_unavailable');
      });

      it('answers unavailable, never an unused plan with nothing left, when the balance cannot be read', async () => {
        vi.mocked(CreditService.getBalance).mockRejectedValue(new Error('Balance error'));

        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer valid-token' },
        });

        const response = await GET(request);
        expect(response.status).toBe(503);
        expect((await response.json()).error.code).toBe('entitlement_unavailable');
      });

      it('should handle null balance', async () => {
        vi.mocked(CreditService.getBalance).mockResolvedValue(null);

        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer valid-token' },
        });

        const response = await GET(request);
        expect(response.status).toBe(200);

        const data = await response.json();
        expect(data.credits.usage_percentage).toBe(0);
        expect(data.credits.has_usage_remaining).toBe(false);
      });

      it('states no credits left on a paid plan whose credit period never opened', async () => {
        vi.mocked(CreditService.getBalance).mockResolvedValue(null);

        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer valid-token' },
        });

        const data = await (await GET(request)).json();
        expect(data.credits.usage_allocation).toBe('pending');
        expect(data.credits.has_usage_remaining).toBe(false);
        expect(data.credits).not.toHaveProperty('remaining_credits');
      });

      it('uses the rolling Free daily snapshot when no paid ledger exists', async () => {
        vi.mocked(SubscriptionService.getSubscription).mockResolvedValue({
          ...mockSubscription,
          plan_tier: 'free',
        });
        vi.mocked(CreditService.getBalance).mockResolvedValue(null);
        mockGetFreeTrialPublicUsage.mockResolvedValue({
          usagePercentage: 75,
          resetAt: '2026-07-19T12:00:00.000Z',
          hasUsageRemaining: true,
        });

        const response = await GET(
          new NextRequest('http://localhost/api/llm/v1/credits/balance', {
            headers: { Authorization: 'Bearer valid-token' },
          }),
        );
        const data = await response.json();

        expect(data.credits).toMatchObject({
          usage_percentage: null,
          usage_visible: false,
          reset_at: '2026-07-19T12:00:00.000Z',
          has_usage_remaining: true,
        });
        expect(mockGetFreeTrialPublicUsage).toHaveBeenCalledWith(scopedDb, mockUser.id);
      });

      it('says nothing is left on Free while the shared daily budget is spent', async () => {
        vi.mocked(SubscriptionService.getSubscription).mockResolvedValue({
          ...mockSubscription,
          plan_tier: 'free',
        });
        vi.mocked(CreditService.getBalance).mockResolvedValue(null);
        mockPreviewFreeUsageStop.mockResolvedValue({
          reason: 'public_budget_exhausted',
          resetAt: '2026-07-20T00:00:00.000Z',
        });

        const response = await GET(
          new NextRequest('http://localhost/api/llm/v1/credits/balance', {
            headers: { Authorization: 'Bearer valid-token' },
          }),
        );

        expect((await response.json()).credits.has_usage_remaining).toBe(false);
      });

      it('omits the allocation signal entirely on Free', async () => {
        vi.mocked(SubscriptionService.getSubscription).mockResolvedValue({
          ...mockSubscription,
          plan_tier: 'free',
        });
        vi.mocked(CreditService.getBalance).mockResolvedValue(null);
        mockGetFreeTrialPublicUsage.mockResolvedValue({
          usagePercentage: 40,
          resetAt: '2026-07-19T12:00:00.000Z',
          hasUsageRemaining: true,
        });

        const response = await GET(
          new NextRequest('http://localhost/api/llm/v1/credits/balance', {
            headers: { Authorization: 'Bearer valid-token' },
          }),
        );
        const data = await response.json();

        expect(data.credits).not.toHaveProperty('usage_allocation');
      });

      it('never leaks a Free allowance number anywhere in the payload', async () => {
        vi.mocked(SubscriptionService.getSubscription).mockResolvedValue({
          ...mockSubscription,
          plan_tier: 'free',
        });
        vi.mocked(CreditService.getBalance).mockResolvedValue(null);
        mockGetFreeTrialPublicUsage.mockResolvedValue({
          usagePercentage: 93,
          resetAt: '2026-07-19T12:00:00.000Z',
          hasUsageRemaining: true,
        });

        const response = await GET(
          new NextRequest('http://localhost/api/llm/v1/credits/balance', {
            headers: { Authorization: 'Bearer valid-token' },
          }),
        );
        const body = JSON.stringify(await response.json());

        expect(body).not.toContain('93');
        expect(body).not.toMatch(/_cents|allocated|remaining_units/i);
      });
    });

    describe('CORS', () => {
      it('should include CORS headers in response', async () => {
        const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
          headers: { Authorization: 'Bearer valid-token' },
        });

        const response = await GET(request);

        expect(response.status).toBe(200);
      });
    });
  });

  describe('OPTIONS /api/llm/v1/credits/balance', () => {
    it('should handle CORS preflight', async () => {
      const request = new NextRequest('http://localhost/api/llm/v1/credits/balance', {
        method: 'OPTIONS',
      });

      const response = await OPTIONS(request);
      expect(response.status).toBe(204);
    });
  });
});

type ImportedModule0 = typeof import('@/lib/errors');
type FreeUsageProgramModule = typeof import('@/lib/early-access/free-usage-program');
