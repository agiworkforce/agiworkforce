import type { RefundRequestReason } from '@agiworkforce/cloud-contracts';
import { MICROUSD_PER_USD } from '@agiworkforce/types';

export const STATUTORY_WITHDRAWAL_DAYS = 14;
// Directive 2011/83/EU Art. 13(1): repayment no later than 14 days after the
// trader is told of the withdrawal, which is when the request is filed.
export const STATUTORY_REPAYMENT_DAYS = 14;
export const UNUSED_REFUND_WINDOW_DAYS = 7;

/**
 * The discretionary refund policy (D-2026-12-13-05). Its values are governed
 * settings the CEO changes with step-up and audit (`REFUND_UNUSED_WINDOW_DAYS`,
 * `REFUND_DISCRETIONARY_PER_ACCOUNT`, `REFUND_AUTO_CEILING_MICROUSD` in the
 * settings registry); these defaults are the behaviour before they existed and
 * are what the registry declares. The 14-day statutory withdrawal above is law
 * and is not part of it.
 */
export interface RefundPolicy {
  /** Days after a payment an unused purchase is refunded automatically; 0 refunds none automatically. */
  unusedWindowDays: number;
  /** How many unused-purchase refunds one account may receive automatically. */
  discretionaryPerAccount: number;
  /** A refund above this many microdollars waits for review; 0 means no ceiling. */
  autoCeilingMicrousd: number;
}

export const REFUND_POLICY_DEFAULTS: Readonly<RefundPolicy> = Object.freeze({
  unusedWindowDays: UNUSED_REFUND_WINDOW_DAYS,
  discretionaryPerAccount: 1,
  autoCeilingMicrousd: 0,
});

const COUNT_WORDS = [
  'no',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
];

function timesPerAccount(count: number): string {
  if (count === 1) return 'once per account';
  if (count === 2) return 'twice per account';
  return `up to ${COUNT_WORDS[count] ?? String(count)} times per account`;
}

/**
 * The policy page's words for the discretionary rule, from the resolved policy,
 * so the page never states a window the assessment does not apply. `subject`
 * is what was bought: "plan payment" counts from "the charge", a credit purchase
 * from "the purchase".
 */
export function describeUnusedRefundRule(
  policy: RefundPolicy,
  subject: 'plan' | 'top_up',
): string | null {
  if (policy.unusedWindowDays <= 0 || policy.discretionaryPerAccount <= 0) return null;
  const days = `${policy.unusedWindowDays} day${policy.unusedWindowDays === 1 ? '' : 's'}`;
  return subject === 'plan'
    ? `A plan payment you have not used is refunded if you ask within ${days} of the charge, ${timesPerAccount(policy.discretionaryPerAccount)}, and the plan ends when it is refunded.`
    : `Credits you have not spent are refunded if you ask within ${days} of the purchase, ${timesPerAccount(policy.discretionaryPerAccount)}.`;
}

/** The sentence for an automatic-refund ceiling, or null when there is none. */
export function describeRefundCeiling(policy: RefundPolicy): string | null {
  if (policy.autoCeilingMicrousd <= 0) return null;
  const dollars = (policy.autoCeilingMicrousd / MICROUSD_PER_USD).toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
  });
  return `A refund of more than ${dollars}, or one in a currency other than US dollars, is checked by a person before it is paid.`;
}

export {
  OPERATOR_REFUND_STRIPE_REASONS,
  REFUND_REQUEST_REASONS,
  type OperatorRefundStripeReason,
  type RefundRequestReason,
} from '@agiworkforce/cloud-contracts';

export const REFUND_REQUEST_REASON_LABELS: Readonly<Record<RefundRequestReason, string>> = {
  accidental_purchase: 'I bought this by mistake',
  not_as_expected: 'It did not do what I expected',
  technical_problem: 'A technical problem stopped me using it',
  duplicate_charge: 'I was charged twice',
  unrecognized_charge: 'I do not recognize this charge',
  statutory_withdrawal: 'I am withdrawing within 14 days (EU, EEA or UK)',
  other: 'Something else',
};

export const BILLING_ERROR_REASONS: ReadonlySet<RefundRequestReason> = new Set([
  'duplicate_charge',
  'unrecognized_charge',
]);

export type RefundChargeKind = 'plan' | 'top_up';

/**
 * A charge the App Store or Google Play took is filed as
 * `mobile_iap:<platform>:<store transaction>`. It is refunded at the store, so
 * it never carries a Stripe refund.
 */
export const STORE_CHARGE_ID_PREFIX = 'mobile_iap:';

export type RefundingStore = 'App Store' | 'Google Play';

export function refundingStoreOf(chargeId: string): RefundingStore | null {
  if (!chargeId.startsWith(STORE_CHARGE_ID_PREFIX)) return null;
  return chargeId.startsWith(`${STORE_CHARGE_ID_PREFIX}ios:`) ? 'App Store' : 'Google Play';
}
export type RefundAssessment = 'statutory_withdrawal' | 'unused_within_policy' | 'needs_review';

