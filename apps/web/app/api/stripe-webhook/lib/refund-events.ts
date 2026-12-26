import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { ENDED_STRIPE_SUBSCRIPTION_STATUSES } from './subscription-status';
import { topUpChargedCents } from '@agiworkforce/types';

import { logger } from '@/lib/logger';
import { releasePurchaseHolds } from '@/lib/services/credit-purchase-service';
import {
  endPlanCreditPeriod,
  lockCreditAccount,
  openPrepaidCreditPeriod,
} from '@/lib/services/prepaid-credit-service';
import { recordAuditEvent } from '@/lib/security-audit';
import { MICROUSD_PER_LEDGER_CENT } from '@/lib/server/managed-usage-policy';
import {
  CHARGE_REFUND_LEDGER_DESCRIPTION_PREFIX,
  REFUND_REQUEST_METADATA_KEY,
} from '@/lib/server/payments/domain';
import type { Stripe } from '@/lib/stripe-types';
import { duplicateRefundAmount, STRIPE_PAGE_SIZE } from './duplicate-subscription-settlement';
import { isStripeResourceMissing, isStripeSubscriptionId } from '@/lib/server/stripe-resource-ids';
import { retrieveStripeRefund } from '@/lib/server/payments/stripe-provider';
import { reconcileProviderRefundIn } from '@/lib/services/billing-refund-service';
import { postProviderRefundUpdateIn } from '@/lib/support/actions/refund';
import { dispatchSupportNotificationsAfterResponse } from '@/lib/support/notifications/after-response';
import { stripeIdOf } from './stripe-ref';

interface PlanPeriod {
  subscription_id: string;
  stripe_subscription_id: string | null;
  plan_tier: string | null;
  current_period_start: string | Date | null;
  current_period_end: string | Date | null;
}

function isFullyRefunded(charge: Stripe.Charge): boolean {
  return charge.refunded === true || (charge.amount > 0 && charge.amount_refunded >= charge.amount);
}

function proportionOf(totalMicrousd: number, charge: Stripe.Charge): number {
  if (isFullyRefunded(charge)) return totalMicrousd;
  if (charge.amount <= 0) return 0;
  return Math.floor((totalMicrousd * charge.amount_refunded) / charge.amount);
}

function seconds(value: string | Date | null): number | null {
  if (value === null) return null;
  const time = new Date(value).getTime();
  return Number.isFinite(time) ? Math.floor(time / 1000) : null;
}

async function lockChargeRefundReconciliation(
  db: DatabaseAdapter,
  userId: string,
  description: string,
): Promise<void> {
  await lockCreditAccount(db, userId);
  await db.execute(
    `select pg_advisory_xact_lock(hashtextextended('agi:charge-refund-reconciliation:' || $1 || ':' || $2, 0))`,
    [userId, description],
  );
}

async function alreadyRevokedMicrousd(
  db: DatabaseAdapter,
  userId: string,
  description: string,
): Promise<number> {
  const [row] = await db.query<{ revoked: string | number | null }>(
    `select coalesce(sum(-amount_microusd), 0) as revoked
       from credit_transactions
      where user_id = $1 and transaction_type = 'refund' and description = $2`,
    [userId, description],
  );
  const revoked = Number(row?.revoked ?? 0);
  return Number.isFinite(revoked) ? revoked : 0;
}

/**
 * What earlier deliveries of this refund really took from a balance. A refund
 * that came before its purchase was credited is recorded in full and may have
 * found less, or nothing, to take.
 */
async function balanceTakenMicrousd(
  db: DatabaseAdapter,
  userId: string,
  description: string,
): Promise<number> {
  const [row] = await db.query<{ taken: string | number | null }>(
    `select coalesce(sum((metadata->>'balance_revoked_microusd')::bigint), 0) as taken
       from public.credit_transactions
      where user_id = $1 and transaction_type = 'refund' and description = $2`,
    [userId, description],
  );
  const taken = Number(row?.taken ?? 0);
  return Number.isFinite(taken) ? taken : 0;
}

/**
 * Invoices that bill the period itself. A mid-cycle proration (upgrade, added
 * seats) also ends on the stored period end, but refunding it returns a part of
 * the period, not the plan.
 */
