import { describe, expect, it } from 'vitest';
import {
  AUTO_RELOAD_EXTRA_DISCOUNT_PERCENT,
  DAILY_TOP_UP_LIMIT_USD,
  EARLIER_TOP_UP_CONVERSION,
  FIRST_TOP_UP_LIMIT_USD,
  LEGACY_TOP_UP_CONVERSION,
  MAX_TOP_UP_AMOUNT_USD,
  MIN_TOP_UP_AMOUNT_USD,
  TOP_UP_CONVERSION,
  TOP_UP_PRESET_AMOUNTS_USD,
  TOP_UP_UNITS_PER_USD,
  isAutoReloadThresholdCredits,
  isValidAutoReloadSettingsUpdate,
  isValidTopUpPurchase,
  quoteTopUp,
  topUpChargedCents,
  topUpDiscountPercent,
  topUpRoomUsd,
  topUpLedgerCentsForUsd,
  topUpUnitsForUsd,
} from '../billing-topups';
import { SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER, getPlanPriceUsd } from '../billing-catalog';
import { MANAGED_USAGE_LIMITS } from '../managed-usage-limits';

const WORST_CASE_CARD_FEE_PERCENT = 6;
const CARD_FEE_FIXED_CENTS = 30;

function worstCaseCardFeeCents(priceCents: number): number {
  return (priceCents * WORST_CASE_CARD_FEE_PERCENT) / 100 + CARD_FEE_FIXED_CENTS;
}

describe('top-up amounts', () => {
  it('sells 80 credits for every dollar of pack size, so $10 buys $4 of AI use', () => {
    expect(TOP_UP_UNITS_PER_USD).toBe(80);
    expect(topUpUnitsForUsd(10)).toBe(800);
    expect(topUpLedgerCentsForUsd(10)).toBe(400);
    expect(topUpUnitsForUsd(100)).toBe(8_000);
    expect(topUpUnitsForUsd(0)).toBeNull();
    expect(topUpUnitsForUsd(20.5)).toBeNull();
  });

  it('keeps a pack between $10 and $1,000 with a $2,000 daily limit', () => {
    expect(MIN_TOP_UP_AMOUNT_USD).toBe(10);
    expect(MAX_TOP_UP_AMOUNT_USD).toBe(1_000);
    expect(DAILY_TOP_UP_LIMIT_USD).toBe(2_000);
    expect(quoteTopUp(9)).toBeNull();
    expect(quoteTopUp(1_001)).toBeNull();
    expect(quoteTopUp(25.5)).toBeNull();
  });

  it('funds the credits sold at their provider-cost budget', () => {
    expect(topUpLedgerCentsForUsd(20)).toBe(800);
    expect(topUpLedgerCentsForUsd(100)).toBe(4_000);
  });
});

describe('quoteTopUp', () => {
  it('prices every preset pack at its bracket discount', () => {
    expect(TOP_UP_PRESET_AMOUNTS_USD).toEqual([10, 20, 50, 100, 250]);
    expect(
      TOP_UP_PRESET_AMOUNTS_USD.map((amountUsd) => {
        const quote = quoteTopUp(amountUsd);
        return [quote?.credits, quote?.discountPercent, quote?.priceCents];
      }),
    ).toEqual([
      [800, 0, 1_000],
      [1_600, 0, 2_000],
      [4_000, 5, 4_750],
      [8_000, 10, 9_000],
      [20_000, 10, 22_500],
    ]);
  });

  it('gives an Other amount the discount of the bracket it falls in', () => {
    expect(quoteTopUp(75)).toMatchObject({ credits: 6_000, discountPercent: 5, priceCents: 7_125 });
    expect(quoteTopUp(999)).toMatchObject({ discountPercent: 10 });
  });

  it('takes an extra 5% off an auto-reload', () => {
    expect(AUTO_RELOAD_EXTRA_DISCOUNT_PERCENT).toBe(5);
    expect(topUpDiscountPercent(100, { autoReload: true })).toBe(15);
    expect(quoteTopUp(100, { autoReload: true })).toMatchObject({
      credits: 8_000,
      priceCents: 8_500,
      autoReload: true,
    });
  });

  it('covers card fees and the provider budget at every amount, manual or auto-reload', () => {
    for (let amountUsd = MIN_TOP_UP_AMOUNT_USD; amountUsd <= MAX_TOP_UP_AMOUNT_USD; amountUsd++) {
      for (const autoReload of [false, true]) {
        const quote = quoteTopUp(amountUsd, { autoReload });
        expect(quote).not.toBeNull();
        if (!quote) continue;
        const margin =
          quote.priceCents - worstCaseCardFeeCents(quote.priceCents) - quote.budgetCents;
        expect(margin).toBeGreaterThan(0);
      }
    }
  });
});

