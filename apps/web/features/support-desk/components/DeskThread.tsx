'use client';

import { memo, useEffect, useRef } from 'react';
import type { SupportStaffMessageView } from '@agiworkforce/cloud-contracts/support';

import { formatDateTime } from '../lib/desk-format';

/**
 * The conversation as the customer sees it, in seq order: customer, assistant,
 * specialist and status lines. Internal notes are not here; they live in their own
 * column so nothing on this side can be mistaken for something the customer reads.
 */
export const DeskThread = memo(function DeskThread({
  messages,
  viewerId,
}: {
  messages: readonly SupportStaffMessageView[];
  viewerId: string | null;
}) {
  const endRef = useRef<HTMLDivElement>(null);
  const lastSeq = messages.at(-1)?.seq ?? 0;
  const pinned = useRef(true);
  const scrollerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const onScroll = () => {
      pinned.current = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 80;
    };
    scroller.addEventListener('scroll', onScroll, { passive: true });
    return () => scroller.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (pinned.current) endRef.current?.scrollIntoView({ block: 'end' });
  }, [lastSeq]);

  return (
    <div
      ref={scrollerRef}
      className="relative min-h-0 flex-1 overflow-y-auto px-4 py-4"
      role="log"
      aria-label="Conversation with the customer"
      aria-live="polite"
      aria-relevant="additions"
    >
      {messages.length === 0 ? (
        <p className="text-sm text-muted-foreground">No messages yet.</p>
      ) : (
        <ol className="mx-auto flex max-w-3xl flex-col gap-3">
          {messages.map((message) => (
            <li key={message.seq}>
              <ThreadItem message={message} viewerId={viewerId} />
            </li>
          ))}
        </ol>
      )}
      <div ref={endRef} />
    </div>
  );
});

/**
 * A message that came through an emailed access link, not a signed-in session: on an
 * access recovery or appeal the sender has not been shown to be the account holder.
 */
function sentFromEmailLink(message: SupportStaffMessageView): boolean {
  return (message.payload as Record<string, unknown>)['via'] === 'access_link';
}

function ThreadItem({
  message,
  viewerId,
}: {
  message: SupportStaffMessageView;
  viewerId: string | null;
}) {
  const at = formatDateTime(message.createdAt);
  if (message.author === 'system') {
    return (
      <p className="px-6 text-center text-xs text-muted-foreground">
        {message.body}
        <span className="sr-only"> ({at})</span>
      </p>
    );
  }
  if (message.author === 'user') {
    return (
      <div className="flex flex-col items-start gap-1">
        <span className="text-xs text-muted-foreground">
          {sentFromEmailLink(message) ? (
            <span className="font-medium text-warning-text">Sent from an email link · </span>
          ) : (
            'Customer · '
          )}
          <time dateTime={message.createdAt}>{at}</time>
        </span>
        <div className="max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-tl-md bg-muted px-3.5 py-2 text-sm">
          {message.body}
        </div>
      </div>
    );
  }
  const specialist = message.author === 'agent';
  const label = specialist
    ? `${message.authorDisplayName}${message.authorUserId === viewerId ? ' (you)' : ''}, Support team`
    : 'Support assistant';
  return (
    <div className="flex flex-col items-end gap-1">
      <span className="text-xs text-muted-foreground">
        {label} · <time dateTime={message.createdAt}>{at}</time>
      </span>
      <div
        className={`max-w-[85%] whitespace-pre-wrap break-words rounded-2xl rounded-tr-md px-3.5 py-2 text-sm ${
          specialist ? 'bg-primary text-primary-foreground' : 'border border-border bg-background'
        }`}
      >
        {message.body}
        {message.author === 'ai' && message.payload.citations.length > 0 ? (
          <ul className="mt-2 flex flex-col gap-0.5 border-t border-border pt-2 text-xs text-muted-foreground">
            {message.payload.citations.map((citation) => (
              <li key={citation.id}>Source: {citation.title}</li>
            ))}
          </ul>
        ) : null}
        {message.author === 'ai' && message.payload.offeredActions.length > 0 ? (
          <ul className="mt-2 flex flex-col gap-0.5 border-t border-border pt-2 text-xs text-muted-foreground">
            {message.payload.offeredActions.map((action) => (
              <li key={action.proposalId}>Offered: {action.title}</li>
            ))}
          </ul>
        ) : null}
      </div>
    </div>
  );
}
