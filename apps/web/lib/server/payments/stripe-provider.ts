import 'server-only';

import Stripe from 'stripe';

import type {
  BillingRefund,
  RefundStatus,
  TopUpReceipt,
  TopUpReceiptStatus,
} from '@/features/billing/lib/billing-account-types';
import { buildPaymentIntentTaxCalculationParams } from '@/lib/billing/tax-policy';
import {
  WITHDRAWAL_CONSENT_AT_KEY,
  WITHDRAWAL_CONSENT_VERSION_KEY,
} from '@/lib/billing/withdrawal-consent';
import { logger } from '@/lib/logger';
import { getStripeClient, getStripeClientOrNull } from '@/lib/server/stripe-client';
import {
  isStripeCheckoutSessionId,
  isStripeCustomerId,
  isStripeResourceMissing,
  isStripeSubscriptionId,
} from '@/lib/server/stripe-resource-ids';
import { releaseFinishedSchedule } from '@/lib/server/stripe-subscription-schedule';
import { getSubscriptionPeriod } from '@/lib/stripe-types';
import { storedCancelAtPeriodEnd } from '@/lib/billing/stored-cancel-at-period-end';

import type {
  ChargeRefundInput,
  ChargeRefundResult,
  NormalizedBalanceEntry,
  NormalizedBillingInstrument,
  NormalizedCard,
  NormalizedCharge,
  NormalizedChargeAttribution,
  NormalizedCostActivity,
  NormalizedInvoiceDiscount,
  NormalizedMoney,
  NormalizedPayment,
  NormalizedPaymentStatus,
  NormalizedPurchase,
  NormalizedRefund,
  NormalizedSubscription,
  NormalizedSubscriptionPayment,
  NormalizedWithdrawalConsent,
  OffSessionChargeInput,
  OffSessionChargeResult,
  PollablePaymentProvider,
  PurchaseVerificationInput,
  TaxCalculationResult,
} from './domain';
import { REFUND_REQUEST_METADATA_KEY } from './domain';
import {
  normalizeCurrency,
  normalizeEnvironment,
  normalizeInterval,
  normalizeMoney,
  normalizeProviderPeriod,
  normalizeProviderQuantity,
  normalizeProviderTimestamp,
  normalizeSubscriptionStatus,
} from './normalize';

const PROVIDER_ID = 'stripe' as const;
const OWNER_METADATA_KEY = 'user_id';
const PLAN_TIER_METADATA_KEY = 'plan_tier';

const CAPABILITIES = {
  pollsSubscriptionState: true,
  hostedBillingPortal: true,
} as const;

function referenceOf(value: string | { id?: string } | null | undefined): string | null {
  if (!value) return null;
  return typeof value === 'string' ? value : (value.id ?? null);
}

function stripeEnvironment(livemode: boolean | null | undefined): 'production' | 'sandbox' {
  return normalizeEnvironment(livemode === false ? 'sandbox' : 'production');
}

export function normalizeStripeSubscription(
  subscription: Stripe.Subscription,
): NormalizedSubscription {
  const item = subscription.items?.data?.[0];
  const price = item?.price;
  const period = getSubscriptionPeriod(subscription);
  const { status, mapped } = normalizeSubscriptionStatus(PROVIDER_ID, subscription.status);
  if (!mapped) {
    logger.error(
      { subscriptionId: subscription.id, status: subscription.status },
      'Unknown Stripe subscription status; normalized to unpaid so no unearned entitlement is granted',
    );
  }

  return {
    provider: PROVIDER_ID,
    subscriptionReference: subscription.id,
    customerReference: referenceOf(subscription.customer as string | { id?: string } | null),
    ownerReference: subscription.metadata?.[OWNER_METADATA_KEY]?.trim() || null,
    plan: {
      productReference: referenceOf(price?.product as string | { id?: string } | null | undefined),
      priceReference: price?.id ?? null,
    },
    status,
    period: period ? normalizeProviderPeriod(period.start, period.end) : null,
    interval: normalizeInterval(price?.recurring?.interval, price?.recurring?.interval_count),
    quantity: normalizeProviderQuantity(item?.quantity),
    cancelAtPeriodEnd: storedCancelAtPeriodEnd(subscription, period?.end),
    endedAt: normalizeProviderTimestamp(subscription.ended_at),
    environment: stripeEnvironment(subscription.livemode),
  };
}

export function normalizeStripeCheckoutSession(
  session: Stripe.Checkout.Session,
): NormalizedPurchase {
  const state =
    session.payment_status === 'paid'
      ? 'paid'
      : session.status === 'complete'
        ? 'confirmed'
        : session.status === 'expired'
          ? 'expired'
          : 'processing';

  return {
    provider: PROVIDER_ID,
    purchaseReference: session.id,
    ownerReference:
      session.client_reference_id ?? session.metadata?.[OWNER_METADATA_KEY]?.trim() ?? null,
    plan: {
      productReference: null,
      priceReference: referenceOf(
        session.line_items?.data?.[0]?.price as string | { id?: string } | null | undefined,
      ),
    },
    planTier: session.metadata?.[PLAN_TIER_METADATA_KEY]?.trim() || null,
    state,
    purchasedAt: normalizeProviderTimestamp(session.created),
    expiresAt: normalizeProviderTimestamp(session.expires_at),
    quantity: normalizeProviderQuantity(1),
    amount: normalizeMoney(session.amount_total, normalizeCurrency(session.currency)),
    environment: stripeEnvironment(session.livemode),
  };
}

