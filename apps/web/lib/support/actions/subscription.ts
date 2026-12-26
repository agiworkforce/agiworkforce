import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { SupportActionFact } from '@agiworkforce/cloud-contracts/support';
import { getBillingPlanPricing, isPerSeatBillingPlan } from '@agiworkforce/types';
import { z } from 'zod';

import { formatPaymentAmount } from '@/lib/billing/refund-requests';
import { isAppError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { getStripeClientOrNull } from '@/lib/server/stripe-client';
import { keepCurrentPlan, readPlanChangeState } from '@/lib/server/stripe-plan-change';
import { releaseFinishedSchedule } from '@/lib/server/stripe-subscription-schedule';
import {
  requireManagedStripeSubscription,
  type ManagedStripeSubscription,
} from '@/lib/server/stripe-upgrade-subscription';
import type { Stripe } from '@/lib/stripe-types';
import { appendConversationEvent } from '@/lib/support/conversation';
import { recordCustomerActionRun } from '@/lib/support/tools/recorder';
import type {
  ConversationActionContext,
  ConversationActionResult,
  ConversationActionSpec,
  PreparedConversationAction,
} from './conversation-actions';
import { formatChargeDate } from './refund';
import { SupportActionRefusal } from './types';

/**
 * Cancel at the period end and resume (D-2026-12-13-06). Both act on the
 * account's own web subscription only: a store-billed plan, an organization
 * seat or a plan without a Stripe subscription is refused by the same check the
 * billing settings use (`requireManagedStripeSubscription`). Cancelling stops
 * the next renewal and refunds nothing; resuming undoes it before the period
 * ends. Each result is read back from Stripe before the customer is told.
 */

const NoParamsSchema = z.object({}).strict();
type NoParams = z.infer<typeof NoParamsSchema>;

const BILLING_SETTINGS = '/settings/billing';

function stripeOrRefuse(): Stripe {
  const stripe = getStripeClientOrNull();
  if (!stripe) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      409,
      'Billing is unavailable right now, so nothing was changed.',
    );
  }
  return stripe;
}

/** The billing check's own user-safe refusal (store-billed, a seat, no plan) as the action's. */
async function managedOrRefuse(
  stripe: Stripe,
  db: DatabaseAdapter,
  userId: string,
): Promise<ManagedStripeSubscription> {
  try {
    return await requireManagedStripeSubscription(stripe, db, userId);
  } catch (error) {
    if (isAppError(error)) {
      throw new SupportActionRefusal('SUPPORT_ACTION_UNAVAILABLE', 409, error.message, {
        control: { label: 'Billing', href: BILLING_SETTINGS },
      });
    }
    throw error;
  }
}

function dateOf(iso: string | null): string | null {
  return iso ? formatChargeDate(iso) : null;
}

function priceFact(price: { amountCents: number; currency: string; interval: string } | null) {
  return price
    ? `${formatPaymentAmount(price.amountCents, price.currency)} per ${price.interval === 'yearly' ? 'year' : 'month'}`
    : null;
}

async function prepareCancel(
  context: ConversationActionContext,
  _params: NoParams,
): Promise<PreparedConversationAction> {
  const stripe = stripeOrRefuse();
  const managed = await managedOrRefuse(stripe, context.db, context.userId);
  const state = await readPlanChangeState(stripe, managed);
  const label = getBillingPlanPricing(state.plan).label;
  if (state.cancelAt) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      409,
      `Your ${label} plan is already set to end on ${dateOf(state.cancelAt)}. Nothing else needs to be done; you can resume it before then.`,
    );
  }
  if (state.scheduledChange) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      409,
      `A change to ${getBillingPlanPricing(state.scheduledChange.plan).label} is scheduled for ${dateOf(state.scheduledChange.effectiveAt)}. Remove it in billing settings first, or ask for a person.`,
      { control: { label: 'Billing', href: BILLING_SETTINGS } },
    );
  }
  if (!state.periodEnd) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      409,
      'Your billing period could not be read, so nothing was changed. Please try again, or ask for a person.',
    );
  }
  const ends = dateOf(state.periodEnd)!;
  const facts: SupportActionFact[] = [
    { label: 'Plan', value: label },
    { label: 'Plan ends', value: ends },
    { label: 'Until then', value: `You keep ${label} and its usage allowance` },
    { label: 'Charges', value: 'No further renewals. Nothing already paid is refunded.' },
  ];
  const price = priceFact(state.price);
  if (price) facts.push({ label: 'Renewal you stop', value: price });
  return {
    summary: `Cancel your ${label} plan at the end of the current period, on ${ends}.`,
    effects: [
      `Your ${label} plan stays active until ${ends}, then the account moves to Free.`,
      'Your next renewal is not charged. This is not a refund; ask for one separately if you want one.',
      ...(isPerSeatBillingPlan(state.plan)
        ? ['Everyone with a seat on this plan loses it on the same day.']
        : []),
      ...((await reloadsAutomatically(context.db, context.userId)) ? [RELOAD_STILL_ON] : []),
      `You can resume the plan any time before ${ends}.`,
    ],
    facts,
    reversible: true,
    expectation: {
      subscriptionId: managed.subscriptionId,
      plan: state.plan,
      periodEnd: state.periodEnd,
    },
  };
}

