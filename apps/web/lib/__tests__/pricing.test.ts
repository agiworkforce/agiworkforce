import { afterEach, describe, expect, it, vi } from 'vitest';

import { CATALOG_PRICE_POINTS } from '@agiworkforce/types';
import {
  catalogStripePrice,
  clearStripeCatalogPrices,
  installStripeCatalogPrices,
  retiredStripePrice,
} from '@/test/stripe-catalog-prices';
import {
  DEFAULT_CHECKOUT_CURRENCY,
  STRIPE_PRICE_POINTS,
  getConfiguredPriceId,
  getPricePointForPriceId,
} from '../pricing';
import { catalogCheckoutPrice } from '../stripe-price-registry';

vi.mock('../logger', () => ({
  logger: { warn: vi.fn(), error: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

describe('Stripe price points', () => {
  afterEach(() => clearStripeCatalogPrices());

  it('sells one USD price point per catalog key and no regional point', () => {
    expect(DEFAULT_CHECKOUT_CURRENCY).toBe('usd');
    expect(STRIPE_PRICE_POINTS.map((point) => point.key)).toEqual(
      CATALOG_PRICE_POINTS.map((point) => point.key),
    );
    expect(STRIPE_PRICE_POINTS.every((point) => point.currency === 'usd')).toBe(true);
  });

  it('configures no price before the registry has read the account', () => {
    expect(getConfiguredPriceId('premium', 'monthly')).toBeUndefined();
  });

  it('configures the price carrying the catalog key when it matches the catalog', () => {
    installStripeCatalogPrices([
      catalogStripePrice('agi_premium_monthly', 'price_fixture_premium20'),
    ]);

    expect(getConfiguredPriceId('premium', 'monthly')).toBe('price_fixture_premium20');
    expect(getPricePointForPriceId('price_fixture_premium20')).toEqual({
      key: 'agi_premium_monthly',
      plan: 'premium',
      interval: 'monthly',
      currency: 'usd',
      current: true,
    });
  });

  it.each([
    ['another amount', { unit_amount: 700 }, 'the catalog says 2000'],
    ['tax-inclusive', { tax_behavior: 'inclusive' }, 'not exclusive'],
    ['tax unspecified', { tax_behavior: 'unspecified' }, 'not exclusive'],
    ['in rupees', { currency: 'inr' }, 'not usd'],
    ['with a hand-set currency', { currency_options: { usd: {}, inr: {} } }, 'Adaptive Pricing'],
    ['yearly', { recurring: { interval: 'year', interval_count: 1 } }, 'every month'],
    ['without metadata', { metadata: {} }, 'metadata'],
  ])('keeps checkout closed for a keyed price that is %s', (_label, overrides, problem) => {
    installStripeCatalogPrices([
      catalogStripePrice('agi_premium_monthly', 'price_fixture_premium', overrides),
    ]);

    expect(getConfiguredPriceId('premium', 'monthly')).toBeUndefined();
    const entry = catalogCheckoutPrice('premium', 'monthly');
    expect(entry?.checkoutReady).toBe(false);
    expect(entry?.problems.join(' ')).toContain(problem);
  });

  it('names an earlier price as retired, in the currency it charged', () => {
    installStripeCatalogPrices([
      retiredStripePrice('price_fixture_team_inr', 'team', 'monthly', {
        currency: 'inr',
        unit_amount: 249_900,
      }),
    ]);

    expect(getPricePointForPriceId('price_fixture_team_inr')).toEqual({
      key: 'agi_team_monthly',
      plan: 'team',
      interval: 'monthly',
      currency: 'inr',
      current: false,
    });
    expect(getConfiguredPriceId('team', 'monthly')).toBeUndefined();
  });

  it('returns null for a price that is not an AGI catalog price', () => {
    installStripeCatalogPrices([catalogStripePrice('agi_max_monthly', 'price_fixture_max')]);
    expect(getPricePointForPriceId('price_fixture_unknown')).toBeNull();
  });
});
