'use client';

import Link from 'next/link';
import { formatDistanceToNow } from 'date-fns';
import { ModelBadge } from '@agiworkforce/ui';
import {
  getManagedModelPresentationLabel,
  MarkdownContent,
  UNAVAILABLE_MODEL_LABEL,
} from '@agiworkforce/unified-chat';
import { webEntryHref, webSignInHref } from '@/features/marketing/components/system/nav';

interface ToolCall {
  tool_name: string;
  display_args?: string;
}

interface SharedAttachment {
  name: string;
  type?: 'image' | 'file';
  mimeType?: string;
}

interface Message {
  id?: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  tool_calls?: ToolCall[];
  attachments?: SharedAttachment[];
}

export interface SharedSession {
  title: string;
  shared_by?: string;
  model_id?: string;
  provider?: string;
  messages: Message[];
  total_messages: number;
  expires_at: string;
  created_at: string;
}

export function SharedSessionViewer({
  session,
  token,
  signedIn,
}: {
  session: SharedSession;
  token: string;
  signedIn: boolean;
}) {
  const sharePath = `/share/${token}`;
  const continuePath = `/chat/from-share/${token}`;
  const modelLabel = session.model_id ? getManagedModelPresentationLabel(session.model_id) : '';

  return (
    <main id="main-content" className="min-h-screen bg-background text-foreground">
      {/* Top banner */}
      <div className="border-b border-border bg-primary/10 px-4 py-3 text-center text-sm text-foreground">
        Read-only shared session.
        {signedIn ? null : (
          <>
            {' '}
            <a
              href={webEntryHref(sharePath)}
              className="font-medium underline underline-offset-2 hover:text-primary"
            >
              Create an account
            </a>{' '}
            or{' '}
            <a
              href={webSignInHref(sharePath)}
              className="font-medium underline underline-offset-2 hover:text-primary"
            >
              sign in
            </a>{' '}
            to start your own.
          </>
        )}
      </div>

      {/* Header */}
      <div className="border-b border-border px-4 py-4 sm:px-6">
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-3 sm:gap-4">
          <div className="min-w-0">
            <h1 className="line-clamp-2 break-words text-h3" title={session.title}>
              {session.title}
            </h1>
            <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-muted-foreground">
              {modelLabel && modelLabel !== UNAVAILABLE_MODEL_LABEL ? (
                <ModelBadge label={modelLabel} />
              ) : null}
              {session.shared_by ? (
                <span className="max-w-full truncate">Shared by {session.shared_by}</span>
              ) : null}
              <span>{session.total_messages} messages</span>
              <span>
                Expires {formatDistanceToNow(new Date(session.expires_at), { addSuffix: true })}
              </span>
            </div>
          </div>
          <Link
            href={signedIn ? continuePath : webEntryHref(continuePath)}
            prefetch={false}
            className="shrink-0 whitespace-nowrap rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
          >
            Open in AGI
          </Link>
        </div>
      </div>

      {/* Messages */}
      <div className="mx-auto max-w-3xl space-y-6 px-6 py-8">
        {session.messages.map((message, index) => (
          <div
            key={message.id ?? index}
            className={`flex ${message.role === 'user' ? 'justify-end' : 'justify-start'}`}
          >
            <div
              data-role={message.role === 'user' ? 'user' : 'assistant'}
              className={`prose dark:prose-invert message-text wrap-anywhere text-start ${
                message.role === 'user' ? 'user-bubble max-w-[75%]' : 'min-w-0 max-w-none flex-1'
              }`}
            >
              {message.tool_calls && message.tool_calls.length > 0 && (
                <div className="mb-2 space-y-1">
                  {message.tool_calls.map((tool, ti) => (
                    <details
                      key={ti}
                      className={`rounded-compact px-2 py-1 text-xs ${
                        message.role === 'user' ? 'bg-background' : 'bg-muted'
                      }`}
                    >
                      <summary className="cursor-pointer text-foreground">{tool.tool_name}</summary>
                      {tool.display_args && (
                        <pre className="mt-1 whitespace-pre-wrap text-muted-foreground">
                          {tool.display_args}
                        </pre>
                      )}
                    </details>
                  ))}
                </div>
              )}
              {message.attachments && message.attachments.length > 0 && (
                <div className="mb-2 space-y-1">
                  {message.attachments.map((attachment, ai) => (
                    <div
                      key={ai}
                      className="rounded-compact bg-background/60 px-2 py-1 text-xs italic text-muted-foreground"
                    >
                      {attachment.name}, [attachment omitted from shared snapshot]
                    </div>
                  ))}
                </div>
              )}
              <MarkdownContent content={message.content} literalHtml={message.role === 'user'} />
            </div>
          </div>
        ))}
      </div>
    </main>
  );
}
