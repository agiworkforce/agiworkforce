'use client';

import dynamic from 'next/dynamic';
import { useEffect } from 'react';
import { finishChatHandoff } from '@/features/auth/chatHandoff';

import { useNewChatEntry } from '@features/chat/hooks/use-new-chat';
import { ChatLoadingSkeleton } from './ChatLoadingSkeleton';

const WebChatPage = dynamic(() => import('@features/chat/pages/WebChatPage'), {
  ssr: false,
  loading: () => <ChatLoadingSkeleton />,
});

export function WebChatRoot({ compact = false }: { compact?: boolean }) {
  useEffect(finishChatHandoff, []);
  useNewChatEntry();
  return <WebChatPage compact={compact} />;
}
