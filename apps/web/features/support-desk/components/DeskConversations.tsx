'use client';

import { useState } from 'react';
import { useInfiniteQuery } from '@tanstack/react-query';
import { Spinner } from '@agiworkforce/ui';
import {
  SUPPORT_CONVERSATION_LIST_STATES,
  type SupportConversationListState,
  type SupportStaffLiveConversationEntry,
} from '@agiworkforce/cloud-contracts/support';

import { toUserMessage } from '@/lib/user-error-message';
import { inPhrase } from '@shared/utils/format';

import { fetchStaffConversations } from '../lib/desk-api';
import {
  HANDLER_LABEL,
  conversationCustomer,
  conversationSpeaker,
  formatAgo,
} from '../lib/desk-format';
import { useNow } from '../lib/use-now';
import { ConversationPreview } from './ConversationPreview';
import { DeskLoadError } from './DeskLoadError';
import { chip } from './desk-chip';

const STATE_LABEL: Record<SupportConversationListState, string> = {
  all: 'All',
  active: 'Open',
  finished: 'Finished',
};
const STATE_ORDER = [...SUPPORT_CONVERSATION_LIST_STATES].reverse();

function ConversationEntry({
  entry,
  now,
  onRead,
  onOpenCase,
}: {
  entry: SupportStaffLiveConversationEntry;
  now: number;
  onRead: () => void;
  onOpenCase: (ticketId: string) => void;
}) {
  const { ticketId } = entry;
  return (
    <li className="flex flex-col gap-1 border-b border-border px-3 py-2.5">
      <span className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-medium">{conversationCustomer(entry)}</span>
        <span className="shrink-0 text-xs text-muted-foreground">
          {formatAgo(entry.lastActivityAt, now)}
        </span>
      </span>
      {entry.title ? <span className="truncate text-sm">{entry.title}</span> : null}
      {entry.lastMessagePreview ? (
        <span className="line-clamp-2 text-xs text-muted-foreground">
          {conversationSpeaker(entry)}: {entry.lastMessagePreview}
        </span>
      ) : null}
      <span className="font-mono text-metadata text-muted-foreground">
        {entry.referenceId},{' '}
        {inPhrase(entry.status === 'closed' ? 'Finished' : HANDLER_LABEL[entry.handler])}
      </span>
      <span className="flex flex-wrap gap-2 pt-1">
        <button type="button" onClick={onRead} className={chip(false)}>
          Read the conversation
        </button>
        {ticketId ? (
          <button type="button" onClick={() => onOpenCase(ticketId)} className={chip(false)}>
            Open the case
          </button>
        ) : null}
      </span>
    </li>
  );
}

/**
 * Every support conversation, open or finished, whoever answered it. Reading one changes
 * nothing for the customer: the assistant keeps the conversations it holds.
 */
export function DeskConversations({ onOpenCase }: { onOpenCase: (ticketId: string) => void }) {
  const now = useNow();
  const [state, setState] = useState<SupportConversationListState>('all');
  const [open, setOpen] = useState<string | null>(null);
  const list = useInfiniteQuery({
    queryKey: ['support-desk', 'conversations', state],
    queryFn: ({ pageParam }) =>
      fetchStaffConversations({ state, handler: null, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
  });
  const entries = list.data?.pages.flatMap((page) => page.conversations) ?? [];

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <section
        aria-label="All conversations"
        className={`min-h-0 flex-1 flex-col lg:flex lg:max-w-xl ${open ? 'hidden' : 'flex'}`}
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
          <h2 className="text-base font-semibold">All conversations</h2>
          <div role="group" aria-label="Conversation state" className="flex gap-2">
            {STATE_ORDER.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={state === name}
                onClick={() => setState(name)}
                className={chip(state === name)}
              >
                {STATE_LABEL[name]}
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {list.isPending ? (
            <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <Spinner size="sm" /> Loading conversations
            </div>
          ) : list.isError ? (
            <DeskLoadError
              message={toUserMessage(list.error, 'The conversations could not be loaded.')}
              onRetry={() => void list.refetch()}
            />
          ) : entries.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">No conversations here.</p>
          ) : (
            <ul>
              {entries.map((entry) => (
                <ConversationEntry
                  key={entry.conversationId}
                  entry={entry}
                  now={now}
                  onRead={() => setOpen(entry.conversationId)}
                  onOpenCase={onOpenCase}
                />
              ))}
            </ul>
          )}
          {list.hasNextPage ? (
            <div className="p-3">
              <button
                type="button"
                onClick={() => void list.fetchNextPage()}
                disabled={list.isFetchingNextPage}
                className={chip(false)}
              >
                {list.isFetchingNextPage ? 'Loading' : 'Show more'}
              </button>
            </div>
          ) : null}
        </div>
      </section>
      {open ? (
        <ConversationPreview key={open} conversationId={open} onClose={() => setOpen(null)} />
      ) : null}
    </div>
  );
}
