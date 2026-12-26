import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import { raiseBillingFault } from '@/lib/services/billing-fault-alert';
import type { Stripe } from '@/lib/stripe-types';
import { STRIPE_PAGE_SIZE } from './duplicate-subscription-settlement';
import { refundKeepsPlan } from './refund-events';
import { stripeIdOf } from './stripe-ref';
import { OperatorSettlesStripeEventError } from './unprocessable-event';

/** What became of a payment since it was made. */
export type PaymentStanding =
  'kept' | 'refunded_plan_kept' | 'partly_refunded' | 'refunded' | 'disputed';

async function chargeOf(
  stripe: Stripe,
  payment: Stripe.InvoicePayment.Payment,
): Promise<Stripe.Charge | null> {
  const paymentIntentId = stripeIdOf(payment.payment_intent);
  if (!paymentIntentId) {
    const chargeId = stripeIdOf(payment.charge);
    return chargeId ? stripe.charges.retrieve(chargeId) : null;
  }
  const { latest_charge: latest } = await stripe.paymentIntents.retrieve(paymentIntentId, {
    expand: ['latest_charge'],
  });
  return typeof latest === 'string' ? stripe.charges.retrieve(latest) : latest;
}

async function standingOfCharge(
  db: DatabaseAdapter,
  stripe: Stripe,
  charge: Stripe.Charge,
): Promise<PaymentStanding> {
  if (charge.disputed) {
    const [won] = await db.query<{ id: string }>(
      `select id from public.billing_disputes
        where charge_id = $1 and stripe_customer_id = $2 and outcome = 'won' limit 1`,
      [charge.id, stripeIdOf(charge.customer)],
    );
    if (!won) return 'disputed';
  }
  if (charge.amount_refunded <= 0) return 'kept';
  if (await refundKeepsPlan(stripe, charge)) return 'refunded_plan_kept';
  return charge.refunded || charge.amount_refunded >= charge.amount
    ? 'refunded'
    : 'partly_refunded';
}

const WORST_FIRST: readonly PaymentStanding[] = [
  'disputed',
  'refunded',
  'partly_refunded',
  'refunded_plan_kept',
];

interface JudgedCharge {
  charge: Stripe.Charge;
  standing: PaymentStanding;
}

async function chargesOfInvoice(
  db: DatabaseAdapter,
  stripe: Stripe,
  invoiceId: string,
): Promise<JudgedCharge[]> {
  const payments = await stripe.invoicePayments.list({
    invoice: invoiceId,
    status: 'paid',
    limit: STRIPE_PAGE_SIZE,
  });
  if (payments.has_more) throw new Error(`Invoice ${invoiceId} has more payments than are checked`);
  const judged: JudgedCharge[] = [];
  for (const { payment } of payments.data) {
    const charge = await chargeOf(stripe, payment);
    if (charge) judged.push({ charge, standing: await standingOfCharge(db, stripe, charge) });
  }
  return judged;
}

/** The charges of the payment a subscription now runs on: those of its newest paid invoice. */
async function chargesOfSubscription(
  db: DatabaseAdapter,
  stripe: Stripe,
  subscriptionId: string,
): Promise<JudgedCharge[]> {
  const paid = await stripe.invoices.list({
    subscription: subscriptionId,
    status: 'paid',
    limit: 1,
  });
  const invoiceId = paid.data[0]?.id;
  return invoiceId ? chargesOfInvoice(db, stripe, invoiceId) : [];
}

function worstStanding(judged: readonly JudgedCharge[]): PaymentStanding {
  return (
    WORST_FIRST.find((standing) => judged.some((entry) => entry.standing === standing)) ?? 'kept'
  );
}

/**
 * Whether we still hold the money of a paid invoice. An invoice stays `paid` and
 * its subscription `active` after a refund or a lost dispute, so neither answers
 * this. A payment made outside Stripe has no charge and cannot be reversed there.
 */
export async function invoicePaymentStanding(
  db: DatabaseAdapter,
  stripe: Stripe,
  invoiceId: string,
): Promise<PaymentStanding> {
  return worstStanding(await chargesOfInvoice(db, stripe, invoiceId));
}

export async function subscriptionPaymentStanding(
  db: DatabaseAdapter,
  stripe: Stripe,
  subscriptionId: string,
): Promise<PaymentStanding> {
  return worstStanding(await chargesOfSubscription(db, stripe, subscriptionId));
}

/**
 * Stops a purchase event from turning on a plan whose payment went back before
 * the event was handled. The refund or dispute found no plan to end then, and it
 * will not come again. A part refund does not end a running plan and does not stop
 * this one, but it takes back its share of the allowance: the charges it was made
 * on are returned, for `handleChargeRefunded` once the allowance exists.
 */
export async function assertPaymentStillEntitles(
  db: DatabaseAdapter,
  stripe: Stripe,
  purchase: { userId: string; subscriptionId: string },
): Promise<Stripe.Charge[]> {
  const judged = await chargesOfSubscription(db, stripe, purchase.subscriptionId);
  const standing = worstStanding(judged);
  if (standing !== 'refunded' && standing !== 'disputed') {
    return judged
      .filter((entry) => entry.standing === 'partly_refunded')
      .map((entry) => entry.charge);
  }
  logger.warn({ ...purchase, standing }, 'A plan was not turned on: its payment was returned');
  await raiseBillingFault({
    key: `returned-payment:${purchase.subscriptionId}`,
    event: 'billing_plan_payment_returned',
    summary: 'A subscription is still active although its payment was refunded or disputed',
    subject: 'a subscription is active in Stripe without its payment',
    lines: [
      `Stripe subscription: ${purchase.subscriptionId}`,
      `Account: ${purchase.userId}`,
      `The payment was ${standing}. No plan was turned on for it.`,
    ],
    nextStep:
      'Cancel the subscription in the Stripe Dashboard, or it bills the customer again at the next period.',
    detail: { stripeSubscriptionId: purchase.subscriptionId, standing },
  });
  throw new OperatorSettlesStripeEventError(
    `The payment of subscription ${purchase.subscriptionId} was ${standing} before its purchase was handled`,
  );
}
