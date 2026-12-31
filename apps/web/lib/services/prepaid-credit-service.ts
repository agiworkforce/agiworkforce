import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  ENTITLED_SUBSCRIPTION_STATUSES,
  isFreeBillingPlanTier,
  type BillingPlanTier,
} from '@agiworkforce/types';

import { PAY_PER_USE_LEVER, platformLeverOn } from '@/lib/feature-flags/platform-levers';
import { logger } from '@/lib/logger';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';

/**
 * Bought credits without a plan (D-2026-12-24-06). The person stays on Free:
 * Free's own allowance stays in the Free ledger, and a turn their credits pay
 * for goes through the paid ledger's extra-usage admission.
 */

/**
 * The surfaces credits may pay on. The developer apps and the API are plan
 * features, and the phone apps wait for a reading of the store rules.
 */
const CREDIT_SURFACES: ReadonlySet<string> = new Set(['web', 'desktop', 'chrome']);

export function creditsPayOnSurface(surface: string | null | undefined): boolean {
  return typeof surface === 'string' && CREDIT_SURFACES.has(surface);
}

/** The plan whose tools and counts a use paid by credits runs under. Its allowance is never used. */
export const CREDIT_TURN_PLAN: BillingPlanTier = 'premium';

/** A plan in one of these opens its own next period, late payment included. */
const PLAN_HOLDS_PERIOD_STATUSES = [...ENTITLED_SUBSCRIPTION_STATUSES, 'past_due'];

/** Off until the release. An unreadable switch is off. */
export function payPerUseReleased(): Promise<boolean> {
  return platformLeverOn(PAY_PER_USE_LEVER);
}

/**
 * The open credit period of an account, opened with an allowance of 0 when no
 * plan holds one. A purchase, and a turn that credits pay for, both need it.
 */
export async function openPrepaidCreditPeriod(
  db: DatabaseAdapter,
  userId: string,
): Promise<string> {
  const [row] = await db.query<{ account_id: string | null }>(
    'select public.open_prepaid_credit_period($1::text) as account_id',
    [userId],
  );
  if (!row?.account_id) throw new Error('No credit period could be opened for the account');
  return row.account_id;
}

/**
 * Closes the usage period of a plan that ended before its period did, and moves
 * the bought and given credits in it to the period that is open next. The balance
 * reads the open period that ends last, so a period left open would hide the
 * allowance of a Team seat the person still holds. Take `lockCreditAccount`
 * before locking any row in the same transaction. A repeat changes nothing.
 */
export async function endPlanCreditPeriod(
  db: DatabaseAdapter,
  userId: string,
  subscriptionId: string,
): Promise<void> {
  await db.query('select public.end_plan_credit_period($1::text, $2::uuid)', [
    userId,
    subscriptionId,
  ]);
}

/**
 * Brings bought credits back within reach where no one came to do it: a balance
 * an ended plan left behind is reopened, and one that a plan-free period still
 * holds beside an open plan moves to the plan. Its expiry date and the reminder
 * before it are read from the open period.
 */
export async function reopenEndedCreditPeriods(
  db: DatabaseAdapter,
  maxUsers: number,
): Promise<{ users: number; failed: number; remaining: boolean }> {
  const stranded = await db.query<{ user_id: string; plan_account_id: string | null }>(
    `select distinct on (account_row.user_id)
            account_row.user_id,
            plan_row.id as plan_account_id
       from public.token_credits account_row
       left join lateral (
         select open_row.id
           from public.token_credits open_row
          where open_row.user_id = account_row.user_id
            and open_row.subscription_id is not null
            and open_row.period_end > now()
          order by open_row.period_end desc
          limit 1
       ) plan_row on true
      where account_row.top_up_allocated_microusd > 0
        and account_row.credits_allocated_microusd > account_row.credits_used_microusd
        and (
          (plan_row.id is not null and account_row.subscription_id is null)
          or (
            plan_row.id is null
            and account_row.period_end <= now()
            and not exists (
              select 1 from public.token_credits open_row
               where open_row.user_id = account_row.user_id
                 and open_row.period_end > account_row.period_end
                 and (open_row.period_end > now() or account_row.subscription_id is not null)
            )
            and not exists (
              select 1 from public.subscriptions subscription_row
               where subscription_row.user_id = account_row.user_id
                 and subscription_row.plan_tier <> 'free'
                 and subscription_row.status = any($2::text[])
            )
          )
        )
      order by account_row.user_id
      limit $1`,
    [maxUsers + 1, PLAN_HOLDS_PERIOD_STATUSES],
  );
  const summary = { users: 0, failed: 0, remaining: stranded.length > maxUsers };
  for (const { user_id: userId, plan_account_id: planAccountId } of stranded.slice(0, maxUsers)) {
    try {
      if (planAccountId) {
        await db.query('select public.absorb_plan_free_credits($1::text, $2::uuid)', [
          userId,
          planAccountId,
        ]);
      } else {
        // A Team or Enterprise member owns no subscription. The resolver opens the
        // period of the seat, which takes the credits along; a seat that cannot be
        // read is a failure here, never a member without a plan.
        const plan = await resolveEntitledPlanTier(db, userId, { throwOnSeatLookupError: true });
        if (!isFreeBillingPlanTier(plan)) continue;
        await openPrepaidCreditPeriod(db, userId);
      }
      summary.users += 1;
    } catch (error) {
      summary.failed += 1;
      logger.error(
        { error, userId },
        'Bought credits left in an ended period could not be reopened',
      );
    }
  }
  return summary;
}

