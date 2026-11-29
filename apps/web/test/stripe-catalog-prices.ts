import {
  CATALOG_PRICE_METADATA_KEYS,
  CATALOG_PRICE_POINTS,
  catalogPriceTerms,
  type BillingInterval,
  type CatalogPriceKey,
} from '@agiworkforce/types';
import {
  buildStripePriceRegistrySnapshot,
  installStripePriceRegistrySnapshot,
  type StripePriceLike,
} from '@/lib/stripe-price-registry';

const STRIPE_INTERVAL: Record<BillingInterval, string> = { monthly: 'month', yearly: 'year' };

/** A Stripe price exactly as the catalog sync script leaves a current one. */
export function catalogStripePrice(
  key: CatalogPriceKey,
  id: string,
  overrides: Partial<StripePriceLike> = {},
): StripePriceLike {
  const point = CATALOG_PRICE_POINTS.find((entry) => entry.key === key);
  if (!point) throw new Error(`${key} is not a catalog price point`);
  const terms = catalogPriceTerms(point);
  return {
    id,
    active: true,
    type: 'recurring',
    currency: terms.currency,
    unit_amount: terms.unitAmountMinor,
    tax_behavior: terms.taxBehavior,
    lookup_key: terms.key,
    recurring: { interval: STRIPE_INTERVAL[terms.interval], interval_count: 1 },
    currency_options: null,
    metadata: {
      [CATALOG_PRICE_METADATA_KEYS.plan]: terms.plan,
      [CATALOG_PRICE_METADATA_KEYS.interval]: terms.interval,
      [CATALOG_PRICE_METADATA_KEYS.catalogVersion]: String(terms.catalogVersion),
    },
    ...overrides,
  };
}

/** An earlier AGI price: no catalog key any more, still stamped with its plan. */
export function retiredStripePrice(
  id: string,
  plan: string,
  interval: BillingInterval,
  fields: Partial<StripePriceLike> = {},
): StripePriceLike {
  return {
    id,
    active: false,
    type: 'recurring',
    currency: 'usd',
    unit_amount: 700,
    tax_behavior: 'unspecified',
    lookup_key: null,
    recurring: { interval: STRIPE_INTERVAL[interval], interval_count: 1 },
    metadata: {
      [CATALOG_PRICE_METADATA_KEYS.plan]: plan,
      [CATALOG_PRICE_METADATA_KEYS.interval]: interval,
    },
    ...fields,
  };
}

/** Install a price registry as if it had been read from the account. */
export function installStripeCatalogPrices(prices: readonly StripePriceLike[]): void {
  installStripePriceRegistrySnapshot(buildStripePriceRegistrySnapshot(prices));
}

export function clearStripeCatalogPrices(): void {
  installStripePriceRegistrySnapshot(null);
}
