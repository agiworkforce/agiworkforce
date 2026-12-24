import {
  BILLING_BASE_CURRENCY,
  CATALOG_PRICE_POINTS,
  type BillingInterval,
  type CatalogPriceKey,
  type ProviderPricePlan,
  type SelfServePaidPlanTier,
  type TeamSeatUpgradeTier,
} from '@agiworkforce/types';
import { catalogCheckoutPrice, registeredStripePriceForId } from '@/lib/stripe-price-registry';

export type ConfiguredCheckoutPlan = SelfServePaidPlanTier;
export type ConfiguredPricePlan = ConfiguredCheckoutPlan | TeamSeatUpgradeTier;

/** Every plan is sold in the USD base currency; Stripe presents the local one. */
export type CheckoutCurrency = typeof BILLING_BASE_CURRENCY;

export const DEFAULT_CHECKOUT_CURRENCY: CheckoutCurrency = BILLING_BASE_CURRENCY;

/**
 * A price point is the product identity: plan and interval, named by the stable
 * catalog key the Stripe price carries as its lookup key. Nothing in the app
 * keys off a raw Stripe price id; the id is looked up from the key.
 */
export interface StripePricePoint {
  /** The catalog key of the point, or null for a retired point no longer sold. */
  key: CatalogPriceKey | null;
  /** `free` for a price of a plan removed from the product, which grants nothing. */
  plan: ProviderPricePlan;
  interval: BillingInterval;
  /** The currency the price charges in; only an earlier regional price is not USD. */
  currency: string;
  /** True when the price is the one sold today rather than an earlier price. */
  current: boolean;
}

export const STRIPE_PRICE_POINTS: readonly StripePricePoint[] = CATALOG_PRICE_POINTS.map(
  (point) => ({
    key: point.key,
    plan: point.plan,
    interval: point.interval,
    currency: DEFAULT_CHECKOUT_CURRENCY,
    current: true,
  }),
);

/**
 * The current Stripe price id for a point, only when that price matches the
 * catalog and can be sold. Read from the loaded price registry; before it loads,
 * nothing is configured, which closes checkout rather than guessing.
 */
export function getConfiguredPriceId(
  plan: ConfiguredPricePlan,
  interval: BillingInterval,
): string | undefined {
  const entry = catalogCheckoutPrice(plan, interval);
  return entry?.checkoutReady && entry.priceId ? entry.priceId : undefined;
}

/**
 * The price point a Stripe price id belongs to, current or retired, or null
 * when the id is not an AGI catalog price.
 */
export function getPricePointForPriceId(priceId: string): StripePricePoint | null {
  const registered = registeredStripePriceForId(priceId);
  if (!registered) return null;
  const point = STRIPE_PRICE_POINTS.find(
    (entry) => entry.plan === registered.plan && entry.interval === registered.interval,
  );
  return {
    key: point?.key ?? null,
    plan: registered.plan,
    interval: registered.interval,
    currency: registered.currency,
    current: registered.current,
  };
}
