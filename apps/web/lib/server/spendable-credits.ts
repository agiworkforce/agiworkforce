import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isFreeBillingPlanTier, requireBillingPlanTier, upliftedCap } from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import { payPerUseReleased } from '@/lib/services/prepaid-credit-service';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { resolveSubscriptionBillingSource } from '@/lib/server/subscription-billing-owner';
import {
  ROLLING_SESSION_WINDOW_HOURS,
  ROLLING_WEEKLY_WINDOW_HOURS,
} from '@/lib/server/capability-limit-resets';
import {
  getPlanFlagshipWeeklyUsageCapMicrousd,
  getPlanSessionUsageCapMicrousd,
  getPlanWeeklyUsageCapMicrousd,
} from '@/lib/server/managed-usage-policy';
import { getRollingUsage } from '@/lib/server/rolling-usage';
import { getPrepaidCreditBalances } from '@/lib/services/bonus-credit-service';
import { SubscriptionService } from '@/lib/services/subscription-service';
import { readSummaryPromotions } from '@/lib/services/usage-limit-promotion-service';

export interface SpendableCreditState {
  availableMicrousd: number | null;
  availableCents: number | null;
  overageEnabled: boolean;
  /** The account holder buys credits and switches them on: billed by Stripe or an app store, or on Free once credits are sold without a plan. */
  selfServe: boolean;
  /** A purchase is under review, so the balance pays for nothing until it is cleared. */
  onHold: boolean;
}

interface SpendableCreditRow {
  overage_enabled: boolean;
  on_hold: boolean;
  available_microusd: number | string | null;
  plan_tier: string | null;
  status: string | null;
  stripe_customer_id: string | null;
  stripe_subscription_id: string | null;
  apple_original_transaction_id: string | null;
  google_purchase_token: string | null;
}

const SELF_SERVE_BILLING_SOURCES: ReadonlySet<string> = new Set(['stripe', 'apple', 'google']);

// The newest period, open or ended: credits bought for 12 months are still the
// person's between a plan's last period and the one their next turn opens.
const SELECT_SPENDABLE_CREDITS = `
  select
    profile.usage_credits_enabled as overage_enabled,
    profile.usage_credits_held_at is not null as on_hold,
    subscription.plan_tier,
    subscription.status,
    subscription.stripe_customer_id,
    subscription.stripe_subscription_id,
    subscription.apple_original_transaction_id,
    subscription.google_purchase_token,
    coalesce((
      select greatest(least(
               credits.credits_allocated_microusd - credits.credits_used_microusd,
               credits.top_up_allocated_microusd
             ), 0)
        from public.token_credits credits
       where credits.user_id = profile.id
       order by credits.period_end desc
       limit 1
    ), 0) as available_microusd
  from public.profiles profile
  left join public.subscriptions subscription on subscription.user_id = profile.id
  where profile.id = $1
  limit 1`;

async function buysOwnCredits(
  db: DatabaseAdapter,
  userId: string,
  row: SpendableCreditRow,
): Promise<boolean> {
  if (row.plan_tier !== null && row.status !== null) {
    const billed = { ...row, plan_tier: row.plan_tier, status: row.status };
    if (SELF_SERVE_BILLING_SOURCES.has(resolveSubscriptionBillingSource(billed))) return true;
    if (!isFreeBillingPlanTier(requireBillingPlanTier(row.plan_tier))) return false;
  }
  // No plan of their own: Free, unless they hold a seat in someone else's plan.
  return (
    (await payPerUseReleased()) && isFreeBillingPlanTier(await resolveEntitledPlanTier(db, userId))
  );
}

export async function getSpendableCredits(
  db: DatabaseAdapter,
  userId: string,
): Promise<SpendableCreditState> {
  try {
    const rows = await db.query<SpendableCreditRow>(SELECT_SPENDABLE_CREDITS, [userId]);
    const row = rows[0];
    if (row === undefined) {
      return {
        availableMicrousd: 0,
        availableCents: 0,
        overageEnabled: false,
        selfServe: false,
        onHold: false,
      };
    }
    const available = Number(row.available_microusd ?? 0);
    const availableMicrousd =
      Number.isFinite(available) && available > 0 ? Math.floor(available) : 0;
    return {
      availableMicrousd,
      availableCents: ledgerCentsFromMicrousd(availableMicrousd),
      overageEnabled: row.overage_enabled === true,
      selfServe: await buysOwnCredits(db, userId, row),
      onHold: row.on_hold === true,
    };
  } catch (error) {
    logger.warn({ error, userId }, 'Spendable credit lookup failed; reporting unknown balance');
    return {
      availableMicrousd: null,
      availableCents: null,
      overageEnabled: false,
      selfServe: false,
      onHold: false,
    };
  }
}

