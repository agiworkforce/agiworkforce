import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { SupportActionFact } from '@agiworkforce/cloud-contracts/support';
import { getBillingPlanPricing } from '@agiworkforce/types';
import type { Stripe } from '@/lib/stripe-types';

import { updateSubscriptionFromStripeSubscription } from '@/app/api/stripe-webhook/lib/db';
import { logger } from '@/lib/logger';
import { resolvePlanTier } from '@/lib/price-tier-mapping';
import { recordAuditEvent } from '@/lib/security-audit';
import { getStripeClientOrNull } from '@/lib/server/stripe-client';
import { TIER_ORDER } from '@/lib/server/stripe-plan-change';
import { resolveEntitlementBundle } from '@/lib/services/entitlement-resolution';
import { loadStripePriceRegistry } from '@/lib/stripe-price-registry';
import { appendConversationEvent } from '@/lib/support/conversation';
import { readSubjectBilling } from '@/lib/support/tools/read/billing';

/**
 * "I paid but my account still shows Free": the subscription Stripe holds for the
 * account's own customer is applied through the webhook's own code
 * (`updateSubscriptionFromStripeSubscription`, which the nightly reconciliation
 * also uses), as if the missed event had arrived now.
 *
 * Why it runs without a confirmation card (D-2026-12-13-06 asks for a card where a
 * customer must see a consequence first): it charges nothing, refunds nothing,
 * cancels nothing and never lowers access. It only reads Stripe, and it applies a
 * subscription only when Stripe shows it paid (active or trialing) and the result
 * is the same plan or a higher one than the account holds now. Anything that would
 * remove or lower access (Stripe shows the plan ended, unpaid, or a lower tier) is
 * refused and left to the webhooks, the nightly reconciliation or a person, because
 * that would need a card naming what the customer loses.
 */

const PAID_STATUSES: ReadonlySet<string> = new Set(['active', 'trialing']);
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
    };

export type ResyncRefusalCode =
  | 'billing_unavailable'
  | 'no_web_customer'
  | 'nothing_paid'
  | 'payment_processing'
  | 'payment_incomplete'
  | 'would_lower_access'
  | 'apply_failed';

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

/** The account's newest subscription in Stripe that is its own (customer and, when set, the user id the checkout wrote). */
async function ownSubscriptions(
  stripe: Stripe,
  customerId: string,
  userId: string,
): Promise<Stripe.Subscription[]> {
  const page = await stripe.subscriptions.list({ customer: customerId, status: 'all', limit: 20 });
  return page.data
    .filter((subscription) => {
      const named = subscription.metadata?.['user_id'];
      return !named || named === userId;
    })
    .sort((a, b) => b.created - a.created);
}

async function unpaidReason(
  stripe: Stripe,
  customerId: string,
): Promise<{ code: ResyncRefusalCode; message: string }> {
  const payments = await stripe.paymentIntents.list({ customer: customerId, limit: 5 });
  if (payments.data.some((payment) => payment.status === 'processing')) {
    return {
      code: 'payment_processing',
      message:
        'Stripe shows your payment is still being processed by your bank, so the plan has not started yet. It starts by itself when the payment completes; nothing needs to be done again.',
    };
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
 * Applies the account's paid Stripe subscription when the stored plan lags behind
 * it. Idempotent: a second run finds the plan in sync and changes nothing.
 */
export async function resyncSubscriptionFromStripe(
  db: DatabaseAdapter,
  input: { userId: string; conversationId: string },
): Promise<ResyncOutcome> {
  const stripe = getStripeClientOrNull();
  if (!stripe) {
    return {
      kind: 'refused',
      code: 'billing_unavailable',
      message: 'Billing is unavailable right now.',
      detail: {},
    };
  }
  const billing = await readSubjectBilling(db, input.userId);
  if (!billing.customerId) {
    return {
      kind: 'refused',
      code: 'no_web_customer',
      message:
        'This account has never started a web checkout, so there is no web payment to look up. A plan bought in the App Store or Google Play is managed there.',
      detail: { has_web_customer: false },
    };
  }

  const planBefore = await effectivePlanOf(db, input.userId);
  // Each price resolves to its plan through the account's own Stripe price list.
  await loadStripePriceRegistry(stripe);
  const subscriptions = await ownSubscriptions(stripe, billing.customerId, input.userId);
  const paid = subscriptions.find((subscription) => PAID_STATUSES.has(subscription.status));

  if (!paid) {
    const unfinished = subscriptions.find((subscription) =>
      UNFINISHED_STATUSES.has(subscription.status),
    );
    const reason = await unpaidReason(stripe, billing.customerId);
    return {
      kind: 'refused',
      code: reason.code,
      message: reason.message,
      detail: {
        stripe_subscription_found: subscriptions.length > 0,
        stripe_subscription_status: unfinished?.status ?? subscriptions[0]?.status ?? null,
        plan_now: label(planBefore),
      },
    };
  }

  const stripePlan =
    resolvePlanTier(paid.metadata, paid.items.data[0]?.price.id) ??
    paid.metadata?.['plan_tier'] ??
    null;
  if (!stripePlan) {
    return {
      kind: 'refused',
      code: 'apply_failed',
      message:
        'Stripe holds a paid subscription whose plan this site cannot identify, so nothing was changed. A person will look at it.',
      detail: { stripe_subscription_status: paid.status },
    };
  }
  if (rank(stripePlan) < rank(planBefore)) {
    return {
      kind: 'refused',
      code: 'would_lower_access',
      message: `Stripe shows ${label(stripePlan)}, which is less than the ${label(planBefore)} this account has now, so nothing was changed here. A person will check which is right.`,
      detail: { stripe_plan: label(stripePlan), plan_now: label(planBefore) },
    };
  }
  if (stripePlan === planBefore) {
    const facts = [{ label: 'Plan', value: label(planBefore) }];
    return {
      kind: 'already_in_sync',
      planBefore,
      planAfter: planBefore,
      facts,
      message: `Your ${label(planBefore)} plan is already active on this account and matches what Stripe shows.`,
    };
  }

  try {
    // The webhook path, in one transaction like the webhook route runs it, so its
    // per-customer lock serialises with any event that arrives at the same moment.
    await db.transaction((tx) => updateSubscriptionFromStripeSubscription(tx, stripe, paid));
  } catch (error) {
    logger.error(
      { error, userId: input.userId, stripeSubscriptionId: paid.id },
      'A paid Stripe subscription could not be applied from support',
    );
    return {
      kind: 'refused',
      code: 'apply_failed',
      message:
        'Stripe shows the plan paid, but it could not be applied to the account just now. A person will finish it.',
      detail: { stripe_plan: label(stripePlan) },
    };
  }

  // Verify: the entitlement the product grants now, read back after the write.
  const planAfter = await effectivePlanOf(db, input.userId);
  await recordAuditEvent({
    userId: input.userId,
    eventType: 'plan_changed',
    detail: {
      resourceType: 'subscription',
      resourceId: paid.id,
      source: 'support_agent',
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
    return {
      kind: 'refused',
      code: 'apply_failed',
      message: `Stripe shows ${label(stripePlan)} paid, but the account still shows ${label(planAfter)} after applying it. A person will finish it.`,
      detail: { stripe_plan: label(stripePlan), plan_now: label(planAfter) },
    };
  }
  return {
    kind: 'applied',
    planBefore,
    planAfter,
    facts,
    message: `Your payment was found in Stripe and your ${label(planAfter)} plan is now active on this account (it showed ${label(planBefore)} before).`,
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
