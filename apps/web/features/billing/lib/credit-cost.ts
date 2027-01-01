import { CENTS_PER_USD, TOP_UP_UNITS_PER_USD, formatBillingMoney } from '@agiworkforce/types';

/** What an amount typed in credits would cost to buy, before a pack discount and tax. */
export function creditCostHint(credits: number): string | null {
  if (!Number.isFinite(credits) || credits <= 0) return null;
  const cents = Math.round((credits / TOP_UP_UNITS_PER_USD) * CENTS_PER_USD);
  if (cents < 1) return null;
  return `About ${formatBillingMoney(cents, 'USD', { trimWholeUnits: true })} if bought as credits.`;
}
