import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { SupportActionFact } from '@agiworkforce/cloud-contracts/support';
import { getBillingPlanPricing } from '@agiworkforce/types';
import type { Stripe } from '@/lib/stripe-types';

import { updateSubscriptionFromStripeSubscription } from '@/app/api/stripe-webhook/lib/db';
import { hasOpenDisputeHold } from '@/app/api/stripe-webhook/lib/dispute-events';
import {
  duplicateCollectionSnapshot,
  STRIPE_PAGE_SIZE,
} from '@/app/api/stripe-webhook/lib/duplicate-subscription-settlement';
import { subscriptionPaymentStanding } from '@/app/api/stripe-webhook/lib/payment-standing';
import { lockStripeCustomer } from '@/app/api/stripe-webhook/lib/stripe-customer-lock';
import { stripeIdOf } from '@/app/api/stripe-webhook/lib/stripe-ref';
import { primarySeatLineItem } from '@/lib/billing/team-seat-items';
import { logger } from '@/lib/logger';
import { resolvePlanTier } from '@/lib/price-tier-mapping';
import { recordAuditEvent } from '@/lib/security-audit';
import { readBillingOwnerRow, resolveBillingCustomerId } from '@/lib/server/billing-owner-row';
import { getStripeClientOrNull } from '@/lib/server/stripe-client';
import { TIER_ORDER } from '@/lib/server/stripe-plan-change';
import { isStripeResourceMissing, isStripeSubscriptionId } from '@/lib/server/stripe-resource-ids';
import { resolveSubscriptionOwnerHandoff } from '@/lib/server/subscription-owner-handoff';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { loadStripePriceRegistry } from '@/lib/stripe-price-registry';
import { appendConversationEvent } from '@/lib/support/conversation';

/**
 * "I paid but my account still shows Free": the subscription Stripe holds for the
 * account's own customer is applied through the webhook's own code
 * (`updateSubscriptionFromStripeSubscription`, which the nightly reconciliation
 * also uses), as if the missed event had arrived now. The support assistant, the
 * page a buyer lands on after paying and the nightly recovery all run it.
 *
 * Why it runs without a confirmation card (D-2026-12-13-06 asks for a card where a
 * customer must see a consequence first): it charges nothing, refunds nothing,
 * cancels nothing and never lowers access. It only reads Stripe, and it applies a
 * subscription only when Stripe shows it paid (active or trialing, its latest
 * invoice settled and neither refunded nor disputed) and the result is the same
 * plan or a higher one than the account holds now. Anything that would
 * remove or lower access (Stripe shows the plan ended, unpaid, or a lower tier) is
 * refused and left to the webhooks, the nightly reconciliation or a person, because
 * that would need a card naming what the customer loses.
 */

const PAID_STATUSES: ReadonlySet<string> = new Set(['active', 'trialing']);
/** The statuses in which the webhook keeps a tracked subscription over a new one. */
const KEPT_STATUSES: ReadonlySet<string> = new Set([...PAID_STATUSES, 'past_due']);
/**
 * The applied snapshot is stamped this far in the past: an event Stripe sends
 * again after an outage is older and cannot undo it, while a change made since
 * still applies when the two clocks differ.
 */
const SNAPSHOT_CLOCK_MARGIN_SECONDS = 60;
const UNFINISHED_STATUSES: ReadonlySet<string> = new Set(['incomplete', 'past_due', 'unpaid']);

export type ResyncOutcome =
  | {
      kind: 'applied' | 'already_in_sync';
      planBefore: string;
      planAfter: string;
      facts: SupportActionFact[];
      message: string;
    }
  | {
      kind: 'refused';
      code: ResyncRefusalCode;
      message: string;
      detail: Record<string, string | boolean | null>;
      /** Set when a subscription Stripe shows active was found and not applied: a person has to look. */
      subscriptionId?: string;
    };

type RefusedOutcome = Extract<ResyncOutcome, { kind: 'refused' }>;
type Refusal = Pick<RefusedOutcome, 'code' | 'message'>;

export interface ResyncInput {
  userId: string;
  /** Who asked, for the audit record. */
  source?: 'support_agent' | 'billing_page' | 'nightly_recovery';
  /** Apply this subscription or nothing. Without it, the one the account should have. */
  subscriptionId?: string;
}

export type ResyncRefusalCode =
  | 'billing_unavailable'
  | 'no_web_customer'
  | 'nothing_paid'
  | 'payment_processing'
  | 'payment_incomplete'
  | 'payment_refunded'
  | 'payment_on_hold'
  | 'would_lower_access'
  | 'billed_by_store'
  | 'duplicate_subscription'
  | 'customer_mismatch'
  | 'account_not_found'
  | 'apply_failed';

