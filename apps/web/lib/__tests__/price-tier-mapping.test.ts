import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  catalogStripePrice,
  clearStripeCatalogPrices,
  installStripeCatalogPrices,
  retiredStripePrice,
} from '@/test/stripe-catalog-prices';
import {
  getAllRegisteredPriceIds,
  getConfiguredStripePriceIds,
  getPlanTierFromPriceId,
  getTierMapping,
  isGrandfatheredPriceId,
  isPriceIdRegistered,
  isValidPlanTier,
  resolvePlanTier,
} from '../price-tier-mapping';

vi.mock('server-only', () => ({}));

describe('price tier mapping', () => {
  afterEach(() => clearStripeCatalogPrices());

  it('maps nothing before the price registry has read the account', () => {
    expect(getPlanTierFromPriceId('price_fixture_pro')).toBeNull();
    expect(getAllRegisteredPriceIds()).toEqual([]);
  });

  it('maps the Ultra price by its catalog key to the canonical tier', () => {
    installStripeCatalogPrices([catalogStripePrice('agi_ultra_monthly', 'price_fixture_ultra')]);

    expect(getPlanTierFromPriceId('price_fixture_ultra')).toBe('ultra');
    expect(isValidPlanTier('ultra')).toBe(true);
    expect(getConfiguredStripePriceIds()).toEqual(['price_fixture_ultra']);
  });

  it('treats the purchased Stripe price as authoritative over stale metadata', () => {
    installStripeCatalogPrices([catalogStripePrice('agi_premium_monthly', 'price_fixture_pro')]);

    expect(resolvePlanTier({ plan_tier: 'ultra' }, 'price_fixture_pro')).toBe('premium');
  });

  it('does not grant a paid tier from metadata when the Stripe price is unknown', () => {
    installStripeCatalogPrices([catalogStripePrice('agi_premium_monthly', 'price_fixture_pro')]);

    expect(resolvePlanTier({ plan_tier: 'premium' }, 'price_fixture_unregistered')).toBeNull();
    expect(resolvePlanTier({ plan_tier: 'premium' }, null)).toBeNull();
  });

  it('preserves Stripe price case, trims whitespace, and rejects a case variant', () => {
    installStripeCatalogPrices([catalogStripePrice('agi_premium_monthly', 'price_LiveAbC123')]);

    expect(resolvePlanTier(null, '  price_LiveAbC123  ')).toBe('premium');
    expect(resolvePlanTier({ plan_tier: 'premium' }, 'price_liveabc123')).toBeNull();
    expect(isPriceIdRegistered('price_liveabc123')).toBe(false);
  });

  it('keeps an earlier price resolvable after its key moved, including the $7 Basic and rupee prices', () => {
    installStripeCatalogPrices([
      catalogStripePrice('agi_basic_monthly', 'price_fixture_basic8'),
      retiredStripePrice('price_fixture_basic7', 'basic', 'monthly'),
      retiredStripePrice('price_fixture_basic_inr', 'basic', 'monthly', {
        currency: 'inr',
        unit_amount: 39_900,
        tax_behavior: 'inclusive',
      }),
    ]);

    for (const id of ['price_fixture_basic8', 'price_fixture_basic7', 'price_fixture_basic_inr']) {
      expect(getPlanTierFromPriceId(id)).toBe('basic');
    }
    expect(getConfiguredStripePriceIds()).toEqual(['price_fixture_basic8']);
  });

  it('keeps the retired yearly Premium price resolvable and grandfathered', () => {
    installStripeCatalogPrices([retiredStripePrice('price_fixture_pro_year', 'premium', 'yearly')]);

    expect(getTierMapping()['price_fixture_pro_year']).toEqual({
      tier: 'premium',
      interval: 'yearly',
    });
    expect(isGrandfatheredPriceId('price_fixture_pro_year')).toBe(true);
  });

  it('provisions a Team Premium seat price as the Team subscription tier', () => {
    installStripeCatalogPrices([
      catalogStripePrice('agi_team_yearly', 'price_fixture_team_year'),
      catalogStripePrice('agi_team_premium_monthly', 'price_fixture_team_premium'),
    ]);

    expect(getTierMapping()['price_fixture_team_year']).toEqual({
      tier: 'team',
      interval: 'yearly',
    });
    expect(getPlanTierFromPriceId('price_fixture_team_premium')).toBe('team');
  });

  it('refuses a price without AGI metadata, and one whose key and metadata disagree', () => {
    installStripeCatalogPrices([
      { id: 'price_fixture_rehearsal', active: true, currency: 'usd', unit_amount: 5_000 },
      catalogStripePrice('agi_premium_monthly', 'price_fixture_mislabelled', {
        metadata: { agi_plan: 'max', agi_interval: 'monthly' },
      }),
    ]);

    expect(isPriceIdRegistered('price_fixture_rehearsal')).toBe(false);
    expect(isPriceIdRegistered('price_fixture_mislabelled')).toBe(false);
  });
});