const BASE_PERIOD_BILLING_REASONS: ReadonlySet<string> = new Set([
  'subscription_create',
  'subscription_cycle',
]);

async function currentPlanAllocation(
  stripe: Stripe,
  charge: Stripe.Charge,
  period: PlanPeriod,
): Promise<{
  amount: number;
  /** Every kept invoice is the period's own subscription_create or subscription_cycle invoice. */
  basePeriodInvoices: boolean;
  other: { id: string; amount: number; subscription: string | null }[];
} | null> {
  const periodEnd = seconds(period.current_period_end);
  const periodStart = seconds(period.current_period_start);
  if (periodEnd === null || periodStart === null) return null;
  if (
    !period.stripe_subscription_id ||
    !stripeIdOf(charge.customer) ||
    !Number.isSafeInteger(charge.amount) ||
    charge.amount <= 0
  )
    throw new Error('Plan refund charge allocation is invalid');
  const paymentIntentId = stripeIdOf(charge.payment_intent);
  if (!paymentIntentId) throw new Error('Plan refund has no verifiable invoice-payment mapping');
  const payments = await stripe.invoicePayments.list({
    payment: { type: 'payment_intent', payment_intent: paymentIntentId },
    status: 'paid',
    limit: STRIPE_PAGE_SIZE,
    expand: ['data.invoice'],
  });
  if (payments.has_more || payments.data.length === 0)
    throw new Error('Plan refund invoice-payment mapping is incomplete');
  let amount = 0;
  let total = 0;
  const other: { id: string; amount: number; subscription: string | null }[] = [];
  const seen = new Set<string>();
  const currentInvoices = new Map<string, { invoice: Stripe.Invoice; amount: number }>();
  for (const payment of payments.data) {
    const invoice = payment.invoice;
    const paid = payment.amount_paid;
    if (
      payment.status !== 'paid' ||
      payment.payment.type !== 'payment_intent' ||
      stripeIdOf(payment.payment.payment_intent) !== paymentIntentId ||
      seen.has(payment.id) ||
      !payment.id ||
      paid === null ||
      !Number.isSafeInteger(paid) ||
      paid <= 0 ||
      !invoice ||
      typeof invoice === 'string' ||
      invoice.deleted ||
      stripeIdOf(invoice.customer) !== stripeIdOf(charge.customer) ||
      invoice.lines.has_more ||
      invoice.lines.data.length === 0
    ) {
      throw new Error('Plan refund invoice allocation cannot be verified');
    }
    seen.add(payment.id);
    total += paid;
    const subscription = stripeIdOf(invoice.parent?.subscription_details?.subscription);
    const current =
      subscription === period.stripe_subscription_id &&
      Math.max(...invoice.lines.data.map((line) => line.period.end)) === periodEnd;
    if (current) {
      amount += paid;
      const recorded = currentInvoices.get(invoice.id);
      currentInvoices.set(invoice.id, { invoice, amount: (recorded?.amount ?? 0) + paid });
    } else other.push({ id: payment.id, amount: paid, subscription });
  }
  if (!Number.isSafeInteger(total) || total !== charge.amount || !Number.isSafeInteger(amount))
    throw new Error('Invoice allocations do not match the signed charge amount');
  for (const { invoice, amount: invoiceAllocation } of currentInvoices.values()) {
    if (
      invoice.status !== 'paid' ||
      invoice.amount_remaining !== 0 ||
      !Number.isSafeInteger(invoice.amount_paid) ||
      invoice.amount_paid <= 0 ||
      !Number.isSafeInteger(invoiceAllocation) ||
      invoiceAllocation !== invoice.amount_paid
    ) {
      throw new Error('Kept invoice requires complete settled payment attribution');
    }
  }
  const basePeriodInvoices = [...currentInvoices.values()].every(({ invoice }) =>
    BASE_PERIOD_BILLING_REASONS.has(invoice.billing_reason ?? ''),
  );
  return amount > 0 ? { amount, basePeriodInvoices, other } : null;
}

