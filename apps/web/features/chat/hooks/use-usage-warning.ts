'use client';

import { useCallback, useMemo } from 'react';
import { useUiTranslation, type UiTranslate } from '@agiworkforce/ui';
import { useTranslation } from '@agiworkforce/ui/i18n';
import {
  FREE_USAGE_LIMIT_NEAR_HEADLINE,
  FREE_USAGE_LIMIT_REACHED_HEADLINE,
  MANAGED_USAGE_BUCKET_COPY,
  creditAmount,
  extraUsageCreditsOf,
  isFreeBillingPlanTier,
  selectUsageWarning,
  type ManagedUsageBucket,
  type ManagedUsageBucketReading,
  type ManagedUsageSummaryResponse,
  type ManagedUsageWarning,
} from '@agiworkforce/types';
import { readManagedUsageBuckets } from '@/lib/hooks/useManagedUsageSummary';
import { formatUsageResetMoment } from '@/lib/usage-reset-moment';
import {
  useUsageWarningDismissals,
  type UsageWarningDismissalControls,
} from './use-usage-warning-dismissals';

const USED_KEYS: Readonly<Record<ManagedUsageBucket, string>> = {
  session: 'usageWarning.usedSession',
  weekly: 'usageWarning.usedWeek',
  weeklyFlagship: 'usageWarning.usedProprietary',
  period: 'usageWarning.usedPeriod',
};

const REACHED_KEYS: Readonly<Record<ManagedUsageBucket, string>> = {
  session: 'usageWarning.reachedSession',
  weekly: 'usageWarning.reachedWeek',
  weeklyFlagship: 'usageWarning.reachedProprietary',
  period: 'usageWarning.reachedPeriod',
};

/**
 * The window to warn about. One the person already closed the warning of gives way to the next
 * tightest, so a closed weekly warning never hides that the five hours are nearly used.
 */
function openUsageWarning(
  usage: ManagedUsageSummaryResponse | null,
  isDismissed: UsageWarningDismissalControls['isDismissed'],
): ManagedUsageWarning | null {
  let readings: ManagedUsageBucketReading[] = readManagedUsageBuckets(usage);
  for (;;) {
    const warning = selectUsageWarning(readings, Date.now(), {
      planTier: usage?.plan_tier ?? null,
      extraUsageCredits: extraUsageCreditsOf(usage),
    });
    if (!warning || !isDismissed(warning)) return warning;
    readings = readings.filter((reading) => reading.bucket !== warning.bucket);
  }
}

function headlineFor(warning: ManagedUsageWarning, free: boolean, t: UiTranslate): string {
  const reached = warning.percentRemaining <= 0;
  if (free) {
    return reached
      ? t('usageWarning.reachedFree', FREE_USAGE_LIMIT_REACHED_HEADLINE)
      : t('usageWarning.nearFree', FREE_USAGE_LIMIT_NEAR_HEADLINE);
  }
  const copy = MANAGED_USAGE_BUCKET_COPY[warning.bucket];
  if (reached) return t(REACHED_KEYS[warning.bucket], copy.reachedHeadline);
  return t(USED_KEYS[warning.bucket], copy.usedHeadline.replace('{percent}', '{{percent}}'), {
    // Rounding up would call a limit reached that still has room.
    percent: Math.min(99, Math.round(100 - warning.percentRemaining)),
  });
}

/** The one plan limit worth a warning, in the reader's language, with the day and hour it resets. */
export function useUsageWarning(
  usage: ManagedUsageSummaryResponse | null,
  userId: string | null | undefined,
): { warning: ManagedUsageWarning | null; upgradeLabel: string; dismiss: () => void } {
  const { t } = useUiTranslation('chat');
  const { i18n } = useTranslation('chat');
  const language = i18n?.resolvedLanguage;
  const { isDismissed, dismiss: dismissWarning } = useUsageWarningDismissals(userId);

  const free = isFreeBillingPlanTier(usage?.plan_tier);
  const upgradeLabel = free
    ? t('connectorOffer.upgrade', 'Upgrade')
    : t('usageWarning.seePlans', 'See plans');

  const warning = useMemo(() => {
    const open = openUsageWarning(usage, isDismissed);
    if (!open) return null;
    const resetAt = readManagedUsageBuckets(usage).find(
      (reading) => reading.bucket === open.bucket,
    )?.resetAt;
    const moment = formatUsageResetMoment(resetAt, Date.now(), { language });
    const credits = extraUsageCreditsOf(usage);
    return {
      ...open,
      headline: headlineFor(open, free, t),
      ...(open.note && credits !== null && credits !== undefined
        ? {
            note: t('usageWarning.extraUsage', 'Now using extra usage, {{credits}} credits left', {
              credits: creditAmount(credits),
            }),
          }
        : {}),
      resetLabel: moment ? t('usageWarning.resets', 'Resets {{moment}}', { moment }) : null,
    };
  }, [free, isDismissed, language, t, usage]);

  const dismiss = useCallback(() => {
    if (warning) dismissWarning(warning, readManagedUsageBuckets(usage));
  }, [dismissWarning, usage, warning]);

  return useMemo(() => ({ warning, upgradeLabel, dismiss }), [dismiss, upgradeLabel, warning]);
}
