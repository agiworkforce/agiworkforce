import { describe, expect, it, vi } from 'vitest';

import {
  BILLING_PLAN_CATALOG_VERSION,
  MANAGED_USAGE_LIMITS,
  MICROUSD_PER_CREDIT,
} from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import {
  getPlanFiveHourUsageCredits,
  getPlanMonthlyUsageCredits,
  getPlanSessionUsageCapMicrousd,
  getPlanWeeklyUsageCapMicrousd,
  getPlanWeeklyUsageCredits,
} from '../managed-usage-policy';

const PAID = ['basic', 'premium', 'max', 'ultra', 'team', 'team_premium'] as const;

describe('a plan’s managed usage is its catalog entitlement, whatever channel sold it', () => {
  it.each(PAID)('gives every %s subscriber the catalog windows', (tier) => {
    const limit = MANAGED_USAGE_LIMITS[tier];
    const subject = { tier, catalogVersion: BILLING_PLAN_CATALOG_VERSION };

    expect(getPlanMonthlyUsageCredits(subject)).toBe(limit.monthlyCredits);
    expect(getPlanWeeklyUsageCredits(subject)).toBe(limit.weeklyCredits);
    expect(getPlanFiveHourUsageCredits(subject)).toBe(limit.fiveHourCredits ?? 0);
    expect(getPlanWeeklyUsageCapMicrousd(subject)).toBe(limit.weeklyCredits * MICROUSD_PER_CREDIT);
  });

  it('keeps Basic at its catalog allowance at the $8 price', () => {
    const subject = { tier: 'basic', catalogVersion: BILLING_PLAN_CATALOG_VERSION };
    expect(getPlanMonthlyUsageCredits(subject)).toBe(MANAGED_USAGE_LIMITS.basic.monthlyCredits);
    expect(getPlanSessionUsageCapMicrousd(subject)).toBe(
      (MANAGED_USAGE_LIMITS.basic.fiveHourCredits ?? 0) * MICROUSD_PER_CREDIT,
    );
  });

  it('gives an earlier catalog version its own table, and a plain tier the current one', () => {
    expect(getPlanMonthlyUsageCredits({ tier: 'basic', catalogVersion: 4 })).toBe(
      MANAGED_USAGE_LIMITS.basic.monthlyCredits,
    );
    expect(getPlanMonthlyUsageCredits('basic')).toBe(
      getPlanMonthlyUsageCredits({ tier: 'basic', catalogVersion: null }),
    );
  });
});
