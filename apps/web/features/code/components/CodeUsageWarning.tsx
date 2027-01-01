'use client';

import { UsageWarningBanner } from '@agiworkforce/unified-chat';
import { useManagedUsageSummary } from '@/lib/hooks/useManagedUsageSummary';
import { useSession } from '@/lib/identity/client';
import { useUsageWarning } from '@/features/chat/hooks/use-usage-warning';
import { useGuardedRouter } from '@shared/hooks/use-guarded-router';
import { openUpgrade } from '@shared/lib/app-commands';

export function CodeUsageWarning({ className }: { className?: string }) {
  const router = useGuardedRouter();
  const { usage } = useManagedUsageSummary();
  const { userId } = useSession();
  const { warning, upgradeLabel, dismiss } = useUsageWarning(usage, userId);

  return (
    <UsageWarningBanner
      className={className}
      warning={warning}
      upgradeLabel={upgradeLabel}
      onUpgrade={() => openUpgrade((href) => router.push(href))}
      onDismiss={dismiss}
    />
  );
}
