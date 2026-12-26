import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  currentPlanKey,
  isContractPricedPlan,
  isFreeBillingPlanTier,
  isPerSeatBillingPlan,
  requireBillingPlanTier,
} from '@agiworkforce/types';
import { logger } from '@/lib/logger';
import { CreditService } from './credit-service';
import type { SubscriptionRow } from '@/lib/server/neon-types';
import {
  getPlanUsageBudgetCents,
  isPlanUsageUncapped,
  type VersionedPlanTier,
} from '@/lib/server/managed-usage-policy';
import {
  resolveGrantedPlanPeriod,
  resolveManagedUsagePeriod,
} from '@/lib/server/managed-usage-period';
import {
  resolveEffectiveSubscriptionBillingStatus,
  resolveSubscriptionBillingSource,
} from '@/lib/server/subscription-billing-owner';
import { resolveOwnerSeatPlanTier } from '@/lib/services/team-seat-entitlement';

export interface SubscriptionInfo {
  id: string;
  user_id: string;
  plan_tier: string;
  status: string;
  current_period_start: Date;
  current_period_end: Date;
  cancel_at_period_end?: boolean;
  stripe_subscription_id: string | null;
  stripe_price_id: string | null;
  apple_original_transaction_id?: string | null;
  google_purchase_token?: string | null;
  plan_catalog_version?: number | null;
  /**
   * Present only on a subscription derived from an organization seat, where
   * `id` and `stripe_subscription_id` belong to the owner and `user_id` is the
   * member holding the seat.
   */
  seat_source?: { organizationId: string; ownerUserId: string };
}

export interface SubscriptionPeriodRow {
  plan_tier: string | null;
  status: string | null;
  current_period_start: string | Date | null;
  current_period_end: string | Date | null;
  cancel_at_period_end?: boolean | null;
  stripe_customer_id?: string | null;
  stripe_subscription_id?: string | null;
  apple_original_transaction_id?: string | null;
  google_purchase_token?: string | null;
}

function validDate(value: string | Date | null): Date | null {
  if (value === null) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}

/**
 * A contract-priced plan keeps the term stored on its row. One granted by hand
 * with no end date has no term to keep, and nothing else would ever give it a
 * period, so it rolls monthly like any other grant.
 */
function holdsRollingGrant(row: SubscriptionPeriodRow): boolean {
  const tier = requireBillingPlanTier(row.plan_tier);
  return (
    row.status?.trim().toLowerCase() === 'active' &&
    row.cancel_at_period_end !== true &&
    !isFreeBillingPlanTier(tier) &&
    (!isContractPricedPlan(tier) || validDate(row.current_period_end) === null) &&
    resolveSubscriptionBillingSource({
      ...row,
      plan_tier: row.plan_tier ?? '',
      status: 'active',
    }) === 'manual'
  );
}

interface CreditAllocationOptions {
  db: DatabaseAdapter;
  stripePriceId?: string | null;
  catalogVersion?: number | null;
}

interface SubscriptionAllowanceRow {
  plan_catalog_version: number | null;
  stripe_subscription_id?: string | null;
}

async function readSubscriptionAllowanceRow(
  db: DatabaseAdapter,
  userId: string,
  subscriptionId: string,
): Promise<SubscriptionAllowanceRow | null> {
  const [row] = await db.query<SubscriptionAllowanceRow>(
    `select plan_catalog_version, stripe_subscription_id
       from subscriptions where id = $1 and user_id = $2 limit 1`,
    [subscriptionId, userId],
  );
  return row ?? null;
}

async function resolveAllowance(
  userId: string,
  planTier: string,
  subscriptionId: string,
  periodEnd: Date,
  options: CreditAllocationOptions,
): Promise<VersionedPlanTier> {
  // A payer who handed the workspace over holds their seat through the subscription, not as its owner.
  const needsRow = options.catalogVersion === undefined || isPerSeatBillingPlan(planTier);
  const row = needsRow
    ? await readSubscriptionAllowanceRow(options.db, userId, subscriptionId)
    : null;
  return {
    tier: await resolveOwnerSeatPlanTier(
      options.db,
      userId,
      planTier,
      row?.stripe_subscription_id ?? null,
      periodEnd,
    ),
    catalogVersion:
      options.catalogVersion !== undefined
        ? options.catalogVersion
        : (row?.plan_catalog_version ?? null),
  };
}

