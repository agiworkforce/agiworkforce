import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  canAccessModelForSubscriptionTier,
  CHAT_MODEL_TYPES,
  getDefaultModelFor,
  getModelMetadataById,
  getModels,
  isFreeBillingPlanTier,
  upliftedCap,
  type ManagedUsageBucket,
  type ManagedUsagePrepaidCredits,
  type ManagedUsageProgramStop,
  type ManagedUsageSummaryResponse,
  seatTypeField,
  wirePlanOf,
} from '@agiworkforce/types';
import { resolvePlanCreditAllowance } from '@/lib/billing/usage-credits';
import { logger } from '@/lib/logger';
import {
  getPlanFlagshipWeeklyUsageBudgetMicrousd,
  getPlanFlagshipWeeklyUsageCapMicrousd,
  getPlanSessionUsageBudgetMicrousd,
  getPlanSessionUsageCapMicrousd,
  getPlanUsageBudgetMicrousd,
  getPlanWeeklyUsageCapMicrousd,
  getPlanWeeklyUsagePaidBudgetMicrousd,
  toPublicUsagePercentage,
} from '@/lib/server/managed-usage-policy';
import { readSummaryPromotions } from '@/lib/services/usage-limit-promotion-service';
import { getAccountOverageMicrousd, getRollingUsage } from '@/lib/server/rolling-usage';
import {
  ROLLING_SESSION_WINDOW_HOURS,
  ROLLING_WEEKLY_WINDOW_HOURS,
  rollingResetAt,
  toIsoTimestamp,
} from '@/lib/server/capability-limit-resets';
import { getSpendableCredits } from '@/lib/server/spendable-credits';
import {
  getPrepaidCreditBalances,
  type PrepaidCreditBalances,
} from '@/lib/services/bonus-credit-service';
import { CreditService } from '@/lib/services/credit-service';
import { getFreeTrialPublicUsage } from '@/lib/services/free-trial-service';
import {
  freeUsageRefusalMessage,
  previewFreeUsageStop,
} from '@/lib/early-access/free-usage-program';
import {
  resolveEntitlementBundle,
  usageAllowanceSubject,
} from '@/lib/services/effective-subscription-service';

/** What /api/usage sends: percentages for the plan, and bought and given credits only. */
export type AccountUsageSummary = Omit<ManagedUsageSummaryResponse, 'credits'>;

async function readPrepaidCredits(
  db: DatabaseAdapter,
  userId: string,
): Promise<PrepaidCreditBalances | null> {
  try {
    return await getPrepaidCreditBalances(db, userId);
  } catch (error) {
    logger.error({ error, userId }, 'Prepaid credit lookup failed; reporting unknown balances');
    return null;
  }
}

