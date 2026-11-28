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
