'use client';

import { useCallback, useMemo } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import {
  SUPPORT_CASE_CATEGORIES,
  SUPPORT_DESK_VIEWS,
  TICKET_PRIORITIES,
  TICKET_STATUSES,
  type SupportDeskInboxQuery,
  type SupportDeskView,
} from '@agiworkforce/cloud-contracts/support';

import { DeskCaseView } from './DeskCaseView';
import { DeskInbox } from './DeskInbox';
import { DeskLiveConversations } from './DeskLiveConversations';
import { DeskMetrics } from './DeskMetrics';
import { DeskReview } from './DeskReview';
import { DeskViewNav } from './DeskViewNav';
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

/**
 * The support desk: views on the left, the inbox in the middle, the open case on
 * the right. On a narrow screen the list and the case take turns, with Back in the
 * case header.
 */
export default function SupportDesk({ viewer: viewerProps }: { viewer: DeskViewerProps }) {
  const viewer = useMemo(() => toDeskViewer(viewerProps), [viewerProps]);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const query = useMemo(() => queryFromParams(new URLSearchParams(params.toString())), [params]);
  const rawCase = params.get('case');
  const openCaseId = rawCase && UUID.test(rawCase) ? rawCase : null;

  const navigate = useCallback(
    (changes: Record<string, string | null>) => {
      const next = new URLSearchParams(params.toString());
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === '') next.delete(key);
        else next.set(key, value);
      }
      const search = next.toString();
      router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
    },
    [params, pathname, router],
  );

  const inbox = useDeskInbox(query);
  const counts = inbox.page?.counts ?? null;

  const pane = params.get('pane');
  const livePane = pane === 'live';
  const metricsPane = pane === 'metrics';
  const reviewPane = pane === 'review';
  const selectView = useCallback(
    (view: SupportDeskView) => navigate({ view: view === 'all_open' ? null : view, pane: null }),
    [navigate],
  );
  const showLive = useCallback(() => navigate({ pane: 'live' }), [navigate]);
  const showMetrics = useCallback(() => navigate({ pane: 'metrics', case: null }), [navigate]);
  const showReview = useCallback(() => navigate({ pane: 'review', case: null }), [navigate]);

  return (
    <div className="flex h-[calc(100dvh-3rem)] min-h-[32rem] w-full overflow-hidden">
      <DeskViewNav
        active={livePane || metricsPane || reviewPane ? null : (query.view ?? 'all_open')}
        counts={counts}
        onSelect={selectView}
        liveActive={livePane}
        onLive={showLive}
        metricsActive={metricsPane}
        onMetrics={showMetrics}
        reviewActive={reviewPane}
        onReview={showReview}
        refundReviewHref={viewer.isPlatformAdmin ? REFUND_REVIEW_PATH : null}
      />
      {reviewPane ? (
        <div className="flex min-w-0 flex-1 flex-col">
          <BackToCases onBack={() => selectView(query.view ?? 'all_open')} />
          <DeskReview onOpenCase={(ticketId) => navigate({ case: ticketId, pane: null })} />
        </div>
      ) : metricsPane ? (
        <div className="flex min-w-0 flex-1 flex-col">
          <BackToCases onBack={() => selectView(query.view ?? 'all_open')} />
          <DeskMetrics />
        </div>
      ) : (
        <>
          <div
            className={`flex min-w-0 flex-col border-r border-border lg:w-[22rem] lg:shrink-0 ${
              openCaseId ? 'hidden lg:flex' : 'flex w-full'
            }`}
          >
            {livePane ? (
              <>
                <BackToCases onBack={() => selectView(query.view ?? 'all_open')} />
                <DeskLiveConversations
                  onOpenCase={(ticketId) => navigate({ case: ticketId, pane: null })}
                />
              </>
            ) : (
              <DeskInbox
                query={query}
                counts={counts}
                inbox={inbox}
                openCaseId={openCaseId}
                onSelectView={selectView}
                onFilter={navigate}
                onOpenCase={(ticketId) => navigate({ case: ticketId })}
                onLive={showLive}
                onMetrics={showMetrics}
                onReview={showReview}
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

/** Below the desktop width the view rail is hidden, so the live, review and metrics panes need a way back. */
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
