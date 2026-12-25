import { CENTS_PER_USD, CREDITS_PER_CENT, creditsFromCents, formatCredits } from './credits';

export { CENTS_PER_USD, creditsFromCents };

/**
 * What a dollar buys, set on 2026-12-24 (D-2026-12-24-06): $10 buys 800 credits,
 * which is $4 of AI use at provider cost. A plan's credits per dollar stay above
 * every pack, discounts included, so a subscription is the better value for
 * someone who uses AGI each week.
 */
export const TOP_UP_UNITS_PER_USD = 80;
export const MIN_TOP_UP_AMOUNT_USD = 10;
export const MAX_TOP_UP_AMOUNT_USD = 1_000;
export const DAILY_TOP_UP_LIMIT_USD = 2_000;
export const AUTO_RELOAD_EXTRA_DISCOUNT_PERCENT = 5;
export const AUTO_RELOAD_MIN_THRESHOLD_CREDITS = 100;
export const AUTO_RELOAD_MAX_THRESHOLD_CREDITS = 100_000;
export const AUTO_RELOAD_DEFAULT_THRESHOLD_CREDITS = 500;
export const TOP_UP_PRESET_AMOUNTS_USD = [10, 20, 50, 100, 250] as const;
export const TOP_UP_CONVERSION = 'usd_1_to_credits_80_v3';
/** The rate sold until 2026-12-24. A receipt, refund or dispute on such a purchase is still checked by it. */
export const EARLIER_TOP_UP_CONVERSION = 'usd_1_to_credits_50_v2';
export const LEGACY_TOP_UP_CONVERSION = 'usd_1_to_units_50_v1';

interface TopUpTerms {
  creditsPerUsd: number;
  minAmountUsd: number;
  discounts: ReadonlyArray<{ fromUsd: number; percent: number }>;
}

const TOP_UP_TERMS: TopUpTerms = {
  creditsPerUsd: TOP_UP_UNITS_PER_USD,
  minAmountUsd: MIN_TOP_UP_AMOUNT_USD,
  discounts: [
    { fromUsd: 100, percent: 10 },
    { fromUsd: 50, percent: 5 },
    { fromUsd: 0, percent: 0 },
  ],
};

const EARLIER_TOP_UP_TERMS: TopUpTerms = {
  creditsPerUsd: 50,
  minAmountUsd: 20,
  discounts: [
    { fromUsd: 1_000, percent: 30 },
    { fromUsd: 250, percent: 20 },
    { fromUsd: 100, percent: 10 },
    { fromUsd: 50, percent: 5 },
    { fromUsd: 0, percent: 0 },
  ],
};

/**
 * A buyer whose first payment has not settled may hold this much in purchases
 * in total. It lifts once one payment is this many days old and still stands,
 * which is when most stolen-card charges have been reported.
 */
export const FIRST_TOP_UP_LIMIT_USD = 50;
export const FIRST_TOP_UP_SETTLED_DAYS = 7;

/**
 * What a new purchase may be for a buyer, in dollars of credits: the whole
 * daily limit once a payment has settled, and what is left of the first limit
 * before that.
 */
export function topUpRoomUsd(buyer: {
  hasSettledPayment: boolean;
  purchasedTodayUsd: number;
  purchasedUnsettledUsd: number;
}): number {
  const daily = Math.max(0, DAILY_TOP_UP_LIMIT_USD - buyer.purchasedTodayUsd);
  if (buyer.hasSettledPayment) return daily;
  return Math.min(daily, Math.max(0, FIRST_TOP_UP_LIMIT_USD - buyer.purchasedUnsettledUsd));
}

export interface TopUpQuote {
  amountUsd: number;
  credits: number;
  discountPercent: number;
  priceCents: number;
  budgetCents: number;
  autoReload: boolean;
}

function isPackAmountUsd(value: unknown, terms: TopUpTerms): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= terms.minAmountUsd &&
    value <= MAX_TOP_UP_AMOUNT_USD
  );
}

export function isTopUpAmountUsd(value: unknown): value is number {
  return isPackAmountUsd(value, TOP_UP_TERMS);
}

