'use client';

import type { SupportDeskView } from '@agiworkforce/cloud-contracts/support';

import { DESK_VIEW_LABEL, DESK_VIEW_ORDER } from '../lib/desk-format';

const ATTENTION: ReadonlySet<SupportDeskView> = new Set(['overdue', 'new', 'refund_review']);

/** The views, each with the count the server gave from the same predicate as its list. */
export function DeskViewNav({
  active,
  counts,
  onSelect,
  liveActive,
  onLive,
  metricsActive,
  onMetrics,
  reviewActive,
  onReview,
  refundReviewHref,
}: {
  active: SupportDeskView | null;
  counts: Readonly<Record<SupportDeskView, number>> | null;
  onSelect: (view: SupportDeskView) => void;
  liveActive: boolean;
  onLive: () => void;
  metricsActive: boolean;
  onMetrics: () => void;
  reviewActive: boolean;
  onReview: () => void;
  /** Shown to a viewer who may read refund reviews, which live on their own page. */
  refundReviewHref: string | null;
}) {
  return (
    <nav
      aria-label="Support views"
      className="hidden w-56 shrink-0 flex-col gap-0.5 overflow-y-auto border-r border-border p-2 lg:flex"
    >
      <h1 className="px-3 pb-2 pt-1 text-sm font-semibold">Support desk</h1>
      {DESK_VIEW_ORDER.map((view) => {
        const count = counts?.[view];
        const current = view === active;
        const flagged = ATTENTION.has(view) && (count ?? 0) > 0;
        return (
          <button
            key={view}
            type="button"
            aria-current={current ? 'page' : undefined}
            onClick={() => onSelect(view)}
            className={`flex min-h-9 items-center justify-between gap-2 rounded-lg px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
              current
                ? 'bg-muted font-medium text-foreground'
                : 'text-muted-foreground hover:bg-surface-active hover:text-foreground'
            }`}
          >
            <span className="truncate">{DESK_VIEW_LABEL[view]}</span>
            {count === undefined ? null : (
              <span
                className={`tabular-nums text-xs ${
                  flagged && view === 'overdue' ? 'font-semibold text-destructive-text' : ''
                }`}
              >
                {count}
              </span>
            )}
          </button>
        );
      })}
      <div className="my-2 border-t border-border" />
      <button
        type="button"
        aria-current={liveActive ? 'page' : undefined}
        onClick={onLive}
        className={`flex min-h-9 items-center rounded-lg px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          liveActive
            ? 'bg-muted font-medium text-foreground'
            : 'text-muted-foreground hover:bg-surface-active hover:text-foreground'
        }`}
      >
        With the assistant now
      </button>
      <button
        type="button"
        aria-current={reviewActive ? 'page' : undefined}
        onClick={onReview}
        className={`flex min-h-9 items-center rounded-lg px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          reviewActive
            ? 'bg-muted font-medium text-foreground'
            : 'text-muted-foreground hover:bg-surface-active hover:text-foreground'
        }`}
      >
        Review
      </button>
      <button
        type="button"
        aria-current={metricsActive ? 'page' : undefined}
        onClick={onMetrics}
        className={`flex min-h-9 items-center rounded-lg px-3 text-left text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
          metricsActive
            ? 'bg-muted font-medium text-foreground'
            : 'text-muted-foreground hover:bg-surface-active hover:text-foreground'
        }`}
      >
        Metrics
      </button>
      {refundReviewHref ? (
        <a
          href={refundReviewHref}
          className="flex min-h-9 items-center rounded-lg px-3 text-sm text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          Refund decisions
        </a>
      ) : null}
    </nav>
  );
}