const PAYMENT_STATUSES: ReadonlySet<string> = new Set<NormalizedPaymentStatus>([
  'succeeded',
  'processing',
  'requires_action',
  'requires_payment_method',
  'requires_confirmation',
  'requires_capture',
  'canceled',
]);

function stripeReferenceOf(value: string | { id: string } | null | undefined): string | null {
  return typeof value === 'string' ? value : (value?.id ?? null);
}

export function normalizeStripePaymentIntent(
  paymentIntent: Stripe.PaymentIntent,
): NormalizedPayment {
  const status = PAYMENT_STATUSES.has(paymentIntent.status)
    ? (paymentIntent.status as NormalizedPaymentStatus)
    : 'unknown';
  if (status === 'unknown') {
    logger.error(
      { paymentIntentId: paymentIntent.id, status: paymentIntent.status },
      'Unknown Stripe PaymentIntent status; normalized to unknown so it is never treated as paid',
    );
  }
  return {
    reference: paymentIntent.id,
    status,
    amountReceived: normalizeMoney(paymentIntent.amount_received, paymentIntent.currency),
    metadata: { ...(paymentIntent.metadata ?? {}) },
    failureCode: paymentIntent.last_payment_error?.code ?? null,
    declineCode: paymentIntent.last_payment_error?.decline_code ?? null,
    failedCard: normalizeCard(paymentIntent.last_payment_error?.payment_method),
    customerReference: stripeReferenceOf(paymentIntent.customer),
    chargeReference: stripeReferenceOf(paymentIntent.latest_charge),
  };
}

function normalizeCard(
  method: string | Stripe.PaymentMethod | null | undefined,
): NormalizedCard | null {
  if (!method || typeof method === 'string' || method.type !== 'card' || !method.card) return null;
  return {
    reference: method.id,
    brand: method.card.brand,
    last4: method.card.last4,
    fingerprint: method.card.fingerprint ?? null,
  };
}

function liveCustomer(
  customer: string | Stripe.Customer | Stripe.DeletedCustomer,
): Stripe.Customer | null {
  if (typeof customer === 'string' || customer.deleted === true) return null;
  return customer;
}

/** Changes the address Stripe writes to, only while it is still `from`. */
export async function moveStripeCustomerEmail(
  customerReference: string,
  email: { from: string; to: string },
): Promise<void> {
  const stripe = getStripeClientOrNull();
  if (!stripe) return;
  const customer = liveCustomer(await stripe.customers.retrieve(customerReference));
  if (customer?.email?.trim().toLowerCase() !== email.from.trim().toLowerCase()) return;
  await stripe.customers.update(customerReference, { email: email.to });
}

export async function readStripeBillingInstrument(
  subscriptionReference: string,
): Promise<NormalizedBillingInstrument | null> {
  const stripe = getStripeClientOrNull();
  if (!stripe) return null;
  const subscription = await stripe.subscriptions.retrieve(subscriptionReference, {
    expand: ['default_payment_method', 'customer.invoice_settings.default_payment_method'],
  });
  const customer = liveCustomer(subscription.customer);
  return {
    currency: normalizeCurrency(subscription.currency),
    card: subscription.default_payment_method
      ? normalizeCard(subscription.default_payment_method)
      : normalizeCard(customer?.invoice_settings?.default_payment_method),
    billingEmail: customer?.email?.trim() || null,
  };
}

function isTaxLocationMissing(error: unknown): boolean {
  return (
    error instanceof Stripe.errors.StripeError && error.code === 'customer_tax_location_invalid'
  );
}

export async function calculateStripeOffSessionTax(input: {
  customerReference: string;
  amount: NormalizedMoney;
  reference: string;
  idempotencyKey: string;
}): Promise<TaxCalculationResult> {
  try {
    const calculation = await getStripeClient().tax.calculations.create(
      buildPaymentIntentTaxCalculationParams({
        customerId: input.customerReference,
        currency: input.amount.currency.toLowerCase(),
        amountMinor: input.amount.minorUnits,
        reference: input.reference,
      }),
      { idempotencyKey: input.idempotencyKey },
    );
    const total = normalizeMoney(calculation.amount_total, calculation.currency);
    if (!calculation.id || !total) {
      throw new Error('Stripe Tax returned a calculation without an id or a total');
    }
    return {
      outcome: 'calculated',
      calculation: {
        reference: calculation.id,
        total,
        taxMinorUnits: calculation.tax_amount_exclusive,
        country: calculation.customer_details.address?.country ?? null,
      },
    };
  } catch (error) {
    if (isTaxLocationMissing(error)) return { outcome: 'location_missing' };
    throw error;
  }
}

export async function chargeStripeOffSession(
  input: OffSessionChargeInput,
): Promise<OffSessionChargeResult> {
  try {
    const paymentIntent = await getStripeClient().paymentIntents.create(
      {
        amount: input.amount.minorUnits,
        currency: input.amount.currency.toLowerCase(),
        customer: input.customerReference,
        payment_method: input.paymentMethodReference,
        payment_method_types: ['card'],
        off_session: true,
        confirm: true,
        description: input.description,
        metadata: { ...input.metadata },
        hooks: { inputs: { tax: { calculation: input.taxCalculationReference } } },
        ...(input.receiptEmail ? { receipt_email: input.receiptEmail } : {}),
      },
      { idempotencyKey: input.idempotencyKey },
    );
    return { outcome: 'created', payment: normalizeStripePaymentIntent(paymentIntent) };
  } catch (error) {
    if (error instanceof Stripe.errors.StripeCardError) {
      return {
        outcome: 'declined',
        payment: error.payment_intent ? normalizeStripePaymentIntent(error.payment_intent) : null,
        failureCode: error.code ?? null,
        declineCode: error.decline_code ?? null,
      };
    }
    if (error instanceof Stripe.errors.StripeInvalidRequestError) {
      return { outcome: 'rejected', code: error.code ?? null, message: error.message };
    }
    return { outcome: 'unknown', error };
  }
}

