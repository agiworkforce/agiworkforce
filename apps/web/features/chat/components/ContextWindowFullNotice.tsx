'use client';

import { ContextWindowFullCard, resolveContextWindowFull } from '@agiworkforce/unified-chat';
import { useConversationContinuation } from '../hooks/use-conversation-continuation';
import { isContextWindowFullTurn, type TurnMessage } from '../lib/turn-error-notice';

export interface ContextWindowFullNoticeProps {
  /** The displayed transcript's last message; the card shows only on a turn refused as full. */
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
  /** A temporary chat keeps nothing derived from it: New chat opens a blank temporary chat. */
  onStartTemporaryChat: (draft: string | null) => void;
  className?: string;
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
  onStartTemporaryChat,
  className,
}: ContextWindowFullNoticeProps) {
  const continuation = useConversationContinuation({ onOpenConversation });
  const state = isContextWindowFullTurn(lastMessage)
    ? resolveContextWindowFull({
        errorCode: (lastMessage?.metadata as { errorCode?: unknown } | undefined)?.errorCode,
        isTemporary,
        planTier,
        holdsLocalOrOwnKeyMessages,
      })
    : null;
  if (!state) return null;

  const draft = refusedText?.trim() ? refusedText : null;
  const handleNewChat = () => {
    if (!state.continueWithSummary || !conversationId) {
      onStartTemporaryChat(draft);
      return;
    }
    void continuation.start({ sourceConversationId: conversationId, draft });
  };

  return (
    <ContextWindowFullCard
      state={state}
      pending={continuation.pending}
      failed={continuation.summaryFailed}
      onNewChat={handleNewChat}
      onUpgrade={onUpgrade}
      {...(className ? { className } : {})}
    />
  );
}
