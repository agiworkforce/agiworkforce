import { describe, expect, it, vi } from 'vitest';
import { CREDITS_PER_CENT, MICROUSD_PER_CREDIT } from '@agiworkforce/types';

vi.mock('server-only', () => ({}));

import {
  getPlanFiveHourUsageBudgetMicrousd,
  getPlanFiveHourUsageCredits,
  getPlanFlagshipWeeklyUsageBudgetCents,
  getPlanFlagshipWeeklyUsageCapCents,
  getPlanMonthlyUsageBudgetMicrousd,
  getPlanMonthlyUsageCredits,
  getPlanSessionUsageBudgetCents,
  getPlanSessionUsageCapCents,
  getPlanUsageBudgetCents,
  getPlanWeeklyUsageBudgetMicrousd,
  getPlanWeeklyUsageBudgetCents,
  getPlanWeeklyUsageCapCents,
  getPlanWeeklyUsageCredits,
  isPlanUsageUncapped,
  toPublicUsagePercentage,
} from './managed-usage-policy';

const PLAN_TABLE = {
  free: { fiveHour: 1_500, weekly: 1_800, monthly: 2_000 },
  basic: { fiveHour: 100, weekly: 200, monthly: 800 },
  premium: { fiveHour: 250, weekly: 500, monthly: 2_000 },
  max: { fiveHour: 1_250, weekly: 2_500, monthly: 10_000 },
  ultra: { fiveHour: 0, weekly: 5_000, monthly: 20_000 },
  team: { fiveHour: 250, weekly: 500, monthly: 2_000 },
} as const;

describe('managed usage policy', () => {
  it('holds every plan to the credits per 5 hours, week and month the billing table sets', () => {
    for (const [tier, credits] of Object.entries(PLAN_TABLE)) {
      expect(getPlanFiveHourUsageCredits(tier), tier).toBe(credits.fiveHour);
      expect(getPlanWeeklyUsageCredits(tier), tier).toBe(credits.weekly);
      expect(getPlanMonthlyUsageCredits(tier), tier).toBe(credits.monthly);
    }
  });

  it('meters Free on its own windows in microUSD', () => {
    expect(getPlanMonthlyUsageBudgetMicrousd('free')).toBe(2_000 * MICROUSD_PER_CREDIT);
    expect(getPlanWeeklyUsageBudgetMicrousd('free')).toBe(1_800 * MICROUSD_PER_CREDIT);
    expect(getPlanFiveHourUsageBudgetMicrousd('free')).toBe(1_500 * MICROUSD_PER_CREDIT);
  });

  it('converts paid allowances to the cents ledger at two credits a cent', () => {
    for (const tier of ['basic', 'premium', 'max', 'ultra', 'team'] as const) {
      expect(getPlanUsageBudgetCents(tier), tier).toBe(PLAN_TABLE[tier].monthly / CREDITS_PER_CENT);
    }
    // No placeholder: an Enterprise member's ledger holds the finite seat allowance.
    expect(getPlanUsageBudgetCents('enterprise')).toBe(getPlanUsageBudgetCents('team_premium'));
    expect(getPlanUsageBudgetCents('enterprise')).toBe(10_000 / CREDITS_PER_CENT);
    expect(getPlanUsageBudgetCents('free')).toBe(0);
  });

  it('caps every tier, Enterprise included, and keeps a zero ceiling apart from none', () => {
    expect(isPlanUsageUncapped('enterprise')).toBe(false);
    expect(getPlanSessionUsageCapCents('enterprise')).toBe(
      getPlanSessionUsageCapCents('team_premium'),
    );
    expect(getPlanWeeklyUsageCapCents('enterprise')).toBe(
      getPlanWeeklyUsageCapCents('team_premium'),
    );
    expect(getPlanFlagshipWeeklyUsageCapCents('enterprise')).toBe(
      getPlanFlagshipWeeklyUsageCapCents('team_premium'),
    );

    for (const tier of ['byok', 'local-only', 'free', 'unknown-tier', null]) {
      expect(isPlanUsageUncapped(tier)).toBe(false);
      expect(getPlanSessionUsageCapCents(tier)).toBe(0);
      expect(getPlanWeeklyUsageCapCents(tier)).toBe(0);
      expect(getPlanFlagshipWeeklyUsageCapCents(tier)).toBe(0);
    }

    expect(getPlanSessionUsageCapCents('premium')).toBe(125);
    expect(getPlanWeeklyUsageCapCents('premium')).toBe(250);
    expect(getPlanFlagshipWeeklyUsageCapCents('premium')).toBe(125);
  });

  it('keeps the rolling five-hour and flagship sub-limits tied to the weekly window', () => {
    expect(getPlanWeeklyUsageBudgetCents('premium')).toBe(250);
    expect(getPlanSessionUsageBudgetCents('premium')).toBe(125);
    expect(getPlanFlagshipWeeklyUsageBudgetCents('premium')).toBe(125);
  });

  it('removes Ultra’s session cap while retaining weekly and monthly enforcement', () => {
    expect(getPlanSessionUsageCapCents('ultra')).toBeNull();
    expect(getPlanWeeklyUsageCapCents('ultra')).toBe(2_500);
    expect(getPlanUsageBudgetCents('ultra')).toBe(10_000);
    expect(isPlanUsageUncapped('ultra')).toBe(false);
  });

  it('fails unknown plan names closed', () => {
    expect(getPlanMonthlyUsageCredits('unknown')).toBe(0);
    expect(getPlanWeeklyUsageCredits(undefined)).toBe(0);
    expect(getPlanUsageBudgetCents(null)).toBe(0);
    expect(getPlanUsageBudgetCents('unknown')).toBe(0);
  });

  it('converts private ledger operands into a bounded public percentage', () => {
    expect(toPublicUsagePercentage(400, 1_200)).toBe(33.33);
    expect(toPublicUsagePercentage(1_500, 1_200)).toBe(100);
    expect(toPublicUsagePercentage(-10, 1_200)).toBe(0);
    expect(toPublicUsagePercentage(10, 0)).toBe(0);
  });
});
