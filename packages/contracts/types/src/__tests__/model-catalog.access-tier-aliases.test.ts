import { describe, expect, it } from 'vitest';

import {
  BILLING_PLAN_PRICING,
  BILLING_PLAN_PRODUCT_LIMITS,
  billingPlanCapabilities,
  getBillingPlanPricing,
  getBillingPlanProductLimits,
  getNextUpgradeTier,
  isBillingPlanTier,
  isFreeBillingPlanTier,
  isFreeOfChargePlanTier,
  isSelfServePaidPlanTier,
  UnrecognizedBillingPlanError,
  isUnrecognizedBillingPlanError,
  normalizeBillingPlanTier,
  parseBillingPlanTier,
  requireBillingPlanTier,
  type BillingPlanTier,
} from '../billing-catalog';
import {
  SUBSCRIPTION_ACCESS_TIER_BY_PLAN,
  canAccessModelForSubscriptionTier,
  getTierPolicy,
  normalizeSubscriptionAccessTier,
} from '../model-catalog';

const RETIRED = ['hobby', 'pro_plus', 'pro+', 'max_plus', 'max+', 'max-15x', 'max15x', 'max_20x'];

describe('the one plan parser', () => {
  it('reads every catalog key as itself, ignoring case and surrounding space', () => {
    for (const plan of Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[]) {
      expect(parseBillingPlanTier(plan)).toEqual({ status: 'plan', plan });
      expect(parseBillingPlanTier(` ${plan.toUpperCase()} `)).toEqual({ status: 'plan', plan });
      expect(requireBillingPlanTier(plan)).toBe(plan);
    }
  });

  it('reads no plan as absent, and an absent plan as Free', () => {
    for (const value of [null, undefined, '', '   ']) {
      expect(parseBillingPlanTier(value)).toEqual({ status: 'absent' });
      expect(requireBillingPlanTier(value)).toBe('free');
    }
  });

  it.each(RETIRED)('does not fold the retired spelling %s into any plan', (spelling) => {
    expect(parseBillingPlanTier(spelling)).toEqual({ status: 'unrecognized', raw: spelling });
    expect(() => requireBillingPlanTier(spelling)).toThrow(UnrecognizedBillingPlanError);
  });

  it('reads a key from before Premium and Ultra were renamed as the plan it became', () => {
    expect(parseBillingPlanTier(' Pro ')).toEqual({ status: 'plan', plan: 'premium' });
    expect(parseBillingPlanTier('max_15x')).toEqual({ status: 'plan', plan: 'ultra' });
  });

  it.each(['basic', ' Basic ', 'BASIC'])(
    'reads the removed Basic plan (%j) as Free, never as a paid plan and never as a failure',
    (stored) => {
      expect(parseBillingPlanTier(stored)).toEqual({ status: 'plan', plan: 'free' });
      expect(requireBillingPlanTier(stored)).toBe('free');
      expect(normalizeBillingPlanTier(stored)).toBe('free');
      expect(isBillingPlanTier(stored)).toBe(false);
      expect(isSelfServePaidPlanTier(stored)).toBe(false);
      expect(getBillingPlanPricing(stored)).toBe(BILLING_PLAN_PRICING.free);
      expect(getNextUpgradeTier(stored)).toBe('premium');
      expect(normalizeSubscriptionAccessTier(stored)).toBe('free');
    },
  );

  it('takes a raw stored Basic row for a Free one wherever a caller asks without parsing', () => {
    expect(isFreeBillingPlanTier('basic')).toBe(true);
    expect(isFreeOfChargePlanTier('basic')).toBe(true);
    expect(getBillingPlanProductLimits('basic')).toBe(BILLING_PLAN_PRODUCT_LIMITS.free);
    expect(billingPlanCapabilities('basic')).toEqual(billingPlanCapabilities('free'));
    // What grants a plan's features still admits only an exact key.
    expect(getBillingPlanProductLimits('BASIC')).toBeNull();
    expect(isFreeBillingPlanTier('hobby')).toBe(false);
    expect(isFreeBillingPlanTier(null)).toBe(false);
  });

  it('refuses a key that only looks like a catalog key', () => {
    for (const value of ['toString', 'constructor', '__proto__', 'premium_plus', 'ultimate', 42]) {
      const parsed = parseBillingPlanTier(value);
      expect(parsed.status, String(value)).toBe('unrecognized');
    }
  });

  it('marks the refusal with a stable code a server can log and reconcile on', () => {
    try {
      requireBillingPlanTier('pro_plus');
      throw new Error('expected a refusal');
    } catch (error) {
      expect(isUnrecognizedBillingPlanError(error)).toBe(true);
      expect((error as UnrecognizedBillingPlanError).raw).toBe('pro_plus');
      expect((error as UnrecognizedBillingPlanError).code).toBe('billing_plan_unrecognized');
    }
  });

  it('keeps the untrusted-input fallback at Free, without aliases', () => {
    expect(normalizeBillingPlanTier('pro_plus')).toBe('free');
    expect(normalizeBillingPlanTier('ULTRA')).toBe('ultra');
  });
});

describe('model access reads the plan through the parser', () => {
  it('maps every plan to the access tier it buys', () => {
    for (const plan of Object.keys(BILLING_PLAN_PRICING) as BillingPlanTier[]) {
      expect(normalizeSubscriptionAccessTier(plan), plan).toBe(
        SUBSCRIPTION_ACCESS_TIER_BY_PLAN[plan],
      );
    }
    expect(normalizeSubscriptionAccessTier(null)).toBe('free');
  });

  it.each(RETIRED)('refuses %s instead of serving it as Free or as a paid tier', (spelling) => {
    expect(() => normalizeSubscriptionAccessTier(spelling)).toThrow(UnrecognizedBillingPlanError);
    expect(() => getTierPolicy(spelling)).toThrow(UnrecognizedBillingPlanError);
    expect(() => canAccessModelForSubscriptionTier('any-model', spelling)).toThrow(
      UnrecognizedBillingPlanError,
    );
  });
});