export async function cancelStripePayment(reference: string): Promise<void> {
  await getStripeClient().paymentIntents.cancel(reference);
}

export async function retrieveStripePayment(reference: string): Promise<NormalizedPayment | null> {
  try {
    return normalizeStripePaymentIntent(await getStripeClient().paymentIntents.retrieve(reference));
  } catch (error) {
    if (isStripeResourceMissing(error)) return null;
    throw error;
  }
}

export async function listStripeCustomerPayments(
  customerReference: string,
  createdSince: Date | null,
  limit: number,
): Promise<NormalizedPayment[]> {
  const page = await getStripeClient().paymentIntents.list({
    customer: customerReference,
    limit,
    ...(createdSince ? { created: { gte: Math.floor(createdSince.getTime() / 1000) } } : {}),
  });
  return page.data.map(normalizeStripePaymentIntent);
}

const SETTLED_CHARGE_PAGES = 5;

/**
 * Whether the customer has a card payment from before `before` that still
 * stands. Each payment is judged by itself: one that was refunded in full or
 * disputed proves nothing, and takes nothing away from another.
 */
export async function customerHasSettledCharge(
  stripe: Stripe,
  customerReference: string,
  before: Date,
): Promise<boolean> {
  let startingAfter: string | undefined;
  for (let page = 0; page < SETTLED_CHARGE_PAGES; page += 1) {
    const charges = await stripe.charges.list({
      customer: customerReference,
      created: { lt: Math.floor(before.getTime() / 1000) },
      limit: 100,
      ...(startingAfter ? { starting_after: startingAfter } : {}),
    });
    if (
      charges.data.some(
        (charge) =>
          charge.status === 'succeeded' &&
          charge.amount > 0 &&
          charge.amount_refunded < charge.amount &&
          !charge.disputed,
      )
    ) {
      return true;
    }
    startingAfter = charges.data.at(-1)?.id;
    if (!charges.has_more || !startingAfter) return false;
  }
  return false;
}

const COST_ACTIVITY_PAGE = 100;
const PAYMENT_TYPE_METADATA_KEY = 'type';
const TOP_UP_PAYMENT_TYPE = 'credit_topup';

function unixSeconds(date: Date): number {
  return Math.floor(date.getTime() / 1000);
}

function chargeSourceOf(transaction: Stripe.BalanceTransaction): Stripe.Charge | null {
  const source = transaction.source;
  if (!source || typeof source === 'string' || source.object !== 'charge') return null;
  return source;
}

function subscriptionAttributionOf(
  payment: Stripe.InvoicePayment,
): NormalizedChargeAttribution | null {
  const invoice = payment.invoice;
  if (typeof invoice === 'string' || invoice.deleted === true) return null;
  const details = invoice.parent?.subscription_details;
  const reference = referenceOf(details?.subscription as string | { id?: string } | undefined);
  if (!details || !reference) return null;
  return {
    kind: 'subscription',
    reference,
    ownerReference: details.metadata?.[OWNER_METADATA_KEY]?.trim() || null,
  };
}

function topUpAttributionOf(charge: Stripe.Charge): NormalizedChargeAttribution | null {
  if (charge.metadata?.[PAYMENT_TYPE_METADATA_KEY] !== TOP_UP_PAYMENT_TYPE) return null;
  return {
    kind: 'top_up',
    reference: referenceOf(charge.payment_intent as string | { id?: string } | null) ?? charge.id,
    ownerReference: charge.metadata[OWNER_METADATA_KEY]?.trim() || null,
  };
}

async function subscriptionAttributionForPayment(
  stripe: Stripe,
  paymentIntentReference: string,
): Promise<NormalizedChargeAttribution | null> {
  const found: NormalizedChargeAttribution[] = [];
  await stripe.invoicePayments
    .list({
      payment: { type: 'payment_intent', payment_intent: paymentIntentReference },
      expand: ['data.invoice'],
      limit: 1,
    })
    .autoPagingEach((payment) => {
      const attribution = subscriptionAttributionOf(payment);
      if (attribution) found.push(attribution);
    });
  return found[0] ?? null;
}

async function attributeCharge(
  stripe: Stripe,
  charge: Stripe.Charge,
  subscriptionPayments: Map<string, NormalizedChargeAttribution>,
): Promise<NormalizedChargeAttribution | null> {
  const topUp = topUpAttributionOf(charge);
  if (topUp) return topUp;
  const paymentIntentReference = referenceOf(
    charge.payment_intent as string | { id?: string } | null,
  );
  if (!paymentIntentReference) return null;
  const known = subscriptionPayments.get(paymentIntentReference);
  if (known) return known;
  const looked = await subscriptionAttributionForPayment(stripe, paymentIntentReference);
  if (looked) subscriptionPayments.set(paymentIntentReference, looked);
  return looked;
}