async function revokeTopUpRefund(
  db: DatabaseAdapter,
  userId: string,
  charge: Stripe.Charge,
  description: string,
  alreadyTaken: typeof alreadyRevokedMicrousd,
): Promise<number> {
  const purchasedCents = Number(charge.metadata?.['credit_amount_cents']);
  const chargedCents = topUpChargedCents({
    conversion: charge.metadata?.['conversion'],
    amountCents: purchasedCents,
    units: Number(charge.metadata?.['top_up_units']),
    priceCents: Number(charge.metadata?.['price_cents']),
    amountUsd: Number(charge.metadata?.['amount_usd']),
    autoReload: charge.metadata?.['auto_reload'] === 'true',
  });
  if (chargedCents === null || charge.amount < chargedCents) {
    throw new Error(`Invalid credit top-up refund metadata for Charge ${charge.id}`);
  }

  await lockChargeRefundReconciliation(db, userId, description);
  const target = proportionOf(purchasedCents * MICROUSD_PER_LEDGER_CENT, charge);
  const delta = target - (await alreadyTaken(db, userId, description));
  if (delta <= 0) return 0;
  await db.execute('select handle_top_up_refund_microusd($1, $2, $3)', [
    userId,
    delta,
    description,
  ]);
  return delta;
}

/**
 * Takes back what a refund of this purchase returned, once however often it is
 * asked. `justCredited` is a purchase credited a moment ago, after its refund:
 * nothing of it was spent, so whatever the refund did not find is taken now.
 */
export async function reconcileTopUpRefund(
  db: DatabaseAdapter,
  userId: string,
  charge: Stripe.Charge,
  options: { justCredited?: boolean } = {},
): Promise<number> {
  // A refund can come before the first purchase is credited. Without a period the
  // ledger would keep no trace of it, and the purchase would then be given in full.
  await openPrepaidCreditPeriod(db, userId);
  const revokedMicrousd = await revokeTopUpRefund(
    db,
    userId,
    charge,
    `${CHARGE_REFUND_LEDGER_DESCRIPTION_PREFIX}${charge.id}`,
    options.justCredited ? balanceTakenMicrousd : alreadyRevokedMicrousd,
  );
  // The warned payment is back with its owner, so what is left was paid for by others.
  if (isFullyRefunded(charge)) await releasePurchaseHolds(db, userId, charge.id);
  return revokedMicrousd;
}

async function revokePlanRefund(
  db: DatabaseAdapter,
  userId: string,
  period: PlanPeriod,
  charge: Stripe.Charge,
  description: string,
): Promise<number> {
  await lockChargeRefundReconciliation(db, userId, description);
  const [account] = await db.query<{
    id: string;
    credits_allocated_microusd: string | number;
    top_up_allocated_microusd: string | number;
  }>(
    `select id, credits_allocated_microusd, top_up_allocated_microusd
       from token_credits
      where user_id = $1 and subscription_id = $2
      order by period_end desc
      limit 1`,
    [userId, period.subscription_id],
  );
  if (!account) return 0;

  const planAllowance = Math.max(
    0,
    Number(account.credits_allocated_microusd) - Number(account.top_up_allocated_microusd),
  );
  const target = proportionOf(planAllowance, charge);
  const delta = target - (await alreadyRevokedMicrousd(db, userId, description));
  if (delta <= 0) return 0;
  await db.execute('select revoke_plan_allowance_microusd($1, $2, $3, $4)', [
    userId,
    account.id,
    delta,
    description,
  ]);
  return delta;
}

/**
 * The same end the app's own refund flow gives a plan: the Stripe subscription
 * is canceled without proration or a final invoice. Leaving it billing would
 * charge the customer again next period for a plan the refund already took
 * away, and its next ordinary update would hand the plan back. A subscription
 * already ended in Stripe is left as it is, so a redelivery repeats nothing.
 */
async function cancelRefundedSubscription(
  stripe: Stripe,
  stripeSubscriptionId: string | null,
  charge: Stripe.Charge,
): Promise<boolean> {
  if (!isStripeSubscriptionId(stripeSubscriptionId)) return false;
  let live: Stripe.Subscription;
  try {
    live = await stripe.subscriptions.retrieve(stripeSubscriptionId);
  } catch (error) {
    if (isStripeResourceMissing(error)) return false;
    throw error;
  }
  if (ENDED_STRIPE_SUBSCRIPTION_STATUSES.has(live.status)) return false;
  try {
    await stripe.subscriptions.cancel(
      stripeSubscriptionId,
      { prorate: false, invoice_now: false },
      { idempotencyKey: `refund-cancel:${charge.id}:${stripeSubscriptionId}` },
    );
  } catch (error) {
    // A refund that ends the plan cancels the subscription itself, so it can end
    // between the read above and this call; Stripe then answers that it has no
    // such subscription, and the plan is ended all the same.
    if (isStripeResourceMissing(error)) return false;
    throw error;
  }
  return true;
}

