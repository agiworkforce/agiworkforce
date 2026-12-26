import { getAuthToken } from '@shared/lib/get-auth-token';
import { queryClient, queryKeys } from '@shared/stores/query-client';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { addCsrfHeaders } from '@/lib/client/csrf';
import {
  continueInBrowser,
  type BrowserHandoffOutcome,
} from '@/features/desktop-host/lib/browser-handoff';
import {
  getBillingPlanPricing,
  isPerSeatBillingPlan,
  MIN_PURCHASABLE_SEATS,
  type PriceTaxBehavior,
  type SelfServePaidPlanTier,
} from '@agiworkforce/types';
import {
  apiErrorCode as extractErrorCode,
  apiErrorMessage as extractErrorMessage,
} from '@shared/utils/api-error';
import {
  ADULT_ELIGIBILITY_ERROR_CODES,
  ADULT_ELIGIBILITY_REVIEW_PATH,
} from '@agiworkforce/cloud-contracts';
import { rememberPendingCheckout } from '../lib/pending-checkout';
import { WAITLIST_ACCESS_REQUIRED_CODE } from '@/lib/validations/upgrade-waitlist';
import {
  PLAN_ENDING_CODE,
  SCHEDULED_CHANGE_PENDING_CODE,
  UPGRADE_QUOTE_STALE_CODE,
} from '@/lib/validations/checkout';

export class UpgradeAccessRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UpgradeAccessRequiredError';
  }
}

/**
 * Checkout refused because the account has no current 18 and over decision. Nothing was
 * charged; the caller sends the buyer to confirm their age and then back.
 */
export class AgeConfirmationRequiredError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'AgeConfirmationRequiredError';
  }
}

export function ageConfirmationHref(returnTo: string): string {
  return `${ADULT_ELIGIBILITY_REVIEW_PATH}?redirectTo=${encodeURIComponent(returnTo)}`;
}

const HOSTED_BILLING_DETAIL = {
  checkout:
    'Checkout opened in your browser. Pay there, then come back: this window reads your plan again when you return.',
  portal:
    'The billing portal opened in your browser. Make your changes there, then come back: this window reads your plan again when you return.',
  topUp:
    'Top-up checkout opened in your browser. Pay there, then come back: this window reads your balance again when you return.',
  invoice:
    'This payment needs your confirmation, so Stripe’s payment page opened in your browser. Your plan changes only after the payment goes through; this window reads your plan again when you return.',
} as const;

async function rereadPlan(): Promise<void> {
  await Promise.all([
    useBillingStore.getState().refreshUser(),
    queryClient.invalidateQueries({ queryKey: queryKeys.billing.all() }),
  ]);
}

/**
 * Stripe's pages are not hosted in the desktop window, so the shell opens them
 * in the browser and this window waits. In a browser the page itself goes.
 */
function goToHostedBilling(
  url: string,
  page: keyof typeof HOSTED_BILLING_DETAIL,
): BrowserHandoffOutcome {
  return continueInBrowser(url, { detail: HOSTED_BILLING_DETAIL[page], refresh: rereadPlan });
}

function seatsForPlan(plan: SelfServePaidPlanTier, seats: number | undefined): number | undefined {
  if (!isPerSeatBillingPlan(plan)) return undefined;
  if (typeof seats !== 'number' || !Number.isInteger(seats) || seats < MIN_PURCHASABLE_SEATS) {
    throw new Error(`${plan} is billed per seat; choose how many seats to buy.`);
  }
  return seats;
}

export interface CheckoutTrialTerms {
  days: number;
  convertsAt: string;
  amountCents: number;
}

export class CheckoutRequiredError extends Error {
  readonly amountDueNowCents: number | null;
  readonly currency: string | null;
  readonly trial: CheckoutTrialTerms | null;

  constructor(
    message: string,
    amountDueNowCents: number | null = null,
    currency: string | null = null,
    trial: CheckoutTrialTerms | null = null,
  ) {
    super(message);
    this.name = 'CheckoutRequiredError';
    this.amountDueNowCents = amountDueNowCents;
    this.currency = currency;
    this.trial = trial;
  }
}