export function topUpUnitsForUsd(amountUsd: unknown): number | null {
  if (typeof amountUsd !== 'number' || !Number.isSafeInteger(amountUsd) || amountUsd <= 0) {
    return null;
  }
  return amountUsd * TOP_UP_UNITS_PER_USD;
}

function discountPercentUnder(
  terms: TopUpTerms,
  amountUsd: number,
  options?: { autoReload?: boolean },
): number {
  const bracket = terms.discounts.find((entry) => amountUsd >= entry.fromUsd)?.percent ?? 0;
  return bracket + (options?.autoReload ? AUTO_RELOAD_EXTRA_DISCOUNT_PERCENT : 0);
}

export function topUpDiscountPercent(
  amountUsd: number,
  options?: { autoReload?: boolean },
): number {
  return discountPercentUnder(TOP_UP_TERMS, amountUsd, options);
}

export function topUpBudgetCentsForCredits(credits: number): number {
  return credits / CREDITS_PER_CENT;
}

function quoteUnder(
  terms: TopUpTerms,
  amountUsd: unknown,
  options?: { autoReload?: boolean },
): TopUpQuote | null {
  if (!isPackAmountUsd(amountUsd, terms)) return null;
  const credits = amountUsd * terms.creditsPerUsd;
  const autoReload = options?.autoReload === true;
  const discountPercent = discountPercentUnder(terms, amountUsd, { autoReload });
  return {
    amountUsd,
    credits,
    discountPercent,
    priceCents: Math.round((amountUsd * CENTS_PER_USD * (100 - discountPercent)) / 100),
    budgetCents: topUpBudgetCentsForCredits(credits),
    autoReload,
  };
}

export function quoteTopUp(
  amountUsd: unknown,
  options?: { autoReload?: boolean },
): TopUpQuote | null {
  return quoteUnder(TOP_UP_TERMS, amountUsd, options);
}

export function topUpLedgerCentsForUsd(amountUsd: unknown): number | null {
  const credits = topUpUnitsForUsd(amountUsd);
  return credits === null ? null : topUpBudgetCentsForCredits(credits);
}

const TOP_UP_TERMS_BY_CONVERSION: ReadonlyMap<unknown, TopUpTerms> = new Map([
  [TOP_UP_CONVERSION, TOP_UP_TERMS],
  [EARLIER_TOP_UP_CONVERSION, EARLIER_TOP_UP_TERMS],
]);

export interface TopUpPurchaseRecord {
  conversion?: unknown;
  amountCents: unknown;
  units: unknown;
  priceCents?: unknown;
  amountUsd?: unknown;
  autoReload?: unknown;
}

function isWholeNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

export function isValidTopUpPurchase(record: TopUpPurchaseRecord): boolean {
  if (!isWholeNumber(record.amountCents) || !isWholeNumber(record.units)) return false;
  if (record.conversion === LEGACY_TOP_UP_CONVERSION || record.conversion === undefined) {
    return record.amountCents % CENTS_PER_USD === 0 && record.amountCents === record.units * 2;
  }
  const terms = TOP_UP_TERMS_BY_CONVERSION.get(record.conversion);
  if (!terms) return false;
  const quote = quoteUnder(terms, record.amountUsd, { autoReload: record.autoReload === true });
  return (
    quote !== null &&
    quote.credits === record.units &&
    quote.budgetCents === record.amountCents &&
    quote.priceCents === record.priceCents
  );
}

export function topUpChargedCents(record: TopUpPurchaseRecord): number | null {
  if (!isValidTopUpPurchase(record)) return null;
  if (TOP_UP_TERMS_BY_CONVERSION.has(record.conversion)) return record.priceCents as number;
  return record.amountCents as number;
}

export function isAutoReloadThresholdCredits(value: unknown): value is number {
  return (
    typeof value === 'number' &&
    Number.isSafeInteger(value) &&
    value >= AUTO_RELOAD_MIN_THRESHOLD_CREDITS &&
    value <= AUTO_RELOAD_MAX_THRESHOLD_CREDITS
  );
}

export const AUTO_RELOAD_CONSENT_VERSION = '2026-09-27';

export interface AutoReloadCard {
  brand: string;
  last4: string;
}

