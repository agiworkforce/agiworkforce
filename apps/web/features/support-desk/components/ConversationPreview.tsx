'use client';

import { useQuery } from '@tanstack/react-query';
import { Spinner } from '@agiworkforce/ui';

import { toUserMessage } from '@/lib/user-error-message';

import { fetchStaffConversation } from '../lib/desk-api';
import { DeskLoadError } from './DeskLoadError';
import { DeskThread } from './DeskThread';

/** A conversation read beside its list, without a case and without taking it over. */
export function ConversationPreview({
  conversationId,
  onClose,
}: {
  conversationId: string;
  onClose: () => void;
}) {
  const conversation = useQuery({
    queryKey: ['support-desk', 'conversation', conversationId],
    queryFn: () => fetchStaffConversation(conversationId),
  });
  return (
    <section
      aria-label="Conversation, read only"
      className="flex min-h-0 flex-1 flex-col border-t border-border lg:border-l lg:border-t-0"
    >
      <div className="flex items-center justify-between gap-2 border-b border-border p-3">
        <div className="min-w-0">
          <p className="text-sm font-medium">Conversation, read only</p>
          {conversation.data ? (
            <p className="font-mono text-xs text-muted-foreground">
              {conversation.data.referenceId}
            </p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={onClose}
          className="min-h-9 rounded-lg px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Close
        </button>
      </div>
      {conversation.isPending ? (
        <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
          <Spinner size="sm" /> Loading the conversation
        </div>
      ) : conversation.isError ? (
        <DeskLoadError
          message={toUserMessage(conversation.error, 'The conversation could not be loaded.')}
          onRetry={() => void conversation.refetch()}
        />
      ) : (
        <DeskThread
          messages={conversation.data.messages}
          viewerId={null}
          visitor={conversation.data.conversation.visitor}
        />
      )}
    </section>
  );
}
