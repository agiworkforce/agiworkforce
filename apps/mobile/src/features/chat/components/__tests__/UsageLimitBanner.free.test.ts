import { usageWarningFromSnapshot } from '@/src/features/chat/components/UsageLimitBanner';
import type { UsageSnapshot } from '@/services/usage';

function snapshot(planTier: string): UsageSnapshot {
  return {
    planTier,
    usagePercentage: 0,
    usageResetAt: null,
    hasUsageRemaining: false,
    periodStart: null,
    periodEnd: null,
    subscriptionStatus: 'active',
    sessionUsagePercentage: 100,
    sessionResetAt: null,
    weeklyUsagePercentage: 0,
    weeklyResetAt: null,
    flagshipWeeklyUsagePercentage: 0,
    flagshipWeeklyResetAt: null,
    prepaidCredits: null,
    limitPromotions: null,
    nextRequestInCredits: false,
  };
}

describe('usage warning from a usage snapshot', () => {
  it('tells a Free account it reached the Free limit, with no credit figure', () => {
    expect(usageWarningFromSnapshot(snapshot('free'))?.headline).toBe(
      "You've reached the Free limit for now",
    );
  });

  it('states a paid limit as a share of the plan, never in credits (owner decision 2026-12-02)', () => {
    const headline = usageWarningFromSnapshot(snapshot('pro'))?.headline ?? '';
    expect(headline).toMatch(/^You've used all of /);
    expect(headline).not.toMatch(/credit/i);
  });
});