export async function getManagedUsageSummary(
  db: DatabaseAdapter,
  userId: string,
): Promise<AccountUsageSummary> {
  const [balance, entitlement, spendableCredits, prepaid] = await Promise.all([
    CreditService.getBalance(db, userId),
    resolveEntitlementBundle(db, userId),
    getSpendableCredits(db, userId),
    readPrepaidCredits(db, userId),
  ]);
  const subscription = entitlement.subscription;
  const allowanceSubject = usageAllowanceSubject(entitlement);

  const planTier = allowanceSubject.tier;
  const purchasedPlanTier = subscription?.plan_tier || 'free';
  const creditsAllocated = balance?.credits_allocated_microusd ?? 0;
  const overageUsed = balance?.account_id
    ? await getAccountOverageMicrousd(db, userId, balance.account_id)
    : 0;
  const planUsed = Math.max(0, (balance?.credits_used_microusd ?? 0) - overageUsed);
  const periodStart = balance?.account_id
    ? balance.period_start
    : (subscription?.current_period_start ?? null);
  const periodEnd = balance?.account_id
    ? balance.period_end
    : (subscription?.current_period_end ?? null);

  const isFreePlan = isFreeBillingPlanTier(planTier.toLowerCase());
  const freeUsage = isFreePlan ? await getFreeTrialPublicUsage(db, userId) : null;
  // A Free program stop (the shared daily budget) refuses the next turn while the account's own
  // windows still have room; the summary says so, so a client closes its composer on the stop.
  const programStop =
    freeUsage?.hasUsageRemaining === true ? await readFreeProgramStop(db, userId) : null;
  const usageResetAt = freeUsage?.resetAt ?? toIsoTimestamp(periodEnd);

  const planBudget = getPlanUsageBudgetMicrousd(allowanceSubject);
  if (balance?.account_id && creditsAllocated < planBudget) {
    // The meter divides by the plan's allowance and admission by the period
    // row. Purchases only add to the row, so a row below the allowance was
    // written for another figure, and chat will refuse long before the meter
    // fills.
    logger.warn(
      {
        userId,
        planTier,
        accountId: balance.account_id,
        allocatedMicrousd: creditsAllocated,
        planBudgetMicrousd: planBudget,
      },
      'Period ledger allocation is below the plan allowance',
    );
  }
  const usagePercentage =
    freeUsage?.usagePercentage ?? toPublicUsagePercentage(planUsed, planBudget);
  const promotions = isFreePlan
    ? null
    : await readSummaryPromotions({
        userId,
        planTier,
        caps: {
          session: getPlanSessionUsageCapMicrousd(allowanceSubject),
          weekly: getPlanWeeklyUsageCapMicrousd(allowanceSubject),
          flagshipWeekly: getPlanFlagshipWeeklyUsageCapMicrousd(allowanceSubject),
        },
      });
  const sessionUplift = promotions?.upliftPercent.session ?? 0;
  const weeklyUplift = promotions?.upliftPercent.weekly ?? 0;
  const sessionCapMicrousd =
    upliftedCap(getPlanSessionUsageBudgetMicrousd(allowanceSubject), sessionUplift) ?? 0;
  const weeklyCapMicrousd =
    upliftedCap(getPlanWeeklyUsagePaidBudgetMicrousd(allowanceSubject), weeklyUplift) ?? 0;
  const flagshipWeeklyCapMicrousd =
    upliftedCap(getPlanFlagshipWeeklyUsageBudgetMicrousd(allowanceSubject), weeklyUplift) ?? 0;

  const [rawSession, rawWeekly, rawFlagshipWeekly] =
    !isFreePlan && (sessionCapMicrousd > 0 || weeklyCapMicrousd > 0)
      ? await Promise.all([
          getRollingUsage(db, userId, ROLLING_SESSION_WINDOW_HOURS, false),
          getRollingUsage(db, userId, ROLLING_WEEKLY_WINDOW_HOURS, false),
          getRollingUsage(db, userId, ROLLING_WEEKLY_WINDOW_HOURS, true),
        ])
      : [
          { usedMicrousd: 0, usedCents: 0, oldestAt: null },
          { usedMicrousd: 0, usedCents: 0, oldestAt: null },
          { usedMicrousd: 0, usedCents: 0, oldestAt: null },
        ];
  const afterReset = (usage: typeof rawSession, refreshed: number) => ({
    ...usage,
    usedMicrousd: Math.max(0, usage.usedMicrousd - refreshed),
  });
  const session = afterReset(rawSession, promotions?.refreshed.session ?? 0);
  const weekly = afterReset(rawWeekly, promotions?.refreshed.weekly ?? 0);
  const flagshipWeekly = afterReset(rawFlagshipWeekly, promotions?.refreshed.flagshipWeekly ?? 0);

  const isUnallocated = !isFreePlan && creditsAllocated <= 0;

  const hasPaidUsageRemaining =
    creditsAllocated > 0 &&
    (balance?.credits_remaining_microusd ?? 0) > 0 &&
    (sessionCapMicrousd <= 0 || session.usedMicrousd < sessionCapMicrousd) &&
    (weeklyCapMicrousd <= 0 || weekly.usedMicrousd < weeklyCapMicrousd);

  const sessionResetAt =
    getPlanSessionUsageCapMicrousd(allowanceSubject) === null
      ? null
      : (freeUsage?.sessionResetAt ??
        rollingResetAt(session.oldestAt, ROLLING_SESSION_WINDOW_HOURS));
  const weeklyResetAt =
    freeUsage?.weeklyResetAt ?? rollingResetAt(weekly.oldestAt, ROLLING_WEEKLY_WINDOW_HOURS);
  const flagshipWeeklyResetAt = rollingResetAt(
    flagshipWeekly.oldestAt,
    ROLLING_WEEKLY_WINDOW_HOURS,
  );

  // Owner decision 2026-12-02: a plan's allowance is never sent in credits,
  // only as the percentages above. Bought and given credits are the only
  // credits a client receives.
  const planAllowance = resolvePlanCreditAllowance(planTier, allowanceSubject.catalogVersion);
  const prepaidCredits: ManagedUsagePrepaidCredits | null = planAllowance
    ? {
        purchased: {
          remaining: prepaid ? prepaid.purchasedCredits : null,
          overage_enabled: spendableCredits.overageEnabled,
          self_serve: spendableCredits.selfServe,
        },
        bonus: prepaid
          ? { remaining: prepaid.bonusCredits, next_expiry_at: prepaid.nextBonusExpiry }
          : null,
        purchase_expiry: prepaid
          ? {
              expiring_credits: prepaid.expiringPurchasedCredits,
              next_expiry_at: prepaid.nextPurchaseExpiry,
            }
          : null,
      }
    : null;

  const usageWindows: ManagedUsageBucket[] = [
    ...(getPlanSessionUsageCapMicrousd(allowanceSubject) === null ? [] : ['session' as const]),
    'weekly',
    ...(planAllowance?.flagshipWeekly === null || flagshipWeeklyCapMicrousd <= 0
      ? []
      : ['weeklyFlagship' as const]),
    'period',
  ];

  const wirePlan = wirePlanOf(purchasedPlanTier);
  return {
    plan_tier: wirePlan.tier,
    effective_plan_tier: wirePlanOf(entitlement.plan).tier,
    ...seatTypeField(wirePlan.seatType),
    usage_percentage: usagePercentage,
    usage_reset_at: usageResetAt,
    has_usage_remaining: programStop
      ? false
      : (freeUsage?.hasUsageRemaining ?? hasPaidUsageRemaining),
    period_start: toIsoTimestamp(periodStart),
    period_end: toIsoTimestamp(periodEnd),
    subscription_status: subscription?.status ?? 'none',
    session_usage_percentage:
      freeUsage?.sessionUsagePercentage ??
      toPublicUsagePercentage(session.usedMicrousd, sessionCapMicrousd),
    session_reset_at: sessionResetAt,
    weekly_usage_percentage:
      freeUsage?.weeklyUsagePercentage ??
      toPublicUsagePercentage(weekly.usedMicrousd, weeklyCapMicrousd),
    weekly_reset_at: weeklyResetAt,
    flagship_weekly_usage_percentage: toPublicUsagePercentage(
      flagshipWeekly.usedMicrousd,
      flagshipWeeklyCapMicrousd,
    ),
    flagship_weekly_reset_at: flagshipWeeklyResetAt,
    credit_balance_cents: spendableCredits.availableCents,
    overage_enabled: spendableCredits.overageEnabled,
    ...(isFreePlan ? {} : { usage_allocation: isUnallocated ? 'pending' : 'provisioned' }),
    ...(prepaidCredits ? { prepaid_credits: prepaidCredits } : {}),
    usage_windows: usageWindows,
    ...(promotions ? { limit_promotions: promotions.state } : {}),
    ...(programStop ? { program_stop: programStop } : {}),
  };
}

async function readFreeProgramStop(
  db: DatabaseAdapter,
  userId: string,
): Promise<ManagedUsageProgramStop | null> {
  // A stop can bind one provider only (a paused provider, a budget line covering some providers),
  // so the composer closes only when every provider a Free model runs on would refuse the turn.
  const defaultProvider = getModelMetadataById(getDefaultModelFor('free', 'chat'))?.provider;
  const providers: string[] = [
    ...new Set<string>([
      ...(defaultProvider ? [defaultProvider] : []),
      ...getModels({ modelTypes: [...CHAT_MODEL_TYPES] })
        .filter((model) => canAccessModelForSubscriptionTier(model.id, 'free'))
        .map((model) => model.provider),
    ]),
  ];
  if (providers.length === 0) return null;
  const stops = await Promise.all(
    providers.map((provider) => previewFreeUsageStop(db, { userId, provider, feature: 'chat' })),
  );
  if (stops.some((stop) => stop === null)) return null;
  const stop = stops[0] as NonNullable<(typeof stops)[number]>;
  return {
    reason: stop.reason,
    message: freeUsageRefusalMessage(stop.reason, stop.resetAt, 'chat'),
    resets_at: stop.resetAt,
  };
}