/**
 * What a period of the paid ledger starts with. Free's allowance is kept in the
 * Free ledger, so a period opened for Free holds none of it: given here too, it
 * would be Free's month a second time.
 */
function paidLedgerAllowanceCents(
  planTier: string,
  allowance: Awaited<ReturnType<typeof resolveAllowance>>,
): number {
  return isFreeBillingPlanTier(planTier) ? 0 : getPlanUsageBudgetCents(allowance, 'monthly');
}

export class SubscriptionService {
  /**
   * The period a subscription is in at `now`. A plan granted by hand has no
   * payment provider to renew it, so while it stays active it rolls forward a
   * month at a time from its start date. Every other row keeps the dates it
   * was stored with, so a lapsed Stripe or store plan still reads as lapsed.
   */
  static resolvePeriod(
    row: SubscriptionPeriodRow,
    now: Date = new Date(),
  ): { start: Date; end: Date } {
    const storedStart = validDate(row.current_period_start);
    const storedEnd = validDate(row.current_period_end);
    if (holdsRollingGrant(row)) {
      const live =
        storedStart !== null &&
        storedEnd !== null &&
        storedEnd.getTime() > storedStart.getTime() &&
        storedEnd.getTime() > now.getTime();
      if (live) return { start: storedStart, end: storedEnd };
      const period = resolveGrantedPlanPeriod({ periodStart: storedStart, referenceAt: now });
      return { start: period.periodStart, end: period.periodEnd };
    }
    return {
      start: new Date(row.current_period_start as string | Date),
      end: new Date(row.current_period_end as string | Date),
    };
  }

  /**
   * The catalog version of the open credit period. The period
   * points at the subscription that funds it, which for a seat member is the
   * organization owner's row, so this answers for members as well as owners.
   */
  static async readOpenCreditPeriodAllowance(
    db: DatabaseAdapter,
    userId: string,
  ): Promise<{ catalogVersion: number | null }> {
    const [row] = await db.query<SubscriptionAllowanceRow>(
      `select credits.plan_catalog_version
         from public.token_credits credits
        where credits.user_id = $1
          and credits.period_end > now()
        order by credits.period_end desc
        limit 1`,
      [userId],
    );
    return { catalogVersion: row?.plan_catalog_version ?? null };
  }

  static async getSubscription(
    db: DatabaseAdapter,
    userId: string,
  ): Promise<SubscriptionInfo | null> {
    try {
      const rows = await db.query<SubscriptionRow>(
        `SELECT id, user_id, plan_tier, status, current_period_start, current_period_end,
                cancel_at_period_end, stripe_customer_id,
                stripe_subscription_id, stripe_price_id,
                apple_original_transaction_id, google_purchase_token, plan_catalog_version
         FROM subscriptions
         WHERE user_id = $1
         LIMIT 1`,
        [userId],
      );

      if (rows.length === 0) {
        return null;
      }

      const data = rows[0]!;
      const period = SubscriptionService.resolvePeriod(data);

      return {
        id: data.id,
        user_id: data.user_id,
        plan_tier: currentPlanKey(data.plan_tier || 'free'),
        status: resolveEffectiveSubscriptionBillingStatus(data),
        current_period_start: period.start,
        current_period_end: period.end,
        cancel_at_period_end: data.cancel_at_period_end ?? false,
        stripe_subscription_id: data.stripe_subscription_id,
        stripe_price_id: data.stripe_price_id,
        apple_original_transaction_id: data.apple_original_transaction_id,
        google_purchase_token: data.google_purchase_token,
        plan_catalog_version: data.plan_catalog_version ?? null,
      };
    } catch (error) {
      logger.error({ error, userId }, 'Error in getSubscription');
      throw error;
    }
  }

