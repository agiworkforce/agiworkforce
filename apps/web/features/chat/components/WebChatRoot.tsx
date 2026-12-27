'use client';

import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { finishChatHandoff } from '@/features/auth/chatHandoff';

import { useNewChatEntry } from '@features/chat/hooks/use-new-chat';
import { RouteLoading } from '@shared/components/RouteLoading';
import { WebAppShell } from '@shared/components/layout/WebAppShell';
import { ChatLoadingSkeleton } from './ChatLoadingSkeleton';

const loadChatPage = () => import('@features/chat/pages/WebChatPage');

/** The list stays while the code of the chat is on its way, and with it a name being edited there. */
const ChatPage = dynamic(loadChatPage, {
  ssr: false,
  loading: () => (
    <WebAppShell>
      <RouteLoading label="Loading chat" />
    </WebAppShell>
  ),
});
const CompactChatPage = dynamic(loadChatPage, {
  ssr: false,
  loading: () => <ChatLoadingSkeleton />,
});

export function WebChatRoot({ compact = false }: { compact?: boolean }) {
  useEffect(finishChatHandoff, []);
  useNewChatEntry();
  return compact ? <CompactChatPage compact /> : <ChatPage compact={false} />;
}