function parseCheckoutTrial(
  value: unknown,
  recurringAmountCents: unknown,
): CheckoutTrialTerms | null {
  if (!value || typeof value !== 'object' || typeof recurringAmountCents !== 'number') return null;
  const raw = value as Record<string, unknown>;
  const days = raw['days'];
  const convertsAt = raw['convertsAt'];
  if (typeof days !== 'number' || !Number.isInteger(days) || days <= 0) return null;
  if (typeof convertsAt !== 'string' || Number.isNaN(Date.parse(convertsAt))) return null;
  return { days, convertsAt, amountCents: recurringAmountCents };
}

/** The agreed price expired or is no longer what would be charged; nothing was charged. */
export class UpgradeQuoteStaleError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UpgradeQuoteStaleError';
  }
}

/** The plan is set to end or to change at renewal; the person settles that in Settings > Billing. */
export class PlanChangeBlockedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PlanChangeBlockedError';
  }
}

function throwIfPlanChangeBlocked(result: unknown): void {
  const code = extractErrorCode(result);
  if (code === PLAN_ENDING_CODE || code === SCHEDULED_CHANGE_PENDING_CODE) {
    throw new PlanChangeBlockedError(
      extractErrorMessage(result, 'Your plan cannot be upgraded until you settle it in Billing.'),
    );
  }
}

export interface SavedPaymentMethod {
  id: string;
  type: string;
  isDefault: boolean;
  card: { brand: string; last4: string; expMonth: number; expYear: number } | null;
}

interface PaymentMethodApiEntry {
  id?: unknown;
  type?: unknown;
  is_default?: unknown;
  card?: { brand?: unknown; last4?: unknown; exp_month?: unknown; exp_year?: unknown };
}

/**
 * The method Stripe will actually charge, so the upgrade screen can name it
 * instead of saying "your saved card" and hoping.
 */
export async function fetchSavedPaymentMethods(): Promise<SavedPaymentMethod[]> {
  const authToken = await getAuthToken();
  if (!authToken) {
    throw new Error('Your session has expired. Sign in again to see your payment method.');
  }

  const response = await fetch('/api/billing/payment-methods', {
    headers: { Authorization: `Bearer ${authToken}` },
    cache: 'no-store',
  });
  if (!response.ok) {
    const body: unknown = await response.json().catch(() => null);
    throw new Error(extractErrorMessage(body, 'We could not load your payment method.'));
  }

  const body = (await response.json().catch(() => ({}))) as {
    payment_methods?: PaymentMethodApiEntry[];
  };
  return (body.payment_methods ?? []).flatMap((entry) => {
    if (typeof entry.id !== 'string') return [];
    const card =
      entry.card && typeof entry.card.last4 === 'string'
        ? {
            brand: typeof entry.card.brand === 'string' ? entry.card.brand : 'card',
            last4: entry.card.last4,
            expMonth: typeof entry.card.exp_month === 'number' ? entry.card.exp_month : 0,
            expYear: typeof entry.card.exp_year === 'number' ? entry.card.exp_year : 0,
          }
        : null;
    return [
      {
        id: entry.id,
        type: typeof entry.type === 'string' ? entry.type : 'card',
        isDefault: entry.is_default === true,
        card,
      },
    ];
  });
}

function currentAppPath(): string | undefined {
  if (typeof window === 'undefined') return undefined;
  const { pathname, search, hash } = window.location;
  return pathname?.startsWith('/') ? `${pathname}${search}${hash}` : undefined;
}

/** Stripe sends the person back to `returnPath`, by default the page they are on now. */
export async function openBillingPortal(
  returnPath: string | undefined = currentAppPath(),
  flow?: 'cancel',
): Promise<BrowserHandoffOutcome> {
  const authToken = await getAuthToken();
  if (!authToken) {
    throw new Error('User not authenticated. Please log in to access billing.');
  }

  const response = await fetch('/api/portal', {
    method: 'POST',
    headers: await addCsrfHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      'Idempotency-Key': `agi.portal.web.${crypto.randomUUID()}`,
    }),
    body: JSON.stringify({ ...(returnPath ? { returnPath } : {}), ...(flow ? { flow } : {}) }),
  });

  const result = (await response.json().catch(() => null)) as { url?: unknown } | null;
  if (!response.ok) {
    throw new Error(extractErrorMessage(result, 'Failed to open billing portal'));
  }
  if (typeof result?.url !== 'string' || !result.url) {
    throw new Error('The billing portal did not return a link. Please try again.');
  }

  return goToHostedBilling(result.url, 'portal');
}