export async function readStripeCostActivity(window: {
  since: Date;
  until: Date;
}): Promise<NormalizedCostActivity | null> {
  const stripe = getStripeClientOrNull();
  if (!stripe) return null;
  const created = { gte: unixSeconds(window.since), lt: unixSeconds(window.until) };

  const transactions: Stripe.BalanceTransaction[] = [];
  await stripe.balanceTransactions
    .list({ created, limit: COST_ACTIVITY_PAGE, expand: ['data.source'] })
    .autoPagingEach((transaction) => {
      transactions.push(transaction);
    });

  const subscriptionPayments = new Map<string, NormalizedChargeAttribution>();
  await stripe.invoicePayments
    .list({ created, status: 'paid', expand: ['data.invoice'], limit: COST_ACTIVITY_PAGE })
    .autoPagingEach((payment) => {
      const reference = referenceOf(
        payment.payment.payment_intent as string | { id?: string } | undefined,
      );
      const attribution = subscriptionAttributionOf(payment);
      if (reference && attribution) subscriptionPayments.set(reference, attribution);
    });

  const balanceEntries: NormalizedBalanceEntry[] = [];
  for (const transaction of transactions) {
    const charge = chargeSourceOf(transaction);
    balanceEntries.push({
      reference: transaction.id,
      type: transaction.type,
      occurredAt: new Date(transaction.created * 1000),
      currency: transaction.currency,
      amountMinorUnits: transaction.amount,
      feeMinorUnits: transaction.fee,
      chargeReference: charge?.id ?? null,
      attribution:
        charge && transaction.fee > 0
          ? await attributeCharge(stripe, charge, subscriptionPayments)
          : null,
    });
  }

  const invoiceDiscounts: NormalizedInvoiceDiscount[] = [];
  await stripe.invoices.list({ created, limit: COST_ACTIVITY_PAGE }).autoPagingEach((invoice) => {
    const lines = invoice.total_discount_amounts ?? [];
    const discountMinorUnits = lines.reduce((total, line) => total + Math.max(0, line.amount), 0);
    if (discountMinorUnits <= 0) return;
    invoiceDiscounts.push({
      invoiceReference: invoice.id,
      occurredAt: new Date(invoice.created * 1000),
      currency: invoice.currency,
      discountMinorUnits,
      discountReferences: lines.flatMap((line) => {
        const reference = referenceOf(line.discount as string | { id?: string });
        return reference ? [reference] : [];
      }),
    });
  });

  return { balanceEntries, invoiceDiscounts };
}

const CREDIT_AMOUNT_METADATA_KEY = 'credit_amount_cents';
const COUNTRY_CODE_PATTERN = /^[A-Z]{2}$/;
const ENDED_SUBSCRIPTION_STATUSES: ReadonlySet<string> = new Set([
  'canceled',
  'incomplete_expired',
]);

function countryCodeOf(value: string | null | undefined): string | null {
  const code = value?.trim().toUpperCase();
  return code && COUNTRY_CODE_PATTERN.test(code) ? code : null;
}

function purchasedLedgerCentsOf(charge: Stripe.Charge): number | null {
  const cents = Number(charge.metadata?.[CREDIT_AMOUNT_METADATA_KEY]);
  return Number.isSafeInteger(cents) && cents > 0 ? cents : null;
}

function withdrawalConsentOf(
  metadata: Stripe.Metadata | null | undefined,
): NormalizedWithdrawalConsent | null {
  const version = metadata?.[WITHDRAWAL_CONSENT_VERSION_KEY]?.trim();
  const acceptedAt = new Date(metadata?.[WITHDRAWAL_CONSENT_AT_KEY] ?? '');
  if (!version || !Number.isFinite(acceptedAt.getTime())) return null;
  return { version, acceptedAt };
}

function paymentMetadataOf(charge: Stripe.Charge): Stripe.Metadata | null {
  const paymentIntent = charge.payment_intent;
  return paymentIntent && typeof paymentIntent !== 'string' ? paymentIntent.metadata : null;
}

export function normalizeStripeCharge(charge: Stripe.Charge): NormalizedCharge | null {
  const amount = normalizeMoney(charge.amount, charge.currency);
  if (!amount) return null;
  const topUp = charge.metadata?.[PAYMENT_TYPE_METADATA_KEY] === TOP_UP_PAYMENT_TYPE;
  return {
    reference: charge.id,
    paymentReference: referenceOf(charge.payment_intent as string | { id?: string } | null),
    customerReference: referenceOf(charge.customer as string | { id?: string } | null),
    kind: topUp ? 'top_up' : 'subscription',
    amount,
    refundedMinorUnits: charge.amount_refunded,
    createdAt: new Date(charge.created * 1000),
    settled: charge.status === 'succeeded' && charge.paid,
    disputed: charge.disputed,
    billingCountry: countryCodeOf(charge.billing_details?.address?.country),
    cardCountry: countryCodeOf(charge.payment_method_details?.card?.country),
    receiptUrl: charge.receipt_url ?? null,
    purchasedLedgerCents: topUp ? purchasedLedgerCentsOf(charge) : null,
    withdrawalConsent: topUp ? withdrawalConsentOf(paymentMetadataOf(charge)) : null,
  };
}

export function isStripeConfigured(): boolean {
  return getStripeClientOrNull() !== null;
}

export async function retrieveStripeCharge(reference: string): Promise<NormalizedCharge | null> {
  try {
    return normalizeStripeCharge(
      await getStripeClient().charges.retrieve(reference, { expand: ['payment_intent'] }),
    );
  } catch (error) {
    if (isStripeResourceMissing(error)) return null;
    throw error;
  }
}

export async function listStripeCustomerCharges(
  customerReference: string,
  limit: number,
): Promise<NormalizedCharge[]> {
  const page = await getStripeClient().charges.list({
    customer: customerReference,
    limit,
    expand: ['data.payment_intent'],
  });
  return page.data.flatMap((charge) => {
    const normalized = normalizeStripeCharge(charge);
    return normalized ? [normalized] : [];
  });
}

