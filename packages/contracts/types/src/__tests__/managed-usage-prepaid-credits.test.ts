import { describe, expect, it } from 'vitest';

import {
  parseManagedUsageSummaryResponse,
  prepaidCreditsOfUsageSummary,
  usageWindowsOfSummary,
} from '../managed-usage-balance';
import { resolveExhaustedUsageRecovery } from '../work-usage';

const SUMMARY = {
  plan_tier: 'pro',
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
        planTier: 'pro',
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
