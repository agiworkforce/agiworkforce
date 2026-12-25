import 'server-only';

import type Stripe from 'stripe';
import { priceTaxBehaviorForCurrency } from '@/lib/billing/tax-policy';
import type { PlanChangeAnchor, SeatChangeBasis } from '@/lib/server/stripe-plan-change';
import type { UpgradeQuote } from '@/lib/server/stripe-upgrade-preview-token';

/**
 * What Stripe will actually charge the moment the upgrade is confirmed.
 *
 * NOT `preview.amount_due`. `invoices.createPreview` defaults to
 * `preview_mode: 'next'`, so its total also carries the NEXT period's recurring
 * subscription line, a line that is not billed today, so quoting it overstates
 * the charge by one full period of the new plan.
 *
 * `subscriptions.update` with `proration_behavior: 'always_invoice'` raises an
 * invoice containing the proration lines only, with no renewal line.
 *
 * Stripe's guidance is to select `parent.subscription_item_details.proration`,
 * and tax is summed per line because the figure shown must be the amount taken,
 * which is tax-inclusive.
 */
export interface UpgradeChargeBreakdown {
  /** One row per proration line, in Stripe's order, for an itemized receipt. */
  lineItems: { description: string; amountCents: number }[];
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  /** Invoice total before the customer balance is applied. */
  totalCents: number;
  /**
   * Stripe's customer balance, signed as Stripe signs it: positive is owed and
   * increases what is taken, negative is credit and reduces it. Separate from
   * the total because it is not part of the invoice, it is settled against it.
   */
  appliedBalanceCents: number;
  totalDueTodayCents: number;
  creditToBalanceCents: number;
  /** End of the period being started, so the UI can state the renewal date. */
  renewsAt: string | null;
}

/**
 * Under `billing_cycle_anchor: 'now'` the invoice holds two kinds of line, and
 * both are due today:
 *
 *   proration=true   -$1.05   Unused time on Premium
 *   proration=false  $20.00   1 x Premium (at $20.00 / month)
 *
 * The new plan's charge is NOT a proration line, because the cycle restarts and
 * a full period is being bought outright. Filtering to proration lines would
 * therefore show the credit and drop the charge it offsets, quoting -$1.05.
 * Every line on this preview belongs on the bill.
 */
function isProrationLine(line: Stripe.InvoiceLineItem): boolean {
  return (
    line.parent?.subscription_item_details?.proration === true ||
    line.parent?.invoice_item_details?.proration === true
  );
}

/**
 * A seat increase co-terms: the added seats are charged only for the rest of
 * the current period and renew with the seats already held, so the renewal
 * date does not move. That preview carries the next period's recurring line
 * as well, which is not billed today, so only proration lines are due now.
 */
export function immediateProrationBreakdown(
  preview: Stripe.Invoice,
  anchor: PlanChangeAnchor,
): UpgradeChargeBreakdown {
  const allLines = preview.lines?.data ?? [];
  const lines = anchor === 'unchanged' ? allLines.filter(isProrationLine) : allLines;

  let subtotalCents = 0;
  let discountCents = 0;
  let taxCents = 0;
  const lineItems = lines.map((line) => {
    const tax = (line.taxes ?? []).reduce(
      (sum: number, entry: { amount?: number }) => sum + (entry.amount ?? 0),
      0,
    );
    subtotalCents += line.amount;
    discountCents += (line.discount_amounts ?? []).reduce((sum, entry) => sum + entry.amount, 0);
    taxCents += tax;
    return { description: line.description ?? '', amountCents: line.amount };
  });

  // The charge line is the positive one; credits for unused time are negative.
  // Its period end is the new renewal date, which the anchor reset has moved.
  const chargeLine = lines.find((line) => line.amount > 0);
  const periodEnd = (chargeLine as { period?: { end?: number } } | undefined)?.period?.end;

  const totalCents = subtotalCents - discountCents + taxCents;
  const appliedBalanceCents = preview.starting_balance ?? 0;
  const netCents = totalCents + appliedBalanceCents;

  return {
    lineItems,
    subtotalCents,
    discountCents,
    taxCents,
    totalCents,
    appliedBalanceCents,
    totalDueTodayCents: Math.max(0, netCents),
    creditToBalanceCents: Math.max(0, -netCents),
    renewsAt: typeof periodEnd === 'number' ? new Date(periodEnd * 1000).toISOString() : null,
  };
}

/** The price a person is shown and agrees to, as the preview token carries it to the order. */
export function upgradeQuoteOf(input: {
  charge: UpgradeChargeBreakdown;
  currency: string;
  price: { priceId: string; amountMinor: number; currency: string };
  requestedSeats: number;
  seatBasis: Pick<SeatChangeBasis, 'premiumSeats' | 'premiumRecurringCents'>;
}): UpgradeQuote {
  const { charge, currency, price, requestedSeats, seatBasis } = input;
  return {
    priceId: price.priceId,
    currency,
    dueTodayCents: charge.totalDueTodayCents,
    taxCents: charge.taxCents,
    recurringAmountCents:
      price.amountMinor * (requestedSeats - seatBasis.premiumSeats) +
      seatBasis.premiumRecurringCents,
    recurringCurrency: price.currency,
    recurringTaxBehavior: priceTaxBehaviorForCurrency(price.currency),
  };
}

const ROUNDING_CENTS = 2;

/**
 * How far today's figures may move only because time passed. A plan change is prorated by Stripe
 * at the moment it is applied, so the credit for the current plan shrinks by the second; the
 * doubling leaves room for tax on it. A seat change is pinned to the quoted instant.
 */
export function upgradeQuoteDriftCents(input: {
  anchor: PlanChangeAnchor;
  item: Stripe.SubscriptionItem;
  quotedAtSeconds: number;
  nowSeconds: number;
}): number {
  const { anchor, item, quotedAtSeconds, nowSeconds } = input;
  if (anchor === 'unchanged') return 0;
  const periodSeconds = item.current_period_end - item.current_period_start;
  const periodCents = (item.price.unit_amount ?? 0) * (item.quantity ?? 1);
  if (!(periodSeconds > 0) || periodCents <= 0) return ROUNDING_CENTS;
  const elapsedSeconds = Math.max(0, nowSeconds - quotedAtSeconds);
  return Math.ceil((2 * periodCents * elapsedSeconds) / periodSeconds) + ROUNDING_CENTS;
}

/** Whether an order would still charge what the person agreed to. */
export function upgradeQuoteStands(
  agreed: UpgradeQuote,
  current: UpgradeQuote,
  driftCents: number,
): boolean {
  return (
    agreed.priceId === current.priceId &&
    agreed.currency === current.currency &&
    agreed.recurringAmountCents === current.recurringAmountCents &&
    agreed.recurringCurrency === current.recurringCurrency &&
    agreed.recurringTaxBehavior === current.recurringTaxBehavior &&
    Math.abs(agreed.taxCents - current.taxCents) <= driftCents &&
    Math.abs(agreed.dueTodayCents - current.dueTodayCents) <= driftCents
  );
}
