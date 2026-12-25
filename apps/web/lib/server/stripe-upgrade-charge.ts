import 'server-only';

import { priceTaxBehaviorForCurrency } from '@/lib/billing/tax-policy';
import type { SeatChangeBasis, UpgradeChargeBreakdown } from '@/lib/server/stripe-plan-change';
import type { UpgradeQuote } from '@/lib/server/stripe-upgrade-preview-token';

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
