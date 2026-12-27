'use client';

import { useEffect, useRef } from 'react';
import { isFreeBillingPlanTier, type ManagedUsageSummaryResponse } from '@agiworkforce/types';
import { readManagedUsageBuckets } from '@/lib/hooks/useManagedUsageSummary';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { resolveQuotaPaywallSlot } from '../lib/quotaPaywallSlot';
import { isAccountWideUsageBlock } from '../stores/account-usage-block';
import { useFreeTrialStore } from '../stores/freeTrialStore';

const FREE_LIMIT_CODE = 'free_trial_token_budget_reached';

/**
 * What the server's usage reading says about a Free account that cannot send:
 * the account's own allowance flag, and, when it names one, the moment the
 * limit lifts. Several windows can be spent at once; the account is held until
 * the last of them reopens, so the latest reset among the spent ones is the
 * time to wait for (the refusal's `resets_at` is chosen the same way). Null
 * while the account can still send, and for any plan but Free. A Free program
 * stop, such as the shared daily limit, is not the account's own: it carries its
 * own reset and sentence, and the account's windows say nothing about it.
 */
export function freeLimitFromUsageSummary(
  usage: ManagedUsageSummaryResponse | null,
  nowMs: number = Date.now(),
): { resetAt?: string; programStop?: string } | null {
  if (!usage || usage.has_usage_remaining !== false || !isFreeBillingPlanTier(usage.plan_tier)) {
    return null;
  }
  const stop = usage.program_stop;
  if (stop) {
    const stopResetMs = stop.resets_at ? Date.parse(stop.resets_at) : Number.NaN;
    return {
      programStop: stop.message,
      ...(stopResetMs > nowMs ? { resetAt: new Date(stopResetMs).toISOString() } : {}),
    };
  }
  let resetAt: string | undefined;
  let latestMs = nowMs;
  for (const bucket of readManagedUsageBuckets(usage)) {
    if (bucket.percentRemaining > 0 || !bucket.resetAt) continue;
    const resetMs = new Date(bucket.resetAt).getTime();
    if (Number.isFinite(resetMs) && resetMs > latestMs) {
      latestMs = resetMs;
      resetAt = new Date(resetMs).toISOString();
    }
  }
  return resetAt ? { resetAt } : {};
}

/**
 * A reload forgets the refusal that told this tab the Free limit was reached,
 * so the composer would offer a send the server is about to refuse again.
 * When the first usage reading says the account is out, the composer takes the
 * same account-wide block a refused turn raises (same store, same notice, same
 * lift at the reset time) and nothing is read from this browser's storage, so
 * an upgrade or a reset elsewhere is never contradicted by an old copy. Once
 * per reset time: a block the person's own accepted send cleared stays cleared.
 * `enabled` is off while a model that is not charged to the Free windows (a
 * free-pool model, a local model) is selected, so a person who can still chat
 * is not stopped by a limit that does not apply to this model.
 */
export function useFreeLimitHydration(
  usage: ManagedUsageSummaryResponse | null,
  { enabled }: { enabled: boolean },
): void {
  const hydratedFor = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const limit = freeLimitFromUsageSummary(usage);
    if (!limit) return;
    const key = `${limit.programStop ?? ''}|${limit.resetAt ?? ''}`;
    if (hydratedFor.current === key) return;
    hydratedFor.current = key;
    const chat = useChatStore.getState();
    if (chat.accountUsageBlock) return;
    const billing = useBillingStore.getState().subscription;
    const block = resolveQuotaPaywallSlot({
      code: FREE_LIMIT_CODE,
      message: limit.programStop ?? '',
      planTier: usage?.plan_tier,
      subscriptionSource: billing?.subscription_source,
      ...(limit.resetAt ? { resetAt: limit.resetAt } : {}),
    });
    if (!block || !isAccountWideUsageBlock(block)) return;
    chat.setAccountUsageBlock(block);
    if (!limit.programStop) useFreeTrialStore.getState().markLimitReached();
  }, [usage, enabled]);
}
