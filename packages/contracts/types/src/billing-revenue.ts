import { getProviderPurchaseRates, modelRegistry } from '@agiworkforce/model-registry';
import {
  getPlanPriceUsd,
  type BillingInterval,
  type BillingPlanTier,
  type SelfServeIndividualPlanTier,
} from './billing-catalog';
import { MICROUSD_PER_USD, MICROUSD_PER_CREDIT } from './credits';
import { CATALOG_PRICE_POINTS, type CatalogPricePlan } from './billing-price-points';
import { managedUsageLimitsForCatalogVersion } from './managed-usage-limits';
import {
  BASIS_POINTS_PER_WHOLE,
  MOBILE_IAP_SUBSCRIPTION_PRODUCT_KEYS,
  getMobileIapProductDefinition,
  mobileIapStoreCommissionBasisPoints,
  type MobileIapPlatform,
} from './mobile-iap';

/**
 * How a subscription was bought. The channel decides who bills the customer
 * and what that costs AGI; it never decides what the customer receives. A
 * plan's entitlement comes from the plan and its catalog version alone and is
 * the same on every channel (`managed-usage-limits.ts`).
 */
export type RevenueChannel = 'web' | MobileIapPlatform;

export const REVENUE_CHANNELS = [
  'web',
  'ios',
  'android',
] as const satisfies readonly RevenueChannel[];

/**
 * The versioned estimate of what a payment costs AGI, used to authorize a plan
 * for sale on a channel. It is an estimate: the books are reconciled against
 * Stripe balance transactions, App Store proceeds and Google Play earnings, and
 * a gap between the two is a reason to revise this policy, never to change a
 * customer's allowance.
 *
 * Web prices are tax-exclusive USD, so the gross here is already net of tax and
 * no tax is deducted again. Adaptive Pricing's conversion fee is paid by the
 * customer, not by AGI (https://docs.stripe.com/payments/currencies/localize-prices/adaptive-pricing),
 * so no currency-conversion cost is counted; every web charge is costed as an
 * international card, the larger fee, because the buyer's card is not known.
 */
export const PAYMENT_COST_POLICY = Object.freeze({
  version: '2026-11-28',
  stripe: Object.freeze({
    cardBasisPoints: 290,
    fixedUsd: 0.3,
    internationalCardBasisPoints: 150,
    recurringBillingBasisPoints: 70,
    taxCalculationBasisPoints: 50,
    adaptivePricingMerchantBasisPoints: 0,
    sources: Object.freeze({
      card: 'https://stripe.com/pricing',
      recurringBilling: 'https://stripe.com/billing/pricing',
      taxCalculation: 'https://stripe.com/tax/pricing',
      adaptivePricing:
        'https://docs.stripe.com/payments/currencies/localize-prices/adaptive-pricing#pricing',
    }),
    verifiedOn: '2026-11-28',
    basis: 'published list rates; the account has no negotiated rate on record',
  }),
  /**
   * Shares of revenue set aside before the included allowance is paid for.
   * Both are the lead's assumed pass-rule inputs of 2026-11-28, because no
   * measured refund or provider-retry rate exists yet.
   */
  refundShare: 0.02,
  providerFailureBufferShare: 0.05,
  bufferBasis: 'assumed (economics pass rule of 2026-11-28); replace with measured rates',
});

export interface NetProceedsInput {
  channel: RevenueChannel;
  grossUsd: number;
  /** A store subscription after its first paid year, where the store charges less. */
  afterFirstYear?: boolean;
}

/** What AGI keeps of one tax-exclusive charge after the processor's or the store's cut. */
export function expectedNetProceedsUsd(input: NetProceedsInput): number {
  if (!(input.grossUsd > 0)) return 0;
  if (input.channel === 'web') {
    const stripe = PAYMENT_COST_POLICY.stripe;
    const basisPoints =
      stripe.cardBasisPoints +
      stripe.internationalCardBasisPoints +
      stripe.recurringBillingBasisPoints +
      stripe.taxCalculationBasisPoints +
      stripe.adaptivePricingMerchantBasisPoints;
    return Math.max(
      0,
      input.grossUsd * (1 - basisPoints / BASIS_POINTS_PER_WHOLE) - stripe.fixedUsd,
    );
  }
  const commission = mobileIapStoreCommissionBasisPoints({
    platform: input.channel,
    kind: 'subscription',
    afterFirstYear: input.afterFirstYear ?? false,
  });
  return input.grossUsd * (1 - commission / BASIS_POINTS_PER_WHOLE);
}

/**
 * The US base price each store subscription is planned at, as data for the
 * sellability check and the store listing; the price a buyer pays is whatever
 * the store returns for the product in their storefront. Max and Ultra are
 * higher on the stores, as the leading assistants price them on iOS, because
 * the store keeps up to 30% of the first year.
 */
export const MOBILE_STORE_PRICE_TARGETS_USD: Readonly<
  Record<SelfServeIndividualPlanTier, Readonly<Record<MobileIapPlatform, number>>>
> = Object.freeze({
  premium: Object.freeze({ ios: 20, android: 20 }),
  max: Object.freeze({ ios: 124.99, android: 124.99 }),
  ultra: Object.freeze({ ios: 249.99, android: 249.99 }),
});

