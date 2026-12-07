import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { getPlanUsageBudgetCents } from '@/lib/server/managed-usage-policy';

import { carriesUsageIntoPlanChange } from './plan-upgrade';

const plan = (tier: string | null) => ({ tier });

describe('carriesUsageIntoPlanChange (BILLING-UPGRADE-RULE-DIVERGES-01)', () => {
  it('carries usage onto a higher-ranked paid plan with a larger allowance', () => {
    expect(carriesUsageIntoPlanChange(plan('basic'), plan('pro'))).toBe(true);
    expect(carriesUsageIntoPlanChange(plan('max'), plan('max_15x'))).toBe(true);
  });

  it('does not carry onto a higher-ranked plan whose monthly allowance is smaller', () => {
    // Max 15x ranks below Enterprise but holds the larger allowance. The carry
    // refuses to shrink an allowance, so asking for it failed the webhook on
    // every redelivery.
    expect(getPlanUsageBudgetCents('enterprise', 'monthly')).toBeLessThan(
      getPlanUsageBudgetCents('max_15x', 'monthly'),
    );
    expect(carriesUsageIntoPlanChange(plan('max_15x'), plan('enterprise'))).toBe(false);
  });

  it('does not carry a sideways change of equal allowance', () => {
    expect(carriesUsageIntoPlanChange(plan('team'), plan('pro'))).toBe(false);
  });

  it('does not carry from Free, from an unranked tier, or onto a lower rank', () => {
    expect(carriesUsageIntoPlanChange(plan('free'), plan('pro'))).toBe(false);
    expect(carriesUsageIntoPlanChange(plan(null), plan('pro'))).toBe(false);
    expect(carriesUsageIntoPlanChange(plan('team_premium'), plan('max'))).toBe(false);
    expect(carriesUsageIntoPlanChange(plan('max'), plan('pro'))).toBe(false);
  });

  it('never answers yes where the carry itself would refuse', () => {
    const tiers = ['free', 'basic', 'pro', 'team', 'max', 'max_15x', 'enterprise'];
    for (const previous of tiers) {
      for (const next of tiers) {
        if (!carriesUsageIntoPlanChange(plan(previous), plan(next))) continue;
        const previousBudget = getPlanUsageBudgetCents(previous, 'monthly');
        const nextBudget = getPlanUsageBudgetCents(next, 'monthly');
        expect(previousBudget, `${previous} -> ${next}`).toBeGreaterThan(0);
        expect(nextBudget, `${previous} -> ${next}`).toBeGreaterThanOrEqual(previousBudget);
      }
    }
  });
});