export async function upgradeToPremiumPlan(): Promise<BrowserHandoffOutcome> {
  return upgradeToPlan({ plan: 'premium' });
}

export async function upgradeToMaxPlan(): Promise<BrowserHandoffOutcome> {
  return upgradeToPlan({ plan: 'max' });
}

export async function upgradeToUltraPlan(): Promise<BrowserHandoffOutcome> {
  return upgradeToPlan({ plan: 'ultra' });
}

async function upgradeToPlan(data: {
  plan: SelfServePaidPlanTier;
  billingPeriod?: 'monthly' | 'yearly';
  seats?: number;
  premiumSeats?: number;
}): Promise<BrowserHandoffOutcome> {
  const authToken = await getAuthToken();
  if (!authToken) {
    throw new Error('User not authenticated. Please log in to upgrade.');
  }

  const billingInterval = data.billingPeriod === 'yearly' ? 'yearly' : 'monthly';
  const seats = seatsForPlan(data.plan, data.seats);

  const response = await fetch('/api/checkout', {
    method: 'POST',
    headers: await addCsrfHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      'Idempotency-Key': `agi.checkout.web.${crypto.randomUUID()}`,
    }),
    body: JSON.stringify({
      plan: data.plan,
      billingInterval,
      ...(seats === undefined ? {} : { seats }),
      ...(seats !== undefined && data.premiumSeats ? { premiumSeats: data.premiumSeats } : {}),
    }),
  });

  if (!response.ok) {
    const error: unknown = await response.json().catch(() => ({}));
    const message = extractErrorMessage(
      error,
      `${getBillingPlanPricing(data.plan).label} checkout could not be started. Nothing was charged. Please try again in a moment.`,
    );
    if (extractErrorCode(error) === WAITLIST_ACCESS_REQUIRED_CODE) {
      throw new UpgradeAccessRequiredError(message);
    }
    if (extractErrorCode(error) === ADULT_ELIGIBILITY_ERROR_CODES.confirmationRequired) {
      throw new AgeConfirmationRequiredError(message);
    }
    throw new Error(message);
  }

  const { url, sessionId } = (await response.json()) as { url?: string; sessionId?: unknown };

  if (!url) throw new Error('No checkout URL received from server');
  if (typeof sessionId === 'string') rememberPendingCheckout(sessionId, data.plan);
  return goToHostedBilling(url, 'checkout');
}

export async function startPlanCheckout(data: {
  plan: SelfServePaidPlanTier;
  billingInterval?: 'monthly' | 'yearly';
  seats?: number;
}): Promise<BrowserHandoffOutcome> {
  return upgradeToPlan({
    plan: data.plan,
    billingPeriod: data.billingInterval,
    ...(data.seats === undefined ? {} : { seats: data.seats }),
  });
}

export async function startTopUpCheckout(amountUsd: number): Promise<BrowserHandoffOutcome> {
  const authToken = await getAuthToken();
  if (!authToken) throw new Error('User not authenticated. Please log in to buy a top-up.');

  const response = await fetch('/api/billing/top-up', {
    method: 'POST',
    headers: await addCsrfHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      'Idempotency-Key': `agi.topup.web.${crypto.randomUUID()}`,
    }),
    body: JSON.stringify({ amountUsd }),
  });
  const result = (await response.json().catch(() => ({}))) as {
    url?: unknown;
    error?: unknown;
  };
  if (!response.ok) {
    throw new Error(extractErrorMessage(result, 'Could not start top-up checkout.'));
  }
  if (typeof result.url !== 'string' || !result.url.startsWith('https://')) {
    throw new Error('Top-up checkout returned an invalid payment URL.');
  }
  return goToHostedBilling(result.url, 'topUp');
}