export async function readStripePaymentCustomer(paymentReference: string): Promise<string | null> {
  try {
    const paymentIntent = await getStripeClient().paymentIntents.retrieve(paymentReference);
    return referenceOf(paymentIntent.customer as string | { id?: string } | null);
  } catch (error) {
    if (isStripeResourceMissing(error)) return null;
    throw error;
  }
}

export async function readStripeCustomerCountry(customerReference: string): Promise<string | null> {
  try {
    const customer = await getStripeClient().customers.retrieve(customerReference, {
      expand: ['tax'],
    });
    if (customer.deleted === true) return null;
    return (
      countryCodeOf(customer.address?.country) ??
      countryCodeOf(customer.tax?.location?.country) ??
      countryCodeOf(customer.shipping?.address?.country)
    );
  } catch (error) {
    if (isStripeResourceMissing(error)) return null;
    throw error;
  }
}

export async function readStripeSubscriptionPayment(
  paymentReference: string,
): Promise<NormalizedSubscriptionPayment | null> {
  const stripe = getStripeClient();
  const payments = await stripe.invoicePayments.list({
    payment: { type: 'payment_intent', payment_intent: paymentReference },
    expand: ['data.invoice'],
    limit: 1,
  });
  const invoice = payments.data[0]?.invoice;
  if (!invoice || typeof invoice === 'string' || invoice.deleted === true) return null;
  const latest = (invoice.lines?.data ?? []).reduce<Stripe.InvoiceLineItem | null>(
    (found, line) => (found === null || line.period.end > found.period.end ? line : found),
    null,
  );
  const subscriptionReference = referenceOf(
    invoice.parent?.subscription_details?.subscription as string | { id?: string } | undefined,
  );
  const subscription = subscriptionReference
    ? await stripe.subscriptions.retrieve(subscriptionReference)
    : null;
  return {
    subscriptionReference: subscription?.id ?? null,
    servicePeriod: latest ? normalizeProviderPeriod(latest.period.start, latest.period.end) : null,
    withdrawalConsent: withdrawalConsentOf(subscription?.metadata),
  };
}

function refundResultOf(refund: Stripe.Refund): ChargeRefundResult {
  const amount = normalizeMoney(refund.amount, refund.currency);
  if (!amount) throw new Error(`Stripe returned refund ${refund.id} without an amount`);
  const normalized = { reference: refund.id, status: refund.status ?? null, amount };
  if (refund.status === 'succeeded') return { outcome: 'refunded', refund: normalized };
  if (refund.status === 'failed' || refund.status === 'canceled') {
    return { outcome: 'rejected', code: `refund_${refund.status}` };
  }
  return { outcome: 'pending', refund: normalized };
}

export interface StripeRefundsForRequest {
  active: ChargeRefundResult | null;
  failedAttempts: number;
}

export async function findStripeRefundsForRequest(
  chargeReference: string,
  requestId: string,
): Promise<StripeRefundsForRequest> {
  let pending: ChargeRefundResult | null = null;
  let failedAttempts = 0;
  for await (const refund of getStripeClient().refunds.list({
    charge: chargeReference,
    limit: 100,
  })) {
    if (refund.metadata?.[REFUND_REQUEST_METADATA_KEY] !== requestId) continue;
    const result = refundResultOf(refund);
    if (result.outcome === 'refunded') return { active: result, failedAttempts };
    if (result.outcome === 'pending') pending = result;
    else failedAttempts += 1;
  }
  return { active: pending, failedAttempts };
}

/** One refund as the provider holds it now (for reading back a refund whose webhook is late). */
export async function retrieveStripeRefund(reference: string): Promise<{
  refund: NormalizedRefund;
  chargeReference: string | null;
  failureReason: string | null;
  requestId: string | null;
  metadata: Readonly<Record<string, string>>;
} | null> {
  let refund: Stripe.Refund;
  try {
    refund = await getStripeClient().refunds.retrieve(reference);
  } catch (error) {
    if (isStripeResourceMissing(error)) return null;
    throw error;
  }
  const amount = normalizeMoney(refund.amount, refund.currency);
  if (!amount) return null;
  return {
    refund: { reference: refund.id, status: refund.status ?? null, amount },
    chargeReference: referenceOf(refund.charge as string | { id?: string } | null),
    failureReason: refund.failure_reason ?? null,
    requestId: refund.metadata?.[REFUND_REQUEST_METADATA_KEY] ?? null,
    metadata: { ...(refund.metadata ?? {}) },
  };
}

export async function refundStripeCharge(input: ChargeRefundInput): Promise<ChargeRefundResult> {
  let refund: Stripe.Refund;
  try {
    refund = await getStripeClient().refunds.create(
      {
        charge: input.chargeReference,
        amount: input.amountMinorUnits,
        reason: input.reason,
        metadata: { ...input.metadata },
      },
      { idempotencyKey: input.idempotencyKey },
    );
  } catch (error) {
    if (error instanceof Stripe.errors.StripeInvalidRequestError) {
      return { outcome: 'rejected', code: error.code ?? null };
    }
    throw error;
  }
  return refundResultOf(refund);
}

export async function cancelStripeSubscriptionNow(subscriptionReference: string): Promise<boolean> {
  const stripe = getStripeClient();
  let subscription: Stripe.Subscription;
  try {
    subscription = await stripe.subscriptions.retrieve(subscriptionReference);
  } catch (error) {
    if (isStripeResourceMissing(error)) return false;
    throw error;
  }
  if (ENDED_SUBSCRIPTION_STATUSES.has(subscription.status)) return false;
  await stripe.subscriptions.cancel(subscriptionReference, { prorate: false, invoice_now: false });
  return true;
}

const CUSTOMER_SUBSCRIPTION_PAGE_SIZE = 100;

