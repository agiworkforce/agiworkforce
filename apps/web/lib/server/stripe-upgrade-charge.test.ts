import type Stripe from 'stripe';
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));

import { upgradeQuoteDriftCents } from './stripe-plan-change';
import { upgradeQuoteStands } from './stripe-upgrade-charge';

const MONTH_SECONDS = 30 * 24 * 60 * 60;
const QUOTED_AT = 1_800_000_000;

function item(unitAmount: number | null): Stripe.SubscriptionItem {
  return {
    quantity: 1,
    price: { unit_amount: unitAmount },
    current_period_start: QUOTED_AT - 1_000,
    current_period_end: QUOTED_AT - 1_000 + MONTH_SECONDS,
  } as unknown as Stripe.SubscriptionItem;
}

const AGREED = {
  priceId: 'price_ultra',
  currency: 'usd',
  dueTodayCents: 12_000,
  taxCents: 900,
  recurringAmountCents: 20_000,
  recurringCurrency: 'usd',
  recurringTaxBehavior: 'exclusive' as const,
};

describe('the price an upgrade was agreed at', () => {
  it('stands through the seconds that shrink the credit for the current plan', () => {
    const elapsedSeconds = 9 * 60;
    const lostCredit = Math.ceil((10_000 * elapsedSeconds) / MONTH_SECONDS);
    const drift = upgradeQuoteDriftCents({
      anchor: 'now',
      item: item(10_000),
      quotedAtSeconds: QUOTED_AT,
      nowSeconds: QUOTED_AT + elapsedSeconds,
    });

    expect(
      upgradeQuoteStands(AGREED, { ...AGREED, dueTodayCents: 12_000 + lostCredit }, drift),
    ).toBe(true);
  });

  it('never stretches to a real change of price or tax', () => {
    const drift = upgradeQuoteDriftCents({
      anchor: 'now',
      item: item(10_000),
      quotedAtSeconds: QUOTED_AT,
      nowSeconds: QUOTED_AT + 10 * 60,
    });

    expect(drift).toBeLessThan(10);
    expect(upgradeQuoteStands(AGREED, { ...AGREED, dueTodayCents: 12_100 }, drift)).toBe(false);
    expect(upgradeQuoteStands(AGREED, { ...AGREED, taxCents: 0 }, drift)).toBe(false);
    expect(upgradeQuoteStands(AGREED, { ...AGREED, recurringAmountCents: 20_001 }, drift)).toBe(
      false,
    );
  });

  it('allows a seat change no drift, because Stripe prorates it at the quoted instant', () => {
    expect(
      upgradeQuoteDriftCents({
        anchor: 'unchanged',
        item: item(2_000),
        quotedAtSeconds: QUOTED_AT,
        nowSeconds: QUOTED_AT + 600,
      }),
    ).toBe(0);
  });
});