export async function upgradeToTeamPlan(data: {
  seats: number;
  premiumSeats?: number;
  billingPeriod?: 'monthly' | 'yearly';
}): Promise<BrowserHandoffOutcome> {
  return upgradeToPlan({
    plan: 'team',
    seats: data.seats,
    ...(data.premiumSeats ? { premiumSeats: data.premiumSeats } : {}),
    ...(data.billingPeriod ? { billingPeriod: data.billingPeriod } : {}),
  });
}

/**
 * The itemized charge, so the dialog can show a receipt rather than one number.
 * Mirrors what Stripe will invoice: a line per proration, then subtotal, tax and
 * the total actually taken today.
 */
export interface UpgradeChargeBreakdown {
  lineItems: { description: string; amountCents: number }[];
  subtotalCents: number;
  discountCents: number;
  taxCents: number;
  totalCents: number;
  /** Signed as Stripe signs it: positive is owed and adds to what is taken. */
  appliedBalanceCents: number;
  totalDueTodayCents: number;
  creditToBalanceCents: number;
  renewsAt: string | null;
}

export interface UpgradePromotionSummary {
  code: string;
  percentOff: number | null;
  amountOffCents: number | null;
  currency: string | null;
  duration: string;
  durationInMonths: number | null;
}

export interface UpgradeRecurringTerms {
  amountCents: number;
  currency: string;
  taxBehavior: PriceTaxBehavior;
}

export interface UpgradePreviewResult {
  amountDueNowCents: number;
  currency: string;
  previewToken: string;
  recurring: UpgradeRecurringTerms;
  /** Null when the server sent no breakdown; the dialog then shows the total alone. */
  charge: UpgradeChargeBreakdown | null;
  promotion: UpgradePromotionSummary | null;
  grandfatheredNotice: string | null;
}

function parsePromotion(value: unknown): UpgradePromotionSummary | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (typeof raw['code'] !== 'string' || typeof raw['duration'] !== 'string') return null;
  const numberOrNull = (entry: unknown) => (typeof entry === 'number' ? entry : null);
  return {
    code: raw['code'],
    percentOff: numberOrNull(raw['percentOff']),
    amountOffCents: numberOrNull(raw['amountOffCents']),
    currency: typeof raw['currency'] === 'string' ? raw['currency'] : null,
    duration: raw['duration'],
    durationInMonths: numberOrNull(raw['durationInMonths']),
  };
}

function parseChargeBreakdown(value: unknown): UpgradeChargeBreakdown | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  if (
    typeof raw['subtotalCents'] !== 'number' ||
    typeof raw['taxCents'] !== 'number' ||
    typeof raw['totalDueTodayCents'] !== 'number' ||
    !Array.isArray(raw['lineItems'])
  ) {
    return null;
  }
  const lineItems = raw['lineItems']
    .filter((item): item is Record<string, unknown> => !!item && typeof item === 'object')
    .filter(
      (item) => typeof item['description'] === 'string' && typeof item['amountCents'] === 'number',
    )
    .map((item) => ({
      description: item['description'] as string,
      amountCents: item['amountCents'] as number,
    }));

  const discountCents = typeof raw['discountCents'] === 'number' ? raw['discountCents'] : 0;
  const totalCents =
    typeof raw['totalCents'] === 'number'
      ? raw['totalCents']
      : raw['subtotalCents'] - discountCents + raw['taxCents'];
  const appliedBalanceCents =
    typeof raw['appliedBalanceCents'] === 'number' ? raw['appliedBalanceCents'] : 0;

  return {
    lineItems,
    subtotalCents: raw['subtotalCents'],
    discountCents,
    taxCents: raw['taxCents'],
    totalCents,
    appliedBalanceCents,
    totalDueTodayCents: raw['totalDueTodayCents'],
    creditToBalanceCents:
      typeof raw['creditToBalanceCents'] === 'number' ? raw['creditToBalanceCents'] : 0,
    renewsAt: typeof raw['renewsAt'] === 'string' ? raw['renewsAt'] : null,
  };
}