/**
 * Ends every Stripe subscription that can still charge this billing owner:
 * the tracked one and any other the customer holds. Throws when Stripe cannot
 * confirm the outcome, so a caller erasing the owner keeps the linkage and
 * retries instead of leaving a subscription billing nobody.
 */
export async function cancelLiveStripeSubscriptionsNow(owner: {
  subscriptionReference: string | null;
  customerReference: string | null;
}): Promise<string[]> {
  const references = new Set<string>();
  if (isStripeSubscriptionId(owner.subscriptionReference)) {
    references.add(owner.subscriptionReference);
  }
  if (isStripeCustomerId(owner.customerReference)) {
    const stripe = getStripeClient();
    try {
      for await (const subscription of stripe.subscriptions.list({
        customer: owner.customerReference,
        status: 'all',
        limit: CUSTOMER_SUBSCRIPTION_PAGE_SIZE,
      })) {
        if (!ENDED_SUBSCRIPTION_STATUSES.has(subscription.status)) {
          references.add(subscription.id);
        }
      }
    } catch (error) {
      if (!isStripeResourceMissing(error)) throw error;
    }
  }
  const canceled: string[] = [];
  for (const reference of references) {
    if (await cancelStripeSubscriptionNow(reference)) canceled.push(reference);
  }
  return canceled;
}

export const ACCOUNT_DELETION_RENEWAL_METADATA_KEY = 'account_deletion_stopped_renewal';
export const ACCOUNT_SUSPENSION_RENEWAL_METADATA_KEY = 'account_suspension_stopped_renewal';
const ACCOUNT_SUSPENSION_REMOVED_CHANGE_METADATA_KEY = 'account_suspension_removed_change';

export type AccountDeletionRenewalStop =
  | { outcome: 'stopped'; canceledAt: string | null }
  | { outcome: 'not_renewing' }
  | { outcome: 'ended' }
  | { outcome: 'scheduled_change' };

/**
 * Sets a renewing subscription to end at its period end and tags it with the
 * deletion deadline, so undoing that one deletion can tell the renewal was
 * turned off by it and not by the customer.
 */
export async function stopStripeRenewalForAccountDeletion(
  subscriptionReference: string,
  deletionScheduledFor: string,
): Promise<AccountDeletionRenewalStop> {
  const stripe = getStripeClient();
  let subscription: Stripe.Subscription;
  try {
    subscription = await stripe.subscriptions.retrieve(subscriptionReference);
  } catch (error) {
    if (isStripeResourceMissing(error)) return { outcome: 'ended' };
    throw error;
  }
  if (ENDED_SUBSCRIPTION_STATUSES.has(subscription.status)) return { outcome: 'ended' };
  if (subscription.cancel_at_period_end || subscription.cancel_at) {
    return { outcome: 'not_renewing' };
  }
  const scheduleClear = await releaseFinishedSchedule(
    stripe,
    subscription,
    `account-deletion-release:${subscription.id}:${deletionScheduledFor}`,
  );
  if (!scheduleClear) return { outcome: 'scheduled_change' };
  const updated = await stripe.subscriptions.update(
    subscription.id,
    {
      cancel_at_period_end: true,
      metadata: { [ACCOUNT_DELETION_RENEWAL_METADATA_KEY]: deletionScheduledFor },
    },
    { idempotencyKey: `account-deletion-stop-renewal:${subscription.id}:${deletionScheduledFor}` },
  );
  return {
    outcome: 'stopped',
    canceledAt: updated.canceled_at ? new Date(updated.canceled_at * 1000).toISOString() : null,
  };
}

const UNPAID_SUBSCRIPTION_STATUSES: ReadonlySet<string> = new Set(['past_due', 'unpaid']);

export interface SuspensionRenewalStop {
  /** `still_renewing`: the scheduled change is gone, but Stripe did not take the cancellation. */
  outcome: 'stopped' | 'still_renewing' | 'not_renewing' | 'ended';
  changeRemoved: boolean;
  /** The current period is unpaid, and Stripe no longer retries its payment. */
  retriesStopped: boolean;
  canceledAt: string | null;
}

async function retrieveSubscription(
  stripe: Stripe,
  subscriptionReference: string,
): Promise<Stripe.Subscription | null> {
  try {
    return await stripe.subscriptions.retrieve(subscriptionReference);
  } catch (error) {
    if (isStripeResourceMissing(error)) return null;
    throw error;
  }
}

/** Ending a subscription at its period end leaves the invoice already open to be retried. */
async function stopInvoiceRetries(
  stripe: Stripe,
  subscriptionReference: string,
  actionReference: string,
): Promise<void> {
  for await (const invoice of stripe.invoices.list({
    subscription: subscriptionReference,
    status: 'open',
    limit: CUSTOMER_SUBSCRIPTION_PAGE_SIZE,
  })) {
    if (invoice.auto_advance === false) continue;
    await stripe.invoices.update(
      invoice.id,
      { auto_advance: false },
      { idempotencyKey: `account-suspension-stop-retries:${invoice.id}:${actionReference}` },
    );
  }
}

/**
 * Sets a renewing subscription to end at its period end because its owner can no
 * longer reach billing. A plan change still to come is removed, or it would keep
 * the subscription renewing; the tag is then left out, so reactivating the
 * account never renews the plan the customer had chosen to leave. The removal is
 * marked before it happens, so a second try still knows of it.
 */