export interface AutoReloadSettings {
  enabled: boolean;
  thresholdCredits: number;
  amountUsd: number;
  paymentMethod: AutoReloadCard | null;
  lastFailure: { at: string; reason: string } | null;
  consent: { version: string; acceptedAt: string } | null;
}

export interface AutoReloadSettingsUpdate {
  enabled: boolean;
  thresholdCredits: number;
  amountUsd: number;
  consentVersion?: string;
}

export function isValidAutoReloadSettingsUpdate(value: unknown): value is AutoReloadSettingsUpdate {
  if (!value || typeof value !== 'object') return false;
  const update = value as Record<string, unknown>;
  return (
    typeof update['enabled'] === 'boolean' &&
    isAutoReloadThresholdCredits(update['thresholdCredits']) &&
    isTopUpAmountUsd(update['amountUsd']) &&
    (update['consentVersion'] === undefined || typeof update['consentVersion'] === 'string')
  );
}

function formatChargeUsd(cents: number): string {
  const fractionDigits = cents % CENTS_PER_USD === 0 ? 0 : 2;
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: fractionDigits,
    maximumFractionDigits: fractionDigits,
  }).format(cents / CENTS_PER_USD);
}

function cardLabel(card: AutoReloadCard): string {
  return `${card.brand.charAt(0).toUpperCase()}${card.brand.slice(1)} ending in ${card.last4}`;
}

export function autoReloadConsentText(terms: {
  amountUsd: number;
  thresholdCredits: number;
  card: AutoReloadCard;
}): string | null {
  const quote = quoteTopUp(terms.amountUsd, { autoReload: true });
  if (!quote) return null;
  const threshold = formatCredits(terms.thresholdCredits);
  return [
    `By turning on auto-reload, you authorize AGI Workforce to charge your default card, currently ${cardLabel(terms.card)}, ${formatChargeUsd(quote.priceCents)} plus any applicable tax for ${formatCredits(quote.credits)} each time your purchased and bonus credits fall below ${threshold}.`,
    `This can repeat, up to ${formatChargeUsd(DAILY_TOP_UP_LIMIT_USD * CENTS_PER_USD)} of top-ups a day.`,
    `If your balance is already below ${threshold}, the first charge may happen right away.`,
    'We email a receipt for every charge. If a charge fails, auto-reload turns off and we email you.',
    purchasedCreditLifetimeLine('web'),
    'You can turn off auto-reload at any time in Settings > Billing, which stops future charges.',
  ].join(' ');
}

/**
 * Where a credit pack was bought. App Store Review Guideline 3.1.1 and Google
 * Play's payments policy forbid purchased credits that expire, so a store pack
 * never expires; a web pack follows the web rule below.
 */
export type PurchasedCreditChannel = 'web' | 'store';

export interface PurchasedCreditExpiryRule {
  /** ISO 3166-1 alpha-2 code the rule is for, or null for the web default. */
  country: string | null;
  months: number;
  /** Days before expiry the holder is reminded. */
  reminderDays: number;
}

export interface LocalPurchasedCreditExpiryRule extends PurchasedCreditExpiryRule {
  country: string;
  appStoreStorefront: string;
}

/**
 * Countries whose law sets how long purchased credits may last, on every
 * channel. Japan's six months keep prepaid credits inside the Payment
 * Services Act's exemption, so it is never lengthened; the stores do not sell
 * packs in these countries at all.
 */
export const PURCHASED_CREDIT_EXPIRY_RULES: readonly LocalPurchasedCreditExpiryRule[] = [
  { country: 'JP', appStoreStorefront: 'JPN', months: 6, reminderDays: 7 },
];

/**
 * Owner decision 2026-12-02: a pack bought on the web expires 12 months after
 * purchase wherever no local rule above applies, including a purchase whose
 * billing country is unknown. Store packs are not covered by it.
 */
export const WEB_PURCHASED_CREDIT_EXPIRY_RULE: PurchasedCreditExpiryRule = Object.freeze({
  country: null,
  months: 12,
  reminderDays: 30,
});

/** ISO 3166-1's user-assigned "unknown" code, recorded for a web purchase with no billing country. */
export const UNKNOWN_PURCHASE_COUNTRY = 'ZZ';

export interface PurchasedCreditMetadata {
  purchase_country?: string;
  purchase_expires_at?: string;
}

