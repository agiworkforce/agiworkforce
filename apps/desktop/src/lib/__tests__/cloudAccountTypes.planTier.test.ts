import { describe, it, expect } from 'vitest';
import { BILLING_PLAN_PRICING } from '@agiworkforce/types';
import { asPlanTier, PLAN_DISPLAY_NAMES, type PlanTier } from '../cloudAccountTypes';

describe('asPlanTier', () => {
  it('preserves local-only without coercing to free', () => {
    expect(asPlanTier('local-only')).toBe('local-only');
  });

  it('preserves byok without coercing to free', () => {
    expect(asPlanTier('byok')).toBe('byok');
  });

  it('preserves every managed cloud tier', () => {
    expect(asPlanTier('free')).toBe('free');
    expect(asPlanTier('basic')).toBe('basic');
    expect(asPlanTier('premium')).toBe('premium');
    expect(asPlanTier('max')).toBe('max');
    expect(asPlanTier('ultra')).toBe('ultra');
    expect(asPlanTier('team')).toBe('team');
    expect(asPlanTier('enterprise')).toBe('enterprise');
  });

  it('lowercases mixed-case input before matching', () => {
    expect(asPlanTier('LOCAL-ONLY')).toBe('local-only');
    expect(asPlanTier('Byok')).toBe('byok');
    expect(asPlanTier('Pro')).toBe('premium');
  });

  it('falls back to free for unknown values', () => {
    expect(asPlanTier('unknown')).toBe('free');
    expect(asPlanTier(null)).toBe('free');
    expect(asPlanTier(undefined)).toBe('free');
    expect(asPlanTier('')).toBe('free');
  });
});

describe('PLAN_DISPLAY_NAMES', () => {
  it('has a display name for every PlanTier value', () => {
    const tiers: PlanTier[] = [
      'local-only',
      'byok',
      'free',
      'basic',
      'premium',
      'max',
      'ultra',
      'team',
      'enterprise',
    ];
    for (const tier of tiers) {
      expect(PLAN_DISPLAY_NAMES[tier]).toBeTruthy();
    }
  });

  it('uses the canonical display labels for the new tiers', () => {
    expect(PLAN_DISPLAY_NAMES['local-only']).toBe('Local Mode');
    expect(PLAN_DISPLAY_NAMES.byok).toBe('Local Mode + BYOK');
    expect(PLAN_DISPLAY_NAMES.max).toBe(BILLING_PLAN_PRICING.max.label);
    expect(PLAN_DISPLAY_NAMES.ultra).toBe(BILLING_PLAN_PRICING.ultra.label);
    expect(PLAN_DISPLAY_NAMES.team).toBe('Team');
  });

  it('names every catalog tier exactly as the billing catalog does', () => {
    for (const [tier, pricing] of Object.entries(BILLING_PLAN_PRICING)) {
      expect(PLAN_DISPLAY_NAMES[tier as PlanTier]).toBe(pricing.label);
    }
    expect(Object.keys(PLAN_DISPLAY_NAMES)).toEqual(Object.keys(BILLING_PLAN_PRICING));
  });
});

describe('asPlanTier vocabulary coverage', () => {
  it('accepts every tier the billing catalog sells', () => {
    for (const tier of Object.keys(BILLING_PLAN_PRICING)) {
      expect(asPlanTier(tier)).toBe(tier);
    }
  });
});