export async function stopStripeRenewalForSuspension(
  subscriptionReference: string,
  actionReference: string,
  dropEarlierTag: boolean,
): Promise<SuspensionRenewalStop> {
  const stripe = getStripeClient();
  const subscription = await retrieveSubscription(stripe, subscriptionReference);
  if (!subscription || ENDED_SUBSCRIPTION_STATUSES.has(subscription.status)) {
    return { outcome: 'ended', changeRemoved: false, retriesStopped: false, canceledAt: null };
  }
  const retriesStopped = UNPAID_SUBSCRIPTION_STATUSES.has(subscription.status);
  if (retriesStopped) await stopInvoiceRetries(stripe, subscription.id, actionReference);
  if (subscription.cancel_at_period_end || subscription.cancel_at) {
    if (dropEarlierTag && subscription.metadata?.[ACCOUNT_SUSPENSION_RENEWAL_METADATA_KEY]) {
      await stripe.subscriptions.update(
        subscription.id,
        { metadata: { [ACCOUNT_SUSPENSION_RENEWAL_METADATA_KEY]: '' } },
        { idempotencyKey: `account-suspension-drop-tag:${subscription.id}:${actionReference}` },
      );
    }
    return { outcome: 'not_renewing', changeRemoved: false, retriesStopped, canceledAt: null };
  }
  const releaseKey = `account-suspension-release:${subscription.id}:${actionReference}`;
  const scheduleClear = await releaseFinishedSchedule(stripe, subscription, releaseKey);
  const scheduleReference = referenceOf(subscription.schedule);
  if (!scheduleClear && scheduleReference) {
    await stripe.subscriptions.update(
      subscription.id,
      { metadata: { [ACCOUNT_SUSPENSION_REMOVED_CHANGE_METADATA_KEY]: actionReference } },
      { idempotencyKey: `account-suspension-mark-change:${subscription.id}:${actionReference}` },
    );
    await stripe.subscriptionSchedules.release(
      scheduleReference,
      {},
      { idempotencyKey: releaseKey },
    );
  }
  const changeRemoved =
    !scheduleClear || !!subscription.metadata?.[ACCOUNT_SUSPENSION_REMOVED_CHANGE_METADATA_KEY];
  let updated: Stripe.Subscription;
  try {
    updated = await stripe.subscriptions.update(
      subscription.id,
      {
        cancel_at_period_end: true,
        metadata: changeRemoved
          ? { [ACCOUNT_SUSPENSION_REMOVED_CHANGE_METADATA_KEY]: '' }
          : { [ACCOUNT_SUSPENSION_RENEWAL_METADATA_KEY]: actionReference },
      },
      { idempotencyKey: `account-suspension-stop-renewal:${subscription.id}:${actionReference}` },
    );
  } catch (error) {
    if (!changeRemoved) throw error;
    logger.error(
      { error, subscriptionReference },
      'A suspension removed a scheduled plan change, but the renewal could not be stopped',
    );
    return { outcome: 'still_renewing', changeRemoved, retriesStopped, canceledAt: null };
  }
  return {
    outcome: 'stopped',
    changeRemoved,
    retriesStopped,
    canceledAt: normalizeProviderTimestamp(updated.canceled_at)?.toISOString() ?? null,
  };
}

export interface SuspensionRenewalRestore {
  /** `ends`: the suspension had removed the change the customer chose, so the plan ends instead. */
  outcome: 'restored' | 'ends' | 'unchanged';
  unpaid: boolean;
  canceledAt: string | null;
}

export async function restoreStripeRenewalAfterSuspension(
  subscriptionReference: string,
  actionReference: string,
): Promise<SuspensionRenewalRestore> {
  const stripe = getStripeClient();
  const subscription = await retrieveSubscription(stripe, subscriptionReference);
  if (!subscription) return { outcome: 'unchanged', unpaid: false, canceledAt: null };
  const unpaid = UNPAID_SUBSCRIPTION_STATUSES.has(subscription.status);
  if (subscription.metadata?.[ACCOUNT_SUSPENSION_REMOVED_CHANGE_METADATA_KEY]) {
    const ends =
      !ENDED_SUBSCRIPTION_STATUSES.has(subscription.status) &&
      !subscription.schedule &&
      !subscription.cancel_at_period_end &&
      !subscription.cancel_at;
    const updated = await stripe.subscriptions.update(
      subscription.id,
      {
        ...(ends ? { cancel_at_period_end: true } : {}),
        metadata: { [ACCOUNT_SUSPENSION_REMOVED_CHANGE_METADATA_KEY]: '' },
      },
      { idempotencyKey: `account-suspension-end-plan:${subscription.id}:${actionReference}` },
    );
    return {
      outcome: ends ? 'ends' : 'unchanged',
      unpaid,
      canceledAt: normalizeProviderTimestamp(updated.canceled_at)?.toISOString() ?? null,
    };
  }
  return {
    outcome: await restoreTaggedRenewal(
      stripe,
      subscription,
      ACCOUNT_SUSPENSION_RENEWAL_METADATA_KEY,
      () => true,
      `account-suspension-restore-renewal:${subscriptionReference}:${actionReference}`,
    ),
    unpaid,
    canceledAt: null,
  };
}

/**
 * Turns renewal back on only when the subscription still carries the tag left
 * by the deletion being undone. Any other cancellation is the customer's and
 * stays as it is.
 */
export async function restoreStripeRenewalAfterAccountDeletion(
  subscriptionReference: string,
  deletionScheduledFor: string,
): Promise<'restored' | 'unchanged'> {
  const expected = Date.parse(deletionScheduledFor);
  const stripe = getStripeClient();
  const subscription = await retrieveSubscription(stripe, subscriptionReference);
  if (!subscription) return 'unchanged';
  return restoreTaggedRenewal(
    stripe,
    subscription,
    ACCOUNT_DELETION_RENEWAL_METADATA_KEY,
    (tag) => Number.isFinite(expected) && Date.parse(tag) === expected,
    `account-deletion-restore-renewal:${subscriptionReference}:${deletionScheduledFor}`,
  );
}

