'use client';

import { useMemo } from 'react';
import {
  extraUsageCreditsOf,
  isFreeBillingPlanTier,
  selectUsageWarning,
} from '@agiworkforce/types';
import { UsageWarningBanner } from '@agiworkforce/unified-chat';
import {
  readManagedUsageBuckets,
  useManagedUsageSummary,
} from '@/lib/hooks/useManagedUsageSummary';
import { useSession } from '@/lib/identity/client';
import { useUsageWarningDismissals } from '@/features/chat/hooks/use-usage-warning-dismissals';
import { useGuardedRouter } from '@shared/hooks/use-guarded-router';
import { openUpgrade } from '@shared/lib/app-commands';
import { CODE_COPY } from '../code-surface';

export function CodeUsageWarning({ className }: { className?: string }) {
  const router = useGuardedRouter();
  const { usage } = useManagedUsageSummary();
  const { userId } = useSession();
  const dismissals = useUsageWarningDismissals(userId);
  const warning = useMemo(
    () =>
      selectUsageWarning(readManagedUsageBuckets(usage), Date.now(), {
        planTier: usage?.plan_tier ?? null,
        extraUsageCredits: extraUsageCreditsOf(usage),
      }),
    [usage],
  );

  return (
    <UsageWarningBanner
      className={className}
      warning={warning && !dismissals.isDismissed(warning) ? warning : null}
      {...(isFreeBillingPlanTier(usage?.plan_tier)
        ? { upgradeLabel: CODE_COPY.upgradeAction }
        : {})}
      onUpgrade={() => openUpgrade((href) => router.push(href))}
      onDismiss={() => {
        if (warning) dismissals.dismiss(warning, readManagedUsageBuckets(usage));
      }}
    />
  );
}
