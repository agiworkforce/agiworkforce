'use client';

import { useEffect } from 'react';
import { useChatStore } from '@shared/stores/web-chat-store';
import { conversationDocumentTitle } from '../lib/conversation-document-title';
import { TEMPORARY_CHAT_LABEL } from '@/lib/temporary-chat-policy';

/**
 * A temporary chat keeps nothing, so its tab title names the mode, not the
 * message: browser history and tab sync record titles.
 */
export function useDocumentTitleSync(
  displayedConversationId: string | null,
  temporary = false,
): void {
  const conversationTitle = useChatStore((state) =>
    displayedConversationId
      ? state.conversations.find((conversation) => conversation.id === displayedConversationId)
          ?.title
      : null,
  );
  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (temporary) {
      document.title = conversationDocumentTitle(TEMPORARY_CHAT_LABEL, true);
      return;
    }
    if (displayedConversationId && conversationTitle === undefined) return;
    document.title = conversationDocumentTitle(conversationTitle, Boolean(displayedConversationId));
  }, [displayedConversationId, conversationTitle, temporary]);
}