async function prepareResume(
  context: ConversationActionContext,
  _params: NoParams,
): Promise<PreparedConversationAction> {
  const stripe = stripeOrRefuse();
  const managed = await managedOrRefuse(stripe, context.db, context.userId);
  const state = await readPlanChangeState(stripe, managed);
  const label = getBillingPlanPricing(state.plan).label;
  if (!state.cancelAt && !state.scheduledChange) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      409,
      `Your ${label} plan is not set to end, so there is nothing to resume.`,
    );
  }
  const renews = dateOf(state.periodEnd);
  const price = priceFact(state.price);
  const facts: SupportActionFact[] = [
    { label: 'Plan', value: label },
    ...(renews ? [{ label: 'Next renewal', value: renews }] : []),
    ...(price ? [{ label: 'Renewal price', value: price }] : []),
  ];
  if (state.scheduledChange) {
    facts.push({
      label: 'Scheduled change removed',
      value: `The move to ${getBillingPlanPricing(state.scheduledChange.plan).label} on ${dateOf(state.scheduledChange.effectiveAt)}`,
    });
  }
  return {
    summary: `Keep your ${label} plan: it renews${renews ? ` on ${renews}` : ''} instead of ending.`,
    effects: [
      `Your ${label} plan renews at the end of the period and you are charged for it then.`,
      ...(state.scheduledChange ? ['The scheduled plan change is removed.'] : []),
      'You can cancel again at any time before the renewal.',
    ],
    facts,
    reversible: true,
    expectation: {
      subscriptionId: managed.subscriptionId,
      plan: state.plan,
      cancelAt: state.cancelAt,
      scheduledPlan: state.scheduledChange?.plan ?? null,
    },
  };
}

/** Ending the plan leaves automatic credit reload as it is, and that charges the card on its own. */
const RELOAD_STILL_ON =
  'Automatic credit reload is on and can still charge your card until you turn it off in Settings, Billing.';

async function reloadsAutomatically(db: DatabaseAdapter, userId: string): Promise<boolean> {
  try {
    const [row] = await db.query<{ enabled: boolean }>(
      'select enabled from public.auto_reload_settings where user_id = $1',
      [userId],
    );
    return row?.enabled === true;
  } catch (error) {
    logger.warn({ error, userId }, 'Could not read whether credits reload automatically');
    return false;
  }
}

async function storeCancellation(
  db: DatabaseAdapter,
  userId: string,
  subscription: Stripe.Subscription,
): Promise<void> {
  try {
    await db.execute(
      `update public.subscriptions
          set cancel_at_period_end = $2,
              canceled_at = $3,
              updated_at = now()
        where user_id = $1 and stripe_subscription_id = $4`,
      [
        userId,
        subscription.cancel_at_period_end || subscription.cancel_at !== null,
        subscription.canceled_at ? new Date(subscription.canceled_at * 1000).toISOString() : null,
        subscription.id,
      ],
    );
  } catch (error) {
    logger.warn(
      { error, userId, subscriptionId: subscription.id },
      'Changed in Stripe; the stored cancellation flag waits for the subscription webhook',
    );
  }
}

async function postActionEvent(input: {
  conversationId: string;
  proposalId: string;
  actionId: string;
  title: string;
  body: string;
  facts: SupportActionFact[];
}): Promise<void> {
  try {
    await appendConversationEvent(getNeonDb(), {
      conversationId: input.conversationId,
      eventType: 'action_completed',
      body: input.body,
      payload: {
        proposalId: input.proposalId,
        actionId: input.actionId,
        title: input.title,
        outcome: 'ok',
        facts: input.facts.slice(0, 8),
      },
    });
  } catch (error) {
    logger.error(
      { error, conversationId: input.conversationId, actionId: input.actionId },
      'A completed support action could not be posted to its conversation',
    );
  }
}

