'use client';

import { useState } from 'react';
import { toUserMessage } from '@/lib/user-error-message';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Spinner } from '@agiworkforce/ui';
import {
  SUPPORT_STAFF_CONVERSATIONS_PATH,
  type SupportDeskMutationResponse,
  type SupportStaffConversationsResponse,
} from '@agiworkforce/cloud-contracts/support';

import { addCsrfHeaders } from '@/lib/client/csrf';
import { apiErrorMessage } from '@/shared/utils/api-error';

import { HANDLER_LABEL, formatAgo } from '../lib/desk-format';
import { useNow } from '../lib/use-now';
import { inPhrase } from '@shared/utils/format';

const LIVE_POLL_MS = 15_000;

async function fetchLive(): Promise<SupportStaffConversationsResponse> {
  const response = await fetch(`${SUPPORT_STAFF_CONVERSATIONS_PATH}?handler=ai`, {
    cache: 'no-store',
  });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok)
    throw new Error(apiErrorMessage(body, 'The conversations could not be loaded.'));
  return body as SupportStaffConversationsResponse;
}

/**
 * Conversations the assistant is answering now. A specialist who steps in opens the
 * conversation's case and takes it, and the assistant stops answering at once.
 */
export function DeskLiveConversations({ onOpenCase }: { onOpenCase: (ticketId: string) => void }) {
  const now = useNow();
  const client = useQueryClient();
  const live = useQuery({
    queryKey: ['support-desk', 'live'],
    queryFn: fetchLive,
    refetchInterval: LIVE_POLL_MS,
    refetchIntervalInBackground: false,
  });
  const [taking, setTaking] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const takeOver = async (conversationId: string) => {
    setTaking(conversationId);
    setError(null);
    try {
      const response = await fetch(
        `${SUPPORT_STAFF_CONVERSATIONS_PATH}/${encodeURIComponent(conversationId)}/takeover`,
        {
          method: 'POST',
          cache: 'no-store',
          headers: await addCsrfHeaders({ 'Content-Type': 'application/json' }),
          body: '{}',
        },
      );
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(apiErrorMessage(body, 'The conversation was not taken over.'));
      void client.invalidateQueries({ queryKey: ['support-desk'] });
      onOpenCase((body as SupportDeskMutationResponse).case.ticketId);
    } catch (takeError) {
      setError(toUserMessage(takeError, 'The conversation was not taken over.'));
    } finally {
      setTaking(null);
    }
  };

  return (
    <section
      aria-label="Conversations the assistant is answering"
      className="flex min-h-0 flex-1 flex-col"
    >
      <p className="border-b border-border p-3 text-xs text-muted-foreground">
        The assistant is answering these now. Step in only when the customer needs a person; the
        assistant stops at once.
      </p>
      {error ? (
        <p role="alert" className="border-b border-border p-3 text-sm text-destructive-text">
          {error}
        </p>
      ) : null}
      <div className="min-h-0 flex-1 overflow-y-auto">
        {live.isPending ? (
          <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <Spinner size="sm" /> Loading conversations
          </div>
        ) : live.isError ? (
          <p role="alert" className="p-4 text-sm">
            {toUserMessage(live.error, 'The conversations could not be loaded.')}
          </p>
        ) : live.data.conversations.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            The assistant is not answering anyone right now.
          </p>
        ) : (
          <ul>
            {live.data.conversations.map((conversation) => (
              <li
                key={conversation.conversationId}
                className="flex flex-col gap-1 border-b border-border px-3 py-2.5"
              >
                <span className="flex items-baseline justify-between gap-2">
                  <span className="truncate text-sm font-medium">
                    {conversation.customer.displayName ??
                      conversation.customer.email ??
                      (conversation.customer.userId ? 'Signed-in customer' : 'Visitor')}
                  </span>
                  <span className="shrink-0 text-xs text-muted-foreground">
                    {formatAgo(conversation.lastActivityAt, now)}
                  </span>
                </span>
                {conversation.title ? (
                  <span className="truncate text-sm">{conversation.title}</span>
                ) : null}
                {conversation.lastMessagePreview ? (
                  <span className="line-clamp-2 text-xs text-muted-foreground">
                    {conversation.lastMessageAuthor === 'user' ? 'Customer: ' : 'Assistant: '}
                    {conversation.lastMessagePreview}
                  </span>
                ) : null}
                <span className="flex items-center justify-between gap-2 pt-1">
                  <span className="font-mono text-metadata text-muted-foreground">
                    {conversation.referenceId}, {inPhrase(HANDLER_LABEL[conversation.handler])}
                  </span>
                  <button
                    type="button"
                    disabled={taking !== null}
                    onClick={() => void takeOver(conversation.conversationId)}
                    className="inline-flex min-h-8 items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-muted disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {taking === conversation.conversationId ? <Spinner size="sm" /> : null}
                    Take over
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
