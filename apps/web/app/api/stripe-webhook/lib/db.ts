import 'server-only';

import { NextResponse } from 'next/server';
import type Stripe from 'stripe';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { logger } from '@/lib/logger';
import {
  CREDIT_PURCHASE_DESCRIPTION_PREFIX,
  clearReportedCheckout,
  creditCardHash,
  isCreditPurchaseApplied,
  holdPurchaseOverLimit,
  purchaseWaitsToSettle,
  readSettledPayment,
} from '@/lib/services/credit-purchase-service';
import {
  holdUsageCredits,
  openPrepaidCreditPeriod,
  setUsageCreditsEnabled,
} from '@/lib/services/prepaid-credit-service';
import { createError } from '@/lib/errors';
import { SubscriptionService } from '@/lib/services/subscription-service';
import {
  resolvePlanTier,
  isValidPlanTier,
  getTierMapping,
  isPriceIdRegistered,
} from '@/lib/price-tier-mapping';
import { getSubscriptionPeriod, getSubscriptionCouponId } from '@/lib/stripe-types';
import { MICROUSD_PER_LEDGER_CENT } from '@/lib/server/managed-usage-policy';
import { CHARGE_REFUND_LEDGER_DESCRIPTION_PREFIX } from '@/lib/server/payments/domain';
import { toIsoTimestamp } from '@/lib/server/capability-limit-resets';
import { isStripeResourceMissing, isStripeSubscriptionId } from '@/lib/server/stripe-resource-ids';
import { recordAuditEvent } from '@/lib/security-audit';
import { recordNotification } from '@/lib/services/notification-service';
import {
  applySubscriptionOwnerHandoff,
  subscriptionOwnerHandoffConflictMessage,
} from '@/lib/server/subscription-owner-handoff';
import {
  BILLING_PLAN_UNRECOGNIZED_CODE,
  TOP_UP_UNITS_PER_USD,
  creditsFromMicrousd,
  isFreeBillingPlanTier,
  isEntitledSubscriptionStatus,
  isPerSeatBillingPlan,
  parseBillingPlanTier,
  purchasedCreditMetadata,
  topUpChargedCents,
} from '@agiworkforce/types';
import { describeSessionTax } from '@/lib/billing/tax-policy';
import { primarySeatLineItem } from '@/lib/billing/team-seat-items';
import { catalogVersionAtRenewal, catalogVersionSold } from '@/lib/services/plan-catalog-service';
import {
  auditUnknownStripePriceIfEnterpriseConfigured,
  resolveEnterprisePlanTier,
} from '@/lib/services/enterprise-billing-service';
import {
  buildPurchasedSeatRecord,
  persistPurchasedSeatsOnOrganization,
  resolveCheckoutSessionSeats,
  resolveSubscriptionPremiumSeats,
  resolveSubscriptionSeats,
} from './seats';
import { storedCancelAtPeriodEnd } from '@/lib/billing/stored-cancel-at-period-end';
import {
  ENDED_STRIPE_SUBSCRIPTION_STATUSES,
  toStoredSubscriptionStatus,
} from './subscription-status';
import { hasOpenDisputeHold } from './dispute-events';
import { handleChargeRefunded, reconcileTopUpRefund } from './refund-events';
import { retireDisputedPurchase } from './disputed-purchase';
import { assertBuyerNotErased } from './erased-buyer';
import { lockStripeCustomer } from './stripe-customer-lock';
import { alertRemovedPlanCharge } from '@/lib/services/billing-removed-plan-alert';
import { stripeIdOf } from './stripe-ref';
import { assertPaymentStillEntitles } from './payment-standing';
import { UnprocessableStripeEventError } from './unprocessable-event';
import { subscriptionAccessRank } from '@/lib/services/subscription-access-policy';
import {
  carriesUsageIntoUpgrade as isUsageCarryingUpgrade,
  usageCarryFitsAllowance,
} from '@/lib/billing/plan-upgrade';
import {
  cancelDuplicateSubscription,
  duplicateCollectionSnapshot,
} from './duplicate-subscription-settlement';

async function claimStripeBillingOwnership(
  db: DatabaseAdapter,
  userId: string,
  context: Record<string, unknown>,
): Promise<void> {
  const handoff = await applySubscriptionOwnerHandoff(db, userId, 'stripe');
  if (!handoff.blocked) return;
  logger.error(
    { ...context, userId, incumbents: handoff.incumbents },
    'CRITICAL: refusing to provision a Stripe subscription while another billing channel is still entitled',
  );
  throw createError.conflict(subscriptionOwnerHandoffConflictMessage(handoff));
}

const LIVE_STRIPE_SUBSCRIPTION_STATUSES: ReadonlySet<string> = new Set([
  'active',
  'trialing',
  'past_due',
]);

async function readLiveTrackedStripeSubscription(
  db: DatabaseAdapter,
  stripe: Stripe,
  userId: string,
  incomingSubscriptionId: string,
): Promise<{ tracked: Stripe.Subscription | null; differs: boolean }> {
  const [row] = await db.query<{ stripe_subscription_id: string | null }>(
    'select stripe_subscription_id from subscriptions where user_id = $1 limit 1',
    [userId],
  );
  const trackedSubscriptionId = row?.stripe_subscription_id;
  if (
    !isStripeSubscriptionId(trackedSubscriptionId) ||
    trackedSubscriptionId === incomingSubscriptionId
  ) {
    return { tracked: null, differs: false };
  }
  try {
    const tracked = await stripe.subscriptions.retrieve(trackedSubscriptionId);
    return {
      tracked: LIVE_STRIPE_SUBSCRIPTION_STATUSES.has(tracked.status) ? tracked : null,
      differs: true,
    };
  } catch (error) {
    if (isStripeResourceMissing(error)) return { tracked: null, differs: true };
    throw error;
  }
}

async function settleDuplicateStripeSubscription(
  db: DatabaseAdapter,
  stripe: Stripe,
  userId: string,
  incomingSubscriptionId: string,
): Promise<boolean> {
  await db.execute(
    `select pg_advisory_xact_lock(hashtextextended('agi:stripe-subscription-owner:' || $1, 0))`,
    [userId],
  );
  const trackedState = await readLiveTrackedStripeSubscription(
    db,
    stripe,
    userId,
    incomingSubscriptionId,
  );
  if (!trackedState.differs) return false;

  const incoming = await stripe.subscriptions.retrieve(incomingSubscriptionId);
  const snapshot = duplicateCollectionSnapshot(incoming);
  const tracked = trackedState.tracked;
  if (!tracked && !snapshot) return false;
  const context = {
    userId,
    trackedSubscriptionId: snapshot?.kept ?? tracked?.id,
    incomingSubscriptionId,
    incomingStatus: incoming.status,
  };
  if (
    !snapshot &&
    (await resolveEnterprisePlanTier(stripe, incoming.items.data[0]?.price ?? null))
  ) {
    logger.error(
      context,
      'An enterprise subscription replaces a live self-serve subscription; cancel the self-serve subscription in Stripe',
    );
    return false;
  }
  if (!snapshot && !LIVE_STRIPE_SUBSCRIPTION_STATUSES.has(incoming.status)) {
    logger.warn(
      context,
      'Ignoring a Stripe subscription that is not live while the account keeps a live one',
    );
    return true;
  }

  const refundedPayments = await cancelDuplicateSubscription(stripe, incoming, tracked);
  logger.error(
    { ...context, refundedPayments },
    'Canceled a duplicate Stripe subscription; the account keeps the subscription it already had',
  );

  await recordAuditEvent({
    userId,
    eventType: 'plan_changed',
    outcome: 'denied',
    severity: 'warning',
    endpoint: '/api/stripe-webhook',
    surface: 'stripe_webhook',
    detail: {
      resourceType: 'subscription',
      resourceId: incoming.id,
      source: 'stripe_webhook',
      status: 'canceled',
      reason: 'duplicate_subscription',
      count: refundedPayments,
    },
  });
  await recordNotification(db, {
    userId,
    category: 'billing',
    severity: 'warning',
    title: 'We canceled a duplicate subscription',
    message:
      refundedPayments > 0
        ? 'A second checkout started a subscription this account already has. We canceled it and refunded its payment. Your plan is unchanged.'
        : 'A second checkout started a subscription this account already has. We canceled it before it charged you. Your plan is unchanged.',
    target: { kind: 'settings', id: 'billing' },
    dedupeKey: `duplicate-subscription:${incoming.id}`,
  });
  return true;
}

