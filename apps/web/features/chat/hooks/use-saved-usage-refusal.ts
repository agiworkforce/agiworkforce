'use client';

import { useEffect, useRef } from 'react';
import type { ManagedUsageSummaryResponse } from '@agiworkforce/types';
import { useChatStore } from '@shared/stores/web-chat-store';
import { accountUsageBlockEqual } from '../stores/account-usage-block';
import {
  savedUsageRefusal,
  savedUsageRefusalStanding,
  savedUsageRefusalText,
} from '../lib/usage-refusal';

/**
 * A reload forgets the refusal that told this tab the account is at its limit,
 * and the question it refused would then offer Retry into the same limit. The
 * refusal is saved on that question, so while the account's reading says
 * nothing can be sent the composer takes its block back from there. The block
 * covers every chat, so this hook gives back the one it raised as soon as it no
 * longer holds it: the limit lifted, credits pay, or the person left the chat.
 * A block that an accepted send cleared stays cleared.
 *
 * Returns the reason to show with the unanswered question while sending is open.
 */
export function useSavedUsageRefusal(
  lastMessage: Parameters<typeof savedUsageRefusal>[0],
  {
    usage,
    usageFailed,
    enabled,
  }: { usage: ManagedUsageSummaryResponse | null; usageFailed: boolean; enabled: boolean },
): string | null {
  const refusal = enabled ? savedUsageRefusal(lastMessage) : null;
  const standing = refusal
    ? savedUsageRefusalStanding(refusal, { usage, failed: usageFailed })
    : 'lifted';
  const key = refusal && lastMessage ? `${lastMessage.id}|${refusal.resetAt ?? ''}` : null;
  const blocking = standing === 'blocks' ? refusal : null;
  const clearedElsewhere = useRef<string | null>(null);
  useEffect(() => {
    if (!blocking || clearedElsewhere.current === key) return undefined;
    if (useChatStore.getState().accountUsageBlock) return undefined;
    useChatStore.getState().setAccountUsageBlock(blocking);
    return () => {
      const { accountUsageBlock, setAccountUsageBlock } = useChatStore.getState();
      if (accountUsageBlockEqual(accountUsageBlock, blocking)) setAccountUsageBlock(null);
      else if (!accountUsageBlock) clearedElsewhere.current = key;
    };
  }, [blocking, key]);
  return refusal && standing === 'explains' ? savedUsageRefusalText(refusal) : null;
}
