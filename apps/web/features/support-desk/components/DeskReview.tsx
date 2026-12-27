'use client';

import { useId, useState } from 'react';
import { useInfiniteQuery, useQuery, useQueryClient } from '@tanstack/react-query';
import { Spinner, useConfirmAction } from '@agiworkforce/ui';
import {
  SUPPORT_REVIEW_KINDS,
  SUPPORT_REVIEW_KIND_LABEL,
  type SupportReviewItem,
  type SupportReviewKind,
  type SupportReviewStatus,
} from '@agiworkforce/cloud-contracts/support';

import { toUserMessage } from '@/lib/user-error-message';

import {
  DeskRequestError,
  fetchReviewItems,
  fetchStaffConversation,
  markReviewed,
} from '../lib/desk-api';
import { formatDateTime } from '../lib/desk-format';
import { DeskThread } from './DeskThread';

const REVIEW_KEY = ['support-desk', 'review'] as const;
const NOTE_MAX = 2_000;

const CHIP_CLASS =
  'min-h-8 rounded-md border px-3 text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

function chip(active: boolean): string {
  return `${CHIP_CLASS} ${
    active
      ? 'border-border bg-[var(--chat-surface-selected)] text-foreground'
      : 'border-border text-muted-foreground hover:text-foreground'
  }`;
}

/** A read-only look at a conversation that has no case, beside the queue. */
function ConversationPreview({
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
        <p role="alert" className="p-4 text-sm">
          {toUserMessage(conversation.error, 'The conversation could not be loaded.')}
        </p>
      ) : (
        <DeskThread messages={conversation.data.messages} viewerId={null} />
      )}
    </section>
  );
}

function ReviewEntry({
  item,
  onOpenCase,
  onOpenConversation,
}: {
  item: SupportReviewItem;
  onOpenCase: (ticketId: string) => void;
  onOpenConversation: (conversationId: string) => void;
}) {
  const queryClient = useQueryClient();
  const { confirm, dialog } = useConfirmAction();
  const noteId = useId();
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const trimmed = note.trim();
      await markReviewed(item.id, {
        expectedStatus: 'open',
        status: 'reviewed',
        ...(trimmed ? { note: trimmed } : {}),
      });
      setNote('');
    } catch (cause) {
      setError(
        cause instanceof DeskRequestError && cause.status === 409
          ? 'Someone has already reviewed this item.'
          : toUserMessage(cause, 'The item could not be marked reviewed.'),
      );
    } finally {
      setBusy(false);
      await queryClient.invalidateQueries({ queryKey: REVIEW_KEY });
    }
  };

  const ask = () =>
    confirm({
      title: 'Mark this item reviewed?',
      description:
        'It leaves the open list for everyone on the support team and cannot be put back. Your note stays with it.',
      confirmLabel: 'Mark reviewed',
      onConfirm: submit,
    });

  return (
    <li className="flex flex-col gap-2 border-b border-border p-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">{SUPPORT_REVIEW_KIND_LABEL[item.kind]}</p>
        <span className="text-xs text-muted-foreground">{formatDateTime(item.createdAt)}</span>
      </div>
      <p className="text-sm">
        {item.question ?? (
          <span className="text-muted-foreground">No customer question recorded.</span>
        )}
      </p>
      <p className="text-xs text-muted-foreground">
        <span className="font-mono">{item.referenceId}</span>, {item.reason.replaceAll('_', ' ')}
      </p>
      <div className="flex flex-wrap gap-2">
        {item.ticketId ? (
          <button
            type="button"
            onClick={() => onOpenCase(item.ticketId as string)}
            className={chip(false)}
          >
            Open the case
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onOpenConversation(item.conversationId)}
            className={chip(false)}
          >
            Read the conversation
          </button>
        )}
      </div>
      {item.status === 'reviewed' ? (
        <p className="text-xs text-muted-foreground">
          Reviewed by {item.reviewedBy?.displayName ?? 'a specialist'}
          {item.reviewedAt ? ` on ${formatDateTime(item.reviewedAt)}` : ''}
          {item.note ? `: ${item.note}` : '.'}
        </p>
      ) : (
        <div className="flex flex-col gap-2">
          <label htmlFor={noteId} className="text-xs text-muted-foreground">
            Note (optional, staff only)
          </label>
          <textarea
            id={noteId}
            rows={2}
            maxLength={NOTE_MAX}
            value={note}
            onChange={(event) => setNote(event.target.value)}
            placeholder="What was missing, or what changed"
            className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          {error ? (
            <p role="alert" className="text-xs">
              {error}
            </p>
          ) : null}
          <div>
            <button
              type="button"
              onClick={ask}
              disabled={busy}
              className="inline-flex min-h-9 items-center gap-2 rounded-md bg-foreground px-4 text-sm text-background disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              {busy ? <Spinner size="sm" /> : null}
              Mark reviewed
            </button>
          </div>
        </div>
      )}
      {dialog}
    </li>
  );
}

