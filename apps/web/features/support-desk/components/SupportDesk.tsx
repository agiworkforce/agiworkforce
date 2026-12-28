'use client';

import { useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  SUPPORT_CASE_CATEGORIES,
  SUPPORT_DESK_VIEWS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type SupportDeskInboxQuery,
  type SupportDeskView,
} from '@agiworkforce/cloud-contracts/support';

import FeedbackInboxPanel from '@/features/admin/components/FeedbackInboxPanel';

import { DeskCaseView } from './DeskCaseView';
import { DeskConversations } from './DeskConversations';
import { DeskInbox } from './DeskInbox';
import { DeskLiveConversations } from './DeskLiveConversations';
import { DeskMetrics } from './DeskMetrics';
import { DeskReview } from './DeskReview';
import { DeskViewNav } from './DeskViewNav';
import { DESK_PANES, type DeskPane } from '../lib/desk-panes';
import { useDeskInbox } from '../lib/use-desk-queries';
import { toDeskViewer, type DeskViewerProps } from './desk-viewer';

const REFUND_REVIEW_PATH = '/admin/support/refunds';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function pick<T extends string>(value: string | null, allowed: readonly T[]): T | undefined {
  return value !== null && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : undefined;
}

/** The inbox filters live in the address, so a view can be shared and Back works. */
function queryFromParams(params: URLSearchParams): Partial<SupportDeskInboxQuery> {
  const view = pick(params.get('view'), SUPPORT_DESK_VIEWS) ?? 'all_open';
  const q = params.get('q')?.trim().slice(0, 200);
  const assignee = params.get('assignee')?.trim();
  return {
    view,
    q: q || undefined,
    status: pick(params.get('status'), TICKET_STATUSES),
    category: pick(params.get('category'), SUPPORT_CASE_CATEGORIES),
    priority: pick(params.get('priority'), TICKET_PRIORITIES),
    assignee: assignee || undefined,
    refund: pick(params.get('refund'), ['pending', 'any', 'none'] as const),
  };
}

export const DESK_FILTER_KEYS = [
  'q',
  'status',
  'category',
  'priority',
  'assignee',
  'refund',
] as const;

type Changes = Record<string, string | null>;

/**
 * Changes the address in place, without asking the server for the page again: everything it
 * shows is read by its own requests, so a click takes effect at once on a slow connection.
 */
function changeAddress(changes: Changes, how: 'pushState' | 'replaceState'): void {
  const { pathname, search } = window.location;
  const next = new URLSearchParams(search);
  const before = next.toString();
  for (const [key, value] of Object.entries(changes)) {
    if (value === null || value === '') next.delete(key);
    else next.set(key, value);
  }
  const after = next.toString();
  if (after === before) return;
  window.history[how](null, '', after ? `${pathname}?${after}` : pathname);
}

/** A view, a case, a pane or a report: Back returns to the one before. */
const navigate = (changes: Changes) => changeAddress(changes, 'pushState');
/** The search box and the filters narrow the view one is in, so Back does not step through them. */
const narrow = (changes: Changes) => changeAddress(changes, 'replaceState');

const selectView = (view: SupportDeskView) =>
  navigate({ view: view === 'all_open' ? null : view, pane: null, report: null });
/** The live list keeps the open case beside it; the other panes take the whole width. */
const showPane = (next: DeskPane) =>
  navigate({ pane: next, report: null, ...(next === 'live' ? {} : { case: null }) });
const openCase = (ticketId: string) => navigate({ case: ticketId, pane: null, report: null });

/**
 * The support desk: views on the left, the inbox in the middle, the open case on
 * the right. On a narrow screen the list and the case take turns, with Back in the
 * case header.
 */
export default function SupportDesk({ viewer: viewerProps }: { viewer: DeskViewerProps }) {
  const viewer = useMemo(() => toDeskViewer(viewerProps), [viewerProps]);
  const params = useSearchParams();
  const query = useMemo(() => queryFromParams(new URLSearchParams(params.toString())), [params]);
  const rawCase = params.get('case');
  const openCaseId = rawCase && UUID.test(rawCase) ? rawCase : null;

  const inbox = useDeskInbox(query);
  const refundReviewHref = viewer.isPlatformAdmin ? REFUND_REVIEW_PATH : null;
  const counts = inbox.page?.counts ?? null;

  const pane = pick(params.get('pane'), DESK_PANES) ?? null;
  const rawReport = params.get('report');
  const reportId = rawReport && UUID.test(rawReport) ? rawReport : null;
  const wide =
    pane === 'conversations' ? (
      <DeskConversations onOpenCase={openCase} />
    ) : pane === 'feedback' ? (
      <section
        aria-label="Reports and feedback"
        className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto p-4"
      >
        <h2 className="text-base font-semibold">Reports and feedback</h2>
        <FeedbackInboxPanel
          accounts={viewer.accounts}
          reportId={reportId}
          onShowAll={() => navigate({ report: null })}
        />
      </section>
    ) : pane === 'review' ? (
      <DeskReview onOpenCase={openCase} />
    ) : pane === 'metrics' ? (
      <DeskMetrics />
    ) : null;

  return (
    // Positioned, so text for screen readers stays inside it instead of making the page longer.
    <div className="relative flex h-[calc(100dvh-3rem)] min-h-[32rem] w-full overflow-hidden">
      <DeskViewNav
        active={pane ? null : (query.view ?? 'all_open')}
        counts={counts}
        onSelect={selectView}
        activePane={pane}
        onPane={showPane}
        refundReviewHref={refundReviewHref}
      />
      {wide ? (
        <div className="flex min-w-0 flex-1 flex-col">
          <BackToCases onBack={() => selectView(query.view ?? 'all_open')} />
          {wide}
        </div>
      ) : (
        <>
          <div
            className={`flex min-w-0 flex-col border-r border-border lg:w-[22rem] lg:shrink-0 ${
              openCaseId ? 'hidden lg:flex' : 'flex w-full'
            }`}
          >
            {pane === 'live' ? (
              <>
                <BackToCases onBack={() => selectView(query.view ?? 'all_open')} />
                <DeskLiveConversations onOpenCase={openCase} />
              </>
            ) : (
              <DeskInbox
                query={query}
                counts={counts}
                inbox={inbox}
                openCaseId={openCaseId}
                onSelectView={selectView}
                onFilter={narrow}
                onOpenCase={(ticketId) => navigate({ case: ticketId })}
                onPane={showPane}
                refundReviewHref={refundReviewHref}
              />
            )}
          </div>
          <div className={`min-w-0 flex-1 ${openCaseId ? 'flex' : 'hidden lg:flex'}`}>
            {openCaseId ? (
              <DeskCaseView
                key={openCaseId}
                ticketId={openCaseId}
                viewer={viewer}
                onClose={() => navigate({ case: null })}
                onOpenCase={(ticketId) => navigate({ case: ticketId })}
              />
            ) : (
              <div className="flex flex-1 items-center justify-center p-8 text-sm text-muted-foreground">
                Choose a case from the list.
              </div>
            )}
          </div>
        </>
      )}
    </div>
  );
}

/** Below the desktop width the view rail is hidden, so the panes need a way back. */
function BackToCases({ onBack }: { onBack: () => void }) {
  return (
    <div className="border-b border-border p-2 lg:hidden">
      <button
        type="button"
        onClick={onBack}
        className="min-h-9 rounded-lg px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Back to cases
      </button>
    </div>
  );
}
