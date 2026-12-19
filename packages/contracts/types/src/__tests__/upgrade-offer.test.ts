import { describe, expect, it } from 'vitest';
import {
  BILLING_PLAN_PRICING,
  hasSelfServeUpgradePath,
  type BillingPlanTier,
} from '../billing-catalog';
import {
  capabilityUpgradeTier,
  quotaUpgradeTier,
  upgradeOfferTier,
  upgradeOfferTiers,
} from '../upgrade-offer';

describe('general Upgrade offer', () => {
  it.each<[string | null, string[]]>([
    [null, ['premium', 'max']],
    ['free', ['premium', 'max']],
    ['byok', ['premium', 'max']],
    ['local-only', ['premium', 'max']],
    ['basic', ['premium', 'max']],
    ['premium', ['max', 'ultra']],
    ['max', ['ultra']],
    ['ultra', []],
    ['team', []],
    ['team_premium', []],
    ['enterprise', []],
  ])('offers %s the plans %j', (plan, expected) => {
    expect(upgradeOfferTiers(plan)).toEqual(expected);
    expect(upgradeOfferTier(plan)).toBe(expected[0] ?? null);
  });

  it('starts a capability-gated offer at the lowest plan that has the feature', () => {
    expect(upgradeOfferTiers('free', 'basic')).toEqual(['basic', 'premium']);
    expect(upgradeOfferTiers('free', 'max')).toEqual(['max', 'ultra']);
    expect(upgradeOfferTiers('premium', 'team')).toEqual(['team']);
  });

  it('agrees with the yes-or-no upgrade path every surface checks', () => {
    for (const plan of Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[]) {
      expect(upgradeOfferTiers(plan).length > 0, plan).toBe(hasSelfServeUpgradePath(plan));
    }
  });

  it('names the lowest plan with a blocked capability, not the general offer', () => {
    expect(capabilityUpgradeTier('image_generation')).toBe('basic');
    expect(capabilityUpgradeTier('agi_work')).toBe('premium');
    expect(capabilityUpgradeTier('video_generation')).toBe('ultra');
    expect(capabilityUpgradeTier('enterprise_controls')).toBeNull();
  });

  it('names the general offer for spent usage and the next plan for a missing model or feature', () => {
    expect(quotaUpgradeTier('free', { feature: 'token_cap' })).toBe('premium');
    expect(quotaUpgradeTier('free', { feature: 'rolling_capacity' })).toBe('premium');
    expect(quotaUpgradeTier('free', { feature: 'model_access' })).toBe('basic');
    expect(quotaUpgradeTier('free', { feature: 'paid_capability' })).toBe('basic');
    expect(quotaUpgradeTier('basic', { feature: 'token_cap' })).toBe('premium');
    expect(quotaUpgradeTier('ultra', { feature: 'token_cap' })).toBeNull();
  });
});