  static async allocateCreditsForPeriod(
    userId: string,
    subscriptionId: string,
    planTier: string,
    periodStart: Date,
    periodEnd: Date,
    options: CreditAllocationOptions,
  ): Promise<string> {
    const allowance = await resolveAllowance(userId, planTier, subscriptionId, periodEnd, options);
    const creditsCents = paidLedgerAllowanceCents(planTier, allowance);

    if (creditsCents === 0) {
      logger.info(
        { userId, planTier, uncapped: isPlanUsageUncapped(allowance) },
        'No paid-ledger credits allocated for plan tier',
      );
      return '';
    }

    const usagePeriod = resolveManagedUsagePeriod({
      subscriptionPeriodStart: periodStart,
      subscriptionPeriodEnd: periodEnd,
    });

    try {
      const accountId = await CreditService.getOrCreateAccount(
        userId,
        subscriptionId,
        usagePeriod.periodStart,
        usagePeriod.periodEnd,
        creditsCents,
        options.db,
        allowance.catalogVersion,
      );

      logger.info(
        {
          userId,
          subscriptionId,
          planTier,
          catalogVersion: allowance.catalogVersion,
          creditsCents,
          accountId,
        },
        'Credits allocated for period',
      );

      return accountId;
    } catch (error) {
      logger.error({ error, userId, subscriptionId, planTier }, 'Failed to allocate credits');
      throw error;
    }
  }

  static async resetCreditsForNewPeriod(
    userId: string,
    subscriptionId: string,
    planTier: string,
    periodStart: Date,
    periodEnd: Date,
    options: CreditAllocationOptions,
  ): Promise<string> {
    const allowance = await resolveAllowance(userId, planTier, subscriptionId, periodEnd, options);
    const creditsCents = paidLedgerAllowanceCents(planTier, allowance);

    if (creditsCents === 0) {
      logger.info({ userId, planTier }, 'No credits to reset for plan tier');
      return '';
    }

    const usagePeriod = resolveManagedUsagePeriod({
      subscriptionPeriodStart: periodStart,
      subscriptionPeriodEnd: periodEnd,
    });

    try {
      const accountId = await CreditService.resetForPeriod(
        userId,
        subscriptionId,
        usagePeriod.periodStart,
        usagePeriod.periodEnd,
        creditsCents,
        options.db,
        allowance.catalogVersion,
      );

      logger.info(
        {
          userId,
          subscriptionId,
          planTier,
          catalogVersion: allowance.catalogVersion,
          creditsCents,
          accountId,
        },
        'Credits reset for new period',
      );

      return accountId;
    } catch (error) {
      logger.error({ error, userId, subscriptionId, planTier }, 'Failed to reset credits');
      throw error;
    }
  }

  static async carryCreditsForUpgradePeriod(
    userId: string,
    subscriptionId: string,
    previousPlanTier: string,
    nextPlanTier: string,
    periodStart: Date,
    periodEnd: Date,
    db: DatabaseAdapter,
    catalogVersions: { previous?: number | null; next?: number | null } = {},
  ): Promise<string> {
    const previousBudgetCents = getPlanUsageBudgetCents(
      { tier: previousPlanTier, catalogVersion: catalogVersions.previous },
      'monthly',
    );
    const nextBudgetCents = getPlanUsageBudgetCents(
      { tier: nextPlanTier, catalogVersion: catalogVersions.next },
      'monthly',
    );
    if (previousBudgetCents <= 0 || nextBudgetCents < previousBudgetCents) {
      throw new Error('Usage carry-forward requires a paid plan upgrade');
    }

    const usagePeriod = resolveManagedUsagePeriod({
      subscriptionPeriodStart: periodStart,
      subscriptionPeriodEnd: periodEnd,
    });

    return CreditService.carryUsageIntoUpgradedPeriod(
      userId,
      subscriptionId,
      usagePeriod.periodStart,
      usagePeriod.periodEnd,
      nextBudgetCents - previousBudgetCents,
      db,
      catalogVersions.next,
    );
  }
}
