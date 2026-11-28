'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  dismissUsageWarning,
  isUsageWarningDismissed,
  parseUsageWarningDismissals,
  type ManagedUsageBucketReading,
  type ManagedUsageWarning,
  type UsageWarningDismissals,
} from '@agiworkforce/types';
import { getItem, setItem } from '@shared/utils/localStorage';

const STORAGE_KEY_PREFIX = 'agi-usage-warning-dismissals:v1:';

function storageKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}${userId}`;
}

function readDismissals(userId: string | null | undefined): UsageWarningDismissals {
  if (!userId) return {};
  return parseUsageWarningDismissals(getItem<unknown>(storageKey(userId), null));
}

export interface UsageWarningDismissalControls {
  isDismissed: (warning: ManagedUsageWarning) => boolean;
  dismiss: (warning: ManagedUsageWarning, readings: readonly ManagedUsageBucketReading[]) => void;
}

export function useUsageWarningDismissals(
  userId: string | null | undefined,
): UsageWarningDismissalControls {
  const [owner, setOwner] = useState(userId);
  const [dismissals, setDismissals] = useState(() => readDismissals(userId));
  if (owner !== userId) {
    setOwner(userId);
    setDismissals(readDismissals(userId));
  }

  useEffect(() => {
    if (!userId) return undefined;
    const key = storageKey(userId);
    const onStorage = (event: StorageEvent) => {
      if (event.key === key) setDismissals(readDismissals(userId));
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [userId]);

  const isDismissed = useCallback(
    (warning: ManagedUsageWarning) => !userId || isUsageWarningDismissed(dismissals, warning),
    [dismissals, userId],
  );

  const dismiss = useCallback(
    (warning: ManagedUsageWarning, readings: readonly ManagedUsageBucketReading[]) => {
      const next = dismissUsageWarning(dismissals, warning, readings);
      setDismissals(next);
      if (userId) setItem(storageKey(userId), next);
    },
    [dismissals, userId],
  );

  return useMemo(() => ({ isDismissed, dismiss }), [isDismissed, dismiss]);
}
