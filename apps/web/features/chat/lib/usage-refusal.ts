import {
  USAGE_WARNING_REMAINING_PERCENT,
  type ManagedUsageSummaryResponse,
} from '@agiworkforce/types';
import { readManagedUsageBuckets } from '@/lib/hooks/useManagedUsageSummary';
import { isAccountWideUsageBlock, type AccountUsageBlock } from '../stores/account-usage-block';

interface QuestionRow {
  id: string;
  role: string;
  metadata?: unknown;
}

/** The limit saved on a question that is still the last word of its chat. */
export function savedUsageRefusal(
  lastMessage: QuestionRow | undefined | null,
): AccountUsageBlock | null {
  if (lastMessage?.role !== 'user') return null;
  const saved = (lastMessage.metadata as { usageRefusal?: unknown } | undefined)?.usageRefusal;
  if (!saved || typeof saved !== 'object') return null;
  const slot = saved as AccountUsageBlock;
  if (typeof slot.feature !== 'string' || typeof slot.requiredTier !== 'string') return null;
  return isAccountWideUsageBlock(slot) ? slot : null;
}

/**
 * Whether a saved limit still stops the account. The copy on the question says
 * what the limit was; the account's own reading decides whether it stands, so a
 * plan bought or a limit reset on another device is never contradicted. A turn
 * is refused when what is left cannot pay for it, so a window that is nearly
 * spent counts and one with room does not. The flagship window is not read: it
 * never stops the account. Until the reading arrives the saved reset is
 * believed; once it cannot be read, nothing is held on the copy alone.
 */
export function usageRefusalHolds(
  refusal: AccountUsageBlock,
  reading: { usage: ManagedUsageSummaryResponse | null; failed: boolean },
  nowMs: number = Date.now(),
): boolean {
  if (refusal.resetAt && !(Date.parse(refusal.resetAt) > nowMs)) return false;
  const { usage, failed } = reading;
  if (!usage) return !failed;
  if (!usage.has_usage_remaining) return true;
  return (
    refusal.resetAt !== undefined &&
    readManagedUsageBuckets(usage).some(
      ({ bucket, percentRemaining }) =>
        bucket !== 'weeklyFlagship' && percentRemaining <= USAGE_WARNING_REMAINING_PERCENT,
    )
  );
}