/**
 * Creates the profile row a subscription needs, with the id only. The Stripe
 * customer's email is whatever the buyer typed or the identity provider held
 * unverified, while `profiles.email` is read as a verified identity by SCIM
 * linking, invitation acceptance and invited-artifact access, so it is written
 * only from a verified identity-provider address (`backfillProfileFromUpstream`).
 */
export async function ensureProfileExists(db: DatabaseAdapter, userId: string): Promise<void> {
  const existing = await db
    .query<{ id: string }>('select id from profiles where id = $1 limit 1', [userId])
    .catch((fetchError: unknown) => {
      logger.error({ error: fetchError, userId }, 'Error checking for existing profile');
      throw fetchError;
    });

  if (existing.length === 0) {
    logger.info({ userId }, 'Creating missing profile for user in webhook');
    await db
      .execute('insert into profiles (id) values ($1) on conflict (id) do nothing', [userId])
      .catch((insertError: unknown) => {
        const pgCode = (insertError as { code?: string })?.code;
        if (pgCode !== '23505') {
          logger.error({ error: insertError, userId }, 'Failed to create profile');
          throw insertError;
        }
        logger.info({ userId }, 'Profile already exists (concurrent creation)');
      });
    logger.info({ userId }, 'Profile created successfully in webhook');
  }
}

export async function handleCreditTopUp(
  db: DatabaseAdapter,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
): Promise<void> {
  const userId = session.metadata?.['user_id'];
  const creditAmountCents = parseInt(session.metadata?.['credit_amount_cents'] || '0', 10);
  const topUpUnits = parseInt(session.metadata?.['top_up_units'] || '0', 10);
  const purchase = {
    conversion: session.metadata?.['conversion'],
    amountCents: creditAmountCents,
    units: topUpUnits,
    priceCents: parseInt(session.metadata?.['price_cents'] || '0', 10),
    amountUsd: parseInt(session.metadata?.['amount_usd'] || '0', 10),
    autoReload: session.metadata?.['auto_reload'] === 'true',
  };
  const chargedCents = topUpChargedCents(purchase);

  if (!userId || chargedCents === null) {
    logger.error(
      { sessionId: session.id, userId, creditAmountCents, topUpUnits },
      'Invalid required metadata for credit top-up',
    );
    throw new Error('Invalid credit top-up metadata');
  }

  if (session.currency !== 'usd' || session.amount_subtotal !== chargedCents) {
    throw new Error('Credit top-up session amount or currency does not match its purchase');
  }

  if (await isCreditPurchaseApplied(db, userId, session.id)) {
    await clearReportedCheckout(db, session);
    logger.info({ sessionId: session.id, userId }, 'Credit top-up was already applied');
    return;
  }

  await assertBuyerNotErased(db, {
    userId,
    paymentReference: stripeIdOf(session.payment_intent) ?? session.id,
    amountCents: session.amount_total ?? chargedCents,
    currency: session.currency,
  });

  let charge: Stripe.Charge | null = null;
  if (session.payment_intent) {
    const paymentIntentId =
      typeof session.payment_intent === 'string'
        ? session.payment_intent
        : session.payment_intent.id;

    const paymentIntent = await stripe.paymentIntents.retrieve(paymentIntentId, {
      expand: ['latest_charge'],
    });
    if (typeof paymentIntent.latest_charge === 'object') charge = paymentIntent.latest_charge;

    if (paymentIntent.status !== 'succeeded') {
      logger.error(
        { sessionId: session.id, paymentIntentId, status: paymentIntent.status },
        'Credit top-up: PaymentIntent has not succeeded',
      );
      throw new Error(
        `PaymentIntent ${paymentIntentId} has status ${paymentIntent.status}, expected succeeded`,
      );
    }

    if (
      paymentIntent.currency !== 'usd' ||
      typeof session.amount_total !== 'number' ||
      paymentIntent.amount_received !== session.amount_total
    ) {
      logger.error(
        {
          sessionId: session.id,
          userId,
          paymentIntentId,
          purchasedBalanceAmount: creditAmountCents,
          checkoutTotal: session.amount_total,
          actualAmountReceived: paymentIntent.amount_received,
        },
        'SECURITY: Credit top-up amount mismatch - metadata does not match PaymentIntent amount_received',
      );
      throw new Error(`Credit top-up payment mismatch for Checkout Session ${session.id}`);
    }

    logger.info(
      {
        sessionId: session.id,
        userId,
        paymentIntentId,
        purchasedBalanceAmount: creditAmountCents,
        chargedTotal: session.amount_total,
      },
      'Credit top-up: PaymentIntent amount verified successfully',
    );
  } else {
    logger.error(
      { sessionId: session.id, userId },
      'SECURITY: Credit top-up session has no payment_intent - cannot verify payment',
    );
    throw new Error('Credit top-up session missing payment_intent');
  }

  logger.info(
    { sessionId: session.id, userId, creditAmountCents, topUpUnits },
    'Processing credit top-up purchase',
  );

  const taxOutcome = describeSessionTax(session);
  const taxLog = {
    sessionId: session.id,
    userId,
    taxStatus: taxOutcome.status,
    taxAmountMinor: taxOutcome.taxAmountMinor,
    taxIdTypes: taxOutcome.taxIdTypes,
  };
  if (taxOutcome.calculated) {
    logger.info(taxLog, 'Credit top-up tax calculated by Stripe Tax');
  } else {
    logger.error(
      taxLog,
      'TAX NOT COLLECTED: Stripe did not calculate tax for a completed credit top-up',
    );
  }

  const settledBuyer = await readSettledPayment(stripe, stripeIdOf(session.customer));
  await grantCreditTopUp(db, {
    userId,
    creditAmountCents,
    chargedCents,
    chargedCurrency: session.currency,
    receiptId: session.id,
    purchaseCountry: session.customer_details?.address?.country ?? null,
    chargeId: charge?.id ?? null,
    cardHash: creditCardHash(charge?.payment_method_details?.card?.fingerprint),
    settledBuyer,
  });
  if (charge) await assertChargeUnmoved(db, userId, charge);
  await clearReportedCheckout(db, session);
  // A purchase made without a plan turns credits on, which its screen says.
  if (session.metadata?.['turns_on_usage_credits'] === 'true') {
    await setUsageCreditsEnabled(db, userId, true);
  }
  if (charge) await applyEarlierChargeEvents(db, userId, charge);
}

/**
 * The charge was read before the account was locked. A refund or a dispute that
 * was booked since then found no purchase to act on and is not in that reading,
 * so the event fails and is delivered again with the charge as it is by then.
 */
