import { useMemo } from 'react';
import { create } from 'zustand';
import { parseUsageWarningDismissals, type UsageWarningDismissals } from '@agiworkforce/types';
import { storage } from '@/lib/mmkv';

const USAGE_WARNING_DISMISSALS_KEY_PREFIX = 'usage-warning-dismissals:v1:';

function storageKeyForOwner(ownerId: string): string {
  return `${USAGE_WARNING_DISMISSALS_KEY_PREFIX}${encodeURIComponent(ownerId)}`;
}

export function readUsageWarningDismissals(ownerId: string | null): UsageWarningDismissals {
  if (!ownerId) return {};
  try {
    const raw = storage.getString(storageKeyForOwner(ownerId));
    return raw ? parseUsageWarningDismissals(JSON.parse(raw)) : {};
  } catch {
    return {};
  }
}

export function writeUsageWarningDismissals(
  ownerId: string | null,
  dismissals: UsageWarningDismissals,
): void {
  if (!ownerId) return;
  try {
    storage.set(storageKeyForOwner(ownerId), JSON.stringify(dismissals));
  } catch {
    return;
  }
}

/**
 * Every usage notice on screen reads the account's dismissals again when any of
 * them saves one: the chat tab's notice stays mounted under an open thread, and
 * a notice that kept its own copy would go on showing a warning the person
 * dismissed in another.
 */
const useDismissalsSaved = create<{ saves: number }>(() => ({ saves: 0 }));

export function useUsageWarningDismissals(ownerId: string | null): UsageWarningDismissals {
  const saves = useDismissalsSaved((state) => state.saves);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- `saves` marks a write to storage
  return useMemo(() => readUsageWarningDismissals(ownerId), [ownerId, saves]);
}

export function saveUsageWarningDismissals(
  ownerId: string | null,
  dismissals: UsageWarningDismissals,
): void {
  writeUsageWarningDismissals(ownerId, dismissals);
  useDismissalsSaved.setState((state) => ({ saves: state.saves + 1 }));
}