async function endRefundedPlan(
  db: DatabaseAdapter,
  userId: string,
  stripeCustomerId: string,
  period: PlanPeriod,
  charge: Stripe.Charge,
  canceledInStripe: boolean,
): Promise<void> {
  const [current] = await db.query<{ stripe_subscription_id: string | null }>(
    `select stripe_subscription_id from subscriptions
      where stripe_customer_id = $1 limit 1 for update`,
    [stripeCustomerId],
  );
  if (current && current.stripe_subscription_id !== period.stripe_subscription_id) {
    throw new Error(
      `The plan refunded Charge ${charge.id} paid for changed while Stripe was asked; the event has to come again`,
    );
  }

  // Stored as ended, not as a hold: an ended row is never revived by a stale
  // or later ordinary subscription update (`updateSubscriptionFromStripeSubscription`).
  await db.execute(
    `update subscriptions
        set status = 'canceled', plan_tier = 'free', cancel_at_period_end = false,
            canceled_at = coalesce(canceled_at, now())
      where stripe_customer_id = $1`,
    [stripeCustomerId],
  );
  await endPlanCreditPeriod(db, userId, period.subscription_id);

  await recordAuditEvent({
    userId,
    eventType: 'plan_changed',
    endpoint: '/api/stripe-webhook',
    surface: 'stripe_webhook',
    detail: {
      resourceType: 'subscription',
      previousPlanTier: period.plan_tier ?? 'unknown',
      planTier: 'free',
      source: 'stripe_webhook',
      status: 'canceled',
      reason: 'charge_refunded',
    },
  });

  logger.warn(
    {
      userId,
      chargeId: charge.id,
      previousPlanTier: period.plan_tier ?? 'unknown',
      canceledInStripe,
    },
    'Plan ended for the fully refunded current period; its Stripe subscription is canceled so it cannot bill again',
  );
}

/**
 * The account a refunded charge paid for: the profile that holds the customer,
 * else the subscription row that does, else the account a top-up charge names
 * in the metadata this server wrote at checkout.
 */
async function resolveRefundedChargeAccount(
  db: DatabaseAdapter,
  stripeCustomerId: string,
  charge: Stripe.Charge,
): Promise<{ id: string } | null> {
  const [profile] = await db.query<{ id: string }>(
    'select id from profiles where stripe_customer_id = $1 limit 1',
    [stripeCustomerId],
  );
  if (profile?.id) return { id: profile.id };
  const [subscription] = await db.query<{ user_id: string | null }>(
    'select user_id from subscriptions where stripe_customer_id = $1 and user_id is not null limit 1',
    [stripeCustomerId],
  );
  if (subscription?.user_id) return { id: subscription.user_id };
  const namedUserId = charge.metadata?.['user_id'];
  if (!namedUserId) return null;
  const [named] = await db.query<{ id: string }>('select id from profiles where id = $1 limit 1', [
    namedUserId,
  ]);
  return named?.id ? { id: named.id } : null;
}

/**
 * Whether this app's newest refund on the charge (one carrying a refund request or
 * an operator, as only this server writes them) was made to keep the plan: its
 * end_plan metadata is anything but 'true'. A refund made outside the app (the
 * Stripe dashboard) keeps today's rule, which ends a fully refunded current period.
 */
export async function refundKeepsPlan(stripe: Stripe, charge: Stripe.Charge): Promise<boolean> {
  const snapshot = (charge as Stripe.Charge & { refunds?: Stripe.ApiList<Stripe.Refund> | null })
    .refunds;
  const refunds =
    snapshot && !snapshot.has_more
      ? snapshot.data
      : (await stripe.refunds.list({ charge: charge.id, limit: STRIPE_PAGE_SIZE })).data;
  const ours = refunds
    .filter(
      (refund) =>
        (refund.status === 'succeeded' || refund.status === 'pending') &&
        Boolean(
          refund.metadata?.[REFUND_REQUEST_METADATA_KEY] || refund.metadata?.['operator_user_id'],
        ),
    )
    .sort((a, b) => b.created - a.created);
  const newest = ours[0];
  return newest !== undefined && newest.metadata?.['end_plan'] !== 'true';
}