async function restoreTaggedRenewal(
  stripe: Stripe,
  subscription: Stripe.Subscription,
  metadataKey: string,
  isOurs: (tag: string) => boolean,
  idempotencyKey: string,
): Promise<'restored' | 'unchanged'> {
  const tag = subscription.metadata?.[metadataKey];
  if (!tag || !isOurs(tag)) return 'unchanged';
  const restore =
    !ENDED_SUBSCRIPTION_STATUSES.has(subscription.status) &&
    subscription.cancel_at_period_end === true;
  await stripe.subscriptions.update(
    subscription.id,
    {
      ...(restore ? { cancel_at_period_end: false } : {}),
      metadata: { [metadataKey]: '' },
    },
    { idempotencyKey },
  );
  return restore ? 'restored' : 'unchanged';
}

export const stripePaymentProvider: PollablePaymentProvider = {
  id: PROVIDER_ID,
  capabilities: CAPABILITIES,

  async verifyPurchase(input: PurchaseVerificationInput): Promise<NormalizedPurchase> {
    if (!isStripeCheckoutSessionId(input.reference)) {
      throw new Error('A Stripe checkout session reference is required.');
    }
    const session = await getStripeClient().checkout.sessions.retrieve(input.reference);
    return normalizeStripeCheckoutSession(session);
  },

  async readSubscription(reference: string): Promise<NormalizedSubscription | null> {
    if (!isStripeSubscriptionId(reference)) return null;
    const stripe = getStripeClientOrNull();
    if (!stripe) return null;
    const subscription = await stripe.subscriptions.retrieve(reference);
    return normalizeStripeSubscription(subscription);
  },
};

const PAYMENT_HISTORY_LIMIT = 100;

const REFUND_STATUS: Readonly<Record<string, RefundStatus>> = {
  pending: 'processing',
  requires_action: 'action_required',
  succeeded: 'refunded',
  failed: 'failed',
  canceled: 'canceled',
};

export interface PaymentHistory {
  receipts: TopUpReceipt[];
  refunds: BillingRefund[];
}

function isoFromSeconds(seconds: number): string {
  return new Date(seconds * 1000).toISOString();
}

function topUpCredits(metadata: Stripe.Metadata | null | undefined): number | null {
  const credits = Number(metadata?.['top_up_units']);
  return Number.isSafeInteger(credits) && credits > 0 ? credits : null;
}

function isTopUp(paymentIntent: Stripe.PaymentIntent): boolean {
  return paymentIntent.metadata?.[PAYMENT_TYPE_METADATA_KEY] === TOP_UP_PAYMENT_TYPE;
}

function chargeOf(paymentIntent: Stripe.PaymentIntent): Stripe.Charge | null {
  const charge = paymentIntent.latest_charge;
  return charge && typeof charge !== 'string' ? charge : null;
}

function receiptStatusOf(
  paymentIntent: Stripe.PaymentIntent,
  charge: Stripe.Charge | null,
): TopUpReceiptStatus | null {
  if (paymentIntent.status === 'processing') return 'processing';
  if (paymentIntent.status !== 'succeeded') return null;
  if (charge?.refunded) return 'refunded';
  return charge && charge.amount_refunded > 0 ? 'partially_refunded' : 'paid';
}

function receiptOf(paymentIntent: Stripe.PaymentIntent): TopUpReceipt | null {
  const charge = chargeOf(paymentIntent);
  const status = receiptStatusOf(paymentIntent, charge);
  if (!status) return null;
  return {
    id: paymentIntent.id,
    createdAt: isoFromSeconds(paymentIntent.created),
    credits: topUpCredits(paymentIntent.metadata),
    amountCents: charge?.amount ?? paymentIntent.amount,
    refundedCents: charge?.amount_refunded ?? 0,
    currency: paymentIntent.currency,
    status,
    autoReload: paymentIntent.metadata?.['auto_reload'] === 'true',
    receiptUrl: charge?.receipt_url ?? null,
  };
}

function refundsOf(paymentIntent: Stripe.PaymentIntent): BillingRefund[] {
  const charge = chargeOf(paymentIntent);
  if (!charge) return [];
  const topUp = isTopUp(paymentIntent);
  return (charge.refunds?.data ?? []).flatMap((refund) => {
    const status = refund.status ? REFUND_STATUS[refund.status] : undefined;
    if (!status) return [];
    return [
      {
        id: refund.id,
        createdAt: isoFromSeconds(refund.created),
        amountCents: refund.amount,
        currency: refund.currency,
        status,
        kind: topUp ? 'top_up' : 'plan',
        credits: topUp ? topUpCredits(paymentIntent.metadata) : null,
        paymentCreatedAt: isoFromSeconds(charge.created),
        receiptUrl: charge.receipt_url ?? null,
      },
    ];
  });
}

export async function readPaymentHistory(
  stripe: Stripe,
  customerId: string,
): Promise<PaymentHistory> {
  const page = await stripe.paymentIntents.list({
    customer: customerId,
    limit: PAYMENT_HISTORY_LIMIT,
    expand: ['data.latest_charge.refunds'],
  });

  return {
    receipts: page.data
      .filter(isTopUp)
      .map(receiptOf)
      .filter((receipt): receipt is TopUpReceipt => receipt !== null),
    refunds: page.data
      .flatMap(refundsOf)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt)),
  };
}
