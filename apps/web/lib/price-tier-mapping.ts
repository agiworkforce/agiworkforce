import {
  isBillingPlanTier,
  isByokPlanTier,
  isGrandfatheredBillingInterval,
  isLocalOnlyPlanTier,
  subscriptionPlanTierOf,
  type BillingInterval,
  type BillingPlanTier,
} from '@agiworkforce/types';
import { currentStripePriceRegistry } from '@/lib/stripe-price-registry';

interface PriceMappingEntry {
  tier: BillingPlanTier;
  interval: BillingInterval;
}

/**
 * Every AGI catalog price in the account, current or retired, keyed by its
 * Stripe id and read from the price registry (`stripe-price-registry.ts`). A
 * Team Premium seat price provisions the Team subscription tier it sits in; the
 * seat type is read from the line item, not from the tier. Before the registry
 * loads the mapping is empty, so nothing is provisioned from a guess.
 */
export function getTierMapping(): Record<string, PriceMappingEntry> {
  const mapping: Record<string, PriceMappingEntry> = {};
  for (const [priceId, entry] of currentStripePriceRegistry()?.byId ?? []) {
    const tier = subscriptionPlanTierOf(entry.plan);
    if (isValidPlanTier(tier)) mapping[priceId] = { tier, interval: entry.interval };
  }
  return mapping;
}

function normalizePriceId(priceId: string): string {
  return priceId.trim();
}

/**
 * Get plan tier from price ID using strict mapping
 *
 * @param priceId - The Stripe price ID
 * @returns The canonical plan tier or null if not found
 * @throws Error if price ID is found in mapping but is in inconsistent state
 */
export function getPlanTierFromPriceId(priceId: string | null | undefined): string | null {
  if (!priceId) {
    return null;
  }

  const normalizedId = normalizePriceId(priceId);
  const tier = getTierMapping()[normalizedId]?.tier;

  if (!tier) {
    return null;
  }

  return tier;
}

/**
 * Resolve a subscription tier from its registered Stripe Price.
 *
 * Subscription metadata is advisory and can become stale when a customer
 * changes price through Stripe's portal. It must never override, or stand in
 * for, the purchased Price when provisioning entitlements.
 * @param _metadata - Stripe metadata retained for call-site compatibility
 * @param priceId - Stripe price ID
 * @returns The registered Price tier, or null when the Price is not configured
 */
export function resolvePlanTier(
  _metadata: Record<string, string> | null | undefined,
  priceId: string | null | undefined,
): string | null {
  return getPlanTierFromPriceId(priceId);
}

/** A tier a hosted subscription can carry: the catalogue minus the two local-runtime tiers, which no Price sells. */
export function isValidPlanTier(tier: string | null | undefined): tier is BillingPlanTier {
  const normalized = tier?.toLowerCase();
  if (!isBillingPlanTier(normalized)) return false;
  return !isLocalOnlyPlanTier(normalized) && !isByokPlanTier(normalized);
}

export function getAllRegisteredPriceIds(): string[] {
  return Object.keys(getTierMapping());
}

/** The current purchasable price ids, one per catalog point that has one. */
export function getConfiguredStripePriceIds(): string[] {
  return [...(currentStripePriceRegistry()?.catalog.values() ?? [])].flatMap((entry) =>
    entry.priceId ? [entry.priceId] : [],
  );
}

export function isPriceIdRegistered(priceId: string | null | undefined): boolean {
  if (!priceId) return false;
  return normalizePriceId(priceId) in getTierMapping();
}

export function isGrandfatheredPriceId(priceId: string | null | undefined): boolean {
  if (!priceId) return false;
  const entry = getTierMapping()[normalizePriceId(priceId)];
  return entry !== undefined && isGrandfatheredBillingInterval(entry.tier, entry.interval);
}

export function getEnterpriseProductId(): string | null {
  const raw = process.env['STRIPE_PRODUCT_ENTERPRISE'];
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

export function isEnterpriseProductId(productId: string | null | undefined): boolean {
  const enterpriseProductId = getEnterpriseProductId();
  return !!enterpriseProductId && !!productId && productId === enterpriseProductId;
}
