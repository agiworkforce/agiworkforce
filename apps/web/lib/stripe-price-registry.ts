import {
  CATALOG_PRICE_METADATA_KEYS,
  CATALOG_PRICE_POINTS,
  catalogPricePointForKey,
  catalogPriceTerms,
  priceMetadataIdentity,
  type BillingInterval,
  type CatalogPriceKey,
  type CatalogPricePlan,
  type ProviderPricePlan,
} from '@agiworkforce/types';

/**
 * The Stripe adapter's view of the account's prices, read from Stripe itself.
 *
 * There is no price id in configuration. The current purchasable price of each
 * catalog point is the one carrying its lookup key (`CATALOG_PRICE_POINTS`);
 * any AGI price, current or retired, resolves to its plan through the metadata
 * the catalog sync script stamps on it (`CATALOG_PRICE_METADATA_KEYS`). A price
 * with neither is not an AGI price and resolves to nothing, which every caller
 * treats as "refuse": no entitlement is provisioned from it.
 *
 * Test and live mode are separate by construction: the snapshot is read with
 * the deployment's secret key, so a test key can only ever see test prices.
 */

export interface StripePriceLike {
  id: string;
  active?: boolean | null;
  currency?: string | null;
  unit_amount?: number | null;
  tax_behavior?: string | null;
  lookup_key?: string | null;
  metadata?: Readonly<Record<string, string>> | null;
  recurring?: { interval?: string | null; interval_count?: number | null } | null;
  currency_options?: Readonly<Record<string, unknown>> | null;
  type?: string | null;
}

export interface RegisteredStripePrice {
  priceId: string;
  /** `free` for a price of a plan removed from the product: known, and granting nothing. */
  plan: ProviderPricePlan;
  interval: BillingInterval;
  /** The currency the price charges in; an earlier regional price may not be USD. */
  currency: string;
  /** True when the price carries its point's lookup key, i.e. it is sold today. */
  current: boolean;
}

export interface CatalogCheckoutPrice {
  key: CatalogPriceKey;
  plan: CatalogPricePlan;
  interval: BillingInterval;
  priceId: string | null;
  currency: 'usd';
  amountMinor: number;
  checkoutReady: boolean;
  problems: string[];
}

export interface StripePriceRegistrySnapshot {
  byId: ReadonlyMap<string, RegisteredStripePrice>;
  catalog: ReadonlyMap<CatalogPriceKey, CatalogCheckoutPrice>;
  loadedAt: number;
}

const STRIPE_INTERVAL: Readonly<Record<BillingInterval, string>> = Object.freeze({
  monthly: 'month',
  yearly: 'year',
});

/**
 * The plan a Stripe price stands for. Metadata is the identity; a lookup key
 * that names a different plan or interval than the metadata is a misconfigured
 * price and resolves to nothing rather than to either reading.
 */
export function resolveStripePrice(
  price: StripePriceLike | null | undefined,
): RegisteredStripePrice | null {
  if (!price?.id) return null;
  const identity = priceMetadataIdentity(price.metadata ?? null);
  if (!identity) return null;
  const point = catalogPricePointForKey(price.lookup_key ?? null);
  if (point && (point.plan !== identity.plan || point.interval !== identity.interval)) return null;
  return {
    priceId: price.id,
    plan: identity.plan,
    interval: identity.interval,
    currency: (price.currency ?? '').toLowerCase(),
    current: point !== null,
  };
}

/** Why a price cannot be sold at its catalog point; empty when it can. */
export function catalogPriceProblems(
  key: CatalogPriceKey,
  price: StripePriceLike | null | undefined,
): string[] {
  const point = catalogPricePointForKey(key);
  if (!point) return [`${key} is not a catalog price point`];
  if (!price) return [`no active Stripe price carries the lookup key ${key}`];
  const terms = catalogPriceTerms(point);
  const problems: string[] = [];
  if (price.active === false) problems.push('the price is archived');
  if (price.type && price.type !== 'recurring') problems.push('the price is not recurring');
  if (price.currency?.toLowerCase() !== terms.currency) {
    problems.push(`the price is in ${price.currency ?? 'no currency'}, not ${terms.currency}`);
  }
  if (price.unit_amount !== terms.unitAmountMinor) {
    problems.push(
      `the price charges ${price.unit_amount ?? 'nothing'} but the catalog says ${terms.unitAmountMinor}`,
    );
  }
  if (
    price.recurring?.interval !== STRIPE_INTERVAL[terms.interval] ||
    (price.recurring?.interval_count ?? 1) !== 1
  ) {
    problems.push(`the price does not renew every ${STRIPE_INTERVAL[terms.interval]}`);
  }
  if (price.tax_behavior !== terms.taxBehavior) {
    problems.push(
      `the price is tax ${price.tax_behavior ?? 'unspecified'}, not ${terms.taxBehavior}`,
    );
  }
  const extraCurrencies = Object.keys(price.currency_options ?? {}).filter(
    (currency) => currency.toLowerCase() !== terms.currency,
  );
  if (extraCurrencies.length > 0) {
    problems.push(
      `the price defines ${extraCurrencies.join(', ')} by hand, which turns off Adaptive Pricing there`,
    );
  }
  const identity = resolveStripePrice(price);
  if (!identity || identity.plan !== terms.plan || identity.interval !== terms.interval) {
    problems.push(
      `the price metadata does not name ${terms.plan} ${terms.interval} (${CATALOG_PRICE_METADATA_KEYS.plan}, ${CATALOG_PRICE_METADATA_KEYS.interval})`,
    );
  }
  return problems;
}

