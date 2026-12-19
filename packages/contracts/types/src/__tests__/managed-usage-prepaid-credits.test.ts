import { describe, expect, it } from 'vitest';

import {
  nextRequestPaidInCredits,
  parseManagedUsageSummaryResponse,
  prepaidCreditsOfUsageSummary,
  usageWindowsOfSummary,
} from '../managed-usage-balance';
import { resolveExhaustedUsageRecovery } from '../work-usage';

const SUMMARY = {
  plan_tier: 'premium',
  usage_percentage: 40,
  usage_reset_at: null,
  has_usage_remaining: true,
  period_start: null,
  period_end: null,
  subscription_status: 'active',
  session_usage_percentage: 10,
  session_reset_at: null,
  weekly_usage_percentage: 20,
  weekly_reset_at: null,
  flagship_weekly_usage_percentage: 0,
  flagship_weekly_reset_at: null,
};

describe('prepaid credits on the usage summary (owner decision 2026-12-02)', () => {
  it('reads bought and given credits from prepaid_credits', () => {
    const summary = parseManagedUsageSummaryResponse({
      ...SUMMARY,
      prepaid_credits: {
        purchased: { remaining: 120, overage_enabled: true, self_serve: true },
        bonus: { remaining: 5, next_expiry_at: '2027-03-01T00:00:00.000Z' },
        purchase_expiry: { expiring_credits: 50, next_expiry_at: '2028-01-15T00:00:00.000Z' },
      },
    });
    expect(prepaidCreditsOfUsageSummary(summary)).toEqual({
      purchased: { remaining: 120, overage_enabled: true, self_serve: true },
      bonus: { remaining: 5, next_expiry_at: '2027-03-01T00:00:00.000Z' },
      purchase_expiry: { expiring_credits: 50, next_expiry_at: '2028-01-15T00:00:00.000Z' },
    });
  });

  it('takes only the bought and given balances from an older server that still sends plan windows', () => {
    const summary = parseManagedUsageSummaryResponse({
      ...SUMMARY,
      credits: {
        monthly: { allowance: 5000, used: 2000, remaining: 3000, reset_at: null },
        weekly: { allowance: 1200, used: 240, remaining: 960, reset_at: null },
        five_hour: null,
        flagship_weekly: null,
        purchased: { remaining: 80, overage_enabled: false },
      },
    });
    const prepaid = prepaidCreditsOfUsageSummary(summary);
    expect(prepaid).toEqual({
      purchased: { remaining: 80, overage_enabled: false },
      bonus: null,
      purchase_expiry: null,
    });
    expect(JSON.stringify(prepaid)).not.toMatch(/allowance|5000|3000/);
  });

  it('accepts a summary with neither block, as a released client must', () => {
    const summary = parseManagedUsageSummaryResponse(SUMMARY);
    expect(prepaidCreditsOfUsageSummary(summary)).toBeNull();
    expect(summary.usage_percentage).toBe(40);
  });

  it('decides usage recovery from the prepaid balances alone', () => {
    expect(
      resolveExhaustedUsageRecovery({
        planTier: 'premium',
        hasUsageRemaining: false,
        usageAllocation: 'provisioned',
        credits: {
          purchased: { remaining: 30, overage_enabled: false, self_serve: true },
          bonus: null,
        },
        readings: [],
      }),
    ).toBe('enable_usage_credits');
  });

  it("names the windows the plan has from usage_windows, or from an older server's credits block", () => {
    expect(
      usageWindowsOfSummary(
        parseManagedUsageSummaryResponse({
          ...SUMMARY,
          usage_windows: ['weekly', 'period', 'bogus'],
        }),
      ),
    ).toEqual(['weekly', 'period']);
    expect(
      usageWindowsOfSummary(
        parseManagedUsageSummaryResponse({
          ...SUMMARY,
          credits: {
            monthly: { allowance: 1, used: 0, remaining: 1, reset_at: null },
            weekly: { allowance: 1, used: 0, remaining: 1, reset_at: null },
            five_hour: null,
            flagship_weekly: null,
            purchased: { remaining: 0, overage_enabled: false },
          },
        }),
      ),
    ).toEqual(['weekly', 'period']);
    expect(usageWindowsOfSummary(parseManagedUsageSummaryResponse(SUMMARY))).toBeNull();
  });
});

describe('nextRequestPaidInCredits', () => {
  const plan = {
    plan_tier: 'premium',
    subscription_status: 'active',
    overage_enabled: false,
    session_usage_percentage: 10,
    weekly_usage_percentage: 20,
    flagship_weekly_usage_percentage: 0,
  };

  it('states no estimate in credits for a request the plan will pay, or before the summary loads', () => {
    expect(nextRequestPaidInCredits(plan)).toBe(false);
    expect(nextRequestPaidInCredits(null)).toBe(false);
    expect(nextRequestPaidInCredits({ ...plan, overage_enabled: true })).toBe(false);
  });

  it('allows credits for Free, which has no plan window, and for a reached limit with extra usage on', () => {
    expect(
      nextRequestPaidInCredits({ ...plan, plan_tier: 'free', subscription_status: 'none' }),
    ).toBe(true);
    expect(
      nextRequestPaidInCredits({ ...plan, overage_enabled: true, weekly_usage_percentage: 100 }),
    ).toBe(true);
    expect(nextRequestPaidInCredits({ ...plan, weekly_usage_percentage: 100 })).toBe(false);
  });
});
