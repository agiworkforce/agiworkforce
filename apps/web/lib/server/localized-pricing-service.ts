import 'server-only';

import {
  BILLING_BASE_CURRENCY,
  SELF_SERVE_PAID_PLAN_TIERS,
  TEAM_SEAT_UPGRADE_TIERS,
  billingIntervalsForPlan,
  getPublishedPlanPriceCents,
  type BillingInterval,
} from '@agiworkforce/types';
import { getStripeClientOrNull } from '@/lib/server/stripe-client';
import { type ConfiguredPricePlan } from '@/lib/pricing';
import { catalogCheckoutPrice, loadStripePriceRegistry } from '@/lib/stripe-price-registry';

/**
 * The published price of each plan for the pricing pages, and the Stripe price
 * checkout charges for it.
 *
 * Every plan is shown at its USD base price, net of tax. The page never
 * converts it: Stripe Adaptive Pricing shows an eligible buyer the amount in
 * their currency at checkout, and Stripe Tax adds the tax their address owes,
 * so the only exact local total is the one checkout shows. `checkoutReady` is
 * true only when the Stripe price carrying the plan's lookup key charges exactly
 * the catalog amount, tax-exclusive, with no hand-set currency.
 */

export interface LocalizedPriceEntry {
  amountMinor: number;
  currency: string;
  /** Always false: no page shows a converted price. Kept for the wire contract. */
  localized: boolean;
  taxIncluded: boolean;
  checkoutReady: boolean;
}

export interface LocalizedPlanPrices {
  monthly?: LocalizedPriceEntry;
  yearly?: LocalizedPriceEntry;
}

export interface LocalizedPricingCatalog {
  country: string;
  requestedCurrency: string;
  plans: Record<ConfiguredPricePlan, LocalizedPlanPrices>;
}

export interface CheckoutPriceSelection {
  priceId: string;
  currency: string;
  amountMinor: number;
}

const PRICED_PLANS: readonly ConfiguredPricePlan[] = [
  ...SELF_SERVE_PAID_PLAN_TIERS,
  ...TEAM_SEAT_UPGRADE_TIERS,
];

async function loadRegistry(): Promise<void> {
  await loadStripePriceRegistry(getStripeClientOrNull());
}

/**
 * The base-price catalog for the pricing pages. The buyer's country is echoed
 * for the client's own copy; it never changes an amount or a currency.
 */
export async function getLocalizedPricingCatalog(
  countryCode: string,
): Promise<LocalizedPricingCatalog> {
  await loadRegistry();
  const country = countryCode.trim().toUpperCase() || 'US';
  const plans = {} as Record<ConfiguredPricePlan, LocalizedPlanPrices>;
  for (const plan of PRICED_PLANS) {
    const entries: LocalizedPlanPrices = {};
    for (const interval of billingIntervalsForPlan(plan)) {
      const amountMinor = getPublishedPlanPriceCents(plan, interval);
      if (amountMinor === null) continue;
      entries[interval] = {
        amountMinor,
        currency: BILLING_BASE_CURRENCY,
        localized: false,
        taxIncluded: false,
        checkoutReady: catalogCheckoutPrice(plan, interval)?.checkoutReady === true,
      };
    }
    plans[plan] = entries;
  }
  return { country, requestedCurrency: BILLING_BASE_CURRENCY, plans };
}

/**
 * The Stripe price checkout charges for a plan, or null when no price matches
 * the catalog, which keeps checkout closed for that plan rather than charging
 * an amount the page did not show.
 */
export async function getCheckoutPriceSelection(
  plan: ConfiguredPricePlan,
  interval: BillingInterval,
): Promise<CheckoutPriceSelection | null> {
  await loadRegistry();
  const entry = catalogCheckoutPrice(plan, interval);
  if (!entry?.priceId || !entry.checkoutReady) {
    if (entry && entry.problems.length > 0) {
      console.warn(
        `[pricing] ${entry.key} cannot be sold; checkout stays closed: ${entry.problems.join('; ')}`,
      );
    }
    return null;
  }
  return { priceId: entry.priceId, currency: entry.currency, amountMinor: entry.amountMinor };
}

/**
 * The price an existing subscription moves to. A subscription keeps the
 * currency it was created in, and Stripe refuses a price in another currency on
 * it, so a subscription billed in anything but the base currency (an earlier
 * regional price) has no in-place plan change: null, and the caller explains.
 */
export async function getPriceSelectionForCurrency(
  plan: ConfiguredPricePlan,
  interval: BillingInterval,
  subscriptionCurrency: string,
): Promise<CheckoutPriceSelection | null> {
  if (subscriptionCurrency.trim().toLowerCase() !== BILLING_BASE_CURRENCY) return null;
  return getCheckoutPriceSelection(plan, interval);
}