async function assertChargeUnmoved(
  db: DatabaseAdapter,
  userId: string,
  charge: Stripe.Charge,
): Promise<void> {
  const [booked] = await db.query<{ refunded: boolean; disputed: boolean }>(
    `select exists (
              select 1 from public.credit_transactions
               where user_id = $1 and transaction_type = 'refund' and description = $2
            ) as refunded,
            exists (select 1 from public.billing_disputes where charge_id = $3) as disputed`,
    [userId, `${CHARGE_REFUND_LEDGER_DESCRIPTION_PREFIX}${charge.id}`, charge.id],
  );
  if (
    (booked?.refunded === true && charge.amount_refunded <= 0) ||
    (booked?.disputed === true && !charge.disputed)
  ) {
    throw new Error(
      `Charge ${charge.id} was refunded or disputed while it was being credited; the event has to come again`,
    );
  }
}

/**
 * Stripe does not deliver events in order. A refund or a dispute that came
 * before the purchase was credited found nothing to take back, so it is applied
 * now, or the person would keep both the money and the credits.
 */
async function applyEarlierChargeEvents(
  db: DatabaseAdapter,
  userId: string,
  charge: Stripe.Charge,
): Promise<void> {
  if (charge.amount_refunded > 0) {
    await reconcileTopUpRefund(db, userId, charge, { justCredited: true });
  }
  if (!charge.disputed) return;
  const [dispute] = await db.query<{ id: string; outcome: string }>(
    'select id, outcome from public.billing_disputes where charge_id = $1 order by opened_at desc limit 1',
    [charge.id],
  );
  if (dispute?.outcome === 'won') return;
  await holdUsageCredits(db, userId, charge.id);
  if (dispute?.outcome === 'lost') {
    await retireDisputedPurchase(db, { userId, chargeId: charge.id, disputeId: dispute.id });
  }
}

export async function grantCreditTopUp(
  db: DatabaseAdapter,
  grant: {
    userId: string;
    creditAmountCents: number;
    chargedCents: number;
    chargedCurrency: string;
    receiptId: string;
    purchaseCountry?: string | null;
    /** The charge that paid, which a refund or a dispute names. */
    chargeId?: string | null;
    cardHash?: string | null;
    /** From `readSettledPayment`, asked before the account is locked here. */
    settledBuyer: boolean;
  },
): Promise<void> {
  const { userId, creditAmountCents } = grant;
  const transactionDescription = `${CREDIT_PURCHASE_DESCRIPTION_PREFIX}${grant.receiptId}`;

  try {
    // The payment is already taken. The open period is asked for under the lock a
    // plan takes to open its own, so the pack never lands in a period that has
    // just ended. A person with none (Free, or a plan that ended) gets one with an
    // allowance of 0, or the event fails and Stripe sends it again.
    const creditAccountId = await openPrepaidCreditPeriod(db, userId);
    const waitsToSettle = await purchaseWaitsToSettle(db, {
      userId,
      amountUsd:
        creditsFromMicrousd(creditAmountCents * MICROUSD_PER_LEDGER_CENT) / TOP_UP_UNITS_PER_USD,
      cardHash: grant.cardHash ?? null,
      settledBuyer: grant.settledBuyer,
    });

    // token_credits has no remaining-balance column, so it is the difference of
    // the two that exist, read in the unit the ledger settles in.
    const readRemainingMicrousd = async (): Promise<number> => {
      const [row] = await db.query<{ remaining_microusd: number | string | null }>(
        `select credits_allocated_microusd - credits_used_microusd as remaining_microusd
           from public.token_credits where id = $1 limit 1`,
        [creditAccountId],
      );
      const value = Number(row?.remaining_microusd ?? 0);
      return Number.isFinite(value) ? value : 0;
    };

    const previousBalance = await readRemainingMicrousd();

    await db.execute('select add_credits_microusd($1, $2, $3, $4, $5, $6)', [
      userId,
      creditAccountId,
      creditAmountCents * MICROUSD_PER_LEDGER_CENT,
      transactionDescription,
      'purchase',
      JSON.stringify({
        ...purchasedCreditMetadata(grant.purchaseCountry, new Date(), 'web'),
        charged_cents: grant.chargedCents,
        charged_currency: grant.chargedCurrency.toLowerCase(),
        ...(grant.chargeId ? { charge_id: grant.chargeId } : {}),
        ...(grant.cardHash ? { card_hash: grant.cardHash } : {}),
      }),
    ]);
    if (waitsToSettle) await holdPurchaseOverLimit(db, userId, grant.receiptId);

    const newBalance = await readRemainingMicrousd();
    const actualDifference = newBalance - previousBalance;

    if (actualDifference !== creditAmountCents * MICROUSD_PER_LEDGER_CENT) {
      logger.error(
        {
          userId,
          creditAccountId,
          expectedMicrousd: creditAmountCents * MICROUSD_PER_LEDGER_CENT,
          actualMicrousd: actualDifference,
          previousBalance,
          newBalance,
        },
        'Credit verification failed: balance did not increase by expected amount',
      );
    } else {
      logger.info(
        {
          userId,
          creditAmountCents,
          creditAccountId,
          previousBalance,
          newBalance,
        },
        'Credit top-up processed and verified successfully',
      );
    }
  } catch (error) {
    logger.error({ error, userId, creditAmountCents }, 'Error processing credit top-up');
    throw error;
  }
}

/**
 * Whether an ended subscription the account does not track has nothing to record,
 * because the account already has a plan row: its own, from a store or given by
 * hand, which a purchase that is over must not replace.
 */
async function endedPurchaseIsSuperseded(
  db: DatabaseAdapter,
  userId: string,
  subscription: Stripe.Subscription,
): Promise<boolean> {
  if (!ENDED_STRIPE_SUBSCRIPTION_STATUSES.has(subscription.status)) return false;
  const [row] = await db.query<{ id: string }>(
    'select id from subscriptions where user_id = $1 limit 1',
    [userId],
  );
  if (!row) return false;
  logger.info(
    { userId, subscriptionId: subscription.id },
    'An ended subscription the account does not track left its plan as it is',
  );
  return true;
}