/**
 * The lock on everything an account owns in the credit ledger, the one admission
 * takes for every turn. A transaction that needs more than one lock takes them in
 * this order, and rows only after all of them:
 *
 * 1. the Stripe customer (`lockStripeCustomer`), which only webhook events take;
 * 2. this one;
 * 3. the purchases of the account (`lockCreditPurchases`);
 * 4. one charge's refunds (`lockChargeRefundReconciliation`);
 * 5. one card across accounts (in `purchaseWaitsToSettle`).
 *
 * A turn waits for this lock, so no other service is asked while it is held: ask
 * first, take the lock, then check again what may have changed.
 */
export async function lockCreditAccount(db: DatabaseAdapter, userId: string): Promise<void> {
  await db.query('select public.lock_credit_account($1::text)', [userId]);
}

/**
 * A build from before migration 0488 shows and saves this switch on the
 * subscription, so both places move together for as long as production can be
 * rolled back to one (`docs/runbooks/release-rollback.md`). The subscription is
 * passed over while someone else is changing it: a purchase holds the account's
 * lock here and a plan update waits for that lock with its row in hand. The
 * runbook copies the switch again after a rollback.
 */
export async function setUsageCreditsEnabled(
  db: DatabaseAdapter,
  userId: string,
  enabled: boolean,
): Promise<boolean> {
  const rows = await db.query<{ id: string }>(
    `with free_subscription as (
       select id from public.subscriptions
        where user_id = $1 and overage_enabled is distinct from $2
          for no key update skip locked
     ), subscription_copy as (
       update public.subscriptions subscription_row
          set overage_enabled = $2, updated_at = now()
         from free_subscription
        where subscription_row.id = free_subscription.id
          and subscription_row.user_id = $1
     )
     update public.profiles
        set usage_credits_enabled = $2, updated_at = now()
      where id = $1
      returning id`,
    [userId, enabled],
  );
  return rows.length > 0;
}

/**
 * Stops bought credits from paying while an early fraud warning on a purchase
 * is open. The ledger does not move, so a release gives back exactly what was
 * there. Every warned charge is kept, and a repeated warning adds nothing.
 */
export async function holdUsageCredits(
  db: DatabaseAdapter,
  userId: string,
  reference: string,
): Promise<void> {
  await db.execute(
    `update public.profiles
        set usage_credits_held_at = coalesce(usage_credits_held_at, now()),
            usage_credits_hold_references =
              array_append(array_remove(usage_credits_hold_references, $2::text), $2::text),
            updated_at = now()
      where id = $1`,
    [userId, reference],
  );
}

/**
 * Clears the warning on one purchase. Credits pay again once none is left, and
 * the answer says whether that is now so.
 */
export async function releaseUsageCredits(
  db: DatabaseAdapter,
  userId: string,
  reference: string,
): Promise<boolean> {
  const rows = await db.query<{ released: boolean }>(
    `update public.profiles
        set usage_credits_held_at = case
              when cardinality(array_remove(usage_credits_hold_references, $2::text)) = 0 then null
              else usage_credits_held_at
            end,
            usage_credits_hold_references =
              array_remove(usage_credits_hold_references, $2::text),
            updated_at = now()
      where id = $1
        and $2::text = any(usage_credits_hold_references)
      returning usage_credits_held_at is null as released`,
    [userId, reference],
  );
  return rows[0]?.released === true;
}

/** A plan refusal on Free, with the other way to go on once credits are sold without a plan. */
export async function withCreditsOffer(
  message: string,
  planTier: string | null | undefined,
  surface: string | null | undefined,
): Promise<string> {
  return isFreeBillingPlanTier(planTier) &&
    creditsPayOnSurface(surface) &&
    (await payPerUseReleased())
    ? `${message} You can also stay on Free and buy credits in Settings > Billing.`
    : message;
}

export interface CreditAccess {
  /** Credits may pay for what the plan does not include. */
  open: boolean;
  availableMicrousd: number;
}

const NO_CREDIT_ACCESS: CreditAccess = Object.freeze({ open: false, availableMicrousd: 0 });

/**
 * The one question every gate asks for a person on Free: may bought credits pay
 * for this. It is no when the release switch is off, the person turned credits
 * off, a purchase is under review, nothing is left, or the answer cannot be read.
 */
export async function readCreditAccess(
  db: DatabaseAdapter,
  userId: string,
  planTier: string | null | undefined,
): Promise<CreditAccess> {
  if (!isFreeBillingPlanTier(planTier)) return NO_CREDIT_ACCESS;
  try {
    if (!(await payPerUseReleased())) return NO_CREDIT_ACCESS;
    const [row] = await db.query<{ enabled: boolean; purchased_microusd: string | number | null }>(
      `select public.usage_credits_enabled($1::text) as enabled,
              (select greatest(least(
                        account_row.credits_allocated_microusd - account_row.credits_used_microusd,
                        account_row.top_up_allocated_microusd
                      ), 0)
                 from public.token_credits account_row
                where account_row.user_id = $1
                order by account_row.period_end desc
                limit 1) as purchased_microusd`,
      [userId],
    );
    const available = Number(row?.purchased_microusd ?? 0);
    if (row?.enabled !== true || !Number.isFinite(available) || available <= 0) {
      return NO_CREDIT_ACCESS;
    }
    return { open: true, availableMicrousd: Math.floor(available) };
  } catch (error) {
    logger.error({ error, userId }, 'Credit access could not be read; credits pay for nothing');
    return NO_CREDIT_ACCESS;
  }
}
