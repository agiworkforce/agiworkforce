import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { BILLING_PLAN_PRICING } from '@agiworkforce/types';

import { getPlanUsageBudgetCents } from '@/lib/server/managed-usage-policy';
import { TIER_ORDER } from '@/lib/server/stripe-plan-change';

import { carriesUsageIntoUpgrade } from '../plan-upgrade';

const versions = {};

describe('carriesUsageIntoUpgrade, the one upgrade rule for web and store payments', () => {
  it('carries usage onto a higher-ranked paid plan with a larger allowance', () => {
    expect(carriesUsageIntoUpgrade('basic', 'premium', versions)).toBe(true);
    expect(carriesUsageIntoUpgrade('premium', 'max', versions)).toBe(true);
    expect(carriesUsageIntoUpgrade('max', 'ultra', versions)).toBe(true);
  });

  it('does not carry on a downgrade or a sideways change', () => {
    expect(carriesUsageIntoUpgrade('max', 'premium', versions)).toBe(false);
    expect(carriesUsageIntoUpgrade('ultra', 'max', versions)).toBe(false);
    expect(carriesUsageIntoUpgrade('premium', 'premium', versions)).toBe(false);
  });

  it('does not carry a change of equal allowance to a lower rank', () => {
    expect(getPlanUsageBudgetCents('team', 'monthly')).toBe(
      getPlanUsageBudgetCents('premium', 'monthly'),
    );
    expect(carriesUsageIntoUpgrade('team', 'premium', versions)).toBe(false);
  });

  it('does not carry, and does not throw, onto a higher-ranked plan with a smaller allowance', () => {
    // Enterprise ranks above Ultra but holds the smaller allowance. The carry
    // refuses to shrink an allowance, so asking for it failed the webhook on
    // every redelivery.
    expect(TIER_ORDER['enterprise']).toBeGreaterThan(TIER_ORDER['ultra'] ?? Infinity);
    expect(getPlanUsageBudgetCents('enterprise', 'monthly')).toBeLessThan(
      getPlanUsageBudgetCents('ultra', 'monthly'),
    );
    expect(() => carriesUsageIntoUpgrade('ultra', 'enterprise', versions)).not.toThrow();
    expect(carriesUsageIntoUpgrade('ultra', 'enterprise', versions)).toBe(false);
  });

  it('does not carry from Free, a missing tier or a tier the order does not rank', () => {
    expect(carriesUsageIntoUpgrade('free', 'basic', versions)).toBe(false);
    expect(carriesUsageIntoUpgrade(null, 'max', versions)).toBe(false);
    expect(carriesUsageIntoUpgrade('premium', 'mystery', versions)).toBe(false);
    expect(TIER_ORDER).not.toHaveProperty('team_premium');
    expect(carriesUsageIntoUpgrade('team_premium', 'max', versions)).toBe(false);
  });

  it('never answers yes where the carry itself would refuse', () => {
    const tiers = Object.keys(BILLING_PLAN_PRICING);
    expect(tiers).toEqual(expect.arrayContaining(['premium', 'ultra', 'enterprise']));
    let carried = 0;
    for (const previous of tiers) {
      for (const next of tiers) {
        if (!carriesUsageIntoUpgrade(previous, next, versions)) continue;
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
