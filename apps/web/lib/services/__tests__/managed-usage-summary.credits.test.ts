import { describe, it, expect, vi, beforeEach } from 'vitest';
import {
  MICROUSD_PER_CREDIT,
  isEntitledSubscriptionStatus,
  parseManagedUsageSummaryResponse,
} from '@agiworkforce/types';
type ScanModule0 = typeof import('@/lib/services/bonus-credit-service');
type EntitlementResolutionModule = typeof import('@/lib/services/entitlement-resolution');

const INR_BASIC_PRICE_ID = 'price_fixture_premium_monthly_inr';

const {
  mockGetBalance,
  mockResolveEffectiveSubscription,
  mockEntitledPlan,
  mockGetSpendableCredits,
  mockGetRollingUsage,
  mockGetAccountOverage,
  mockGetFreeTrialPublicUsage,
  mockGetPrepaidCreditBalances,
} = vi.hoisted(() => ({
  mockGetBalance: vi.fn(),
  mockResolveEffectiveSubscription: vi.fn(),
  mockEntitledPlan: vi.fn(),
  mockGetSpendableCredits: vi.fn(),
  mockGetRollingUsage: vi.fn(),
  mockGetAccountOverage: vi.fn(),
  mockGetFreeTrialPublicUsage: vi.fn(),
  mockGetPrepaidCreditBalances: vi.fn(),
}));

vi.mock('@/lib/services/credit-service', () => ({
  MICROUSD_PER_LEDGER_CENT: 10_000,
  microusdFromLedgerCents: (cents: number) => Math.round(cents) * 10_000,
  ledgerCentsFromMicrousd: (microusd: number) => Math.floor((microusd + 5_000) / 10_000),

  CreditService: { getBalance: mockGetBalance },
}));

vi.mock('@/lib/services/usage-limit-promotion-service', async (importOriginal) => ({
  ...(await importOriginal<ImportedModule0>()),
  readSummaryPromotions: vi.fn(async () => null),
}));

vi.mock('@/lib/services/effective-subscription-service', async () => {
  const { usageAllowanceSubject } = await vi.importActual<EntitlementResolutionModule>(
    '@/lib/services/entitlement-resolution',
  );
  return {
    resolveEntitlementBundle: async (...args: unknown[]) => {
      const subscription = await mockResolveEffectiveSubscription(...args);
      return {
        subscription,
        plan: mockEntitledPlan() ?? subscription?.plan_tier ?? 'free',
        entitled: Boolean(subscription) && isEntitledSubscriptionStatus(subscription.status),
      };
    },
    usageAllowanceSubject,
  };
});

vi.mock('@/lib/server/spendable-credits', () => ({
  spendShortfall: vi.fn(async () => null),
  getSpendableCredits: mockGetSpendableCredits,
}));

vi.mock('@/lib/server/rolling-usage', () => ({
  getRollingUsage: mockGetRollingUsage,
  getAccountOverageMicrousd: mockGetAccountOverage,
}));

vi.mock('@/lib/services/free-trial-service', () => ({
  getFreeTrialPublicUsage: mockGetFreeTrialPublicUsage,
}));

vi.mock('@/lib/services/bonus-credit-service', async (importOriginal) => ({
  ...(await importOriginal<ScanModule0>()),
  getPrepaidCreditBalances: mockGetPrepaidCreditBalances,
}));

import { getPlanUsageBudgetMicrousd } from '@/lib/server/managed-usage-policy';
import { getManagedUsageSummary } from '../managed-usage-summary-service';

const db = { query: vi.fn() } as never;

function credits(count: number): number {
  return count * MICROUSD_PER_CREDIT;
}

function subscription(planTier: string) {
  return {
    plan_tier: planTier,
    status: 'active',
    current_period_start: null,
    current_period_end: null,
  };
}

