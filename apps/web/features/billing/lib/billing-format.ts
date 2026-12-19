import { formatBillingMoney, type PriceTaxBehavior } from '@agiworkforce/types';

export { formatBillingMoney, formatUsdAmount } from '@agiworkforce/types';

const DATE_FORMAT: Intl.DateTimeFormatOptions = {
  year: 'numeric',
  month: 'short',
  day: 'numeric',
};

function toValidDate(value: string | number | Date): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatBillingDate(value: string | number | Date | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const date = toValidDate(value);
  return date ? new Intl.DateTimeFormat(undefined, DATE_FORMAT).format(date) : null;
}

export function formatBillingDateFromSeconds(seconds: number | null | undefined): string | null {
  return typeof seconds === 'number' && Number.isFinite(seconds)
    ? formatBillingDate(seconds * 1000)
    : null;
}

export function formatRecurringMoney(
  minorUnits: number,
  currency: string,
  interval: 'monthly' | 'yearly',
): string {
  const amount = formatBillingMoney(minorUnits, currency, { trimWholeUnits: true });
  return `${amount}/${interval === 'yearly' ? 'year' : 'month'}`;
}

export function formatRenewalTerms(
  terms: { amountCents: number; currency: string; taxBehavior: PriceTaxBehavior },
  interval: 'monthly' | 'yearly',
): string {
  const price = formatRecurringMoney(terms.amountCents, terms.currency, interval);
  return terms.taxBehavior === 'exclusive' ? `${price} plus tax` : `${price} including tax`;
}

export function formatRatio(value: number): string {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 }).format(value);
}

export interface PaymentMethodSummary {
  type: string;
  card: { brand: string; last4: string } | null;
}

/**
 * Names the method Stripe will charge rather than calling it "your saved card".
 * Link and bank methods carry no card object, so falling back to the type keeps
 * the label truthful instead of inventing a card that is not there.
 */
export function describePaymentMethod(method: PaymentMethodSummary): string {
  if (method.card) {
    const brand = method.card.brand.replace(/\b\w/g, (c) => c.toUpperCase());
    return `${brand} ending in ${method.card.last4}`;
  }
  if (method.type === 'link') return 'Link by Stripe';
  return method.type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
}