export async function previewUpgrade(data: {
  plan: SelfServePaidPlanTier;
  billingInterval?: 'monthly' | 'yearly';
  seats?: number;
  promotionCode?: string;
}): Promise<UpgradePreviewResult> {
  const authToken = await getAuthToken();
  if (!authToken) throw new Error('User not authenticated. Please log in to upgrade.');

  const billingInterval = data.billingInterval ?? 'monthly';
  const response = await fetch('/api/upgrade/preview', {
    method: 'POST',
    headers: await addCsrfHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    }),
    body: JSON.stringify({
      plan: data.plan,
      billingInterval,
      ...(() => {
        const seats = seatsForPlan(data.plan, data.seats);
        return seats === undefined ? {} : { seats };
      })(),
      ...(data.promotionCode ? { promotionCode: data.promotionCode } : {}),
    }),
  });

  const result = (await response.json().catch(() => ({}))) as {
    amountDueNowCents?: unknown;
    currency?: unknown;
    previewToken?: unknown;
    recurringAmountCents?: unknown;
    recurringCurrency?: unknown;
    recurringTaxBehavior?: unknown;
    charge?: unknown;
    promotion?: unknown;
    grandfatheredNotice?: unknown;
    error?: unknown;
    checkout?: {
      amountDueNowCents?: unknown;
      currency?: unknown;
      recurringAmountCents?: unknown;
      trial?: unknown;
    };
  };

  if (!response.ok) {
    if (extractErrorCode(result) === 'checkout_required') {
      const checkoutAmount = result.checkout?.amountDueNowCents;
      const checkoutCurrency = result.checkout?.currency;
      throw new CheckoutRequiredError(
        extractErrorMessage(result, 'Start a new checkout to continue.'),
        typeof checkoutAmount === 'number' ? checkoutAmount : null,
        typeof checkoutCurrency === 'string' ? checkoutCurrency : null,
        parseCheckoutTrial(result.checkout?.trial, result.checkout?.recurringAmountCents),
      );
    }
    throwIfPlanChangeBlocked(result);
    throw new Error(extractErrorMessage(result, `Could not preview the ${data.plan} upgrade`));
  }
  if (
    typeof result.amountDueNowCents !== 'number' ||
    typeof result.currency !== 'string' ||
    typeof result.previewToken !== 'string' ||
    !result.previewToken ||
    typeof result.recurringAmountCents !== 'number' ||
    !Number.isSafeInteger(result.recurringAmountCents) ||
    result.recurringAmountCents < 0 ||
    typeof result.recurringCurrency !== 'string' ||
    !result.recurringCurrency ||
    (result.recurringTaxBehavior !== 'inclusive' && result.recurringTaxBehavior !== 'exclusive')
  ) {
    throw new Error('Upgrade preview returned an unexpected response.');
  }
  return {
    amountDueNowCents: result.amountDueNowCents,
    currency: result.currency,
    previewToken: result.previewToken,
    recurring: {
      amountCents: result.recurringAmountCents,
      currency: result.recurringCurrency,
      taxBehavior: result.recurringTaxBehavior,
    },
    charge: parseChargeBreakdown(result.charge),
    promotion: parsePromotion(result.promotion),
    grandfatheredNotice:
      typeof result.grandfatheredNotice === 'string' && result.grandfatheredNotice
        ? result.grandfatheredNotice
        : null,
  };
}

/**
 * `webhook_pending`: Stripe took the payment and the webhook applies the plan. `payment_handed_off`:
 * the payment still needs the person on Stripe's page; nothing changed yet.
 */
export type MidCycleUpgradeOutcome =
  | { activation: 'webhook_pending' }
  | { activation: 'payment_handed_off'; handoff: BrowserHandoffOutcome };

function httpsUrl(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  try {
    return new URL(value).protocol === 'https:' ? value : null;
  } catch {
    return null;
  }
}