const PAYMENT_PROCESSING: Refusal = {
  code: 'payment_processing',
  message:
    'Stripe shows your payment is still being processed by your bank, so the plan has not started yet. It starts by itself when the payment completes; nothing needs to be done again.',
};
const PAYMENT_ON_HOLD: Refusal = {
  code: 'payment_on_hold',
  message:
    'A payment on this account is on hold or in dispute with the bank, so the plan was not turned on here. A person will look at it.',
};

function rank(plan: string): number {
  return TIER_ORDER[plan] ?? -1;
}

function label(plan: string): string {
  return getBillingPlanPricing(plan).label;
}

async function effectivePlanOf(db: DatabaseAdapter, userId: string): Promise<string> {
  const bundle = await resolveEntitlementBundle(db, userId);
  return bundle.entitled ? bundle.plan : 'free';
}

/** The subscriptions in Stripe that are the account's own (customer and, when set, the user id the checkout wrote), newest first. */
async function ownSubscriptions(
  stripe: Stripe,
  customerId: string,
  userId: string,
): Promise<Stripe.Subscription[]> {
  const page = await stripe.subscriptions.list({
    customer: customerId,
    status: 'all',
    limit: STRIPE_PAGE_SIZE,
  });
  return page.data
    .filter((subscription) => {
      const named = subscription.metadata?.['user_id'];
      return !named || named === userId;
    })
    .sort((a, b) => b.created - a.created);
}

async function unpaidReason(stripe: Stripe, customerId: string): Promise<Refusal> {
  const payments = await stripe.paymentIntents.list({ customer: customerId, limit: 5 });
  if (payments.data.some((payment) => payment.status === 'processing')) {
    return PAYMENT_PROCESSING;
  }
  if (
    payments.data.some(
      (payment) =>
        payment.status === 'requires_payment_method' || payment.status === 'requires_action',
    )
  ) {
    return {
      code: 'payment_incomplete',
      message:
        'Stripe shows a payment that did not complete (declined or waiting for you to confirm it with your bank), so no plan was bought. Nothing was charged for a plan.',
    };
  }
  return {
    code: 'nothing_paid',
    message:
      'Stripe shows no completed payment for a plan on this account, so there is no paid plan to apply. If you were charged, a person can look at the payment with you.',
  };
}

/**
 * The customer of a subscription whose account has none on record, which is what
 * is left when the write that links them failed at checkout. The metadata of the
 * subscription proves nothing by itself: the completed checkout that made it has
 * to name the same account and customer, as the event the webhook acts on does.
 */
async function customerProvenByCheckout(
  db: DatabaseAdapter,
  stripe: Stripe,
  userId: string,
  subscriptionId: string,
): Promise<string | null> {
  const [sessions, subscription] = await Promise.all([
    stripe.checkout.sessions.list({ subscription: subscriptionId, limit: 1 }),
    stripe.subscriptions.retrieve(subscriptionId),
  ]);
  const session = sessions.data[0];
  const customerId = stripeIdOf(subscription.customer);
  if (
    !customerId ||
    session?.status !== 'complete' ||
    session.mode !== 'subscription' ||
    session.client_reference_id !== userId ||
    stripeIdOf(session.customer) !== customerId
  ) {
    return null;
  }
  const [other] = await db.query<{ id: string }>(
    `select id from public.profiles where stripe_customer_id = $1 and id <> $2
      union all
     select user_id as id from public.subscriptions where stripe_customer_id = $1 and user_id <> $2
      limit 1`,
    [customerId, userId],
  );
  return other ? null : customerId;
}

/** Whether the account keeps another subscription, which makes this one the duplicate the webhook refunds. */
async function keepsAnotherSubscription(
  stripe: Stripe,
  trackedId: string | null | undefined,
  subscriptionId: string,
): Promise<boolean> {
  if (!isStripeSubscriptionId(trackedId) || trackedId === subscriptionId) return false;
  try {
    return KEPT_STATUSES.has((await stripe.subscriptions.retrieve(trackedId)).status);
  } catch (error) {
    if (isStripeResourceMissing(error)) return false;
    throw error;
  }
}

/** Why an active subscription is still not a purchase to honour, or null when it is one. */
async function paymentProblem(
  db: DatabaseAdapter,
  stripe: Stripe,
  subscription: Stripe.Subscription,
  customerId: string,
): Promise<Refusal | null> {
  if (subscription.pause_collection || (await hasOpenDisputeHold(db, customerId))) {
    return PAYMENT_ON_HOLD;
  }
  const invoiceId = stripeIdOf(subscription.latest_invoice);
  const invoice = invoiceId ? await stripe.invoices.retrieve(invoiceId) : null;
  if (invoice?.status !== 'paid') {
    return invoice?.status === 'draft' || invoice?.status === 'open'
      ? PAYMENT_PROCESSING
      : {
          code: 'payment_incomplete',
          message:
            'Stripe shows no completed payment for the current period of this plan, so it was not turned on here. A person will look at it.',
        };
  }

  switch (await subscriptionPaymentStanding(db, stripe, subscription.id)) {
    case 'kept':
    case 'refunded_plan_kept':
      return null;
    case 'disputed':
      return PAYMENT_ON_HOLD;
    // A part refund keeps a plan that runs, but whether to start one is for a person.
    case 'partly_refunded':
    case 'refunded':
      return {
        code: 'payment_refunded',
        message:
          'Stripe shows the payment for this plan was refunded, in full or in part, so the plan was not turned on. A person can check it with you.',
      };
  }
}

