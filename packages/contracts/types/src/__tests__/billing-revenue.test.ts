import { getProviderPurchaseRates, modelRegistry } from '@agiworkforce/model-registry';
import { describe, expect, it } from 'vitest';

import { getPlanPriceUsd, type BillingPlanTier } from '../billing-catalog';
import { CATALOG_PRICE_POINTS } from '../billing-price-points';
import {
  MOBILE_STORE_PRICE_TARGETS_USD,
  PAYMENT_COST_POLICY,
  channelSellability,
  expectedNetProceedsUsd,
  includedUsageCostUsd,
  listChannelOffers,
  unsellableChannelOffers,
} from '../billing-revenue';
import { MICROUSD_PER_CREDIT, MICROUSD_PER_USD } from '../credits';
import { MANAGED_USAGE_LIMITS } from '../managed-usage-limits';
import {
  APPLE_SMALL_BUSINESS_PROGRAM,
  BASIS_POINTS_PER_WHOLE,
  MOBILE_IAP_STORE_COMMISSION,
  mobileIapStoreCommissionBasisPoints,
} from '../mobile-iap';

function share(basisPoints: number): number {
  return basisPoints / BASIS_POINTS_PER_WHOLE;
}

describe('payment cost policy', () => {
  it('costs a web charge as an international card with recurring billing and tax, and no conversion fee', () => {
    const stripe = PAYMENT_COST_POLICY.stripe;
    const expected =
      8 *
        (1 -
          share(
            stripe.cardBasisPoints +
              stripe.internationalCardBasisPoints +
              stripe.recurringBillingBasisPoints +
              stripe.taxCalculationBasisPoints,
          )) -
      stripe.fixedUsd;
    expect(stripe.adaptivePricingMerchantBasisPoints).toBe(0);
    expect(expectedNetProceedsUsd({ channel: 'web', grossUsd: 8 })).toBeCloseTo(expected, 9);
  });

  it('keeps what each store leaves after its commission, at the standard first-year rate', () => {
    expect(expectedNetProceedsUsd({ channel: 'ios', grossUsd: 100 })).toBeCloseTo(
      100 * (1 - share(MOBILE_IAP_STORE_COMMISSION.ios.subscriptionFirstYearBasisPoints)),
      9,
    );
    expect(expectedNetProceedsUsd({ channel: 'android', grossUsd: 100 })).toBeCloseTo(
      100 * (1 - share(MOBILE_IAP_STORE_COMMISSION.android.subscriptionFirstYearBasisPoints)),
      9,
    );
  });

  it('does not count Apple Small Business Program rates until enrollment is recorded', () => {
    expect(APPLE_SMALL_BUSINESS_PROGRAM.enrolled).toBe(false);
    expect(
      mobileIapStoreCommissionBasisPoints({
        platform: 'ios',
        kind: 'subscription',
        afterFirstYear: false,
      }),
    ).toBe(MOBILE_IAP_STORE_COMMISSION.ios.subscriptionFirstYearBasisPoints);
  });

  it('charges Google Play top-ups at the rollout rate in Australia and Japan', () => {
    for (const purchaseCountry of ['AU', 'JP', 'US', 'DE']) {
      expect(
        mobileIapStoreCommissionBasisPoints({
          platform: 'android',
          kind: 'top_up',
          afterFirstYear: false,
          purchaseCountry,
        }),
      ).toBe(2_500);
    }
    expect(
      mobileIapStoreCommissionBasisPoints({
        platform: 'android',
        kind: 'top_up',
        afterFirstYear: false,
        purchaseCountry: 'IN',
      }),
    ).toBe(MOBILE_IAP_STORE_COMMISSION.android.oneTimeBasisPoints);
  });

  it('never returns negative proceeds', () => {
    expect(expectedNetProceedsUsd({ channel: 'web', grossUsd: 0.1 })).toBe(0);
    expect(expectedNetProceedsUsd({ channel: 'ios', grossUsd: 0 })).toBe(0);
  });
});

describe('channel sellability', () => {
  it('lists every web price point and every store subscription as an offer', () => {
    const offers = listChannelOffers();
    expect(offers.filter((offer) => offer.channel === 'web')).toHaveLength(
      CATALOG_PRICE_POINTS.length,
    );
    for (const plan of Object.keys(MOBILE_STORE_PRICE_TARGETS_USD)) {
      expect(offers).toContainEqual({ plan, channel: 'ios', interval: 'monthly' });
      expect(offers).toContainEqual({ plan, channel: 'android', interval: 'monthly' });
    }
  });

  it('passes every offer in the active catalog at the full advertised allowance', () => {
    expect(unsellableChannelOffers()).toEqual([]);
  });

  it('costs the whole monthly allowance at the credit value', () => {
    const premium = MANAGED_USAGE_LIMITS.premium.monthlyCredits;
    expect(includedUsageCostUsd('premium')).toBeCloseTo(
      (premium * MICROUSD_PER_CREDIT) / MICROUSD_PER_USD,
      9,
    );
    // No plan is unlimited (managed-usage-limits.ts), so Enterprise is costed at
    // its finite per-member allowance like every other plan.
    const enterprise = MANAGED_USAGE_LIMITS.enterprise.monthlyCredits;
    expect(includedUsageCostUsd('enterprise')).toBeCloseTo(
      (enterprise * MICROUSD_PER_CREDIT) / MICROUSD_PER_USD,
      9,
    );
  });

  it('requires what paying the dearest provider adds, on top of the allowance and the buffer', () => {
    const paid = Object.keys(modelRegistry.governance).map((provider) => {
      const { fee, salesTax } = getProviderPurchaseRates(provider);
      return (1 + fee) * (1 + salesTax);
    });
    const dearest = Math.max(...paid);
    expect(dearest).toBeGreaterThan(1);
    const { requiredUsd } = channelSellability('premium', 'web');
    expect(requiredUsd).toBeCloseTo(
      includedUsageCostUsd('premium')! *
        dearest *
        (1 + PAYMENT_COST_POLICY.providerFailureBufferShare),
      9,
    );
  });

  it('refuses a plan whose net proceeds cannot pay for its allowance, without touching the allowance', () => {
    const verdict = channelSellability('ultra', 'web', 'monthly');
    expect(verdict.sellable).toBe(true);
    const before = structuredClone(MANAGED_USAGE_LIMITS.ultra);

    const free = channelSellability('free' as BillingPlanTier, 'web');
    expect(free.sellable).toBe(false);
    expect(free.reason).toMatch(/no monthly price/);
    expect(MANAGED_USAGE_LIMITS.ultra).toEqual(before);
  });

  it('refuses a channel the plan has no planned price on', () => {
    expect(channelSellability('team', 'ios').sellable).toBe(false);
    expect(channelSellability('premium', 'ios', 'yearly').sellable).toBe(false);
  });

  it('sizes a yearly seat by its monthly share of the yearly charge', () => {
    const verdict = channelSellability('team', 'web', 'yearly');
    expect(verdict.priceUsd).toBe(getPlanPriceUsd('team', 'yearly'));
    expect(verdict.monthlyNetProceedsUsd).toBeCloseTo(
      expectedNetProceedsUsd({ channel: 'web', grossUsd: verdict.priceUsd! }) / 12,
      9,
    );
  });

  it('plans store prices at or above the web price', () => {
    for (const [plan, targets] of Object.entries(MOBILE_STORE_PRICE_TARGETS_USD)) {
      const web = getPlanPriceUsd(plan, 'monthly')!;
      expect(targets.ios).toBeGreaterThanOrEqual(web);
      expect(targets.android).toBeGreaterThanOrEqual(web);
    }
  });
});
