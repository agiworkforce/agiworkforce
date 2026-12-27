'use client';

import { usePathname } from 'next/navigation';
import { WebChatRoot } from '@/features/chat/components/WebChatRoot';
import { conversationIdFromPath } from '@/features/chat/lib/conversation-path';

/**
 * The route boundary for an address `/chat/<id>` that is not a conversation id.
 *
 * Only `[sessionId]/page.tsx` throws `notFound()` for a single segment under
 * `/chat` (every named page there is a static route), so a single segment
 * reaching this boundary is a malformed conversation id. Every other chat route
 * keeps the sidebar and the composer around a missing conversation, so this one
 * does too: the chat root asks for the id, the load fails, and WebChatPage says
 * so in a toast and returns to a new chat. Rendering a bare message instead
 * dropped the whole shell, and the way out of it, in the desktop window.
 */
export default function ChatNotFound() {
  const pathname = usePathname();
  if (conversationIdFromPath(pathname, '/chat') !== undefined) return <WebChatRoot />;

  return (
    <main
      id="main-content"
      style={{
        display: 'flex',
        minHeight: '60vh',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'var(--space-5)',
      }}
    >
      <div style={{ maxWidth: 440, textAlign: 'center' }}>
        <h1
          style={{
            fontSize: 20,
            fontWeight: 600,
            margin: '0 0 var(--space-2)',
            color: 'var(--text-1)',
          }}
        >
          Page not found
        </h1>
        <p style={{ fontSize: 16, color: 'var(--text-3)', margin: '0 0 var(--space-5)' }}>
          It may have been deleted, or you no longer have access.
        </p>
        <a
          href="/chat"
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            minHeight: 40,
            borderRadius: 'var(--radius-md)',
            background: 'var(--color-primary)',
            color: 'var(--color-primary-foreground)',
            padding: 'var(--space-2) var(--space-4)',
            fontSize: 16,
            textDecoration: 'none',
          }}
        >
          Start a new chat
        </a>
      </div>
    </main>
  );
}