// The month's room as cover_managed_usage_step_microusd counts it (0488): what the plan gave,
// less what was used of it, without bought or given credits.
const SELECT_PLAN_MONTH_ROOM = `
  select greatest(
           credits.credits_allocated_microusd
             - credits.credits_used_microusd
             - credits.top_up_allocated_microusd
             - coalesce((
                 select sum(grant_row.remaining_microusd)
                   from public.bonus_credit_grants grant_row
                  where grant_row.credit_account_id = credits.id
                    and grant_row.revoked_at is null
                    and grant_row.remaining_microusd > 0
               ), 0)
             + public.overage_in_flight_microusd($1),
           0
         ) as room_microusd
    from public.token_credits credits
   where credits.user_id = $1
     and credits.period_end > now()
   order by credits.period_end desc
   limit 1`;

export interface PlanRoomSubject {
  userId: string;
  planTier: string | null | undefined;
  isFlagship: boolean;
}

/** The least that any window of the plan has left. A Free plan pays for nothing here. */
async function readPlanRoomMicrousd(
  db: DatabaseAdapter,
  { userId, planTier, isFlagship }: PlanRoomSubject,
): Promise<number> {
  if (!planTier || isFreeBillingPlanTier(planTier.toLowerCase())) return 0;
  const allowance = {
    tier: planTier,
    ...(await SubscriptionService.readOpenCreditPeriodAllowance(db, userId)),
  };
  const caps = {
    session: getPlanSessionUsageCapMicrousd(allowance),
    weekly: getPlanWeeklyUsageCapMicrousd(allowance),
    flagshipWeekly: getPlanFlagshipWeeklyUsageCapMicrousd(allowance),
  };
  const promotions = await readSummaryPromotions({ userId, planTier, caps });
  const left = async (
    window: keyof typeof caps,
    hours: number,
    uplift: 'session' | 'weekly',
  ): Promise<number> => {
    const cap = upliftedCap(caps[window], promotions?.upliftPercent[uplift] ?? 0);
    if (cap === null) return Number.POSITIVE_INFINITY;
    const used = await getRollingUsage(db, userId, hours, window === 'flagshipWeekly', cap);
    return cap - Math.max(0, used.usedMicrousd - (promotions?.refreshed[window] ?? 0));
  };
  const [[month], ...windows] = await Promise.all([
    db.query<{ room_microusd: number | string }>(SELECT_PLAN_MONTH_ROOM, [userId]),
    left('session', ROLLING_SESSION_WINDOW_HOURS, 'session'),
    left('weekly', ROLLING_WEEKLY_WINDOW_HOURS, 'weekly'),
    ...(isFlagship ? [left('flagshipWeekly', ROLLING_WEEKLY_WINDOW_HOURS, 'weekly')] : []),
  ]);
  return Math.min(month ? Number(month.room_microusd) : Number.POSITIVE_INFINITY, ...windows);
}

/**
 * What is short when an account cannot pay for a further `microusd`, and null when it can. The
 * plan's own windows pay first; past them the credits it was given, and the bought ones once
 * they are switched on, within the person's own limit on them. This decides only whether a run
 * goes on: every call it then makes is still held and refused by the ledger.
 */
export async function spendShortfall(
  db: DatabaseAdapter,
  input: PlanRoomSubject & {
    microusd: number;
    /** The run is paid with credits whatever the plan has left. */
    onCredits: boolean;
  },
): Promise<'plan' | 'credits' | null> {
  if (!input.onCredits && (await readPlanRoomMicrousd(db, input)) >= input.microusd) return null;
  const { overageHeadroomMicrousd } = await getPrepaidCreditBalances(db, input.userId);
  if (overageHeadroomMicrousd >= input.microusd) return null;
  return input.onCredits || overageHeadroomMicrousd > 0 ? 'credits' : 'plan';
}