/** What staff read for each assessment; the code stays the stored value. */
export const REFUND_ASSESSMENT_LABELS: Readonly<Record<RefundAssessment, string>> = {
  statutory_withdrawal: `Statutory withdrawal, within ${STATUTORY_WITHDRAWAL_DAYS} days`,
  unused_within_policy: 'Unused, within the refund policy',
  needs_review: "Needs a person's decision",
};

/** The payment provider's refund states (Stripe Refund.status), as staff read them. */
const PROVIDER_REFUND_STATUS_LABELS: Readonly<Record<string, string>> = {
  pending: 'Pending with the payment provider',
  requires_action: "Waiting on the customer's bank",
  succeeded: 'Completed',
  failed: 'Failed',
  canceled: 'Canceled',
};

/** The payment provider's refund failure reasons (Stripe Refund.failure_reason). */
const PROVIDER_REFUND_FAILURE_LABELS: Readonly<Record<string, string>> = {
  charge_for_pending_refund_disputed: 'The charge is under dispute',
  declined: 'The card issuer declined the refund',
  expired_or_canceled_card: 'The card has expired or been canceled',
  insufficient_funds: 'The account had too little to take the refund back',
  lost_or_stolen_card: 'The card was reported lost or stolen',
  merchant_request: 'Canceled at our request',
  unknown: 'The payment provider gave no reason',
};

function readableCode(code: string): string {
  const words = code.replaceAll('_', ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function providerRefundStatusLabel(status: string): string {
  return PROVIDER_REFUND_STATUS_LABELS[status] ?? readableCode(status);
}

export function providerRefundFailureLabel(reason: string): string {
  return PROVIDER_REFUND_FAILURE_LABELS[reason] ?? readableCode(reason);
}
export type RefundRequestStatus = 'pending' | 'refunded' | 'declined';
export const REFUND_REQUEST_STATUS_LABELS: Readonly<Record<RefundRequestStatus, string>> = {
  pending: 'Waiting for a decision',
  refunded: 'Refunded',
  declined: 'Declined',
};

export interface RefundableChargeView {
  id: string;
  kind: RefundChargeKind;
  amountCents: number;
  refundedCents: number;
  refundableCents: number;
  currency: string;
  createdAt: string;
  billingCountry: string | null;
  disputed: boolean;
  withdrawalEligible: boolean;
  withdrawalRefundCents: number | null;
  withdrawalProrated: boolean;
  receiptUrl: string | null;
}

export interface RefundRequestView {
  id: string;
  chargeId: string;
  chargeKind: RefundChargeKind;
  chargeAmountCents: number;
  chargeCurrency: string;
  chargeCreatedAt: string;
  reason: RefundRequestReason;
  details: string | null;
  assessment: RefundAssessment;
  assessedRefundCents: number | null;
  status: RefundRequestStatus;
  refundAmountCents: number | null;
  decisionNote: string | null;
  decidedAt: string | null;
  createdAt: string;
}

export interface RefundRequestsResponse {
  requests: RefundRequestView[];
  charges: RefundableChargeView[];
}

export interface OperatorRefundRequestView extends RefundRequestView {
  /** Null once the account was erased: the request is kept as a financial record (D-2026-12-13-12). */
  userId: string | null;
  billingCountry: string | null;
  statutoryWithdrawal: boolean;
}

export interface OperatorRefundDecision {
  request: OperatorRefundRequestView;
  customerNotified: boolean;
}

export interface OperatorDisputeView {
  id: string;
  chargeId: string;
  amountCents: number;
  currency: string;
  reason: string | null;
  stripeStatus: string;
  outcome: 'open' | 'won' | 'lost';
  openedAt: string;
  closedAt: string | null;
  restoredAt: string | null;
}

export interface OperatorAccountBilling {
  userId: string;
  email: string | null;
  stripeCustomerId: string | null;
  planTier: string | null;
  subscriptionStatus: string | null;
  charges: RefundableChargeView[];
  requests: OperatorRefundRequestView[];
  disputes: OperatorDisputeView[];
  /** Credit purchases the card network warned about: bought credits wait until each is cleared. */
  creditHoldChargeIds: string[];
}

export function paymentFractionDigits(currency: string): number {
  return (
    new Intl.NumberFormat('en', {
      style: 'currency',
      currency: currency.toUpperCase(),
    }).resolvedOptions().maximumFractionDigits ?? 2
  );
}

export function formatPaymentAmount(amount: number, currency: string): string {
  const code = currency.toUpperCase();
  return (amount / 10 ** paymentFractionDigits(code)).toLocaleString(undefined, {
    style: 'currency',
    currency: code,
  });
}