describe('managed usage summary: plan as a share, credits only for packs (owner decision 2026-12-02)', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetSpendableCredits.mockResolvedValue({
      availableCents: 400,
      overageEnabled: true,
      selfServe: true,
    });
    mockGetRollingUsage.mockResolvedValue({ usedMicrousd: 0, usedCents: 0, halfUsedAt: null });
    mockGetAccountOverage.mockResolvedValue(0);
    mockGetPrepaidCreditBalances.mockResolvedValue({
      periodOpen: true,
      bonusCredits: 500,
      purchasedCredits: 1_000,
      expiringPurchasedCredits: 0,
      overageHeadroomMicrousd: credits(1_500),
      nextBonusExpiry: '2026-12-01T00:00:00.000Z',
      nextPurchaseExpiry: null,
      bonusGrants: [],
      expiringPurchases: [],
    });
  });

  it('states a paid plan as percentages and its bought and given credits, never its allowance', async () => {
    mockResolveEffectiveSubscription.mockResolvedValue(subscription('premium'));
    mockGetBalance.mockResolvedValue({
      credits_allocated_microusd: credits(2_000),
      credits_used_microusd: credits(100),
      credits_remaining_microusd: credits(1_900),
      period_start: null,
      period_end: null,
    });
    mockGetRollingUsage
      .mockResolvedValueOnce({ usedMicrousd: credits(15), usedCents: 0, halfUsedAt: null })
      .mockResolvedValueOnce({ usedMicrousd: credits(60), usedCents: 0, halfUsedAt: null })
      .mockResolvedValueOnce({ usedMicrousd: credits(20), usedCents: 0, halfUsedAt: null });

    const summary = await getManagedUsageSummary(db, 'user-1');

    expect(summary).not.toHaveProperty('credits');
    expect(summary.usage_percentage).toBeGreaterThan(0);
    expect(summary.weekly_usage_percentage).toBeGreaterThan(0);
    expect(summary.prepaid_credits?.purchased).toEqual({
      remaining: 1_000,
      overage_enabled: true,
      self_serve: true,
    });
    expect(summary.prepaid_credits?.bonus).toEqual({
      remaining: 500,
      next_expiry_at: '2026-12-01T00:00:00.000Z',
    });
    expect(summary.usage_windows).toEqual(['session', 'weekly', 'weeklyFlagship', 'period']);
    const wire = JSON.stringify(summary);
    expect(wire).not.toMatch(/allowance|"used"|"remaining":1900|"remaining":440/);
    expect(summary.usage_allocation).toBe('provisioned');
    expect(summary.effective_plan_tier).toBe('premium');
  });

  it('keeps Ultra usable beyond its former session allowance and states no session window', async () => {
    mockResolveEffectiveSubscription.mockResolvedValue(subscription('ultra'));
    mockGetBalance.mockResolvedValue({
      credits_allocated_microusd: credits(20_000),
      credits_used_microusd: credits(1_500),
      credits_remaining_microusd: credits(18_500),
      period_start: null,
      period_end: null,
    });
    mockGetRollingUsage.mockResolvedValue({
      usedMicrousd: credits(1_500),
      usedCents: 0,
      halfUsedAt: '2026-11-07T00:00:00.000Z',
    });
    const summary = await getManagedUsageSummary(db, 'user-1');
    const parsed = parseManagedUsageSummaryResponse(JSON.parse(JSON.stringify(summary)));
    expect(parsed.credits).toBeUndefined();
    expect(parsed.usage_windows).not.toContain('session');
    expect(parsed.session_reset_at).toBeNull();
    expect(parsed.has_usage_remaining).toBe(true);
    expect(parsed.weekly_usage_percentage).toBe(30);
    expect(parsed.prepaid_credits?.purchased.remaining).toBe(1_000);
  });

  it.each([
    [
      'given credits, which pay without the switch',
      { bonus: 500, bought: 0, on: false, pays: 500 },
      true,
    ],
    [
      'bought credits that are switched on',
      { bonus: 0, bought: 1_000, on: true, pays: 1_000 },
      true,
    ],
    [
      'bought credits that are switched off',
      { bonus: 0, bought: 1_000, on: false, pays: 0 },
      false,
    ],
    ['no credits', { bonus: 0, bought: 0, on: true, pays: 0 }, false],
  ])('answers for the next request once the plan is spent, with %s', async (_label, held, left) => {
    mockResolveEffectiveSubscription.mockResolvedValue(subscription('premium'));
    mockGetSpendableCredits.mockResolvedValue({
      availableCents: held.bought,
      overageEnabled: held.on,
      selfServe: true,
    });
    mockGetPrepaidCreditBalances.mockResolvedValue({
      periodOpen: true,
      bonusCredits: held.bonus,
      purchasedCredits: held.bought,
      expiringPurchasedCredits: 0,
      overageHeadroomMicrousd: credits(held.pays),
      nextBonusExpiry: null,
      nextPurchaseExpiry: null,
      bonusGrants: [],
      expiringPurchases: [],
    });
    const allowance = getPlanUsageBudgetMicrousd('premium');
    mockGetBalance.mockResolvedValue({
      account_id: 'account-1',
      credits_allocated_microusd: allowance + credits(held.bonus + held.bought),
      credits_used_microusd: allowance,
      credits_remaining_microusd: credits(held.bonus + held.bought),
      period_start: null,
      period_end: null,
    });

    const summary = await getManagedUsageSummary(db, 'user-1');

    expect(summary.usage_percentage).toBe(100);
    expect(summary.has_usage_remaining).toBe(left);
  });

  it('leaves nothing to spend in a month whose credit period never opened, as the gate does', async () => {
    mockResolveEffectiveSubscription.mockResolvedValue(subscription('ultra'));
    mockGetBalance.mockResolvedValue({
      account_id: '',
      credits_allocated_microusd: 0,
      credits_used_microusd: 0,
      credits_remaining_microusd: 0,
      period_start: '',
      period_end: '',
    });

    const summary = await getManagedUsageSummary(db, 'user-1');

    expect(summary.usage_allocation).toBe('pending');
    expect(summary.has_usage_remaining).toBe(false);
    expect(summary).not.toHaveProperty('credits');
  });

  it('states the entitled tier beside the subscription row tier when the row has lapsed', async () => {
    mockResolveEffectiveSubscription.mockResolvedValue({
      ...subscription('premium'),
      status: 'past_due',
    });
    mockEntitledPlan.mockReturnValueOnce('free');
    mockGetBalance.mockResolvedValue(null);
    mockGetFreeTrialPublicUsage.mockResolvedValue(null);

    const summary = await getManagedUsageSummary(db, 'user-1');

    expect(summary.plan_tier).toBe('premium');
    expect(summary.effective_plan_tier).toBe('free');
  });

  it('meters a lapsed paid plan on the Free ledger chat now serves it from, not on paid windows', async () => {
    mockResolveEffectiveSubscription.mockResolvedValue({
      ...subscription('ultra'),
      status: 'past_due',
    });
    mockEntitledPlan.mockReturnValueOnce('free');
    mockGetBalance.mockResolvedValue({
      credits_allocated_microusd: credits(1_000),
      credits_used_microusd: 0,
      credits_remaining_microusd: credits(1_000),
      period_start: null,
      period_end: null,
    });
    mockGetFreeTrialPublicUsage.mockResolvedValue({
      usagePercentage: 100,
      resetAt: '2026-10-01T00:00:00.000Z',
      sessionUsagePercentage: 100,
      sessionResetAt: '2026-09-27T15:00:00.000Z',
      weeklyUsagePercentage: 100,
      weeklyResetAt: '2026-10-03T00:00:00.000Z',
      hasUsageRemaining: false,
      monthlyUsedMicrousd: credits(2_000),
      weeklyUsedMicrousd: credits(1_500),
      fiveHourUsedMicrousd: credits(200),
    });

    const summary = await getManagedUsageSummary(db, 'user-3');

    expect(summary.plan_tier).toBe('ultra');
    expect(summary.subscription_status).toBe('past_due');
    expect(summary.has_usage_remaining).toBe(false);
    expect(summary.usage_percentage).toBe(100);
    expect(summary).not.toHaveProperty('credits');
    expect(summary).not.toHaveProperty('usage_allocation');
    expect(mockGetRollingUsage).not.toHaveBeenCalled();
  });

  it.each([
    ['an earlier rupee price', INR_BASIC_PRICE_ID],
    ['a price no catalog names', 'price_fixture_unregistered'],
  ])(
    'meters a Premium subscriber on %s against the Premium catalog allowance',
    async (_label, priceId) => {
      mockResolveEffectiveSubscription.mockResolvedValue({
        ...subscription('premium'),
        stripe_price_id: priceId,
      });
      mockGetBalance.mockResolvedValue({
        credits_allocated_microusd: credits(400),
        credits_used_microusd: 0,
        credits_remaining_microusd: credits(400),
        period_start: null,
        period_end: null,
      });

      const summary = await getManagedUsageSummary(db, 'user-1');

      expect(summary).not.toHaveProperty('credits');
      expect(summary.usage_percentage).toBe(0);
      expect(summary.prepaid_credits).not.toBeNull();
    },
  );

  it('states the Free windows as percentages measured on the Free ledger, with no credit figure', async () => {
    mockResolveEffectiveSubscription.mockResolvedValue(subscription('free'));
    mockGetBalance.mockResolvedValue(null);
    mockGetFreeTrialPublicUsage.mockResolvedValue({
      usagePercentage: 25,
      resetAt: '2026-10-01T00:00:00.000Z',
      sessionUsagePercentage: 50,
      sessionResetAt: '2026-09-27T15:00:00.000Z',
      weeklyUsagePercentage: 20,
      weeklyResetAt: '2026-10-03T00:00:00.000Z',
      hasUsageRemaining: true,
      monthlyUsedMicrousd: credits(5),
      weeklyUsedMicrousd: credits(3),
      fiveHourUsedMicrousd: credits(1),
    });

    const summary = await getManagedUsageSummary(db, 'user-2');

    expect(summary).not.toHaveProperty('credits');
    expect(summary.usage_percentage).toBe(25);
    expect(summary.session_usage_percentage).toBe(50);
    expect(summary.weekly_usage_percentage).toBe(20);
    expect(summary.has_usage_remaining).toBe(true);
    expect(summary).not.toHaveProperty('usage_allocation');
    expect(mockGetRollingUsage).not.toHaveBeenCalled();
  });

  it('states no allowance for a plan that spends nothing here', async () => {
    mockResolveEffectiveSubscription.mockResolvedValue(subscription('byok'));
    mockGetBalance.mockResolvedValue(null);

    const summary = await getManagedUsageSummary(db, 'user-3');

    expect(summary).not.toHaveProperty('credits');
    expect(summary.prepaid_credits).toBeUndefined();
  });

  it('reports unreadable bonus and purchased balances as unknown rather than none', async () => {
    mockResolveEffectiveSubscription.mockResolvedValue(subscription('premium'));
    mockGetBalance.mockResolvedValue({
      credits_allocated_microusd: credits(2_000),
      credits_used_microusd: 0,
      credits_remaining_microusd: credits(2_000),
      period_start: null,
      period_end: null,
    });
    mockGetPrepaidCreditBalances.mockRejectedValue(new Error('ledger unavailable'));

    const summary = await getManagedUsageSummary(db, 'user-4');

    expect(summary.prepaid_credits?.purchased.remaining).toBeNull();
    expect(summary.prepaid_credits?.bonus).toBeNull();
    expect(summary.prepaid_credits?.purchase_expiry).toBeNull();
  });
});

type ImportedModule0 = typeof import('@/lib/services/usage-limit-promotion-service');
