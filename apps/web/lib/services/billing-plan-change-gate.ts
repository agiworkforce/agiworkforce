import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { isPerSeatBillingPlan } from '@agiworkforce/types';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { hasLiveBillingRelationship } from '@/lib/services/subscription-access-policy';

export const PLAN_CHANGE_REFUSED_DURING_DELETION =
  'Cancel the account deletion to change your plan.';

export const TOP_UP_REFUSED_DURING_DELETION = 'Cancel the account deletion to buy credits.';

const PLAN_CHANGE_UNVERIFIED = 'Your account status could not be verified. Nothing was changed.';

export const PLAN_CHANGE_REFUSED_DURING_DISPUTE =
  'Your plan is on hold while a payment dispute is open.';

export const TOP_UP_REFUSED_ON_HOLD =
  'Your credits are on hold while we check a purchase, so you cannot buy more yet. Contact support if this looks wrong.';

export const WORKSPACE_PURCHASE_REFUSED_DURING_DELETION =
  'Your workspace is scheduled for deletion. Cancel the workspace deletion in Settings > Workspace before you buy this plan. Nothing was charged.';

export const WORKSPACE_PURCHASE_REFUSED_WHILE_PAID_BY_ANOTHER =
  'Someone else’s plan already pays for your workspace. Ask them to cancel it in Settings > Billing, and buy your own once it ends. Nothing was charged.';

export type AccountBillingHold = 'deletion_scheduled' | 'dispute_open' | 'credits_on_hold';

/**
 * A purchase while the account is scheduled for erasure, or while a chargeback
 * holds it, would take payment for something the account is about to lose.
 */
export async function readAccountBillingHold(
  db: DatabaseAdapter,
  userId: string,
  purchase: 'plan' | 'credits' = 'plan',
): Promise<AccountBillingHold | null> {
  const [state] = await db.query<{ deletion_scheduled: boolean; dispute_open: boolean }>(
    `select exists (
              select 1 from public.profiles
               where id = $1 and deletion_scheduled_for is not null
            ) as deletion_scheduled,
            exists (
              select 1 from public.billing_disputes
               where user_id = $1 and outcome = 'open'
            ) as dispute_open`,
    [userId],
  );
  if (state?.deletion_scheduled) return 'deletion_scheduled';
  if (state?.dispute_open) return 'dispute_open';
  if (purchase === 'credits') {
    const [profile] = await db.query<{ on_hold: boolean }>(
      'select usage_credits_held_at is not null as on_hold from public.profiles where id = $1',
      [userId],
    );
    if (profile?.on_hold) return 'credits_on_hold';
  }
  return null;
}

export async function assertPlanChangeAllowed(
  db: DatabaseAdapter,
  userId: string,
  purchase: 'plan' | 'credits' = 'plan',
): Promise<void> {
  let hold: AccountBillingHold | null;
  try {
    hold = await readAccountBillingHold(db, userId, purchase);
  } catch (error) {
    logger.error({ error, userId }, 'Purchase refused: account hold state could not be read');
    throw createError.serviceUnavailable(PLAN_CHANGE_UNVERIFIED).asUserSafe();
  }
  if (hold === 'deletion_scheduled') {
    throw createError
      .conflict(
        purchase === 'credits'
          ? TOP_UP_REFUSED_DURING_DELETION
          : PLAN_CHANGE_REFUSED_DURING_DELETION,
      )
      .asUserSafe();
  }
  if (hold === 'credits_on_hold') {
    throw createError.conflict(TOP_UP_REFUSED_ON_HOLD).asUserSafe();
  }
  if (hold === 'dispute_open') {
    throw createError.conflict(PLAN_CHANGE_REFUSED_DURING_DISPUTE).asUserSafe();
  }
}

/**
 * A per-seat plan pays for the workspace its buyer owns. While that workspace is
 * due to be erased, or another person's subscription is attached to it, the
 * payment would buy nothing.
 */
async function readWorkspacePurchaseRefusal(
  db: DatabaseAdapter,
  userId: string,
): Promise<string | null> {
  const workspaces = await db.query<{ deletion_scheduled: boolean }>(
    `select workspace.deletion_scheduled_for is not null as deletion_scheduled
       from public.organizations workspace
      where workspace.owner_user_id = $1`,
    [userId],
  );
  if (workspaces.length === 0) return null;
  if (workspaces.some((workspace) => workspace.deletion_scheduled)) {
    return WORKSPACE_PURCHASE_REFUSED_DURING_DELETION;
  }
  // Another person's subscription row is invisible to the buyer's own connection.
  const paidByAnother = await getNeonDb().query<{ status: string | null }>(
    `select subscription.status
       from public.organizations workspace
       join public.subscriptions subscription
         on subscription.stripe_subscription_id = workspace.stripe_subscription_id
      where workspace.owner_user_id = $1
        and subscription.user_id <> $1`,
    [userId],
  );
  return paidByAnother.some((plan) => hasLiveBillingRelationship(plan.status))
    ? WORKSPACE_PURCHASE_REFUSED_WHILE_PAID_BY_ANOTHER
    : null;
}

export async function assertWorkspacePurchaseAllowed(
  db: DatabaseAdapter,
  userId: string,
  planTier: string,
): Promise<void> {
  if (!isPerSeatBillingPlan(planTier)) return;
  let refusal: string | null;
  try {
    refusal = await readWorkspacePurchaseRefusal(db, userId);
  } catch (error) {
    logger.error({ error, userId }, 'Seat purchase refused: the workspace could not be read');
    throw createError.serviceUnavailable(PLAN_CHANGE_UNVERIFIED).asUserSafe();
  }
  if (refusal) throw createError.conflict(refusal).asUserSafe();
}