/**
 * Whether the account a refunded charge paid for has been erased: the user id the
 * checkout wrote on the charge or on the Stripe customer has an erasure tombstone.
 */
async function belongsToErasedAccount(
  db: DatabaseAdapter,
  stripe: Stripe,
  stripeCustomerId: string,
  charge: Stripe.Charge,
): Promise<boolean> {
  const candidates = new Set<string>();
  const fromCharge = charge.metadata?.['user_id'];
  if (fromCharge) candidates.add(fromCharge);
  try {
    const customer = await stripe.customers.retrieve(stripeCustomerId);
    const fromCustomer =
      'deleted' in customer && customer.deleted ? null : customer.metadata?.['user_id'];
    if (fromCustomer) candidates.add(fromCustomer);
  } catch (error) {
    if (!isStripeResourceMissing(error)) throw error;
  }
  if (candidates.size === 0) return false;
  const [row] = await db.query<{ user_id: string }>(
    'select user_id from public.erasure_tombstones where user_id = any($1::text[]) limit 1',
    [[...candidates]],
  );
  return Boolean(row);
}

export async function handleChargeRefunded(
  db: DatabaseAdapter,
  stripe: Stripe,
  charge: Stripe.Charge,
): Promise<void> {
  const stripeCustomerId = stripeIdOf(charge.customer);
  const isTopUp = charge.metadata?.['type'] === 'credit_topup';

  logger.info(
    {
      chargeId: charge.id,
      customerId: stripeCustomerId,
      amountRefundedCumulative: charge.amount_refunded,
      fullyRefunded: isFullyRefunded(charge),
      isTopUp,
    },
    'Processing charge refund',
  );
  if (!stripeCustomerId || charge.amount_refunded <= 0) return;

  const profile = await resolveRefundedChargeAccount(db, stripeCustomerId, charge);
  if (!profile && (await belongsToErasedAccount(db, stripe, stripeCustomerId, charge))) {
    // The account was erased: there is no balance or plan left to revoke, and
    // retrying would only fail again until Stripe gives up.
    logger.info(
      { chargeId: charge.id },
      'Refunded charge belongs to an erased account; nothing to revoke',
    );
    return;
  }
  if (!profile) {
    // Marking the event handled here would keep what the refund paid for. The
    // mapping is written by the checkout and subscription events, which can
    // land after the refund, so the event fails and Stripe delivers it again.
    throw new Error(
      `Refunded Charge ${charge.id} has no account for its customer yet; the credit is not revoked until one is found`,
    );
  }

  const description = `${CHARGE_REFUND_LEDGER_DESCRIPTION_PREFIX}${charge.id}`;
  if (isTopUp) {
    const revokedMicrousd = await reconcileTopUpRefund(db, profile.id, charge);
    logger.info(
      { userId: profile.id, chargeId: charge.id, revokedMicrousd },
      'Purchased credits revoked for refunded top-up',
    );
    return;
  }

  const [period] = await db.query<PlanPeriod>(
    `select id as subscription_id, stripe_subscription_id, plan_tier, current_period_start,
            current_period_end
       from subscriptions
      where stripe_customer_id = $1
      limit 1`,
    [stripeCustomerId],
  );
  const allocation = period ? await currentPlanAllocation(stripe, charge, period) : null;
  if (!period || !allocation) {
    logger.info(
      { userId: profile.id, chargeId: charge.id },
      'Refunded plan charge paid for an earlier period; the current period is untouched',
    );
    return;
  }

  if (
    !Number.isSafeInteger(charge.amount_refunded) ||
    charge.amount_refunded < 0 ||
    charge.amount_refunded > charge.amount
  )
    throw new Error('Charge refund amount is invalid');
  const fullyRefunded = charge.amount_refunded === charge.amount;
  const duplicateRefunded =
    !fullyRefunded && allocation.other.length > 0
      ? duplicateRefundAmount(charge, period.stripe_subscription_id, allocation.other)
      : 0;
  const keptRefunded = fullyRefunded
    ? allocation.amount
    : charge.amount_refunded - duplicateRefunded;
  if (keptRefunded < 0 || keptRefunded > allocation.amount)
    throw new Error('Refund exceeds the proven kept invoice allocation');
  const planCharge = {
    ...charge,
    amount: allocation.amount,
    amount_refunded: keptRefunded,
    refunded: keptRefunded === allocation.amount,
  };
  if (planCharge.amount_refunded === 0) return;
  if (await refundKeepsPlan(stripe, charge)) {
    // A reviewer refunded this payment and chose to keep the plan running (the desk's
    // "plan keeps running to the end of the period"): the customer keeps the plan and
    // the usage allowance it paid for, so nothing is clawed back or ended here.
    logger.info(
      { userId: profile.id, chargeId: charge.id },
      'Plan refund made with the plan kept; its allowance and the plan stay as they are',
    );
    return;
  }

  // Stripe is asked before the account is locked, so a slow answer holds up no one.
  const endsPlan = isFullyRefunded(planCharge) && allocation.basePeriodInvoices;
  const canceledInStripe = endsPlan
    ? await cancelRefundedSubscription(stripe, period.stripe_subscription_id, planCharge)
    : false;
  const revokedMicrousd = await revokePlanRefund(db, profile.id, period, planCharge, description);
  logger.info(
    { userId: profile.id, chargeId: charge.id, revokedMicrousd },
    'Plan credits revoked in proportion to the refunded share of the current period',
  );
  if (endsPlan) {
    await endRefundedPlan(db, profile.id, stripeCustomerId, period, planCharge, canceledInStripe);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * refund.created, refund.updated, refund.failed and charge.refund.updated: the
 * provider's state of a refund this app made for a refund request (named in the
 * refund's metadata). A refund that finishes later than its request was filed
 * is recorded here, and one that fails after it succeeded puts the request back
 * in front of a person; the customer's support conversation, when the request
 * came from one, is told either way. A refund with no request (an operator's
 * direct refund) changes nothing here; charge.refunded still claws back what it
 * paid for. Safe on redelivery: every write applies only from the state it expects.
 */
export async function handleRefundStateChanged(
  db: DatabaseAdapter,
  refund: Stripe.Refund,
): Promise<void> {
  if (!UUID.test(refund.metadata?.[REFUND_REQUEST_METADATA_KEY] ?? '')) return;
  // Events can arrive late and out of order, so the event's copy of the refund is
  // only a prompt: what Stripe holds now decides (as the read-back does).
  const current = await retrieveStripeRefund(refund.id);
  const requestId = current?.requestId;
  if (!current || !requestId || !UUID.test(requestId)) return;
  const reconciliation = await reconcileProviderRefundIn(db, {
    reference: current.refund.reference,
    requestId,
    chargeReference: current.chargeReference,
    status: current.refund.status,
    amountMinorUnits: current.refund.amount.minorUnits,
    failureReason: current.failureReason,
    operatorUserId: current.metadata['operator_user_id'] ?? null,
    endPlan: current.metadata['end_plan'] === 'true',
  });
  if (!reconciliation) {
    logger.warn(
      { refundId: refund.id, requestId },
      'A refund names a refund request this database does not hold for its charge',
    );
    return;
  }
  logger.info(
    {
      refundId: refund.id,
      requestId,
      providerStatus: refund.status,
      change: reconciliation.change,
    },
    'Refund request reconciled with the provider refund state',
  );
  // The event's transaction must survive a conversation write that fails, so that
  // write runs in its own savepoint and the reconciled request still commits.
  await db.query('savepoint refund_conversation_update');
  try {
    await postProviderRefundUpdateIn(db, reconciliation);
    await db.query('release savepoint refund_conversation_update');
  } catch (error) {
    await db.query('rollback to savepoint refund_conversation_update');
    // The request itself is reconciled; the conversation line is the part that failed.
    logger.error(
      { error, requestId, refundId: refund.id },
      'A provider refund update could not be posted to its support conversation',
    );
  }
  if (reconciliation.link.supportSessionId) {
    // Sends the queued email once Stripe has its answer; the daily sweep retries anything left.
    try {
      dispatchSupportNotificationsAfterResponse();
    } catch (error) {
      logger.warn({ error, requestId }, 'The refund update email waits for the outbox sweep');
    }
  }
}