export async function upgradePlanMidCycle(data: {
  plan: SelfServePaidPlanTier;
  billingInterval?: 'monthly' | 'yearly';
  seats?: number;
  previewToken: string;
  promotionCode?: string;
}): Promise<MidCycleUpgradeOutcome> {
  const authToken = await getAuthToken();
  if (!authToken) throw new Error('User not authenticated. Please log in to upgrade.');

  const billingInterval = data.billingInterval ?? 'monthly';
  const response = await fetch('/api/upgrade', {
    method: 'POST',
    headers: await addCsrfHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
    }),
    body: JSON.stringify({
      plan: data.plan,
      billingInterval,
      previewToken: data.previewToken,
      ...(() => {
        const seats = seatsForPlan(data.plan, data.seats);
        return seats === undefined ? {} : { seats };
      })(),
      ...(data.promotionCode ? { promotionCode: data.promotionCode } : {}),
    }),
  });

  const result = (await response.json().catch(() => ({}))) as {
    activation?: unknown;
    paymentActionRequired?: unknown;
    paymentUrl?: unknown;
    error?: unknown;
  };

  // A charge the bank wants confirmed (3-D Secure) or a declined card leaves the upgrade pending in
  // Stripe, with the current plan unchanged. Stripe's hosted invoice page settles it:
  // Stripe.js cannot run in this document, whose Cross-Origin-Embedder-Policy blocks its frames.
  if (response.status === 402 && result.paymentActionRequired === true) {
    const paymentUrl = httpsUrl(result.paymentUrl);
    if (!paymentUrl) {
      throw new Error(
        'Your bank needs to confirm this payment, but the payment page is unavailable. Your current plan is unchanged; open Billing to try again.',
      );
    }
    return { activation: 'payment_handed_off', handoff: goToHostedBilling(paymentUrl, 'invoice') };
  }

  if (!response.ok) {
    if (extractErrorCode(result) === 'checkout_required') {
      throw new CheckoutRequiredError(
        extractErrorMessage(result, 'Start a new checkout to continue.'),
      );
    }
    if (extractErrorCode(result) === UPGRADE_QUOTE_STALE_CODE) {
      throw new UpgradeQuoteStaleError(
        extractErrorMessage(result, 'The price changed. Nothing was charged. Check it again.'),
      );
    }
    throwIfPlanChangeBlocked(result);
    throw new Error(extractErrorMessage(result, `Failed to upgrade to ${data.plan}`));
  }

  if (result.activation !== 'webhook_pending') {
    throw new Error(
      'Upgrade payment status could not be verified. Your current plan is unchanged.',
    );
  }
  return { activation: 'webhook_pending' };
}

export interface SeatReductionQuote {
  seats: { standard: number; premium: number };
  currentSeats: { standard: number; premium: number };
  currency: string;
  interval: 'monthly' | 'yearly';
  creditCents: number;
  recurringCents: number;
  renewsAt: string | null;
  prorationDate: number;
  seatsInUse: number;
  pendingInvitations: number;
  minimumSeats: number;
}

export async function previewSeatReduction(data: {
  organizationId: string;
  seats: number;
}): Promise<SeatReductionQuote> {
  const authToken = await getAuthToken();
  if (!authToken) throw new Error('User not authenticated. Please log in to change seats.');
  const query = new URLSearchParams({
    organizationId: data.organizationId,
    seats: String(data.seats),
  });
  const response = await fetch(`/api/settings/team/seats?${query.toString()}`, {
    headers: { Authorization: `Bearer ${authToken}` },
  });
  const result = (await response.json().catch(() => ({}))) as {
    preview?: SeatReductionQuote;
    error?: unknown;
  };
  if (!response.ok || !result.preview) {
    throw new Error(extractErrorMessage(result, 'Could not calculate the seat change.'));
  }
  return result.preview;
}

export async function reduceTeamSeats(data: {
  organizationId: string;
  seats: number;
  prorationDate: number;
}): Promise<void> {
  const authToken = await getAuthToken();
  if (!authToken) throw new Error('User not authenticated. Please log in to change seats.');
  const response = await fetch('/api/settings/team/seats', {
    method: 'POST',
    headers: await addCsrfHeaders({
      'Content-Type': 'application/json',
      Authorization: `Bearer ${authToken}`,
      'Idempotency-Key': `agi.seats.web.${crypto.randomUUID()}`,
    }),
    body: JSON.stringify(data),
  });
  if (!response.ok) {
    const error: unknown = await response.json().catch(() => ({}));
    throw new Error(
      extractErrorMessage(error, 'Seats could not be changed. Your plan is unchanged.'),
    );
  }
  await rereadPlan();
}
