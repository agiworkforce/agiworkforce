import {
  USAGE_WARNING_REMAINING_PERCENT,
  prepaidCreditsOfUsageSummary,
  resolveExhaustedUsageRecovery,
  type ManagedUsageSummaryResponse,
} from '@agiworkforce/types';
import { usageResetNotice } from '@/lib/usage-reset-moment';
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
 * What a saved limit still means for the account: it `blocks` the next send,
 * it only `explains` why the question has no answer, or it has `lifted`.
 */
export type SavedUsageRefusalStanding = 'blocks' | 'explains' | 'lifted';

function creditsCanPay(usage: ManagedUsageSummaryResponse): boolean {
  const credits = prepaidCreditsOfUsageSummary(usage);
  if (!credits) return false;
  if ((credits.bonus?.remaining ?? 0) > 0) return true;
  return credits.purchased.overage_enabled && (credits.purchased.remaining ?? 0) > 0;
}

/**
 * The copy on the question says what the limit was; the account's own reading
 * decides whether it stands, so a plan or credits bought, or a limit reset, on
 * another device is never contradicted. Sending stops only where the shared
 * rule says it cannot succeed (`resolveExhaustedUsageRecovery`). A turn is also
 * refused when the little that is left cannot pay for it; a lighter model still
 * can, so then the reason is shown and the server decides the next send. The
 * flagship window is not read: it never stops the account. Once the reading has
 * failed, nothing is said on the copy alone.
 */
export function savedUsageRefusalStanding(
  refusal: AccountUsageBlock,
  reading: { usage: ManagedUsageSummaryResponse | null; failed: boolean },
  nowMs: number = Date.now(),
): SavedUsageRefusalStanding {
  if (refusal.resetAt && !(Date.parse(refusal.resetAt) > nowMs)) return 'lifted';
  const { usage, failed } = reading;
  if (!usage) return failed ? 'lifted' : 'explains';
  const readings = readManagedUsageBuckets(usage);
  const exhausted = resolveExhaustedUsageRecovery(
    {
      planTier: usage.plan_tier,
      hasUsageRemaining: usage.has_usage_remaining,
      usageAllocation: usage.usage_allocation ?? null,
      credits: prepaidCreditsOfUsageSummary(usage),
      readings,
    },
    nowMs,
  );
  if (exhausted) return 'blocks';
  if (creditsCanPay(usage) || refusal.resetAt === undefined) return 'lifted';
  return readings.some(
    ({ bucket, percentRemaining }) =>
      bucket !== 'weeklyFlagship' && percentRemaining <= USAGE_WARNING_REMAINING_PERCENT,
  )
    ? 'explains'
    : 'lifted';
}

/** The saved limit in the words the message box uses for a limit that still stands. */
export function savedUsageRefusalText(
  refusal: AccountUsageBlock,
  nowMs: number = Date.now(),
): string | null {
  if (!refusal.reason) return null;
  const reset =
    refusal.showResetTime && refusal.resetAt ? usageResetNotice(refusal.resetAt, nowMs) : null;
  return reset ? `${refusal.reason} ${reset}.` : refusal.reason;
}
