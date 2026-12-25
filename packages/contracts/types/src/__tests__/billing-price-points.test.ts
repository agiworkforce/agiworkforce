import { describe, expect, it } from 'vitest';

import {
  BILLING_PLAN_CAPABILITY_LABELS,
  SELF_SERVE_PAID_PLAN_TIERS,
  billingIntervalsForPlan,
  billingPlanUpgradeHighlights,
  getPublishedPlanPriceCents,
} from '../billing-catalog';
import { BILLING_PLAN_CATALOG_VERSION } from '../billing-plan-catalog';
import {
  CATALOG_PRICE_METADATA_KEYS,
  CATALOG_PRICE_POINTS,
  catalogPricePointFor,
  catalogPricePointForKey,
  catalogPriceTerms,
  listCatalogPriceTerms,
  priceMetadataIdentity,
} from '../billing-price-points';

describe('catalog price points', () => {
  it('names one price point for every plan and interval the catalog sells', () => {
    const expected = [...SELF_SERVE_PAID_PLAN_TIERS, 'team_premium' as const].flatMap((plan) =>
      billingIntervalsForPlan(plan).map((interval) => `${plan}:${interval}`),
    );
    expect(CATALOG_PRICE_POINTS.map((point) => `${point.plan}:${point.interval}`).sort()).toEqual(
      expected.sort(),
    );
  });

  it('uses the owner-approved, currency-neutral keys', () => {
    expect(CATALOG_PRICE_POINTS.map((point) => point.key)).toEqual([
      'agi_premium_monthly',
      'agi_max_monthly',
      'agi_ultra_monthly',
      'agi_team_monthly',
      'agi_team_yearly',
      'agi_team_premium_monthly',
      'agi_team_premium_yearly',
    ]);
    expect(new Set(CATALOG_PRICE_POINTS.map((point) => point.key)).size).toBe(
      CATALOG_PRICE_POINTS.length,
    );
  });

  it('reads each amount from the catalog in USD, tax-exclusive, at the current version', () => {
    for (const terms of listCatalogPriceTerms()) {
      expect(terms.currency).toBe('usd');
      expect(terms.taxBehavior).toBe('exclusive');
      expect(terms.catalogVersion).toBe(BILLING_PLAN_CATALOG_VERSION);
      expect(terms.unitAmountMinor).toBe(getPublishedPlanPriceCents(terms.plan, terms.interval));
    }
    expect(catalogPriceTerms(catalogPricePointFor('premium', 'monthly')!).unitAmountMinor).toBe(
      2_000,
    );
  });

  it('finds a point by key or by plan and interval, and nothing else', () => {
    expect(catalogPricePointForKey('agi_ultra_monthly')).toMatchObject({ plan: 'ultra' });
    expect(catalogPricePointForKey('max_20x_monthly')).toBeNull();
    expect(catalogPricePointForKey('basic_monthly_usd')).toBeNull();
    expect(catalogPricePointForKey('agi_basic_monthly')).toBeNull();
    expect(catalogPricePointFor('basic', 'monthly')).toBeNull();
    expect(catalogPricePointFor('premium', 'yearly')).toBeNull();
  });
});

describe('price metadata identity', () => {
  const stamp = (plan: string, interval: string) => ({
    [CATALOG_PRICE_METADATA_KEYS.plan]: plan,
    [CATALOG_PRICE_METADATA_KEYS.interval]: interval,
  });

  it('resolves a stamped price, including a retired interval of a sold plan', () => {
    expect(priceMetadataIdentity(stamp('premium', 'yearly'))).toEqual({
      plan: 'premium',
      interval: 'yearly',
    });
  });

  it('knows a price of the removed Basic plan as Free, so an event on it never grants a paid plan', () => {
    expect(priceMetadataIdentity(stamp('basic', 'monthly'))).toEqual({
      plan: 'free',
      interval: 'monthly',
    });
  });

  it('refuses an unstamped price or one naming a plan the catalog does not sell', () => {
    expect(priceMetadataIdentity(null)).toBeNull();
    expect(priceMetadataIdentity({})).toBeNull();
    expect(priceMetadataIdentity({ plan: 'team' })).toBeNull();
    expect(priceMetadataIdentity(stamp('enterprise', 'monthly'))).toBeNull();
    expect(priceMetadataIdentity(stamp('free', 'monthly'))).toBeNull();
    expect(priceMetadataIdentity(stamp('basic', 'weekly'))).toBeNull();
  });
});

describe('upgrade highlights', () => {
  it('names what Premium adds over Free from the catalog, not from credits', () => {
    const highlights = billingPlanUpgradeHighlights('premium', 'free');
    // Free has connectors since D-2026-12-07-04, so Upgrade does not sell them.
    expect(highlights).not.toContain(BILLING_PLAN_CAPABILITY_LABELS.connectors);
    expect(highlights).toEqual(
      expect.arrayContaining([
        BILLING_PLAN_CAPABILITY_LABELS.remote_control,
        BILLING_PLAN_CAPABILITY_LABELS.deep_research,
        BILLING_PLAN_CAPABILITY_LABELS.image_generation,
        'AGI Code',
        'Unlimited projects',
      ]),
    );
  });

  it('names nothing a plan already has', () => {
    expect(billingPlanUpgradeHighlights('premium', 'premium')).toEqual([]);
    expect(billingPlanUpgradeHighlights('max', 'premium')).toEqual([]);
  });
});