/**
 * Conversations the assistant did not handle well: abstentions, unhelpful answers,
 * hand-overs because it was unable, knowledge conflicts and failed account checks.
 * The server writes each item; staff read it and mark it reviewed.
 */
export function DeskReview({ onOpenCase }: { onOpenCase: (ticketId: string) => void }) {
  const [status, setStatus] = useState<SupportReviewStatus>('open');
  const [kind, setKind] = useState<SupportReviewKind | null>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const review = useInfiniteQuery({
    queryKey: [...REVIEW_KEY, status, kind],
    queryFn: ({ pageParam }) => fetchReviewItems({ status, kind, cursor: pageParam }),
    initialPageParam: null as string | null,
    getNextPageParam: (page) => page.nextCursor,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
  });
  const counts = review.data?.pages[0]?.counts ?? null;
  const items = review.data?.pages.flatMap((page) => page.items) ?? [];
  const openTotal = counts
    ? SUPPORT_REVIEW_KINDS.reduce((sum, name) => sum + counts[name], 0)
    : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
      <section
        aria-label="Review"
        className={`min-h-0 flex-1 flex-col lg:flex lg:max-w-2xl ${preview ? 'hidden' : 'flex'}`}
      >
        <div className="flex flex-col gap-3 border-b border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Review</h2>
            <div role="group" aria-label="Status" className="flex gap-2">
              <button
                type="button"
                aria-pressed={status === 'open'}
                onClick={() => setStatus('open')}
                className={chip(status === 'open')}
              >
                Open{openTotal === null ? '' : ` (${openTotal})`}
              </button>
              <button
                type="button"
                aria-pressed={status === 'reviewed'}
                onClick={() => setStatus('reviewed')}
                className={chip(status === 'reviewed')}
              >
                Reviewed
              </button>
            </div>
          </div>
          <div role="group" aria-label="Kind" className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={kind === null}
              onClick={() => setKind(null)}
              className={chip(kind === null)}
            >
              All kinds
            </button>
            {SUPPORT_REVIEW_KINDS.map((name) => (
              <button
                key={name}
                type="button"
                aria-pressed={kind === name}
                onClick={() => setKind(name)}
                className={chip(kind === name)}
              >
                {SUPPORT_REVIEW_KIND_LABEL[name]}
                {counts ? ` (${counts[name]})` : ''}
              </button>
            ))}
          </div>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">
          {review.isPending ? (
            <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
              <Spinner size="sm" /> Loading the review list
            </div>
          ) : review.isError ? (
            <p role="alert" className="p-4 text-sm">
              {toUserMessage(review.error, 'The review list could not be loaded.')}
            </p>
          ) : items.length === 0 ? (
            <p className="p-4 text-sm text-muted-foreground">
              {status === 'open'
                ? 'Nothing to review. Items appear when the assistant abstains, a customer says an answer did not help, a hand-over happens because the assistant was unable, a help article conflicts with the team, or an account check fails.'
                : 'No reviewed items yet.'}
            </p>
          ) : (
            <ul>
              {items.map((item) => (
                <ReviewEntry
                  key={item.id}
                  item={item}
                  onOpenCase={onOpenCase}
                  onOpenConversation={setPreview}
                />
              ))}
            </ul>
          )}
          {review.hasNextPage ? (
            <div className="p-3">
              <button
                type="button"
                onClick={() => void review.fetchNextPage()}
                disabled={review.isFetchingNextPage}
                className={chip(false)}
              >
                {review.isFetchingNextPage ? 'Loading' : 'Show more'}
              </button>
            </div>
          ) : null}
        </div>
      </section>
      {preview ? (
        <ConversationPreview
          key={preview}
          conversationId={preview}
          onClose={() => setPreview(null)}
        />
      ) : null}
    </div>
  );
}
