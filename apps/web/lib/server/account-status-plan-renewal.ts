import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isPerSeatBillingPlan } from '@agiworkforce/types';

import { hasOpenDisputeHold } from '@/app/api/stripe-webhook/lib/dispute-events';
import {
  STORE_BILLING_NAME,
  isStoreBillingSource,
} from '@/lib/billing/store-subscription-management';
import { logger } from '@/lib/logger';
import { recordAuditEvent } from '@/lib/security-audit';
import { recordStoredRenewal } from '@/lib/server/account-deletion-plan-renewal';
import type { AdminAccountStatus } from '@/lib/server/admin-account-actions';
import { readBillingOwnerRow, type BillingOwnerRow } from '@/lib/server/billing-owner-row';
import {
  restoreStripeRenewalAfterSuspension,
  stopStripeRenewalForSuspension,
} from '@/lib/server/payments/stripe-provider';
import { isStripeSubscriptionId } from '@/lib/server/stripe-resource-ids';
import {
  isTerminalSubscriptionStatus,
  resolveSubscriptionBillingSource,
} from '@/lib/server/subscription-billing-owner';

export interface AccountStatusPlanStep {
  status: 'none' | 'stopped' | 'already_ending' | 'store_billed' | 'restored' | 'failed';
  /** What happened to the plan, for the operator; null when there is nothing to say. */
  message: string | null;
}

const NO_PLAN: AccountStatusPlanStep = { status: 'none', message: null };

async function recordPlanChange(
  userId: string,
  subscriptionId: string,
  planTier: string,
  status: 'cancel_scheduled' | 'schedule_released' | 'resumed',
): Promise<void> {
  await recordAuditEvent({
    userId,
    eventType: 'plan_changed',
    detail: {
      resourceType: 'subscription',
      resourceId: subscriptionId,
      source: 'account_status',
      planTier,
      status,
    },
  });
}

const RETRIES_STOPPED = 'The payment that failed for this period is no longer retried.';
const CHANGE_REMOVED = 'A scheduled plan change was removed';

/** A tag from before an account was open again no longer says who stopped the renewal. */
async function wasOpenBefore(
  db: DatabaseAdapter,
  userId: string,
  actionReference: string,
): Promise<boolean> {
  const [previous] = await db.query<{ action: string }>(
    `select action from public.admin_account_actions
      where user_id = $1 and id::text <> $2
      order by created_at desc
      limit 1`,
    [userId, actionReference],
  );
  return previous?.action === 'reactivate-user';
}

async function stopRenewal(
  db: DatabaseAdapter,
  userId: string,
  row: BillingOwnerRow,
  subscriptionId: string,
  actionReference: string,
): Promise<AccountStatusPlanStep> {
  const stop = await stopStripeRenewalForSuspension(
    subscriptionId,
    actionReference,
    await wasOpenBefore(db, userId, actionReference),
  );
  if (stop.outcome === 'ended') return NO_PLAN;
  if (stop.outcome === 'not_renewing') {
    return {
      status: 'already_ending',
      message: [
        'Their web plan was already set to end.',
        ...(stop.retriesStopped ? [RETRIES_STOPPED] : []),
      ].join(' '),
    };
  }
  if (stop.outcome === 'still_renewing') {
    await recordPlanChange(userId, subscriptionId, row.plan_tier, 'schedule_released');
    return {
      status: 'failed',
      message: `${CHANGE_REMOVED}, but their plan could not be stopped from renewing. Submit again to retry it, or cancel it in Stripe.`,
    };
  }
  await recordStoredRenewal(db, userId, subscriptionId, true, stop.canceledAt);
  await recordPlanChange(userId, subscriptionId, row.plan_tier, 'cancel_scheduled');
  return {
    status: 'stopped',
    message: [
      stop.retriesStopped
        ? `Their web plan no longer renews and ends with the current period. ${RETRIES_STOPPED}`
        : 'Their web plan no longer renews and ends with the period already paid for.',
      'Nothing is refunded.',
      ...(isPerSeatBillingPlan(row.plan_tier)
        ? ['Everyone with a seat on it loses the plan on that day.']
        : []),
      ...(stop.changeRemoved
        ? [`${CHANGE_REMOVED}, so reactivating the account does not turn renewal back on.`]
        : []),
    ].join(' '),
  };
}

/**
 * A suspended or banned account cannot reach billing to cancel, so the renewal
 * is stopped with the account. A store-billed plan is only its customer's to stop.
 */
