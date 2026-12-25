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

const PAID = ['premium', 'max', 'ultra', 'team', 'team_premium'] as const;

describe('a plan’s managed usage is its catalog entitlement, whatever channel sold it', () => {
  it.each(PAID)('gives every %s subscriber the catalog windows', (tier) => {
    const limit = MANAGED_USAGE_LIMITS[tier];
    const subject = { tier, catalogVersion: BILLING_PLAN_CATALOG_VERSION };

    expect(getPlanMonthlyUsageCredits(subject)).toBe(limit.monthlyCredits);
    expect(getPlanWeeklyUsageCredits(subject)).toBe(limit.weeklyCredits);
    expect(getPlanFiveHourUsageCredits(subject)).toBe(limit.fiveHourCredits ?? 0);
    expect(getPlanWeeklyUsageCapMicrousd(subject)).toBe(limit.weeklyCredits * MICROUSD_PER_CREDIT);
  });

  it.each([4, 5, BILLING_PLAN_CATALOG_VERSION, null])(
    'holds a stored Basic row sold under catalog version %s to the Free allowance',
    (catalogVersion) => {
      const removed = { tier: 'basic', catalogVersion };
      const free = { tier: 'free', catalogVersion };
      expect(getPlanMonthlyUsageCredits(removed)).toBe(MANAGED_USAGE_LIMITS.free.monthlyCredits);
      expect(getPlanMonthlyUsageCredits(removed)).toBe(getPlanMonthlyUsageCredits(free));
      expect(getPlanSessionUsageCapMicrousd(removed)).toBe(getPlanSessionUsageCapMicrousd(free));
    },
  );

  it('gives an earlier catalog version its own table, and a plain tier the current one', () => {
    for (const version of [1, 2, 3, 4, 5]) {
      expect(getPlanMonthlyUsageCredits({ tier: 'premium', catalogVersion: version })).toBe(
        MANAGED_USAGE_LIMITS.premium.monthlyCredits,
      );
    }
    expect(getPlanMonthlyUsageCredits('premium')).toBe(
      getPlanMonthlyUsageCredits({ tier: 'premium', catalogVersion: null }),
    );
  });
});
