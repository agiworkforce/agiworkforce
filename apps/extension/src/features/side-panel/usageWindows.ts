import {
  formatUsdAmount,
  getBillingPlanPricing,
  getPlanPriceUsd,
  formatCredits,
  formatUsageRemaining,
  getNextUpgradeTier,
  isSelfServeIndividualPlanTier,
  managedUsageBucketLabel,
  prepaidCreditsOfUsageSummary,
  selectUsageWarning,
  type ManagedUsageBucket,
  type ManagedUsageBucketReading,
  type ManagedUsageSummaryResponse,
  type ManagedUsageWarning,
} from '@agiworkforce/types';
import type {
  ManagedQuotaRecovery,
  ManagedQuotaWarningScope,
  ManagedQuotaWarningSignal,
} from '../cloud-bridge/freeTrialClient';
import { t } from '../../i18n';

export interface UsageWindowView {
  bucket: ManagedUsageBucket;
  label: string;
  detail: string;
  usedPercent: number;
  resetAt: string | null;
  exhausted: boolean;
  reading: ManagedUsageBucketReading;
}

export interface PurchasedCreditsView {
  balance: string | null;
  overageEnabled: boolean;
  spendable: boolean;
}

const QUOTA_CODE_BUCKET: Readonly<Record<string, ManagedUsageBucket>> = Object.freeze({
  rolling_five_hour_limit_reached: 'session',
  rolling_weekly_limit_reached: 'weekly',
  flagship_weekly_limit_reached: 'weeklyFlagship',
  insufficient_credits: 'period',
  monthly_limit_exceeded: 'period',
  monthly_credit_limit_reached: 'period',
});

const WARNING_SCOPE_BUCKET: Readonly<Record<ManagedQuotaWarningScope, ManagedUsageBucket>> =
  Object.freeze({
    billing_period: 'period',
    rolling_five_hour: 'session',
    rolling_weekly: 'weekly',
  });

function percentWindowView(
  bucket: ManagedUsageBucket,
  usagePercentage: number,
  resetAt: string | null,
): UsageWindowView {
  const usedPercent = Math.min(100, Math.max(0, usagePercentage));
  return {
    bucket,
    label: managedUsageBucketLabel(bucket),
    detail: formatUsageRemaining(100 - usedPercent),
    usedPercent,
    resetAt,
    exhausted: usedPercent >= 100,
    reading: { bucket, percentRemaining: 100 - usedPercent, resetAt },
  };
}

/**
 * Each plan window as a percentage used and its reset; a plan's allowance is
 * never shown in credits (owner decision 2026-12-02). An older server's
 * `credits` block is read only for which windows the plan has, never for its
 * amounts.
 */
export function usageWindowViews(usage: ManagedUsageSummaryResponse): UsageWindowView[] {
  const legacy = usage.credits;
  const hasSession = legacy ? legacy.five_hour !== null : true;
  const hasFlagship = legacy
    ? legacy.flagship_weekly !== null
    : usage.flagship_weekly_reset_at !== null || usage.flagship_weekly_usage_percentage > 0;
  return [
    ...(hasSession
      ? [percentWindowView('session', usage.session_usage_percentage, usage.session_reset_at)]
      : []),
    percentWindowView('weekly', usage.weekly_usage_percentage, usage.weekly_reset_at),
    ...(hasFlagship
      ? [
          percentWindowView(
            'weeklyFlagship',
            usage.flagship_weekly_usage_percentage,
            usage.flagship_weekly_reset_at,
          ),
        ]
      : []),
    percentWindowView('period', usage.usage_percentage, usage.usage_reset_at),
  ];
}

export function purchasedCreditsView(
  usage: ManagedUsageSummaryResponse,
): PurchasedCreditsView | null {
  const credits = prepaidCreditsOfUsageSummary(usage);
  if (!credits) return null;
  const { purchased, bonus } = credits;
  return {
    balance: purchased.remaining === null ? null : formatCredits(purchased.remaining),
    overageEnabled: purchased.overage_enabled,
    // Given credits pay without the switch.
    spendable:
      (bonus?.remaining ?? 0) > 0 || (purchased.overage_enabled && (purchased.remaining ?? 0) > 0),
  };
}

function resetTime(view: UsageWindowView): number {
  const time = view.resetAt ? Date.parse(view.resetAt) : Number.NaN;
  return Number.isFinite(time) ? time : Number.POSITIVE_INFINITY;
}

export function blockingUsageWindow(views: readonly UsageWindowView[]): UsageWindowView | null {
  let binding: UsageWindowView | null = null;
  for (const view of views) {
    if (!view.exhausted || view.bucket === 'weeklyFlagship') continue;
    if (!binding || resetTime(view) > resetTime(binding)) binding = view;
  }
  return binding;
}