export function channelPriceUsd(
  plan: BillingPlanTier,
  channel: RevenueChannel,
  interval: BillingInterval = 'monthly',
): number | null {
  if (channel === 'web') return getPlanPriceUsd(plan, interval);
  if (interval !== 'monthly') return null;
  const targets = (
    MOBILE_STORE_PRICE_TARGETS_USD as Readonly<
      Partial<Record<string, Readonly<Record<MobileIapPlatform, number>>>>
    >
  )[plan];
  return targets?.[channel] ?? null;
}

/** The provider cost of using a plan's whole monthly allowance, at the credit's value. */
export function includedUsageCostUsd(
  plan: BillingPlanTier,
  catalogVersion?: number | null,
): number | null {
  const limit = managedUsageLimitsForCatalogVersion(catalogVersion)[plan];
  if (!limit || limit.unlimited) return null;
  return (limit.monthlyCredits * MICROUSD_PER_CREDIT) / MICROUSD_PER_USD;
}

/**
 * What paying the dearest provider adds to its list price, as a multiple: the
 * fee on prepaid credits and the sales tax AGI pays, both owned by the
 * registry's provider governance. The dearest, because the check costs an
 * allowance before anyone knows which provider will serve it.
 */
function dearestPurchaseMultiple(): number {
  return Math.max(
    1,
    ...Object.keys(modelRegistry.governance).map((providerId) => {
      const { fee, salesTax } = getProviderPurchaseRates(providerId);
      return (1 + fee) * (1 + salesTax);
    }),
  );
}

export interface ChannelSellabilityVerdict {
  plan: BillingPlanTier;
  channel: RevenueChannel;
  interval: BillingInterval;
  priceUsd: number | null;
  monthlyNetProceedsUsd: number | null;
  includedUsageCostUsd: number | null;
  requiredUsd: number | null;
  sellable: boolean;
  reason: string;
}

/**
 * Whether a plan may be sold on a channel at its planned price: what AGI keeps
 * of a month's charge, less the refund share, must pay for the customer using
 * the whole advertised allowance, what buying it from a provider adds, and the
 * provider-failure buffer, in the store's dearest (first) year. It is a check before a plan goes on sale. It
 * never changes what a customer already bought receives; a failing plan is
 * repriced or its allowance decided again, then sold.
 */
export function channelSellability(
  plan: BillingPlanTier,
  channel: RevenueChannel,
  interval: BillingInterval = 'monthly',
  catalogVersion?: number | null,
): ChannelSellabilityVerdict {
  const priceUsd = channelPriceUsd(plan, channel, interval);
  const usage = includedUsageCostUsd(plan, catalogVersion);
  const base = { plan, channel, interval, priceUsd, includedUsageCostUsd: usage };
  if (priceUsd === null || priceUsd <= 0) {
    return {
      ...base,
      monthlyNetProceedsUsd: null,
      requiredUsd: null,
      sellable: false,
      reason: `no ${interval} price is planned for ${plan} on ${channel}`,
    };
  }
  const months = interval === 'yearly' ? 12 : 1;
  const monthlyNet = expectedNetProceedsUsd({ channel, grossUsd: priceUsd }) / months;
  if (usage === null) {
    return {
      ...base,
      monthlyNetProceedsUsd: monthlyNet,
      requiredUsd: null,
      sellable: false,
      reason: `${plan} has no bounded allowance to cost; it is not sold self-serve`,
    };
  }
  const available = monthlyNet * (1 - PAYMENT_COST_POLICY.refundShare);
  const requiredUsd =
    usage * dearestPurchaseMultiple() * (1 + PAYMENT_COST_POLICY.providerFailureBufferShare);
  const sellable = available >= requiredUsd;
  return {
    ...base,
    monthlyNetProceedsUsd: monthlyNet,
    requiredUsd,
    sellable,
    reason: sellable
      ? `net ${available.toFixed(2)} USD a month covers the full allowance at ${requiredUsd.toFixed(2)} USD`
      : `net ${available.toFixed(2)} USD a month cannot pay for the full allowance at ${requiredUsd.toFixed(2)} USD`,
  };
}

export interface ChannelOffer {
  plan: BillingPlanTier;
  channel: RevenueChannel;
  interval: BillingInterval;
}

/** Every plan, channel and interval the catalog offers for sale. */
export function listChannelOffers(): ChannelOffer[] {
  const web: ChannelOffer[] = CATALOG_PRICE_POINTS.map((point) => ({
    plan: point.plan as CatalogPricePlan,
    channel: 'web' as const,
    interval: point.interval,
  }));
  const stores: ChannelOffer[] = MOBILE_IAP_SUBSCRIPTION_PRODUCT_KEYS.flatMap((key) => {
    const definition = getMobileIapProductDefinition(key);
    if (definition?.kind !== 'subscription') return [];
    return (['ios', 'android'] as const).map((channel) => ({
      plan: definition.planTier,
      channel,
      interval: definition.interval,
    }));
  });
  return [...web, ...stores];
}

/** The offers that fail the sellability check; an empty list is the release condition. */
export function unsellableChannelOffers(): ChannelSellabilityVerdict[] {
  return listChannelOffers()
    .map((offer) => channelSellability(offer.plan, offer.channel, offer.interval))
    .filter((verdict) => !verdict.sellable);
}