export async function upsertSubscriptionFromSession(
  db: DatabaseAdapter,
  stripe: Stripe,
  session: Stripe.Checkout.Session,
): Promise<NextResponse | void> {
  logger.info({ sessionId: session.id }, 'Processing checkout session');

  let resolvedUserId =
    session.metadata?.['user_id'] || session.metadata?.['userId'] || session.client_reference_id;

  if (!resolvedUserId && session.customer) {
    const stripeCustomerId = session.customer as string;
    const [profile] = await db.query<{ id: string }>(
      'select id from profiles where stripe_customer_id = $1 limit 1',
      [stripeCustomerId],
    );
    resolvedUserId = profile?.id ?? null;
  }

  if (!resolvedUserId) {
    logger.error(
      {
        sessionId: session.id,
        customerId: session.customer,
        hasMetadata: !!session.metadata,
        hasClientRef: !!session.client_reference_id,
      },
      'CRITICAL: No user_id found - cannot create subscription',
    );
    throw new UnprocessableStripeEventError('Cannot determine user_id for subscription');
  }

  const stripeSubId = session.subscription as string | null;
  await lockStripeCustomer(db, stripeIdOf(session.customer));
  if (await hasOpenDisputeHold(db, stripeIdOf(session.customer))) {
    logger.error(
      { sessionId: session.id, userId: resolvedUserId, stripeSubId },
      'Checkout completed while a payment dispute holds the account; no plan was provisioned',
    );
    return;
  }
  if (
    isStripeSubscriptionId(stripeSubId) &&
    (await settleDuplicateStripeSubscription(db, stripe, resolvedUserId, stripeSubId))
  ) {
    return;
  }

  await ensureProfileExists(db, resolvedUserId);

  const stripeCustomerId = session.customer as string | null;
  if (stripeCustomerId) {
    await db.execute('update profiles set stripe_customer_id = $1 where id = $2', [
      stripeCustomerId,
      resolvedUserId,
    ]);
    logger.info(
      { userId: resolvedUserId, customerId: stripeCustomerId },
      'Stored stripe_customer_id in profiles table (enables proper customer lookup)',
    );
  }

  let stripePriceId: string | null = null;
  if (session.line_items?.data && session.line_items.data.length > 0) {
    stripePriceId = primarySeatLineItem(session.line_items.data)?.price?.id || null;
  } else if (session.id) {
    try {
      const expandedSession = await stripe.checkout.sessions.retrieve(session.id, {
        expand: ['line_items'],
      });
      if (expandedSession.line_items?.data && expandedSession.line_items.data.length > 0) {
        stripePriceId = primarySeatLineItem(expandedSession.line_items.data)?.price?.id || null;
      }
    } catch (error) {
      logger.error({ error, sessionId: session.id }, 'Failed to retrieve expanded session');
    }
  }

  let currentPeriodStart: Date | null = null;
  let currentPeriodEnd: Date | null = null;
  let status: string | null = null;
  let cancelAtPeriodEnd: boolean = false;
  let canceledAt: Date | null = null;
  let stripeCouponId: string | null = null;
  let billedSeats: number | null = resolveCheckoutSessionSeats(session);
  let billedPremiumSeats = 0;
  let checkoutPaymentMethodId: string | null = null;
  let live: Stripe.Subscription;

  if (!stripeSubId) {
    logger.error(
      { sessionId: session.id, userId: resolvedUserId },
      'Checkout session carries no Stripe subscription; refusing entitlement provisioning',
    );
    throw new Error('Cannot provision entitlement from a session without a Stripe subscription');
  }

  try {
    const subscription = await stripe.subscriptions.retrieve(stripeSubId);
    live = subscription;
    status = toStoredSubscriptionStatus(subscription.status);

    const period = getSubscriptionPeriod(subscription);
    if (period) {
      currentPeriodStart = new Date(period.start * 1000);
      currentPeriodEnd = new Date(period.end * 1000);
    }

    cancelAtPeriodEnd = storedCancelAtPeriodEnd(subscription, period?.end);
    canceledAt = subscription.canceled_at ? new Date(subscription.canceled_at * 1000) : null;
    billedSeats = resolveSubscriptionSeats(subscription);
    billedPremiumSeats = resolveSubscriptionPremiumSeats(subscription);
    checkoutPaymentMethodId = stripeIdOf(subscription.default_payment_method);

    // The session lists what was sold; the plan can have been changed since.
    stripePriceId = primarySeatLineItem(subscription.items?.data)?.price?.id ?? stripePriceId;
    stripeCouponId = getSubscriptionCouponId(subscription);
  } catch (error) {
    logger.error(
      { error, subscriptionId: stripeSubId },
      'Failed to retrieve subscription details; refusing to provision an unconfirmed entitlement',
    );
    throw new Error('Cannot provision entitlement: Stripe subscription status is unconfirmed');
  }

  const taxOutcome = describeSessionTax(session);
  if (taxOutcome.calculated) {
    logger.info(
      {
        sessionId: session.id,
        userId: resolvedUserId,
        taxStatus: taxOutcome.status,
        taxAmountMinor: taxOutcome.taxAmountMinor,
        taxIdTypes: taxOutcome.taxIdTypes,
      },
      'Checkout session tax calculated by Stripe Tax',
    );
  } else {
    logger.error(
      {
        sessionId: session.id,
        userId: resolvedUserId,
        subscriptionId: stripeSubId,
        taxStatus: taxOutcome.status,
      },
      'TAX NOT COLLECTED: Stripe did not calculate tax for a completed checkout session; provisioning the paid entitlement anyway and flagging the sale for manual tax reconciliation',
    );
  }

  const [held] = await db.query<{ id: string }>(
    'select id from subscriptions where stripe_subscription_id = $1 limit 1',
    [stripeSubId],
  );
  if (held) {
    // The purchase is already recorded, and what happened to it since outranks what was sold.
    await updateSubscriptionFromStripeSubscription(db, stripe, live);
    if (!ENDED_STRIPE_SUBSCRIPTION_STATUSES.has(live.status)) {
      await moveCheckoutPaymentMethodToCustomer(
        stripe,
        stripeSubId,
        stripeCustomerId,
        checkoutPaymentMethodId,
      );
    }
    return;
  }
  if (await endedPurchaseIsSuperseded(db, resolvedUserId, live)) return;
  const partlyRefunded = isEntitledSubscriptionStatus(status)
    ? await assertPaymentStillEntitles(db, stripe, {
        userId: resolvedUserId,
        subscriptionId: stripeSubId,
      })
    : [];

  if (!stripePriceId && stripeSubId) {
    try {
      logger.warn(
        { subscriptionId: stripeSubId },
        'stripe_price_id still null after initial attempts, retrying for subscription',
      );
      const subscription = await stripe.subscriptions.retrieve(stripeSubId, {
        expand: ['items.data.price'],
      });
      const retryItem = primarySeatLineItem(subscription.items.data);
      if (retryItem) {
        stripePriceId = retryItem.price.id;
        logger.info(
          { priceId: stripePriceId, subscriptionId: stripeSubId },
          'Successfully retrieved price_id from subscription on retry',
        );
      }
    } catch (error) {
      logger.error({ error, subscriptionId: stripeSubId }, 'Failed to retrieve price_id on retry');
    }
  }

  if (!stripePriceId && stripeSubId) {
    logger.warn(
      { sessionId: session.id, subscriptionId: stripeSubId, userId: resolvedUserId },
      'stripe_price_id is null for session. Attempting final retrieval...',
    );
    try {
      const finalSubscription = await stripe.subscriptions.retrieve(stripeSubId, {
        expand: ['items.data.price', 'items.data.plan'],
      });
      const finalItem = primarySeatLineItem(finalSubscription.items.data);
      if (finalItem) {
        stripePriceId = finalItem.price?.id || finalItem.plan?.id || null;
        if (stripePriceId) {
          logger.info(
            { priceId: stripePriceId },
            'Successfully retrieved price_id in final attempt',
          );
        }
      }
    } catch (error) {
      logger.error(
        { error, subscriptionId: stripeSubId },
        'Final attempt to retrieve price_id failed',
      );
    }
  }

  if (!stripePriceId) {
    logger.error(
      { sessionId: session.id, subscriptionId: stripeSubId, userId: resolvedUserId },
      'CRITICAL: stripe_price_id is still null after all attempts',
    );
    throw new UnprocessableStripeEventError(
      'Cannot provision subscription without a registered Stripe Price',
    );
  }

  if (!isPriceIdRegistered(stripePriceId)) {
    logger.error(
      {
        sessionId: session.id,
        priceId: stripePriceId,
        registeredPriceIds: Object.keys(getTierMapping()),
      },
      'Checkout session contained an unrecognised Price; refusing entitlement provisioning',
    );
    throw new UnprocessableStripeEventError(
      'Cannot provision subscription from an unregistered Stripe Price',
    );
  }

  const planTier = resolvePlanTier(
    session.metadata as Record<string, string> | null,
    stripePriceId,
  );
  if (!planTier || !isValidPlanTier(planTier)) {
    logger.error(
      {
        sessionId: session.id,
        priceId: stripePriceId,
        registeredPriceIds: Object.keys(getTierMapping()),
      },
      'Registered Stripe Price did not resolve to a valid entitlement tier',
    );
    throw new UnprocessableStripeEventError(
      'Cannot determine subscription tier from its registered Stripe Price',
    );
  }

  const metadataTier = session.metadata?.['plan_tier']?.toLowerCase();
  if (metadataTier && metadataTier !== planTier) {
    logger.warn(
      { sessionId: session.id, metadataTier, priceTier: planTier, priceId: stripePriceId },
      'Ignoring stale subscription metadata because the purchased Stripe Price is authoritative',
    );
  }

  let replacedEntitlement: { id: string; planTier: string } | null = null;
  if (session.metadata?.['replace_unlinked_entitlement'] === 'true') {
    const previousPlanTier = session.metadata?.['upgrade_from']?.toLowerCase();
    const existingRows = await db.query<{ id: string; plan_tier: string }>(
      'select id, plan_tier from subscriptions where user_id = $1 limit 1',
      [resolvedUserId],
    );
    const existing = existingRows[0];
    if (
      existing &&
      previousPlanTier &&
      existing.plan_tier === previousPlanTier &&
      // The same inputs the carry below receives: the previous plan at the
      // current catalog, the new one at the catalog version this checkout sold.
      usageCarryFitsAllowance(previousPlanTier, planTier, {
        next: catalogVersionSold(session.metadata),
      })
    ) {
      replacedEntitlement = { id: existing.id, planTier: previousPlanTier };
    } else {
      logger.warn(
        {
          sessionId: session.id,
          resolvedUserId,
          previousPlanTier,
          storedPlanTier: existing?.plan_tier,
          planTier,
        },
        'Ignoring invalid unlinked-entitlement replacement metadata',
      );
    }
  }

  logger.debug(
    { sessionId: session.id, resolvedUserId, planTier, stripeCustomerId, stripeSubId },
    'Session details',
  );

  const ended = ENDED_STRIPE_SUBSCRIPTION_STATUSES.has(live.status);
  const purchasedSeats = buildPurchasedSeatRecord(planTier, {
    items: { data: [{ quantity: billedSeats }] },
  });
  if (purchasedSeats.perSeat && !ended) {
    const requestedSeats = session.metadata?.['requested_seats'];
    if (requestedSeats && Number(requestedSeats) !== purchasedSeats.seats) {
      logger.warn(
        {
          sessionId: session.id,
          resolvedUserId,
          requestedSeats,
          billedSeats: purchasedSeats.seats,
        },
        'Checkout metadata seat count differs from the seat count Stripe is billing; the Stripe quantity is authoritative',
      );
    }
    await persistPurchasedSeatsOnOrganization(db, {
      ownerUserId: resolvedUserId,
      seats: purchasedSeats.seats,
      premiumSeats: isPerSeatBillingPlan(planTier)
        ? Math.min(billedPremiumSeats, purchasedSeats.seats)
        : 0,
      planTier,
      stripeSubscriptionId: stripeSubId,
      stripeCustomerId,
    });
  }

  if (!stripeCouponId && session.id) {
    try {
      const expandedSession = await stripe.checkout.sessions.retrieve(session.id, {
        expand: ['total_details.breakdown'],
      });

      if (expandedSession.total_details?.breakdown?.discounts) {
        const discountItem = expandedSession.total_details.breakdown.discounts[0];
        const couponId = (discountItem as unknown as { discount?: { coupon?: { id?: string } } })
          ?.discount?.coupon?.id;
        if (couponId) {
          stripeCouponId = couponId;
        }
      }
    } catch (error) {
      logger.error({ error, sessionId: session.id }, 'Failed to retrieve session discount details');
    }
  }

  const catalogVersion = catalogVersionSold(session.metadata);
  const subData = {
    user_id: resolvedUserId,
    status,
    // An ended subscription entitles nothing, as for every later event about it.
    plan_tier: ended ? 'free' : planTier,
    stripe_customer_id: stripeCustomerId,
    stripe_subscription_id: stripeSubId,
    stripe_price_id: stripePriceId,
    stripe_coupon_id: stripeCouponId,
    current_period_start: currentPeriodStart?.toISOString() ?? null,
    current_period_end: currentPeriodEnd?.toISOString() ?? null,
    cancel_at_period_end: cancelAtPeriodEnd,
    canceled_at: canceledAt?.toISOString() ?? null,
  };

  logger.info({ subscriptionData: subData }, 'Upserting subscription');

  await claimStripeBillingOwnership(db, resolvedUserId, {
    sessionId: session.id,
    stripeSubId,
  });

  const upserted = await db
    .query<{ id: string }>(
      `insert into subscriptions (user_id, status, plan_tier, stripe_customer_id, stripe_subscription_id, stripe_price_id, stripe_coupon_id, current_period_start, current_period_end, cancel_at_period_end, canceled_at, plan_catalog_version)
       values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
       on conflict (user_id) do update set
         plan_catalog_version = excluded.plan_catalog_version,
         status = excluded.status,
         plan_tier = excluded.plan_tier,
         stripe_customer_id = excluded.stripe_customer_id,
         stripe_subscription_id = excluded.stripe_subscription_id,
         stripe_price_id = excluded.stripe_price_id,
         stripe_coupon_id = excluded.stripe_coupon_id,
         current_period_start = excluded.current_period_start,
         current_period_end = excluded.current_period_end,
         cancel_at_period_end = excluded.cancel_at_period_end,
         canceled_at = excluded.canceled_at
       returning id`,
      [
        subData.user_id,
        subData.status,
        subData.plan_tier,
        subData.stripe_customer_id,
        subData.stripe_subscription_id,
        subData.stripe_price_id,
        subData.stripe_coupon_id,
        subData.current_period_start,
        subData.current_period_end,
        subData.cancel_at_period_end,
        subData.canceled_at,
        catalogVersion,
      ],
    )
    .catch((error: unknown) => {
      logger.error(
        { error, subscriptionData: subData },
        'CRITICAL: Failed to upsert subscription - subscription will not be created',
      );
      throw error;
    });

  if (ended) return;
  const data = upserted[0];

  // Before the credits, whose lock every turn of the account waits for.
  await moveCheckoutPaymentMethodToCustomer(
    stripe,
    stripeSubId,
    stripeCustomerId,
    checkoutPaymentMethodId,
  );

  // Only a price of a plan removed from the product resolves to Free.
  if (isFreeBillingPlanTier(planTier)) {
    await alertRemovedPlanCharge({
      stripeSubscriptionId: stripeSubId,
      stripePriceId,
      userId: resolvedUserId,
    });
  }

  if (data && currentPeriodStart && currentPeriodEnd) {
    try {
      if (replacedEntitlement && replacedEntitlement.id === data.id) {
        await SubscriptionService.carryCreditsForUpgradePeriod(
          resolvedUserId,
          data.id,
          replacedEntitlement.planTier,
          planTier,
          new Date(currentPeriodStart),
          new Date(currentPeriodEnd),
          db,
          { next: catalogVersion },
        );
      } else {
        await SubscriptionService.allocateCreditsForPeriod(
          resolvedUserId,
          data.id,
          planTier,
          new Date(currentPeriodStart),
          new Date(currentPeriodEnd),
          { db, catalogVersion },
        );
      }
      logger.info(
        {
          userId: resolvedUserId,
          subscriptionId: data.id,
          planTier,
          carriedUsage: !!replacedEntitlement,
        },
        replacedEntitlement
          ? 'Usage carried into paid replacement subscription'
          : 'Credits allocated for new subscription',
      );
    } catch (creditError) {
      logger.error(
        { error: creditError, userId: resolvedUserId, subscriptionId: data.id, planTier },
        'Failed to allocate or carry credits for new subscription',
      );
      throw creditError;
    }
    for (const charge of partlyRefunded) await handleChargeRefunded(db, stripe, charge);
  }
}