export function usageLimitNotice(
  view: UsageWindowView,
  planTier: string | null,
  now: number = Date.now(),
): ManagedUsageWarning | null {
  return selectUsageWarning([{ ...view.reading, percentRemaining: 0 }], now, { planTier });
}

export function usageWarning(
  views: readonly UsageWindowView[],
  planTier: string | null,
  now: number = Date.now(),
): ManagedUsageWarning | null {
  return selectUsageWarning(
    views.map((view) => view.reading),
    now,
    { planTier },
  );
}

export function quotaBlockWindow(
  views: readonly UsageWindowView[],
  quotaCode: string,
): UsageWindowView | null {
  const bucket = QUOTA_CODE_BUCKET[quotaCode];
  const named = bucket ? views.find((view) => view.bucket === bucket) : undefined;
  return named ?? blockingUsageWindow(views);
}

export function quotaWarningFromSignal(
  views: readonly UsageWindowView[],
  signal: ManagedQuotaWarningSignal,
  planTier: string | null,
  now: number = Date.now(),
): ManagedUsageWarning | null {
  const bucket = WARNING_SCOPE_BUCKET[signal.scope];
  const view = views.find((candidate) => candidate.bucket === bucket);
  return selectUsageWarning(
    [
      {
        bucket,
        percentRemaining: 100 - signal.usedPercent,
        resetAt: view?.resetAt ?? null,
      },
    ],
    now,
    { planTier },
  );
}

export function describeUsageNotice(notice: ManagedUsageWarning): string {
  return notice.resetLabel ? `${notice.headline}. ${notice.resetLabel}.` : `${notice.headline}.`;
}

export function planQuotaRecovery(planTier: string): ManagedQuotaRecovery {
  if (isSelfServeIndividualPlanTier(planTier)) {
    return { action: 'top_up', href: '/settings/billing' };
  }
  if (getNextUpgradeTier(planTier) !== null)
    return { action: 'upgrade', href: '/upgrade?from=chrome-extension' };
  return { action: 'view_usage', href: '/settings/usage' };
}

/**
 * The action on the notice shown below the limit. Nothing is sold before sales
 * open (decision E41), so a plan that could top up is sent to its usage page;
 * the exhausted state keeps `planQuotaRecovery`.
 */
export function nearLimitRecovery(planTier: string): ManagedQuotaRecovery {
  const recovery = planQuotaRecovery(planTier);
  return recovery.action === 'top_up'
    ? { action: 'view_usage', href: '/settings/usage' }
    : recovery;
}

export function upgradeToPlanLabel(tier: string): string {
  const pricing = getBillingPlanPricing(tier);
  const monthlyUsd = getPlanPriceUsd(tier, 'monthly');
  if (monthlyUsd === null) return t('spQuotaUpgradeTo', [pricing.label]);
  const price = formatUsdAmount(monthlyUsd);
  return pricing.perSeat === true
    ? t('spQuotaUpgradeToPerSeat', [pricing.label, price])
    : t('spQuotaUpgradeToMonthly', [pricing.label, price]);
}

const BILLING_HANDOFF_PATHS = [
  '/upgrade',
  '/pricing',
  '/billing',
  '/settings/billing',
  '/settings/usage',
] as const;

/** Whether an AGI web path (with or without a query) is where a plan or balance changes. */
export function isBillingHandoffPath(pathOrHref: string): boolean {
  let path: string;
  try {
    path = new URL(pathOrHref, 'https://agi.invalid').pathname;
  } catch {
    return false;
  }
  return BILLING_HANDOFF_PATHS.some((base) => path === base || path.startsWith(`${base}/`));
}

export interface BillingHandoffTracker {
  /** Records that the panel sent the person to `pathOrHref` on the AGI web app. */
  note(pathOrHref: string): void;
  /** True once after a billing page was opened, so the next return re-reads the plan at once. */
  take(): boolean;
}

/**
 * A plan bought or changed on the web reaches the panel through its own account read, which on
 * return runs at most once a minute. After the panel itself opened a billing page, the first
 * return reads at once; later returns keep the normal cadence.
 */
export function createBillingHandoffTracker(): BillingHandoffTracker {
  let pending = false;
  return {
    note(pathOrHref) {
      if (isBillingHandoffPath(pathOrHref)) pending = true;
    },
    take() {
      const handedOff = pending;
      pending = false;
      return handedOff;
    },
  };
}

export interface UsageStopNotice {
  /** The server's own sentence: it names the stop and, when it has one, the moment it lifts. */
  message: string;
  resetAt: string | null;
}

/**
 * A Free program stop (the shared daily Free budget) that refuses the next turn although the
 * account's own windows have room. Its sentence is shown as sent: it is the same one a refused
 * turn would carry, and it is not the reader's own limit.
 */
export function programStopNotice(usage: ManagedUsageSummaryResponse): UsageStopNotice | null {
  const stop = usage.program_stop;
  return stop ? { message: stop.message, resetAt: stop.resets_at } : null;
}