export function normalizePurchaseCountry(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const country = value.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(country) ? country : null;
}

export function purchaseCountryFromAppStoreStorefront(storefront: unknown): string | null {
  if (typeof storefront !== 'string') return null;
  const code = storefront.trim().toUpperCase();
  return (
    PURCHASED_CREDIT_EXPIRY_RULES.find((rule) => rule.appStoreStorefront === code)?.country ?? null
  );
}

/** The local law that expires credits bought in this country on any channel, if one does. */
export function localPurchasedCreditExpiryRule(
  country: string | null | undefined,
): LocalPurchasedCreditExpiryRule | null {
  return PURCHASED_CREDIT_EXPIRY_RULES.find((rule) => rule.country === country) ?? null;
}

/**
 * How long a pack bought in this country on this channel lasts, or null when
 * it never expires: a local rule wins, a web pack otherwise takes the web
 * default, and a store pack otherwise never expires.
 */
export function purchasedCreditExpiryRule(
  country: string | null | undefined,
  channel: PurchasedCreditChannel,
): PurchasedCreditExpiryRule | null {
  const local = localPurchasedCreditExpiryRule(country);
  if (local) return local;
  return channel === 'web' ? WEB_PURCHASED_CREDIT_EXPIRY_RULE : null;
}

export function purchasedCreditExpiresAt(
  country: string | null | undefined,
  purchasedAt: Date,
  channel: PurchasedCreditChannel,
): Date | null {
  const rule = purchasedCreditExpiryRule(country, channel);
  if (!rule) return null;
  const expiresAt = new Date(
    Date.UTC(
      purchasedAt.getUTCFullYear(),
      purchasedAt.getUTCMonth() + rule.months,
      1,
      purchasedAt.getUTCHours(),
      purchasedAt.getUTCMinutes(),
      purchasedAt.getUTCSeconds(),
      purchasedAt.getUTCMilliseconds(),
    ),
  );
  const lastDayOfMonth = new Date(
    Date.UTC(expiresAt.getUTCFullYear(), expiresAt.getUTCMonth() + 1, 0),
  ).getUTCDate();
  expiresAt.setUTCDate(Math.min(purchasedAt.getUTCDate(), lastDayOfMonth));
  return expiresAt;
}

/**
 * The one line that tells a buyer how long a pack lasts. Where the country is
 * known its own rule is stated; where it is not, a web line names each local
 * rule as the exception. A store pack never expires.
 */
export function purchasedCreditLifetimeLine(
  channel: PurchasedCreditChannel,
  country?: string | null,
): string {
  const rule = purchasedCreditExpiryRule(country, channel);
  if (!rule) return 'Purchased credits don’t expire.';
  const local = localPurchasedCreditExpiryRule(country);
  if (local) {
    return `Purchased credits in ${regionName(local.country)} expire ${local.months} months after purchase.`;
  }
  const exceptions =
    country === undefined || country === null
      ? PURCHASED_CREDIT_EXPIRY_RULES.map(
          (exception) => `, or ${exception.months} months in ${regionName(exception.country)}`,
        ).join('')
      : '';
  return `Purchased credits expire ${rule.months} months after purchase${exceptions}.`;
}

function regionName(country: string): string {
  try {
    return new Intl.DisplayNames('en-US', { type: 'region' }).of(country) ?? country;
  } catch {
    return country;
  }
}

/**
 * What a purchase records about its lifetime. The ledger creates an expiring
 * lot only when both keys are present, so a web pack always carries a country,
 * `UNKNOWN_PURCHASE_COUNTRY` when billing gave none.
 */
export function purchasedCreditMetadata(
  country: unknown,
  purchasedAt: Date,
  channel: PurchasedCreditChannel,
): PurchasedCreditMetadata {
  const purchaseCountry =
    normalizePurchaseCountry(country) ?? (channel === 'web' ? UNKNOWN_PURCHASE_COUNTRY : null);
  if (!purchaseCountry) return {};
  const expiresAt = purchasedCreditExpiresAt(purchaseCountry, purchasedAt, channel);
  return expiresAt
    ? { purchase_country: purchaseCountry, purchase_expires_at: expiresAt.toISOString() }
    : { purchase_country: purchaseCountry };
}