describe('a subscription stays the better value', () => {
  it('gives every individual plan more credits for a dollar than any pack, discounts included', () => {
    for (const plan of SELF_SERVE_INDIVIDUAL_UPGRADE_LADDER) {
      const planCreditsPerUsd =
        MANAGED_USAGE_LIMITS[plan].monthlyCredits / getPlanPriceUsd(plan, 'monthly')!;
      for (let amountUsd = MIN_TOP_UP_AMOUNT_USD; amountUsd <= MAX_TOP_UP_AMOUNT_USD; amountUsd++) {
        for (const autoReload of [false, true]) {
          const quote = quoteTopUp(amountUsd, { autoReload })!;
          expect(quote.credits / (quote.priceCents / 100), `${plan} $${amountUsd}`).toBeLessThan(
            planCreditsPerUsd,
          );
        }
      }
    }
  });
});

describe('topUpRoomUsd', () => {
  it('holds a new buyer to the first limit in total, not for each purchase', () => {
    const buyer = { hasSettledPayment: false, purchasedTodayUsd: 0, purchasedUnsettledUsd: 0 };
    expect(topUpRoomUsd(buyer)).toBe(FIRST_TOP_UP_LIMIT_USD);
    expect(topUpRoomUsd({ ...buyer, purchasedTodayUsd: 40, purchasedUnsettledUsd: 40 })).toBe(10);
    expect(topUpRoomUsd({ ...buyer, purchasedUnsettledUsd: 50 })).toBe(0);
  });

  it('gives the daily limit once a payment has settled', () => {
    expect(
      topUpRoomUsd({ hasSettledPayment: true, purchasedTodayUsd: 500, purchasedUnsettledUsd: 500 }),
    ).toBe(DAILY_TOP_UP_LIMIT_USD - 500);
  });
});

describe('isValidTopUpPurchase', () => {
  it('still checks a purchase sold at the earlier rate by that rate', () => {
    const earlier = {
      conversion: EARLIER_TOP_UP_CONVERSION,
      amountUsd: 1_000,
      units: 50_000,
      amountCents: 25_000,
      priceCents: 70_000,
    };
    expect(isValidTopUpPurchase(earlier)).toBe(true);
    expect(topUpChargedCents(earlier)).toBe(70_000);
    expect(isValidTopUpPurchase({ ...earlier, conversion: TOP_UP_CONVERSION })).toBe(false);
    expect(isValidTopUpPurchase({ ...earlier, amountUsd: 10, units: 500 })).toBe(false);
  });

  it('accepts a current record only when it matches the quote', () => {
    const quote = quoteTopUp(50);
    const record = {
      conversion: TOP_UP_CONVERSION,
      amountUsd: 50,
      units: quote?.credits,
      amountCents: quote?.budgetCents,
      priceCents: quote?.priceCents,
    };
    expect(isValidTopUpPurchase(record)).toBe(true);
    expect(topUpChargedCents(record)).toBe(4_750);
    expect(isValidTopUpPurchase({ ...record, priceCents: 5_000 })).toBe(false);
    expect(isValidTopUpPurchase({ ...record, units: 4_100 })).toBe(false);
    expect(isValidTopUpPurchase({ ...record, conversion: 'unknown' })).toBe(false);
  });

  it('still reads a v1 record whose charge equals its budget', () => {
    const legacy = { conversion: LEGACY_TOP_UP_CONVERSION, amountCents: 1_000, units: 500 };
    expect(isValidTopUpPurchase(legacy)).toBe(true);
    expect(topUpChargedCents(legacy)).toBe(1_000);
    expect(isValidTopUpPurchase({ amountCents: 1_000, units: 1_000 })).toBe(false);
  });
});

describe('auto-reload settings', () => {
  it('accepts a whole-credit threshold from 100 to 100,000', () => {
    expect(isAutoReloadThresholdCredits(100)).toBe(true);
    expect(isAutoReloadThresholdCredits(100_000)).toBe(true);
    expect(isAutoReloadThresholdCredits(99)).toBe(false);
    expect(isAutoReloadThresholdCredits(500.5)).toBe(false);
  });

  it('validates an update against the top-up amount rules', () => {
    expect(
      isValidAutoReloadSettingsUpdate({ enabled: true, thresholdCredits: 500, amountUsd: 50 }),
    ).toBe(true);
    expect(
      isValidAutoReloadSettingsUpdate({ enabled: true, thresholdCredits: 500, amountUsd: 9 }),
    ).toBe(false);
    expect(isValidAutoReloadSettingsUpdate({ enabled: 'yes' })).toBe(false);
  });
});
