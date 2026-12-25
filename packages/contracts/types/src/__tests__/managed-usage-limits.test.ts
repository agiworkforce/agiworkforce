import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  BILLING_PLAN_PRICING,
  type BillingPlanPricing,
  type BillingPlanTier,
} from '../billing-catalog';
import { BILLING_PLAN_CATALOG_VERSION } from '../billing-plan-catalog';
import { usdFromCredits } from '../credits';
import {
  FREE_ALLOWANCE_CHANGES_AT,
  MANAGED_USAGE_BASELINES,
  MANAGED_USAGE_LIMITS,
  compareManagedUsage,
  getPlanCreditAllowance,
  managedUsageComparisonLabel,
  managedUsageComparisonLines,
  managedUsageLimitsForCatalogVersion,
  managedUsageMultiplier,
  shortWindowHoursFor,
} from '../managed-usage-limits';

const PLAN_COST_CEILING_OF_PRICE = 0.5;

const pricedTiers = (Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[]).filter((tier) => {
  const pricing: BillingPlanPricing = BILLING_PLAN_PRICING[tier];
  return (pricing.monthlyPriceUsd ?? 0) > 0;
});

describe('plan economics', () => {
  it('prices every paid plan so its full monthly allowance costs at most half its price', () => {
    expect(pricedTiers.length).toBeGreaterThan(0);
    for (const tier of pricedTiers) {
      const pricing: BillingPlanPricing = BILLING_PLAN_PRICING[tier];
      const worstCaseUsd = usdFromCredits(MANAGED_USAGE_LIMITS[tier].monthlyCredits);
      expect(worstCaseUsd).toBeLessThanOrEqual(
        (pricing.monthlyPriceUsd ?? 0) * PLAN_COST_CEILING_OF_PRICE,
      );
    }
  });

  it('prices every yearly plan so a month of it covers twice the monthly allowance', () => {
    for (const tier of pricedTiers) {
      const pricing: BillingPlanPricing = BILLING_PLAN_PRICING[tier];
      if (pricing.yearlyPriceUsd === undefined) continue;
      const worstCaseUsd = usdFromCredits(MANAGED_USAGE_LIMITS[tier].monthlyCredits);
      expect(worstCaseUsd).toBeLessThanOrEqual(
        (pricing.yearlyPriceUsd / 12) * PLAN_COST_CEILING_OF_PRICE,
      );
    }
  });

  it('gives Free 1,500 a day, 1,800 a week and 2,000 a month', () => {
    expect(MANAGED_USAGE_LIMITS.free).toEqual({
      monthlyCredits: 2_000,
      weeklyCredits: 1_800,
      fiveHourCredits: 1_500,
      dailyCredits: 0,
      unlimited: false,
      shortWindowHours: 24,
    });
    for (const version of [1, 2, 3, 4, BILLING_PLAN_CATALOG_VERSION]) {
      expect(managedUsageLimitsForCatalogVersion(version).free).toBe(MANAGED_USAGE_LIMITS.free);
    }
  });

  it('keeps the allowances a subscription was sold under in catalog 1', () => {
    expect(BILLING_PLAN_CATALOG_VERSION).toBeGreaterThan(1);
    expect(managedUsageLimitsForCatalogVersion(1)).toEqual(MANAGED_USAGE_LIMITS);
  });

  it('sets each paid plan’s five-hour window to half its week and removes only Ultra’s session cap', () => {
    for (const tier of pricedTiers) {
      const limit = MANAGED_USAGE_LIMITS[tier];
      if (tier === 'ultra') {
        expect(limit.fiveHourCredits).toBeNull();
        expect(limit.weeklyCredits).toBe(5_000);
        expect(limit.monthlyCredits).toBe(20_000);
      } else {
        expect(limit.fiveHourCredits).toBe(Math.ceil(limit.weeklyCredits * 0.5));
      }
    }
  });

  it('lets Free use 75% of its month in a day and 90% in a week', () => {
    const free = MANAGED_USAGE_LIMITS.free;
    expect(free.fiveHourCredits).toBe(free.monthlyCredits * 0.75);
    expect(free.weeklyCredits).toBe(free.monthlyCredits * 0.9);
    expect(shortWindowHoursFor(free)).toBe(24);
    expect(free.fiveHourCredits).toBeLessThanOrEqual(free.weeklyCredits);
  });

  it('leaves no plan in any catalog version financially unlimited', () => {
    for (const version of [1, 2, 3, BILLING_PLAN_CATALOG_VERSION]) {
      for (const limit of Object.values(managedUsageLimitsForCatalogVersion(version))) {
        expect(limit.unlimited).toBe(false);
        expect(Number.isFinite(limit.monthlyCredits)).toBe(true);
      }
    }
  });

  it('gives an Enterprise member the Team Premium seat allowance until a contract default is approved', () => {
    expect(MANAGED_USAGE_LIMITS.enterprise).toEqual(MANAGED_USAGE_LIMITS.team_premium);
    expect(MANAGED_USAGE_LIMITS.enterprise.monthlyCredits).toBeGreaterThan(0);
  });

  it('keeps each plan window no larger than the one that contains it', () => {
    for (const limit of Object.values(MANAGED_USAGE_LIMITS)) {
      if (limit.fiveHourCredits !== null)
        expect(limit.fiveHourCredits).toBeLessThanOrEqual(limit.weeklyCredits);
      expect(limit.weeklyCredits).toBeLessThanOrEqual(limit.monthlyCredits);
    }
  });
});

