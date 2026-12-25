import {
  BILLING_BASE_CURRENCY,
  BILLING_BASE_PRICE_TAX_BEHAVIOR,
  getPublishedPlanPriceCents,
  isBillingPlanTier,
  type BillingInterval,
  type PriceTaxBehavior,
  type SelfServePaidPlanTier,
  type TeamSeatUpgradeTier,
} from './billing-catalog';
import { BILLING_PLAN_CATALOG_VERSION } from './billing-plan-catalog';
import { currentPlanKey, isRemovedPlanKey } from './renamed-plan-keys';

export type CatalogPricePlan = SelfServePaidPlanTier | TeamSeatUpgradeTier;

/**
 * The purchasable price points of the active catalog, one per plan and billing
 * interval. The key is the stable catalog identifier: the payment provider's
 * price for this point carries it (a Stripe lookup key), so the application
 * finds the current price by key and never stores a provider price id. The
 * amount, currency and tax behaviour are not restated here; they are read from
 * the catalog, so a reprice is one edit in `billing-catalog.ts`.
 */
export interface CatalogPricePoint {
  key: string;
  plan: CatalogPricePlan;
  interval: BillingInterval;
}

export const CATALOG_PRICE_POINTS = [
  { key: 'agi_premium_monthly', plan: 'premium', interval: 'monthly' },
  { key: 'agi_max_monthly', plan: 'max', interval: 'monthly' },
  { key: 'agi_ultra_monthly', plan: 'ultra', interval: 'monthly' },
  { key: 'agi_team_monthly', plan: 'team', interval: 'monthly' },
  { key: 'agi_team_yearly', plan: 'team', interval: 'yearly' },
  { key: 'agi_team_premium_monthly', plan: 'team_premium', interval: 'monthly' },
  { key: 'agi_team_premium_yearly', plan: 'team_premium', interval: 'yearly' },
] as const satisfies readonly CatalogPricePoint[];

export type CatalogPriceKey = (typeof CATALOG_PRICE_POINTS)[number]['key'];

/**
 * Metadata every AGI price carries, written by the catalog sync script. It is
 * what resolves a price to a plan after its lookup key has moved to a newer
 * price, so a renewal, refund or delayed webhook on an older price still finds
 * its plan. A price without it is not an AGI catalog price and is refused.
 */
export const CATALOG_PRICE_METADATA_KEYS = Object.freeze({
  plan: 'agi_plan',
  interval: 'agi_interval',
  catalogVersion: 'agi_catalog_version',
});

export interface CatalogPriceTerms {
  key: CatalogPriceKey;
  plan: CatalogPricePlan;
  interval: BillingInterval;
  currency: typeof BILLING_BASE_CURRENCY;
  unitAmountMinor: number;
  taxBehavior: PriceTaxBehavior;
  catalogVersion: number;
}

/** What the provider's price for a point must charge, read from the catalog. */
export function catalogPriceTerms(point: CatalogPricePoint): CatalogPriceTerms {
  const unitAmountMinor = getPublishedPlanPriceCents(point.plan, point.interval);
  if (unitAmountMinor === null || unitAmountMinor <= 0) {
    throw new Error(`The catalog has no ${point.interval} price for ${point.plan}.`);
  }
  return {
    key: point.key as CatalogPriceKey,
    plan: point.plan,
    interval: point.interval,
    currency: BILLING_BASE_CURRENCY,
    unitAmountMinor,
    taxBehavior: BILLING_BASE_PRICE_TAX_BEHAVIOR,
    catalogVersion: BILLING_PLAN_CATALOG_VERSION,
  };
}

export function listCatalogPriceTerms(): CatalogPriceTerms[] {
  return CATALOG_PRICE_POINTS.map(catalogPriceTerms);
}

export function catalogPricePointForKey(
  key: string | null | undefined,
): (typeof CATALOG_PRICE_POINTS)[number] | null {
  if (!key) return null;
  return CATALOG_PRICE_POINTS.find((point) => point.key === key) ?? null;
}

export function catalogPricePointFor(
  plan: string,
  interval: BillingInterval,
): (typeof CATALOG_PRICE_POINTS)[number] | null {
  return (
    CATALOG_PRICE_POINTS.find((point) => point.plan === plan && point.interval === interval) ?? null
  );
}

const PRICED_PLANS: ReadonlySet<string> = new Set(CATALOG_PRICE_POINTS.map((point) => point.plan));

/**
 * What a price in the payment provider's account stands for. A price of a plan
 * removed from the product stays identified, as Free: an event on it must reach
 * the account's row, and must never grant a paid plan.
 */
export type ProviderPricePlan = CatalogPricePlan | 'free';

export interface PriceMetadataIdentity {
  plan: ProviderPricePlan;
  interval: BillingInterval;
}

/**
 * The plan and interval a provider price's metadata names, or null when the
 * metadata is absent or names something the catalog does not sell. An interval
 * the catalog no longer offers (a retired yearly plan) is still an identity:
 * it is how a grandfathered subscription keeps resolving.
 */
export function priceMetadataIdentity(
  metadata: Readonly<Record<string, string | undefined>> | null | undefined,
): PriceMetadataIdentity | null {
  const stamped = metadata?.[CATALOG_PRICE_METADATA_KEYS.plan]?.trim().toLowerCase();
  const plan = stamped ? currentPlanKey(stamped) : undefined;
  const interval = metadata?.[CATALOG_PRICE_METADATA_KEYS.interval]?.trim().toLowerCase();
  if (!stamped || !plan || !isBillingPlanTier(plan)) return null;
  if (!PRICED_PLANS.has(plan) && !isRemovedPlanKey(stamped)) return null;
  if (interval !== 'monthly' && interval !== 'yearly') return null;
  return { plan: plan as ProviderPricePlan, interval };
}
