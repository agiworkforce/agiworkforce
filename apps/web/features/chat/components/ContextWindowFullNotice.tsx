'use client';

import { useState } from 'react';
import {
  ContextWindowFullCard,
  resolveContextWindowAlmostFull,
  resolveContextWindowFull,
} from '@agiworkforce/unified-chat';
import { useConversationContinuation } from '../hooks/use-conversation-continuation';
import { isContextWindowFullTurn, type TurnMessage } from '../lib/turn-error-notice';

export interface ContextWindowFullNoticeProps {
  /**
   * The displayed transcript's last message. The card shows on a turn refused
   * as full, and as a dismissible offer on an answered turn the server marked
   * as close to the cap.
   */
  lastMessage: TurnMessage | undefined;
  /** The message the full chat refused, carried into the new chat's draft unsent. */
  refusedText: string | null;
  conversationId: string | null;
  isTemporary: boolean;
  /** The transcript holds a Local or own-key turn, which is never summarized on a managed route. */
  holdsLocalOrOwnKeyMessages: boolean;
  planTier: string | null | undefined;
  onUpgrade: () => void;
  onOpenConversation: (conversationId: string) => void;
  /** Opens a blank new chat of the same kind (saved or temporary), with the refused text as its draft. */
  onStartNewChat: (draft: string | null) => void;
  className?: string;
}

function almostFullNotice(message: TurnMessage | undefined): unknown {
  if (message?.role !== 'assistant' || message.isStreaming) return null;
  return (message.metadata as { contextWindow?: unknown } | undefined)?.contextWindow ?? null;
}

export function ContextWindowFullNotice({
  lastMessage,
  refusedText,
  conversationId,
  isTemporary,
  holdsLocalOrOwnKeyMessages,
  planTier,
  onUpgrade,
  onOpenConversation,
  onStartNewChat,
  className,
}: ContextWindowFullNoticeProps) {
  const continuation = useConversationContinuation({ onOpenConversation });
  // Keyed by the chat: once dismissed, later turns of the same chat do not bring
  // the offer back. A reload or another chat does, and a full chat always shows it.
  const [dismissedFor, setDismissedFor] = useState<string | null>(null);
  const full = isContextWindowFullTurn(lastMessage);
  const state = full
    ? resolveContextWindowFull({
        errorCode: (lastMessage?.metadata as { errorCode?: unknown } | undefined)?.errorCode,
        isTemporary,
        planTier,
        holdsLocalOrOwnKeyMessages,
      })
    : resolveContextWindowAlmostFull({
        notice: almostFullNotice(lastMessage),
        isTemporary,
        holdsLocalOrOwnKeyMessages,
      });
  if (!state) return null;
  const offerId = conversationId ?? lastMessage?.id ?? null;
  if (!full && offerId !== null && dismissedFor === offerId) return null;

  // Only a refused message is carried over; an answered turn left nothing unsent.
  const draft = full && refusedText?.trim() ? refusedText : null;
  const canSummarize = state.continueWithSummary && Boolean(conversationId);

  return (
    <ContextWindowFullCard
      state={state}
      pending={continuation.pending}
      failed={continuation.summaryFailed}
      onNewChat={() => onStartNewChat(draft)}
      {...(canSummarize && conversationId
        ? {
            onContinueWithSummary: () =>
              void continuation.start({ sourceConversationId: conversationId, draft }),
          }
        : {})}
      onUpgrade={onUpgrade}
      {...(!full && offerId !== null ? { onDismiss: () => setDismissedFor(offerId) } : {})}
      {...(className ? { className } : {})}
    />
  );
}