/**
 * Applies the account's paid Stripe subscription when the stored plan lags behind
 * it. Idempotent: a second run finds the plan in sync and changes nothing.
 */
export async function resyncSubscriptionFromStripe(
  db: DatabaseAdapter,
  input: ResyncInput,
): Promise<ResyncOutcome> {
  const { userId, subscriptionId: requestedId } = input;
  const refuse = (
    refusal: Refusal,
    detail: RefusedOutcome['detail'] = {},
    subscriptionId = requestedId,
  ): RefusedOutcome => ({
    kind: 'refused',
    ...refusal,
    detail,
    ...(subscriptionId ? { subscriptionId } : {}),
  });

  const stripe = getStripeClientOrNull();
  if (!stripe) {
    return refuse({
      code: 'billing_unavailable',
      message: 'Billing is unavailable right now.',
    });
  }
  const [profile] = await db.query<{ id: string }>(
    'select id from public.profiles where id = $1 limit 1',
    [userId],
  );
  if (!profile) {
    return refuse({
      code: 'account_not_found',
      message: 'This account does not exist any more, so nothing was changed.',
    });
  }
  const row = await readBillingOwnerRow(db, userId);
  const customerId =
    (await resolveBillingCustomerId(db, userId, row)) ??
    (requestedId ? await customerProvenByCheckout(db, stripe, userId, requestedId) : null);
  const mismatch: Refusal = {
    code: 'customer_mismatch',
    message:
      'Stripe holds this subscription for a customer that is not the one on record for this account, so nothing was changed.',
  };
  if (!customerId) {
    return requestedId
      ? refuse(mismatch)
      : refuse(
          {
            code: 'no_web_customer',
            message:
              'This account has never started a web checkout, so there is no web payment to look up. A plan bought in the App Store or Google Play is managed there.',
          },
          { has_web_customer: false },
        );
  }

  const planBefore = await effectivePlanOf(db, userId);
  // Each price resolves to its plan through the account's own Stripe price list.
  await loadStripePriceRegistry(stripe);
  const subscriptions = await ownSubscriptions(stripe, customerId, userId);
  if (requestedId && !subscriptions.some((subscription) => subscription.id === requestedId)) {
    return refuse(mismatch);
  }
  const allPaid = subscriptions.filter((subscription) => PAID_STATUSES.has(subscription.status));
  // The webhook keeps the subscription the account already tracks, else the first one bought.
  const paid =
    allPaid.find((subscription) => subscription.id === row?.stripe_subscription_id) ??
    allPaid.at(-1);

  if (!paid) {
    const unfinished = subscriptions.find((subscription) =>
      UNFINISHED_STATUSES.has(subscription.status),
    );
    return refuse(await unpaidReason(stripe, customerId), {
      stripe_subscription_found: subscriptions.length > 0,
      stripe_subscription_status: unfinished?.status ?? subscriptions[0]?.status ?? null,
      plan_now: label(planBefore),
    });
  }
  const tracked = paid.id === row?.stripe_subscription_id;

  // Metadata never names the plan: it can be stale, and the webhook does not read it either.
  const stripePlan =
    resolvePlanTier(paid.metadata, primarySeatLineItem(paid.items.data)?.price.id) ??
    (tracked ? (row?.plan_tier ?? null) : null);
  if (!stripePlan || rank(stripePlan) <= rank('free')) {
    return refuse(
      {
        code: 'apply_failed',
        message:
          'Stripe holds a paid subscription whose plan this site cannot identify, so nothing was changed. A person will look at it.',
      },
      { stripe_subscription_status: paid.status },
      paid.id,
    );
  }
  if (
    (requestedId && paid.id !== requestedId) ||
    duplicateCollectionSnapshot(paid) ||
    (await keepsAnotherSubscription(stripe, row?.stripe_subscription_id, paid.id))
  ) {
    return refuse(
      {
        code: 'duplicate_subscription',
        message:
          'Stripe shows a second paid subscription next to the one this account already has, so nothing was changed. A person will check whether it has to be refunded.',
      },
      { stripe_plan: label(stripePlan), plan_now: label(planBefore) },
      requestedId ?? paid.id,
    );
  }
  if (rank(stripePlan) < rank(planBefore)) {
    return refuse(
      {
        code: 'would_lower_access',
        message: `Stripe shows ${label(stripePlan)}, which is less than the ${label(planBefore)} this account has now, so nothing was changed here. A person will check which is right.`,
      },
      { stripe_plan: label(stripePlan), plan_now: label(planBefore) },
      paid.id,
    );
  }
  if (stripePlan === planBefore && tracked) {
    const facts = [{ label: 'Plan', value: label(planBefore) }];
    return {
      kind: 'already_in_sync',
      planBefore,
      planAfter: planBefore,
      facts,
      message: `Your ${label(planBefore)} plan is already active on this account and matches what Stripe shows.`,
    };
  }
  if (resolveSubscriptionOwnerHandoff(row, 'stripe').blocked) {
    return refuse(
      {
        code: 'billed_by_store',
        message:
          'This account already has a plan billed by the App Store or Google Play, so the web subscription was not applied. A person will check which one to keep.',
      },
      { stripe_plan: label(stripePlan), plan_now: label(planBefore) },
      paid.id,
    );
  }
  const problem = await paymentProblem(db, stripe, paid, customerId);
  if (problem) {
    return refuse(
      problem,
      { stripe_subscription_status: paid.status, plan_now: label(planBefore) },
      paid.id,
    );
  }

  try {
    // The webhook path, in one transaction like the webhook route runs it, so its
    // per-customer lock serialises with any event that arrives at the same moment.
    // What was checked above is read again under that lock.
    await db.transaction(async (tx) => {
      await lockStripeCustomer(tx, customerId);
      const live = await stripe.subscriptions.retrieve(paid.id);
      const ownerId = (await readBillingOwnerRow(tx, userId))?.stripe_subscription_id ?? null;
      if (
        !PAID_STATUSES.has(live.status) ||
        live.pause_collection ||
        stripeIdOf(live.customer) !== customerId ||
        (ownerId !== paid.id && ownerId !== (row?.stripe_subscription_id ?? null))
      ) {
        throw new Error('The subscription or its account changed while it was being checked');
      }
      await updateSubscriptionFromStripeSubscription(tx, stripe, live, {
        eventSequence: Math.floor(Date.now() / 1000) - SNAPSHOT_CLOCK_MARGIN_SECONDS,
        liveSnapshot: true,
      });
    });
  } catch (error) {
    logger.error(
      { error, userId, stripeSubscriptionId: paid.id, source: input.source },
      'A paid Stripe subscription could not be applied',
    );
    return refuse(
      {
        code: 'apply_failed',
        message:
          'Stripe shows the plan paid, but it could not be applied to the account just now. A person will finish it.',
      },
      { stripe_plan: label(stripePlan) },
      paid.id,
    );
  }

  // Verify: the entitlement the product grants now, read back after the write.
  const planAfter = await effectivePlanOf(db, userId);
  await recordAuditEvent({
    userId,
    eventType: 'plan_changed',
    detail: {
      resourceType: 'subscription',
      resourceId: paid.id,
      source: input.source ?? 'support_agent',
      previousPlanTier: planBefore,
      planTier: planAfter,
      status: 'resynced_from_stripe',
    },
  });
  const facts: SupportActionFact[] = [
    { label: 'Plan before', value: label(planBefore) },
    { label: 'Plan now', value: label(planAfter) },
  ];
  if (rank(planAfter) < rank(stripePlan)) {
    return refuse(
      {
        code: 'apply_failed',
        message: `Stripe shows ${label(stripePlan)} paid, but the account still shows ${label(planAfter)} after applying it. A person will finish it.`,
      },
      { stripe_plan: label(stripePlan), plan_now: label(planAfter) },
      paid.id,
    );
  }
  return {
    kind: 'applied',
    planBefore,
    planAfter,
    facts,
    message: `Your payment was found in Stripe and your ${label(planAfter)} plan is now active on this account${planBefore === planAfter ? '' : ` (it showed ${label(planBefore)} before)`}.`,
  };
}

/** Posts the verified result into the conversation, once per run. */
export async function postResyncEvent(
  db: DatabaseAdapter,
  conversationId: string,
  outcome: Extract<ResyncOutcome, { kind: 'applied' | 'already_in_sync' }>,
): Promise<void> {
  try {
    await appendConversationEvent(db, {
      conversationId,
      eventType: 'action_completed',
      body: outcome.message,
      payload: {
        proposalId: null,
        actionId: 'billing.resync_subscription',
        title: 'Apply your paid plan',
        outcome: 'ok',
        facts: outcome.facts,
      },
    });
  } catch (error) {
    logger.error(
      { error, conversationId },
      'A plan resync could not be posted to its conversation',
    );
  }
}
