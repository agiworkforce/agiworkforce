import 'server-only';

import {
  UNRESOLVED_REVENUE_CONTEXT,
  isBillingCurrency,
  type RevenueContext,
} from '@agiworkforce/types';

import { getPricePointForPriceId } from '@/lib/pricing';

export interface SubscriptionRevenueSource {
  stripe_price_id?: string | null;
  apple_original_transaction_id?: string | null;
  google_purchase_token?: string | null;
}

/**
 * The channel and currency a subscription is paid through, read from the ids
 * the subscription row already holds. A store id names the store; a Stripe
 * price id names its currency through the configured price point. A row with
 * no payment id at all (a plan granted by hand) has no context and keeps the
 * plan's base budget. A Stripe price id no configured price point names is a
 * paid subscription whose revenue cannot be read, so it is unresolved and is
 * budgeted at the smallest allowance the plan has in any channel, never the
 * US one.
 */
export function revenueContextOfSubscription(
  row: SubscriptionRevenueSource | null | undefined,
): RevenueContext | null {
  if (!row) return null;
  if (row.apple_original_transaction_id) return { channel: 'ios', currency: 'usd' };
  if (row.google_purchase_token) return { channel: 'android', currency: 'usd' };
  if (!row.stripe_price_id) return null;
  const point = getPricePointForPriceId(row.stripe_price_id);
  if (!point || !isBillingCurrency(point.currency)) return UNRESOLVED_REVENUE_CONTEXT;
  return { channel: 'web', currency: point.currency };
}
