import { describe, expect, it } from 'vitest';

import {
  BILLING_PLAN_PRICING,
  LEGACY_BILLING_PLAN_TIER_ALIASES,
  normalizeBillingPlanTier,
} from '../billing-catalog';
import { normalizeSubscriptionAccessTier } from '../model-catalog';

/**
 * Every plan key the billing catalog knows, current or retired, must reach the
 * model-access tier of the plan it bills as. A key that fell through to Free
 * refused an Ultra or Max account the models it pays for.
 */
const ACCESS_TIER_BY_PLAN: Readonly<Record<string, string>> = {
  'local-only': 'free',
  byok: 'free',
  free: 'free',
  basic: 'basic',
  pro: 'pro',
  team: 'pro',
  max: 'max',
  max_15x: 'max',
  team_premium: 'max',
  enterprise: 'enterprise',
};

describe('normalizeSubscriptionAccessTier', () => {
  it('maps every current plan to the access tier it bills as', () => {
    for (const plan of Object.keys(BILLING_PLAN_PRICING)) {
      expect(ACCESS_TIER_BY_PLAN[plan], plan).toBeDefined();
      expect(normalizeSubscriptionAccessTier(plan), plan).toBe(ACCESS_TIER_BY_PLAN[plan]);
    }
  });

  it('maps every retired spelling to the tier of the plan it now bills as', () => {
    for (const [legacy, plan] of Object.entries(LEGACY_BILLING_PLAN_TIER_ALIASES)) {
      expect(normalizeBillingPlanTier(legacy)).toBe(plan);
      expect(normalizeSubscriptionAccessTier(legacy), legacy).toBe(ACCESS_TIER_BY_PLAN[plan]);
      expect(normalizeSubscriptionAccessTier(legacy.toUpperCase()), legacy).toBe(
        ACCESS_TIER_BY_PLAN[plan],
      );
    }
  });
});
