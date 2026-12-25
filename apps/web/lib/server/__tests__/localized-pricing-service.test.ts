import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getPublishedMonthlyPriceCents, getPublishedPlanPriceCents } from '@agiworkforce/types';

import {
  catalogStripePrice,
  clearStripeCatalogPrices,
  retiredStripePrice,
} from '@/test/stripe-catalog-prices';
import type { StripePriceLike } from '@/lib/stripe-price-registry';

vi.mock('server-only', () => ({}));

const listedPrices = vi.hoisted(() => ({ active: [] as unknown[], inactive: [] as unknown[] }));
const listCalls = vi.hoisted(() => [] as Array<{ active: boolean; expand?: string[] }>);

vi.mock('@/lib/server/stripe-client', () => ({
  getStripeClientOrNull: () => ({
    prices: {
      list: (params: { active: boolean; expand?: string[] }) => {
        listCalls.push(params);
        const data = params.active ? listedPrices.active : listedPrices.inactive;
        return (async function* () {
          yield* data;
        })();
      },
    },
  }),
}));

import {
  getCheckoutPriceSelection,
  getLocalizedPricingCatalog,
  getPriceSelectionForCurrency,
} from '../localized-pricing-service';

function account(active: StripePriceLike[], inactive: StripePriceLike[] = []) {
  listedPrices.active = active;
  listedPrices.inactive = inactive;
}

const PREMIUM_CENTS = getPublishedMonthlyPriceCents('premium');

describe('checkout price selection from the catalog lookup keys', () => {
  beforeEach(() => {
    clearStripeCatalogPrices();
    listCalls.length = 0;
  });
  afterEach(() => clearStripeCatalogPrices());

  it('sells at the published USD price when the keyed Stripe price agrees', async () => {
    account([catalogStripePrice('agi_premium_monthly', 'price_fixture_pro')]);

    await expect(getCheckoutPriceSelection('premium', 'monthly')).resolves.toEqual({
      priceId: 'price_fixture_pro',
      currency: 'usd',
      amountMinor: PREMIUM_CENTS,
    });
    expect(listCalls).toContainEqual(
      expect.objectContaining({ active: true, expand: ['data.currency_options'] }),
    );
  });

  it('refuses checkout when the keyed price charges more than the published price', async () => {
    account([
      catalogStripePrice('agi_premium_monthly', 'price_fixture_pro', {
        unit_amount: PREMIUM_CENTS + 999,
      }),
    ]);

    await expect(getCheckoutPriceSelection('premium', 'monthly')).resolves.toBeNull();
  });

  it('refuses checkout for a price with hand-set currencies, which would block Adaptive Pricing', async () => {
    account([
      catalogStripePrice('agi_premium_monthly', 'price_fixture_pro', {
        currency_options: { usd: {}, gbp: { unit_amount: 1_799 } },
      }),
    ]);

    await expect(getCheckoutPriceSelection('premium', 'monthly')).resolves.toBeNull();
  });

  it('refuses checkout when no price carries the key', async () => {
    account([retiredStripePrice('price_fixture_premium7', 'premium', 'monthly', { active: true })]);

    await expect(getCheckoutPriceSelection('premium', 'monthly')).resolves.toBeNull();
  });

  it('moves a USD subscription to the keyed price and refuses one billed in an earlier currency', async () => {
    account([catalogStripePrice('agi_max_monthly', 'price_fixture_max')]);

    await expect(getPriceSelectionForCurrency('max', 'monthly', 'USD')).resolves.toMatchObject({
      priceId: 'price_fixture_max',
    });
    await expect(getPriceSelectionForCurrency('max', 'monthly', 'inr')).resolves.toBeNull();
  });
});

describe('published price catalog for the pricing pages', () => {
  beforeEach(() => clearStripeCatalogPrices());
  afterEach(() => clearStripeCatalogPrices());

  it('shows every country the USD base price, tax-exclusive and never converted', async () => {
    account([catalogStripePrice('agi_premium_monthly', 'price_fixture_premium')]);

    for (const country of ['US', 'IN', 'GB', 'DE', 'JP', 'CA', 'AU']) {
      const catalog = await getLocalizedPricingCatalog(country);
      expect(catalog.country).toBe(country);
      expect(catalog.requestedCurrency).toBe('usd');
      expect(catalog.plans.premium.monthly).toEqual({
        amountMinor: getPublishedPlanPriceCents('premium', 'monthly'),
        currency: 'usd',
        localized: false,
        taxIncluded: false,
        checkoutReady: true,
      });
      expect(catalog.plans.max.monthly).toMatchObject({
        currency: 'usd',
        checkoutReady: false,
      });
      expect(catalog.plans.team.yearly).toMatchObject({
        amountMinor: getPublishedPlanPriceCents('team', 'yearly'),
        currency: 'usd',
      });
    }
  });
});
