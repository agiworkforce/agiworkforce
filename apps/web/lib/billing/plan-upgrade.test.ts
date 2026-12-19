import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { BILLING_PLAN_PRICING } from '@agiworkforce/types';

import { getPlanUsageBudgetCents } from '@/lib/server/managed-usage-policy';
import { TIER_ORDER } from '@/lib/server/stripe-plan-change';

import { carriesUsageIntoPlanChange } from './plan-upgrade';

const plan = (tier: string | null) => ({ tier });

describe('carriesUsageIntoPlanChange (BILLING-UPGRADE-RULE-DIVERGES-01)', () => {
  it('carries usage onto a higher-ranked paid plan with a larger allowance', () => {
    expect(carriesUsageIntoPlanChange(plan('basic'), plan('premium'))).toBe(true);
    expect(carriesUsageIntoPlanChange(plan('premium'), plan('max'))).toBe(true);
    expect(carriesUsageIntoPlanChange(plan('max'), plan('ultra'))).toBe(true);
  });

  it('does not carry, and does not throw, onto a higher-ranked plan whose monthly allowance is smaller', () => {
    // Enterprise ranks above Ultra but holds the smaller allowance. The carry
    // refuses to shrink an allowance, so asking for it failed the webhook on
    // every redelivery.
    expect(TIER_ORDER['enterprise']).toBeGreaterThan(TIER_ORDER['ultra'] ?? Infinity);
    expect(getPlanUsageBudgetCents('enterprise', 'monthly')).toBeLessThan(
      getPlanUsageBudgetCents('ultra', 'monthly'),
    );
    expect(() => carriesUsageIntoPlanChange(plan('ultra'), plan('enterprise'))).not.toThrow();
    expect(carriesUsageIntoPlanChange(plan('ultra'), plan('enterprise'))).toBe(false);
  });

  it('does not carry a change of equal allowance to the same or a lower rank', () => {
    expect(getPlanUsageBudgetCents('team', 'monthly')).toBe(
      getPlanUsageBudgetCents('premium', 'monthly'),
    );
    expect(carriesUsageIntoPlanChange(plan('team'), plan('premium'))).toBe(false);
    expect(carriesUsageIntoPlanChange(plan('max'), plan('max'))).toBe(false);
  });

  it('does not carry from Free, from or onto an unranked tier, or onto a lower rank', () => {
    expect(carriesUsageIntoPlanChange(plan('free'), plan('premium'))).toBe(false);
    expect(carriesUsageIntoPlanChange(plan(null), plan('premium'))).toBe(false);
    expect(TIER_ORDER).not.toHaveProperty('team_premium');
    expect(carriesUsageIntoPlanChange(plan('team_premium'), plan('max'))).toBe(false);
    expect(carriesUsageIntoPlanChange(plan('max'), plan('premium'))).toBe(false);
    expect(carriesUsageIntoPlanChange(plan('ultra'), plan('max'))).toBe(false);
  });

  it('never answers yes where the carry itself would refuse', () => {
    const tiers = Object.keys(BILLING_PLAN_PRICING);
    expect(tiers).toEqual(expect.arrayContaining(['premium', 'ultra', 'enterprise']));
    let carried = 0;
    for (const previous of tiers) {
      for (const next of tiers) {
        if (!carriesUsageIntoPlanChange(plan(previous), plan(next))) continue;
        carried += 1;
        const previousBudget = getPlanUsageBudgetCents(previous, 'monthly');
        const nextBudget = getPlanUsageBudgetCents(next, 'monthly');
        expect(previousBudget, `${previous} -> ${next}`).toBeGreaterThan(0);
        expect(nextBudget, `${previous} -> ${next}`).toBeGreaterThanOrEqual(previousBudget);
      }
    }
    expect(carried).toBeGreaterThan(0);
  });
});