/**
 * Checkout stores the card on the subscription itself, and Stripe charges a
 * subscription's own default before the customer's invoice default. A card the
 * customer later makes default in the Customer Portal changes the customer's
 * default only, so the renewal would keep charging the Checkout card. Moving
 * the card to the customer and clearing the subscription's own default makes
 * the customer's default, the one the portal edits, the card every renewal
 * uses. Provisioning has already committed to the paid plan, so a failure here
 * is logged for follow-up and never withholds the plan the customer paid for.
 */
async function moveCheckoutPaymentMethodToCustomer(
  stripe: Stripe,
  stripeSubId: string,
  stripeCustomerId: string | null,
  paymentMethodId: string | null,
): Promise<void> {
  if (!stripeCustomerId || !paymentMethodId) return;
  try {
    await stripe.customers.update(
      stripeCustomerId,
      { invoice_settings: { default_payment_method: paymentMethodId } },
      { idempotencyKey: `checkout-default-pm:customer:${stripeSubId}:${paymentMethodId}` },
    );
    await stripe.subscriptions.update(
      stripeSubId,
      { default_payment_method: '' },
      { idempotencyKey: `checkout-default-pm:subscription:${stripeSubId}:${paymentMethodId}` },
    );
  } catch (error) {
    logger.error(
      { error, stripeSubId, stripeCustomerId },
      'Could not move the Checkout card to the customer default; a card chosen later in the Customer Portal will not apply to this subscription until it is cleared',
    );
  }
}