export function buildStripePriceRegistrySnapshot(
  prices: readonly StripePriceLike[],
  loadedAt = Date.now(),
): StripePriceRegistrySnapshot {
  const byId = new Map<string, RegisteredStripePrice>();
  const keyed = new Map<string, StripePriceLike>();
  for (const price of prices) {
    const registered = resolveStripePrice(price);
    if (registered) byId.set(price.id, registered);
    if (price.lookup_key && price.active !== false) keyed.set(price.lookup_key, price);
  }
  const catalog = new Map<CatalogPriceKey, CatalogCheckoutPrice>();
  for (const point of CATALOG_PRICE_POINTS) {
    const terms = catalogPriceTerms(point);
    const price = keyed.get(point.key) ?? null;
    const problems = catalogPriceProblems(terms.key, price);
    catalog.set(terms.key, {
      key: terms.key,
      plan: terms.plan,
      interval: terms.interval,
      priceId: price?.id ?? null,
      currency: terms.currency,
      amountMinor: terms.unitAmountMinor,
      checkoutReady: problems.length === 0,
      problems,
    });
  }
  return { byId, catalog, loadedAt };
}

const REGISTRY_TTL_MS = 10 * 60 * 1000;
const MAX_PRICES_READ = 2_000;

let snapshot: StripePriceRegistrySnapshot | null = null;
let inflight: Promise<StripePriceRegistrySnapshot | null> | null = null;

/**
 * The minimal Stripe surface the registry reads. `prices.list` auto-paginates
 * when iterated, so the whole account is read in pages of 100.
 */
export interface StripePriceLister {
  prices: {
    list(params: {
      limit: number;
      active: boolean;
      expand?: string[];
    }): AsyncIterable<StripePriceLike>;
  };
}

async function readAllPrices(stripe: StripePriceLister): Promise<StripePriceLike[]> {
  const prices: StripePriceLike[] = [];
  for (const active of [true, false]) {
    for await (const price of stripe.prices.list({
      limit: 100,
      active,
      ...(active ? { expand: ['data.currency_options'] } : {}),
    })) {
      prices.push(price);
      if (prices.length >= MAX_PRICES_READ) {
        throw new Error(`Stripe price registry stopped at ${MAX_PRICES_READ} prices`);
      }
    }
  }
  return prices;
}

/**
 * Read the account's prices into the snapshot the synchronous resolvers use.
 * A failed read keeps the previous snapshot: a price's identity does not change
 * once stamped, so an older snapshot can only miss a newer price, never map one
 * wrongly, and a missed price is refused.
 */
export async function loadStripePriceRegistry(
  stripe: StripePriceLister | null,
  options: { force?: boolean; now?: number } = {},
): Promise<StripePriceRegistrySnapshot | null> {
  const now = options.now ?? Date.now();
  if (!options.force && snapshot && now - snapshot.loadedAt < REGISTRY_TTL_MS) return snapshot;
  if (!stripe) return snapshot;
  inflight ??= readAllPrices(stripe)
    .then((prices) => {
      snapshot = buildStripePriceRegistrySnapshot(prices, now);
      return snapshot;
    })
    .catch((error: unknown) => {
      console.warn(
        '[stripe-price-registry] Stripe price list failed; keeping the previous snapshot:',
        error instanceof Error ? error.message : error,
      );
      return snapshot;
    })
    .finally(() => {
      inflight = null;
    });
  return inflight;
}

/** Install a snapshot built from a price list the caller already holds. */
export function installStripePriceRegistrySnapshot(next: StripePriceRegistrySnapshot | null): void {
  snapshot = next;
}

export function currentStripePriceRegistry(): StripePriceRegistrySnapshot | null {
  return snapshot;
}

export function registeredStripePriceForId(
  priceId: string | null | undefined,
): RegisteredStripePrice | null {
  const id = priceId?.trim();
  if (!id) return null;
  return snapshot?.byId.get(id) ?? null;
}

export function catalogCheckoutPrice(
  plan: string,
  interval: BillingInterval,
): CatalogCheckoutPrice | null {
  if (!snapshot) return null;
  for (const entry of snapshot.catalog.values()) {
    if (entry.plan === plan && entry.interval === interval) return entry;
  }
  return null;
}
