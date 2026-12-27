'use client';

import { useEffect } from 'react';

import { ChatFailureNotice } from '@/features/chat/components/ChatFailureNotice';

/**
 * The route boundary, and the last resort. A failure thrown while the page's
 * own hooks run reaches here and replaces everything, sidebar and header
 * included; a failure while the transcript renders is caught one level down, by
 * the boundary around the conversation column in `WebChatPage`, which keeps the
 * shell on screen. Both render {@link ChatFailureNotice}.
 */
export default function ChatError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error('[chat] render error', error);
  }, [error]);

  return (
    <main id="main-content">
      <ChatFailureNotice error={error} onRetry={retry} />
    </main>
  );
}