describe('plan comparison copy', () => {
  afterEach(() => vi.useRealTimers());

  it('states Max as five times Premium in every window', () => {
    expect(managedUsageMultiplier('max', 'premium')).toBe(5);
    expect(managedUsageComparisonLabel('max', 'premium', 'Premium')).toBe(
      '5x more usage than Premium',
    );
  });

  it('states Ultra’s weekly multiple without inventing a session allowance', () => {
    expect(managedUsageMultiplier('ultra', 'premium')).toBeNull();
    expect(managedUsageComparisonLabel('ultra', 'premium', 'Premium')).toBe(
      '10x more weekly usage than Premium',
    );
  });

  it('compares each plan with the plan below it and Team seats with Premium', () => {
    expect(managedUsageComparisonLines('free')).toEqual([]);
    expect(managedUsageComparisonLines('max')).toEqual(['5x more usage than Premium']);
    expect(managedUsageComparisonLines('ultra')).toEqual(['10x more weekly usage than Premium']);
    expect(managedUsageComparisonLines('team')).toEqual(['Same usage as Premium for every seat']);
    expect(managedUsageComparisonLines('enterprise')).toEqual([]);
  });

  it('claims only multiples the usage table yields window by window', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(FREE_ALLOWANCE_CHANGES_AT));
    for (const [tier, baseline] of Object.entries(MANAGED_USAGE_BASELINES) as Array<
      [BillingPlanTier, BillingPlanTier]
    >) {
      const comparison = compareManagedUsage(tier);
      expect(comparison, tier).not.toBeNull();
      const subject = MANAGED_USAGE_LIMITS[tier];
      const against = MANAGED_USAGE_LIMITS[baseline];
      const session =
        subject.fiveHourCredits === null || against.fiveHourCredits === null
          ? null
          : subject.fiveHourCredits / against.fiveHourCredits;
      const weekly = subject.weeklyCredits / against.weeklyCredits;
      const monthly = subject.monthlyCredits / against.monthlyCredits;
      if (comparison!.factor !== null) {
        expect([session, weekly, monthly], tier).toEqual([
          comparison!.factor,
          comparison!.factor,
          comparison!.factor,
        ]);
      }
      if (comparison!.session !== null) expect(session, tier).toBe(comparison!.session);
      if (comparison!.weekly !== null) expect(weekly, tier).toBe(comparison!.weekly);
    }
  });
});

describe("Free's allowance changes on 2027-01-01", () => {
  afterEach(() => vi.useRealTimers());

  function limitsAt(at: string) {
    vi.useFakeTimers();
    vi.setSystemTime(new Date(at));
    return { limits: MANAGED_USAGE_LIMITS.free, allowance: getPlanCreditAllowance('free') };
  }

  it('keeps the larger testing allowance to the last moment promised', () => {
    const { limits, allowance } = limitsAt('2026-12-31T23:59:59.999Z');
    expect(limits).toMatchObject({ monthlyCredits: 2_000, weeklyCredits: 1_800 });
    expect(allowance).toMatchObject({ monthly: 2_000, weekly: 1_800, fiveHour: 1_500 });
  });

  it('then gives a fifth of Premium in every window, over a day where Premium has five hours', () => {
    const { limits, allowance } = limitsAt(FREE_ALLOWANCE_CHANGES_AT);
    const { premium } = MANAGED_USAGE_LIMITS;
    expect(limits.monthlyCredits * 5).toBe(premium.monthlyCredits);
    expect(limits.weeklyCredits * 5).toBe(premium.weeklyCredits);
    expect(limits.fiveHourCredits! * 5).toBe(premium.fiveHourCredits);
    expect(shortWindowHoursFor(limits)).toBeGreaterThan(shortWindowHoursFor(premium));
    expect(allowance).toMatchObject({ monthly: 400, weekly: 100, fiveHour: 50 });
  });

  it('lets no window put the month out of reach', () => {
    const { limits } = limitsAt(FREE_ALLOWANCE_CHANGES_AT);
    const daysToSpendTheMonth = Math.max(
      limits.monthlyCredits / (limits.weeklyCredits / 7),
      limits.monthlyCredits / limits.fiveHourCredits!,
    );
    expect(daysToSpendTheMonth).toBeLessThanOrEqual(30);
  });

  it('says Premium has more usage than Free only once it is true', () => {
    limitsAt('2026-12-31T23:59:59.999Z');
    expect(managedUsageComparisonLines('premium')).toEqual([]);
    limitsAt(FREE_ALLOWANCE_CHANGES_AT);
    expect(managedUsageComparisonLines('premium')).toEqual(['5x more usage than Free']);
  });

  it('leaves every paid plan as it is', () => {
    const paid = (at: string) => {
      limitsAt(at);
      return (['premium', 'max', 'ultra', 'team', 'team_premium', 'enterprise'] as const).map(
        (plan) => MANAGED_USAGE_LIMITS[plan],
      );
    };
    expect(paid('2027-06-01T00:00:00Z')).toEqual(paid('2026-12-01T00:00:00Z'));
  });
});
