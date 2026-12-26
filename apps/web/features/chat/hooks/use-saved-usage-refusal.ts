'use client';

import { useEffect, useRef } from 'react';
import type { ManagedUsageSummaryResponse } from '@agiworkforce/types';
import { useChatStore } from '@shared/stores/web-chat-store';
import { accountUsageBlockEqual, type AccountUsageBlock } from '../stores/account-usage-block';
import { savedUsageRefusal, usageRefusalHolds } from '../lib/usage-refusal';

/**
 * A reload forgets the refusal that told this tab the account is at its limit,
 * and the question it refused would then offer Retry into the same limit. The
 * refusal is saved on that question, so the composer takes its block back from
 * there while the limit stands, and gives it up when the account's reading says
 * it has lifted. Once per question and reset: a block that an accepted send
 * cleared stays cleared.
 */
export function useSavedUsageRefusal(
  lastMessage: Parameters<typeof savedUsageRefusal>[0],
  {
    usage,
    usageFailed,
    enabled,
  }: { usage: ManagedUsageSummaryResponse | null; usageFailed: boolean; enabled: boolean },
): void {
  const refusal = enabled ? savedUsageRefusal(lastMessage) : null;
  const holds = refusal !== null && usageRefusalHolds(refusal, { usage, failed: usageFailed });
  const key = refusal && lastMessage ? `${lastMessage.id}|${refusal.resetAt ?? ''}` : null;
  const raised = useRef<{ key: string; block: AccountUsageBlock } | null>(null);
  useEffect(() => {
    const chat = useChatStore.getState();
    if (holds && refusal && key) {
      if (raised.current?.key === key) return;
      raised.current = { key, block: refusal };
      if (!chat.accountUsageBlock) chat.setAccountUsageBlock(refusal);
      return;
    }
    if (key && raised.current?.key === key) {
      if (accountUsageBlockEqual(chat.accountUsageBlock, raised.current.block)) {
        chat.setAccountUsageBlock(null);
      }
    }
  }, [holds, refusal, key]);
}
