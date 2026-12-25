import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { isFreeBillingPlanTier, requireBillingPlanTier } from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { resolveEntitledPlanTier } from '@/lib/services/entitlement-resolution';
import { payPerUseReleased } from '@/lib/services/prepaid-credit-service';
import { ledgerCentsFromMicrousd } from '@/lib/services/credit-service';
import { resolveSubscriptionBillingSource } from '@/lib/server/subscription-billing-owner';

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
