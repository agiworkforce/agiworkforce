'use client';

import { useCallback, useRef, useState } from 'react';
import { toast } from 'sonner';
import { useSession } from '@/lib/identity/client';
import { addCsrfHeaders } from '@/lib/client/csrf';
import { toWebConversation } from '@/lib/hooks/useConversations';
import { toUserMessage } from '@/lib/user-error-message';
import { useBillingStore } from '@shared/stores/web-auth-store';
import { useChatStore } from '@shared/stores/web-chat-store';
import { resolveQuotaPaywallSlot } from '../lib/quotaPaywallSlot';
import { isAccountWideUsageBlock } from '../stores/account-usage-block';
import {
  CONTINUATION_NOT_CREATED_CODE,
  CONTINUATION_SUMMARY_FAILED_CODE,
  requestConversationContinuation,
  type ContinuationRequestResult,
} from '../lib/conversation-continuation-client';

const NOT_SENT_FALLBACK = 'The new chat could not be started. Check your connection and try again.';

export interface StartContinuationInput {
  sourceConversationId: string;
  draft: string | null;
}

export interface UseConversationContinuationOptions {
  /** Opens the conversation the route created; the host owns its routes. */
  onOpenConversation: (conversationId: string) => void;
  fetchImpl?: typeof fetch;
}

export interface UseConversationContinuationResult {
  pending: boolean;
  /** The summary was not written; the card offers Try again. */
  summaryFailed: boolean;
  start: (input: StartContinuationInput) => Promise<void>;
}

/**
 * New chat from a full chat: the route summarises the original into a new
 * conversation that links back to it. The id is minted once per click and
 * kept only when no answer arrived, so a resend after a dropped connection is
 * the same request and every answered failure starts over with a new id (the
 * usage ledger answers a released key as a replay).
 */
export function useConversationContinuation({
  onOpenConversation,
  fetchImpl,
}: UseConversationContinuationOptions): UseConversationContinuationResult {
  const { getToken, isLoaded, isSignedIn } = useSession();
  const [pending, setPending] = useState(false);
  const [summaryFailed, setSummaryFailed] = useState(false);
  const inFlightRef = useRef(false);
  const unansweredRef = useRef<{ sourceConversationId: string; id: string } | null>(null);

  const headers = useCallback(async (): Promise<HeadersInit> => {
    if (!isLoaded || !isSignedIn) throw new Error('Sign in to start a new chat');
    const token = await getToken();
    if (!token) throw new Error('Sign in to start a new chat');
    return addCsrfHeaders({ 'Content-Type': 'application/json', Authorization: `Bearer ${token}` });
  }, [getToken, isLoaded, isSignedIn]);

  const settle = useCallback(
    (result: ContinuationRequestResult) => {
      if (result.kind === 'created') {
        const conversation = toWebConversation(result.conversation);
        useChatStore.getState().addConversation(conversation);
        onOpenConversation(conversation.id);
        return;
      }
      if (result.kind === 'unanswered') {
        toast.error(toUserMessage(result.error, NOT_SENT_FALLBACK));
        return;
      }
      if (
        result.code === CONTINUATION_SUMMARY_FAILED_CODE ||
        result.code === CONTINUATION_NOT_CREATED_CODE
      ) {
        setSummaryFailed(true);
        return;
      }
      const subscription = useBillingStore.getState().subscription;
      const usageBlock = resolveQuotaPaywallSlot({
        code: result.code,
        message: result.message,
        planTier: subscription?.tier,
        subscriptionSource: subscription?.subscription_source,
        ...(result.resetAt ? { resetAt: result.resetAt } : {}),
      });
      if (usageBlock && isAccountWideUsageBlock(usageBlock)) {
        useChatStore.getState().setAccountUsageBlock(usageBlock);
        return;
      }
      toast.error(result.message || NOT_SENT_FALLBACK);
    },
    [onOpenConversation],
  );

  const start = useCallback(
    async ({ sourceConversationId, draft }: StartContinuationInput): Promise<void> => {
      if (inFlightRef.current) return;
      inFlightRef.current = true;
      setPending(true);
      setSummaryFailed(false);
      const kept = unansweredRef.current;
      const continuationId =
        kept && kept.sourceConversationId === sourceConversationId ? kept.id : crypto.randomUUID();
      try {
        const result = await requestConversationContinuation({
          sourceConversationId,
          continuationId,
          draft,
          headers,
          ...(fetchImpl ? { fetchImpl } : {}),
        });
        unansweredRef.current =
          result.kind === 'unanswered' ? { sourceConversationId, id: continuationId } : null;
        settle(result);
      } finally {
        inFlightRef.current = false;
        setPending(false);
      }
    },
    [fetchImpl, headers, settle],
  );

  return { pending, summaryFailed, start };
}