async function resolveGrandfatheredPlanTier(
  db: DatabaseAdapter,
  stripeSubId: string | null,
  stripeCustomerId: string | null,
): Promise<string | null> {
  const rows = stripeSubId
    ? await db.query<{ plan_tier: string | null }>(
        'select plan_tier from subscriptions where stripe_subscription_id = $1 limit 1',
        [stripeSubId],
      )
    : stripeCustomerId
      ? await db.query<{ plan_tier: string | null }>(
          'select plan_tier from subscriptions where stripe_customer_id = $1 limit 1',
          [stripeCustomerId],
        )
      : [];

  const recorded = parseBillingPlanTier(rows[0]?.plan_tier);
  if (recorded.status === 'unrecognized') {
    logger.error(
      { stripeSubId, storedPlanSpelling: recorded.raw, reconcile: BILLING_PLAN_UNRECOGNIZED_CODE },
      'Stored plan key is not in the billing catalog; refusing to carry it onto a Stripe update',
    );
    return null;
  }
  if (recorded.status === 'absent' || isFreeBillingPlanTier(recorded.plan)) return null;
  return recorded.plan;
}

export async function updateSubscriptionFromStripeSubscription(
  db: DatabaseAdapter,
  stripe: Stripe,
  subscription: Stripe.Subscription,
  options: { eventSequence?: number | null; liveSnapshot?: boolean } = {},
): Promise<void> {
  const eventSequence =
    typeof options.eventSequence === 'number' && Number.isFinite(options.eventSequence)
      ? options.eventSequence
      : null;

  logger.info({ subscriptionId: subscription.id, eventSequence }, 'Processing subscription update');

  // A pending update (an upgrade whose invoice is unpaid) lives only in `pending_update`: until
  // Stripe applies it, the subscription's items, price and metadata stay at the plan being billed
  // (docs.stripe.com/billing/subscriptions/pending-updates). Everything below reads those current
  // fields and never `pending_update`, so syncing now records a cancellation, period or status
  // change without granting the unpaid plan; `pending_update_applied` and `invoice.paid` apply it.
  if (subscription.pending_update) {
    logger.info(
      { subscriptionId: subscription.id },
      'Syncing the billed plan while an upgrade waits for payment',
    );
  }

  const stripeSubId = subscription.id;
  const stripeCustomerId = subscription.customer as string | null;

  await lockStripeCustomer(db, stripeIdOf(subscription.customer));
  if (
    subscriptionAccessRank(toStoredSubscriptionStatus(subscription.status)) > 0 &&
    (await hasOpenDisputeHold(db, stripeIdOf(subscription.customer)))
  ) {
    logger.warn(
      { subscriptionId: stripeSubId, incomingStatus: subscription.status, eventSequence },
      'Ignoring a subscription update that would lift an open dispute hold',
    );
    return;
  }

  let stripePriceId: string | null = null;
  const firstSubItem = primarySeatLineItem(subscription.items.data);
  if (firstSubItem) {
    stripePriceId = firstSubItem.price.id;
  }

  const priceRegisteredByMapping = !stripePriceId || isPriceIdRegistered(stripePriceId);
  const enterpriseTier = await resolveEnterprisePlanTier(stripe, firstSubItem?.price ?? null);
  const priceIsRegistered = !!enterpriseTier || priceRegisteredByMapping;
  await auditUnknownStripePriceIfEnterpriseConfigured(
    stripe,
    subscription,
    firstSubItem?.price ?? null,
    priceRegisteredByMapping,
  );

  const resolvedTier = enterpriseTier
    ? enterpriseTier
    : priceIsRegistered
      ? resolvePlanTier(subscription.metadata as Record<string, string> | null, stripePriceId)
      : await resolveGrandfatheredPlanTier(db, stripeSubId, stripeCustomerId);
  const planTier = resolvedTier && isValidPlanTier(resolvedTier) ? resolvedTier : null;

  if (!planTier) {
    logger.error(
      {
        subscriptionId: subscription.id,
        priceId: stripePriceId,
        priceIsRegistered,
        hasMetadata: !!subscription.metadata?.['plan_tier'],
        registeredPriceIds: Object.keys(getTierMapping()),
        configurationHint:
          'Run scripts/billing/stripe-catalog-sync.mjs for this Stripe mode: every AGI price needs its agi_plan and agi_interval metadata, and each current price its agi_* lookup key',
      },
      'CRITICAL: Cannot determine valid plan_tier for subscription update - the Stripe price is not an AGI catalog price',
    );
    logger.warn(
      { subscriptionId: subscription.id },
      'Subscription update cannot proceed until its Stripe Price is registered.',
    );
    throw new UnprocessableStripeEventError(
      priceIsRegistered
        ? 'Cannot determine subscription tier from its registered Stripe Price'
        : 'Cannot provision subscription from an unregistered Stripe Price',
    );
  }

  if (!priceIsRegistered) {
    logger.warn(
      { subscriptionId: subscription.id, priceId: stripePriceId, grandfatheredTier: planTier },
      'Renewing an unregistered Stripe Price at the tier already recorded for this subscription',
    );
  }

  if (!subscription.metadata?.['plan_tier']) {
    logger.warn(
      { subscriptionId: subscription.id, inferredPlan: planTier, priceId: stripePriceId },
      'plan_tier missing from subscription metadata. Inferred from price_id using centralized mapping.',
    );
  }

  const period = getSubscriptionPeriod(subscription);
  const periodStart = period?.start;
  const periodEnd = period?.end;
  const stripeCouponId = getSubscriptionCouponId(subscription);

  const purchasedSeats = buildPurchasedSeatRecord(planTier, subscription);
  const ended = ENDED_STRIPE_SUBSCRIPTION_STATUSES.has(subscription.status);

  const updateData = {
    status: toStoredSubscriptionStatus(subscription.status),
    stripe_price_id: stripePriceId,
    current_period_start: periodStart ? new Date(periodStart * 1000).toISOString() : null,
    current_period_end: periodEnd ? new Date(periodEnd * 1000).toISOString() : null,
    cancel_at_period_end: storedCancelAtPeriodEnd(subscription, periodEnd),
    canceled_at: subscription.canceled_at
      ? new Date(subscription.canceled_at * 1000).toISOString()
      : null,
    stripe_coupon_id: stripeCouponId,
    // An ended subscription entitles nothing, whatever its last price was; the
    // deleted handler and refund cancellation store free, and a later update
    // of the ended subscription must not write the paid tier back.
    plan_tier: ended ? 'free' : planTier,
  };

  logger.info({ stripeSubId, stripeCustomerId, updateData }, 'Updating subscription');

  let resolvedUserId: string | null = null;

  if (stripeSubId) {
    const existingSubs = await db
      .query<{
        id: string;
        user_id: string;
        plan_tier: string | null;
        status: string | null;
        current_period_start: string | null;
        last_stripe_event_at: string | null;
        stripe_price_id: string | null;
        plan_catalog_version: number | null;
      }>(
        'select id, user_id, plan_tier, status, current_period_start, last_stripe_event_at, stripe_price_id, plan_catalog_version from subscriptions where stripe_subscription_id = $1 limit 1',
        [stripeSubId],
      )
      .catch((fetchError: unknown) => {
        logger.error({ error: fetchError, stripeSubId }, 'Failed to check existing subscription');
        throw fetchError instanceof Error ? fetchError : new Error(String(fetchError));
      });

    const existingSub = existingSubs[0];

    if (existingSub) {
      resolvedUserId = existingSub.user_id;

      const appliedSequence = existingSub.last_stripe_event_at
        ? Date.parse(existingSub.last_stripe_event_at)
        : null;

      if (
        eventSequence !== null &&
        appliedSequence !== null &&
        Number.isFinite(appliedSequence) &&
        appliedSequence > eventSequence * 1000
      ) {
        logger.warn(
          { stripeSubId, eventSequence, appliedAt: existingSub.last_stripe_event_at },
          'Ignoring out-of-order subscription snapshot older than the one already applied',
        );
        return;
      }

      // Event times have one-second resolution and Stripe does not order events
      // within a second, so a payload stamped with the second already applied
      // may be older or newer than the row. Neither order can be proven from
      // the event, so the live subscription, which is never older than any
      // event, is applied in its place.
      if (
        !options.liveSnapshot &&
        eventSequence !== null &&
        appliedSequence !== null &&
        appliedSequence === eventSequence * 1000
      ) {
        let live: Stripe.Subscription;
        try {
          live = await stripe.subscriptions.retrieve(stripeSubId);
        } catch (error) {
          if (isStripeResourceMissing(error)) {
            logger.warn(
              { stripeSubId, eventSequence },
              'Same-second subscription snapshot ignored: the live subscription no longer exists',
            );
            return;
          }
          throw error;
        }
        logger.info(
          { stripeSubId, eventSequence },
          'Same-second subscription snapshot replaced by the live subscription',
        );
        return updateSubscriptionFromStripeSubscription(db, stripe, live, {
          eventSequence,
          liveSnapshot: true,
        });
      }

      if (existingSub.status === 'canceled' && updateData.status !== 'canceled') {
        logger.warn(
          { stripeSubId, incomingStatus: updateData.status },
          'Ignoring out-of-order subscription update that would resurrect a canceled subscription',
        );
        return;
      }

      // The driver returns a Date for the timestamptz column despite its string
      // type, and updateData carries an ISO string. Compared raw they always
      // differ, and every benign webhook would reset mid-period usage.
      const isNewPeriod =
        toIsoTimestamp(existingSub.current_period_start) !==
        toIsoTimestamp(updateData.current_period_start);
      const catalogVersion = catalogVersionAtRenewal({
        storedPriceId: existingSub.stripe_price_id,
        storedCatalogVersion: existingSub.plan_catalog_version,
        priceId: stripePriceId,
      });

      const carriesUsageIntoUpgrade =
        !ended &&
        isNewPeriod &&
        !!existingSub.plan_tier &&
        isUsageCarryingUpgrade(existingSub.plan_tier, planTier, {
          previous: existingSub.plan_catalog_version,
          next: catalogVersion,
        });

      if (
        carriesUsageIntoUpgrade &&
        updateData.current_period_start &&
        updateData.current_period_end
      ) {
        await SubscriptionService.carryCreditsForUpgradePeriod(
          resolvedUserId,
          existingSub.id,
          existingSub.plan_tier!,
          planTier,
          new Date(updateData.current_period_start),
          new Date(updateData.current_period_end),
          db,
          { previous: existingSub.plan_catalog_version, next: catalogVersion },
        );
      }

      const updated = await db
        .query<{ id: string }>(
          `update subscriptions set
            status = $1,
            stripe_price_id = $2,
            current_period_start = $3,
            current_period_end = $4,
            cancel_at_period_end = $5,
            canceled_at = $6,
            stripe_coupon_id = $7,
            plan_tier = $8,
            plan_catalog_version = $11,
            last_stripe_event_at = coalesce(to_timestamp($10::double precision), last_stripe_event_at)
          where stripe_subscription_id = $9
            and (
              $10::double precision is null
              or last_stripe_event_at is null
              or last_stripe_event_at <= to_timestamp($10::double precision)
            )
          returning id`,
          [
            updateData.status,
            updateData.stripe_price_id,
            updateData.current_period_start,
            updateData.current_period_end,
            updateData.cancel_at_period_end,
            updateData.canceled_at,
            updateData.stripe_coupon_id,
            updateData.plan_tier,
            stripeSubId,
            eventSequence,
            catalogVersion,
          ],
        )
        .catch((updateError: unknown) => {
          logger.error({ error: updateError, stripeSubId }, 'Failed to update subscription');
          throw updateError;
        });

      const updatedRow = updated[0];

      if (updatedRow && purchasedSeats.perSeat && !ended) {
        await persistPurchasedSeatsOnOrganization(db, {
          ownerUserId: resolvedUserId,
          seats: purchasedSeats.seats,
          premiumSeats: purchasedSeats.premiumSeats,
          planTier,
          stripeSubscriptionId: stripeSubId,
          stripeCustomerId,
        });
      }

      if (
        !ended &&
        updatedRow &&
        updateData.current_period_start &&
        updateData.current_period_end &&
        resolvedUserId
      ) {
        const pStart = updateData.current_period_start;
        const pEnd = updateData.current_period_end;
        try {
          if (carriesUsageIntoUpgrade) {
            logger.info(
              { userId: resolvedUserId, subscriptionId: updatedRow.id, planTier },
              'Usage carried into replacement upgrade period',
            );
          } else if (isNewPeriod) {
            await SubscriptionService.resetCreditsForNewPeriod(
              resolvedUserId,
              updatedRow.id,
              planTier,
              new Date(pStart),
              new Date(pEnd),
              { db, catalogVersion },
            );
            logger.info(
              { userId: resolvedUserId, subscriptionId: updatedRow.id, planTier },
              'Credits reset for new billing period',
            );
          } else {
            await SubscriptionService.allocateCreditsForPeriod(
              resolvedUserId,
              updatedRow.id,
              planTier,
              new Date(pStart),
              new Date(pEnd),
              { db, catalogVersion },
            );
            logger.info(
              { userId: resolvedUserId, subscriptionId: updatedRow.id, planTier },
              'Credits allocated for subscription update',
            );
          }
        } catch (creditError) {
          logger.error(
            { error: creditError, userId: resolvedUserId, subscriptionId: updatedRow.id },
            'Failed to allocate/reset credits for subscription',
          );
          throw creditError;
        }
      }
    } else {
      const metadataUserId = subscription.metadata?.['user_id'];
      if (metadataUserId) {
        logger.info(
          { stripeSubId, metadataUserId },
          'Subscription not found. Will create via metadata user_id',
        );
        resolvedUserId = metadataUserId;
      } else if (stripeCustomerId) {
        const profileRows = await db.query<{ id: string }>(
          'select id from profiles where stripe_customer_id = $1 limit 1',
          [stripeCustomerId],
        );
        const profileByCustomer = profileRows[0];

        if (profileByCustomer?.id) {
          logger.info(
            { userId: profileByCustomer.id, customerId: stripeCustomerId },
            'Found user by stripe_customer_id in profiles table (BEST PRACTICE)',
          );
          resolvedUserId = profileByCustomer.id;
        } else {
          logger.error(
            { stripeCustomerId, stripeSubId },
            'CRITICAL: No profile owns this Stripe customer - subscription left for reconciliation',
          );
        }
      }

      if (resolvedUserId) {
        // No row orders this event against what came after it, and a late one can
        // describe a subscription that has ended since.
        if (!options.liveSnapshot) {
          return updateSubscriptionFromStripeSubscription(
            db,
            stripe,
            await stripe.subscriptions.retrieve(stripeSubId),
            { eventSequence, liveSnapshot: true },
          );
        }
        if (await settleDuplicateStripeSubscription(db, stripe, resolvedUserId, stripeSubId)) {
          return;
        }
        if (await endedPurchaseIsSuperseded(db, resolvedUserId, subscription)) return;
        const partlyRefunded = isEntitledSubscriptionStatus(updateData.status)
          ? await assertPaymentStillEntitles(db, stripe, {
              userId: resolvedUserId,
              subscriptionId: stripeSubId,
            })
          : [];

        let replacedUnlinkedEntitlement: { id: string; planTier: string } | null = null;
        if (subscription.metadata?.['replace_unlinked_entitlement'] === 'true') {
          const previousPlanTier = subscription.metadata?.['upgrade_from']?.toLowerCase();
          const existingRows = await db.query<{
            id: string;
            plan_tier: string;
            stripe_subscription_id: string | null;
          }>(
            'select id, plan_tier, stripe_subscription_id from subscriptions where user_id = $1 limit 1',
            [resolvedUserId],
          );
          const existing = existingRows[0];
          if (
            existing &&
            previousPlanTier &&
            existing.plan_tier === previousPlanTier &&
            !isStripeSubscriptionId(existing.stripe_subscription_id) &&
            // The same inputs the carry below receives (plan_catalog_version
            // of the row this event creates).
            usageCarryFitsAllowance(previousPlanTier, planTier, {
              next: catalogVersionSold(subscription.metadata),
            })
          ) {
            replacedUnlinkedEntitlement = {
              id: existing.id,
              planTier: previousPlanTier,
            };
          } else {
            logger.warn(
              {
                subscriptionId: stripeSubId,
                resolvedUserId,
                previousPlanTier,
                storedPlanTier: existing?.plan_tier,
                planTier,
              },
              'Ignoring invalid unlinked-entitlement replacement metadata on subscription',
            );
          }
        }

        await ensureProfileExists(db, resolvedUserId);

        if (stripeCustomerId) {
          await db.execute('update profiles set stripe_customer_id = $1 where id = $2', [
            stripeCustomerId,
            resolvedUserId,
          ]);
          logger.info(
            { userId: resolvedUserId, customerId: stripeCustomerId },
            'Stored stripe_customer_id in profiles table',
          );
        }

        const createData = {
          ...updateData,
          user_id: resolvedUserId,
          stripe_subscription_id: stripeSubId,
          stripe_customer_id: stripeCustomerId,
          plan_catalog_version: catalogVersionSold(subscription.metadata),
        };
        logger.info({ createData }, 'Upserting subscription (will INSERT or UPDATE as needed)');

        await claimStripeBillingOwnership(db, resolvedUserId, { stripeSubId });

        const upserted = await db
          .query<{ id: string }>(
            `insert into subscriptions (user_id, status, plan_tier, stripe_customer_id, stripe_subscription_id, stripe_price_id, stripe_coupon_id, current_period_start, current_period_end, cancel_at_period_end, canceled_at, last_stripe_event_at, plan_catalog_version)
             values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, to_timestamp($12::double precision), $13)
             on conflict (user_id) do update set
               plan_catalog_version = excluded.plan_catalog_version,
               status = excluded.status,
               plan_tier = excluded.plan_tier,
               stripe_customer_id = excluded.stripe_customer_id,
               stripe_subscription_id = excluded.stripe_subscription_id,
               stripe_price_id = excluded.stripe_price_id,
               stripe_coupon_id = excluded.stripe_coupon_id,
               current_period_start = excluded.current_period_start,
               current_period_end = excluded.current_period_end,
               cancel_at_period_end = excluded.cancel_at_period_end,
               canceled_at = excluded.canceled_at,
               last_stripe_event_at = coalesce(
                 excluded.last_stripe_event_at,
                 subscriptions.last_stripe_event_at
               )
             where subscriptions.last_stripe_event_at is null
                or excluded.last_stripe_event_at is null
                or subscriptions.last_stripe_event_at <= excluded.last_stripe_event_at
             returning id`,
            [
              createData.user_id,
              createData.status,
              createData.plan_tier,
              createData.stripe_customer_id,
              createData.stripe_subscription_id,
              createData.stripe_price_id,
              createData.stripe_coupon_id,
              createData.current_period_start,
              createData.current_period_end,
              createData.cancel_at_period_end,
              createData.canceled_at,
              eventSequence,
              createData.plan_catalog_version,
            ],
          )
          .catch((error: unknown) => {
            logger.error({ error, createData }, 'CRITICAL: Failed to upsert subscription');
            throw error;
          });

        const upsertedRow = upserted[0];
        if (upsertedRow) {
          logger.info(
            { subscriptionId: upsertedRow.id, userId: resolvedUserId },
            'Successfully upserted subscription',
          );
        }

        if (upsertedRow && purchasedSeats.perSeat && !ended) {
          await persistPurchasedSeatsOnOrganization(db, {
            ownerUserId: resolvedUserId,
            seats: purchasedSeats.seats,
            premiumSeats: purchasedSeats.premiumSeats,
            planTier,
            stripeSubscriptionId: stripeSubId,
            stripeCustomerId,
          });
        }

        if (
          !ended &&
          upsertedRow &&
          updateData.current_period_start &&
          updateData.current_period_end &&
          resolvedUserId
        ) {
          const pStart = updateData.current_period_start;
          const pEnd = updateData.current_period_end;
          try {
            if (replacedUnlinkedEntitlement && replacedUnlinkedEntitlement.id === upsertedRow.id) {
              await SubscriptionService.carryCreditsForUpgradePeriod(
                resolvedUserId,
                upsertedRow.id,
                replacedUnlinkedEntitlement.planTier,
                planTier,
                new Date(pStart),
                new Date(pEnd),
                db,
                { next: createData.plan_catalog_version },
              );
            } else {
              await SubscriptionService.allocateCreditsForPeriod(
                resolvedUserId,
                upsertedRow.id,
                planTier,
                new Date(pStart),
                new Date(pEnd),
                { db, catalogVersion: createData.plan_catalog_version },
              );
            }
            logger.info(
              {
                userId: resolvedUserId,
                subscriptionId: upsertedRow.id,
                planTier,
                carriedUsage: !!replacedUnlinkedEntitlement,
              },
              replacedUnlinkedEntitlement
                ? 'Usage carried into paid replacement subscription'
                : 'Credits allocated for new subscription',
            );
          } catch (creditError) {
            logger.error(
              { error: creditError, userId: resolvedUserId, subscriptionId: upsertedRow.id },
              'Failed to allocate or carry credits for new subscription',
            );
            throw creditError;
          }
          for (const charge of partlyRefunded) await handleChargeRefunded(db, stripe, charge);
        }
      } else {
        logger.error(
          { stripeSubId, stripeCustomerId },
          'CRITICAL: Cannot create subscription - no user_id found via metadata or customer_id',
        );
        throw new UnprocessableStripeEventError(
          `Cannot create subscription ${stripeSubId}: no user_id found`,
        );
      }
    }

    // Only a price of a plan removed from the product resolves to Free.
    if (isFreeBillingPlanTier(planTier) && !ended) {
      await alertRemovedPlanCharge({
        stripeSubscriptionId: stripeSubId,
        stripePriceId,
        userId: resolvedUserId,
      });
    }
  }
}
