'use client';

import { useCallback, useEffect } from 'react';
import { usePathname } from 'next/navigation';
import { conversationIdFromPath } from '@/features/chat/lib/conversation-path';
import { NEW_CHAT_PATH, QUICK_ASK_PATH } from '@/features/chat/lib/new-chat-entry';
import { useUnreadConversationsStore } from '@shared/stores/unread-conversations-store';

export interface UnreadConversations {
  isUnread: (conversationId: string) => boolean;
  toggleUnread: (conversationId: string) => void;
}

export function useUnreadConversations(): UnreadConversations {
  const ids = useUnreadConversationsStore((state) => state.ids);
  const toggleUnread = useUnreadConversationsStore((state) => state.toggle);
  const markRead = useUnreadConversationsStore((state) => state.markRead);
  const connect = useUnreadConversationsStore((state) => state.connect);

  useEffect(() => connect(), [connect]);

  // Opening a chat reads it. A mark set while it is open stands until it is opened again.
  const pathname = usePathname();
  const openedId =
    conversationIdFromPath(pathname, NEW_CHAT_PATH) ??
    conversationIdFromPath(pathname, QUICK_ASK_PATH);
  useEffect(() => {
    if (openedId) markRead(openedId);
  }, [markRead, openedId]);

  const isUnread = useCallback((conversationId: string) => ids.has(conversationId), [ids]);

  return { isUnread, toggleUnread };
}