async function executeCancel(
  context: ConversationActionContext & { proposalId: string; request?: Request },
  _params: NoParams,
  prepared: PreparedConversationAction,
): Promise<ConversationActionResult> {
  const stripe = stripeOrRefuse();
  const subscriptionId = String(prepared.expectation['subscriptionId']);
  // While a schedule holds the subscription, its end is the schedule's to set.
  const scheduleClear = await releaseFinishedSchedule(
    stripe,
    await stripe.subscriptions.retrieve(subscriptionId),
    `support-cancel:${context.proposalId}:release`,
  );
  if (!scheduleClear) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_PROPOSAL_SPENT',
      409,
      'A plan change was scheduled since this was offered, so nothing was done. Remove it in billing settings first.',
      { control: { label: 'Billing', href: BILLING_SETTINGS } },
    );
  }
  const updated = await stripe.subscriptions.update(
    subscriptionId,
    { cancel_at_period_end: true },
    { idempotencyKey: `support-cancel:${context.proposalId}` },
  );
  // Read back what Stripe now holds; the customer is told only what it confirms.
  const verified = await stripe.subscriptions.retrieve(updated.id);
  if (!verified.cancel_at_period_end && verified.cancel_at === null) {
    throw new Error('Stripe did not record the cancellation at period end');
  }
  await storeCancellation(context.db, context.userId, verified);
  await recordAuditEvent({
    userId: context.userId,
    eventType: 'plan_changed',
    ...(context.request ? { request: context.request } : {}),
    detail: {
      resourceType: 'subscription',
      resourceId: subscriptionId,
      source: 'support_agent',
      planTier: String(prepared.expectation['plan']),
      status: 'cancel_scheduled',
    },
  });
  const ends = dateOf(String(prepared.expectation['periodEnd']))!;
  const label = getBillingPlanPricing(String(prepared.expectation['plan'])).label;
  const reloads = await reloadsAutomatically(context.db, context.userId);
  const message = `Your ${label} plan is set to end on ${ends}. You keep it until then, and the plan is not charged again. You can resume it before then.${reloads ? ` ${RELOAD_STILL_ON}` : ''}`;
  const facts: SupportActionFact[] = [
    { label: 'Plan', value: label },
    { label: 'Plan ends', value: ends },
  ];
  await postActionEvent({
    conversationId: context.conversationId,
    proposalId: context.proposalId,
    actionId: cancelAtPeriodEndAction.id,
    title: cancelAtPeriodEndAction.title,
    body: message,
    facts,
  });
  await recordCustomerActionRun(context.db, {
    conversationId: context.conversationId,
    ticketId: null,
    customerUserId: context.userId,
    tool: 'subscription.cancel_at_period_end',
    status: 'succeeded',
    summary: `Cancellation at period end confirmed by Stripe; the plan ends ${ends}.`,
    findings: {
      plan: label,
      ends_at: String(prepared.expectation['periodEnd']),
      verified_in_stripe: true,
    },
    errorCode: null,
    idempotencyKey: `confirm:${context.proposalId}`,
  });
  return { outcome: 'ok', message, facts };
}

async function executeResume(
  context: ConversationActionContext & { proposalId: string; request?: Request },
  _params: NoParams,
  prepared: PreparedConversationAction,
): Promise<ConversationActionResult> {
  const stripe = stripeOrRefuse();
  const managed = await managedOrRefuse(stripe, context.db, context.userId);
  if (managed.subscriptionId !== prepared.expectation['subscriptionId']) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_PROPOSAL_SPENT',
      409,
      'Your subscription changed since this was offered, so nothing was done.',
    );
  }
  const kept = await keepCurrentPlan(stripe, managed, `support-resume:${context.proposalId}`);
  const verified = await stripe.subscriptions.retrieve(kept.managed.subscriptionId);
  if (verified.cancel_at_period_end || verified.cancel_at !== null || verified.schedule) {
    throw new Error('Stripe still holds an end date or a schedule after the resume');
  }
  await storeCancellation(context.db, context.userId, verified);
  await recordAuditEvent({
    userId: context.userId,
    eventType: 'plan_changed',
    ...(context.request ? { request: context.request } : {}),
    detail: {
      resourceType: 'subscription',
      resourceId: managed.subscriptionId,
      source: 'support_agent',
      planTier: String(prepared.expectation['plan']),
      status: 'resumed',
    },
  });
  const label = getBillingPlanPricing(String(prepared.expectation['plan'])).label;
  const message = `Your ${label} plan will renew as usual; it is no longer set to end.`;
  const facts: SupportActionFact[] = [{ label: 'Plan', value: label }];
  await postActionEvent({
    conversationId: context.conversationId,
    proposalId: context.proposalId,
    actionId: resumeSubscriptionAction.id,
    title: resumeSubscriptionAction.title,
    body: message,
    facts,
  });
  await recordCustomerActionRun(context.db, {
    conversationId: context.conversationId,
    ticketId: null,
    customerUserId: context.userId,
    tool: 'subscription.resume',
    status: 'succeeded',
    summary: 'Resume confirmed by Stripe; the plan renews.',
    findings: { plan: label, verified_in_stripe: true },
    errorCode: null,
    idempotencyKey: `confirm:${context.proposalId}`,
  });
  return { outcome: 'ok', message, facts };
}

export const cancelAtPeriodEndAction: ConversationActionSpec<NoParams> = {
  id: 'cancel_subscription_at_period_end',
  title: 'Cancel at the end of the period',
  params: NoParamsSchema,
  prepare: prepareCancel,
  execute: executeCancel,
};

export const resumeSubscriptionAction: ConversationActionSpec<NoParams> = {
  id: 'resume_subscription',
  title: 'Keep your plan',
  params: NoParamsSchema,
  prepare: prepareResume,
  execute: executeResume,
};