async function stopPlanRenewalForSuspension(
  db: DatabaseAdapter,
  userId: string,
  actionReference: string,
): Promise<AccountStatusPlanStep> {
  try {
    const row = await readBillingOwnerRow(db, userId);
    if (!row || isTerminalSubscriptionStatus(row.status)) return NO_PLAN;
    if (isStripeSubscriptionId(row.stripe_subscription_id)) {
      return await stopRenewal(db, userId, row, row.stripe_subscription_id, actionReference);
    }
    const source = resolveSubscriptionBillingSource(row);
    if (isStoreBillingSource(source)) {
      return {
        status: 'store_billed',
        message: `Their plan is billed by ${STORE_BILLING_NAME[source]}, which keeps charging until the customer cancels it there.`,
      };
    }
    if (source === 'none' || source === 'manual') return NO_PLAN;
    logger.error({ userId, source }, 'The plan of a suspended account matches no purchase');
    return {
      status: 'failed',
      message:
        'Their plan could not be matched to a purchase, so it may keep renewing. Find the customer in Stripe and cancel it there.',
    };
  } catch (error) {
    logger.error({ error, userId }, 'The renewal of a suspended account could not be stopped');
    return {
      status: 'failed',
      message:
        'Their plan could not be stopped from renewing. Submit again to retry it, or cancel it in Stripe.',
    };
  }
}

async function restorePlanRenewalAfterReactivation(
  db: DatabaseAdapter,
  userId: string,
  actionReference: string,
): Promise<AccountStatusPlanStep> {
  try {
    const row = await readBillingOwnerRow(db, userId);
    const subscriptionId = row?.stripe_subscription_id;
    if (!row || isTerminalSubscriptionStatus(row.status)) return NO_PLAN;
    if (!isStripeSubscriptionId(subscriptionId)) return NO_PLAN;
    const disputed = await hasOpenDisputeHold(db, row.stripe_customer_id);
    const restore = await restoreStripeRenewalAfterSuspension(subscriptionId, actionReference);
    if (restore.outcome === 'unchanged') return NO_PLAN;
    const ends = restore.outcome === 'ends';
    await recordStoredRenewal(db, userId, subscriptionId, ends, restore.canceledAt);
    await recordPlanChange(
      userId,
      subscriptionId,
      row.plan_tier,
      ends ? 'cancel_scheduled' : 'resumed',
    );
    if (ends) {
      return {
        status: 'stopped',
        message:
          'The suspension had removed a scheduled plan change, so their web plan ends with this period instead of renewing at the old plan.',
      };
    }
    if (disputed) {
      return {
        status: 'restored',
        message:
          'Their web plan renews again, but it stays on hold and no payment is taken while their card dispute is open.',
      };
    }
    return {
      status: 'restored',
      message: restore.unpaid
        ? 'Their web plan renews again. The failed payment is not retried; they pay it from their billing settings.'
        : 'Their web plan renews again.',
    };
  } catch (error) {
    logger.error({ error, userId }, 'The renewal of a reactivated account could not be restored');
    return {
      status: 'failed',
      message:
        'If the suspension stopped their plan from renewing, it still ends with this period. Submit again to retry it.',
    };
  }
}

const MAX_OVERTAKEN_CHANGES = 3;

async function readOpenState(db: DatabaseAdapter, userId: string): Promise<boolean | null> {
  try {
    const [profile] = await db.query<{ account_status: string | null }>(
      'select account_status from public.profiles where id = $1 limit 1',
      [userId],
    );
    const status = profile?.account_status;
    if (status === 'active') return true;
    return status === 'suspended' || status === 'banned' ? false : null;
  } catch (error) {
    logger.error({ error, userId }, 'Could not check that the plan follows the account status');
    return null;
  }
}

/**
 * Makes the web plan follow a change of account status. Stripe can answer after
 * a later change to the same account has finished, so the status is read again
 * afterwards and the plan follows what it says then.
 */
export async function settlePlanRenewalForAccountStatus(
  db: DatabaseAdapter,
  userId: string,
  status: AdminAccountStatus,
  actionReference: string,
): Promise<AccountStatusPlanStep> {
  const settle = (open: boolean, reference: string) =>
    open
      ? restorePlanRenewalAfterReactivation(db, userId, reference)
      : stopPlanRenewalForSuspension(db, userId, reference);
  let open = status === 'active';
  let step = await settle(open, actionReference);
  for (let overtaken = 1; overtaken <= MAX_OVERTAKEN_CHANGES; overtaken += 1) {
    const current = await readOpenState(db, userId);
    if (current === null || current === open) break;
    open = current;
    const earlier = step.status === 'failed' ? null : step.message;
    const later = await settle(open, `${actionReference}:${overtaken}`);
    step = {
      status: later.status,
      message: [
        earlier,
        'The account was changed again meanwhile, so the plan follows the newer change.',
        later.message,
      ]
        .filter(Boolean)
        .join(' '),
    };
  }
  return step;
}
