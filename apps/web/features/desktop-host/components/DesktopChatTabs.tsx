'use client';

import { useSyncExternalStore } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { conversationHref } from '@shared/components/layout/sidebar-session-actions';
import { useChatStore } from '@shared/stores/web-chat-store';
import { chatIdFromPath } from '../lib/adjacent-chat';
import {
  closeChatTab,
  getChatTabs,
  getServerChatTabs,
  subscribeChatTabs,
} from '../lib/chat-tab-strip';

/** For a chat whose name has not arrived yet, or one that was deleted since. */
const UNNAMED_CHAT = 'Untitled chat';

/** The chats this window has opened, once Show Tabs is on. */
export function DesktopChatTabs() {
  const router = useRouter();
  const activeId = chatIdFromPath(usePathname() ?? '');
  const conversations = useChatStore((state) => state.conversations);
  const strip = useSyncExternalStore(subscribeChatTabs, getChatTabs, getServerChatTabs);
  if (!strip.visible || strip.tabs.length === 0) return null;

  return (
    <nav aria-label="Open tabs" className="flex gap-1 overflow-x-auto px-3 py-1">
      {strip.tabs.map((id) => {
        const name =
          conversations.find((conversation) => conversation.id === id)?.title.trim() ||
          UNNAMED_CHAT;
        return (
          <span key={id} className="inline-flex shrink-0 items-center gap-1">
            <button
              type="button"
              title={name}
              aria-current={id === activeId ? 'page' : undefined}
              className="max-w-[200px] truncate"
              onClick={() => router.push(conversationHref(id))}
            >
              {name}
            </button>
            <button type="button" aria-label={`Close ${name}`} onClick={() => closeChatTab(id)}>
              Close
            </button>
          </span>
        );
      })}
    </nav>
  );
}
