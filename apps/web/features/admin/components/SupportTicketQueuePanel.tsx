'use client';

import { useCallback, useEffect, useState } from 'react';
import { toUserMessage } from '@/lib/user-error-message';
import { EmptyState, Spinner } from '@agiworkforce/ui';
import {
  SUPPORT_STAFF_TICKETS_PATH,
  type SupportDeskInboxPage,
  type SupportDeskView,
} from '@agiworkforce/cloud-contracts/support';

import { apiErrorMessage } from '@/shared/utils/api-error';

export const SUPPORT_DESK_PAGE_PATH = '/admin/support';

const SUMMARY_VIEWS: readonly { view: SupportDeskView; label: string }[] = [
  { view: 'overdue', label: 'Overdue' },
  { view: 'new', label: 'New' },
  { view: 'unassigned', label: 'Unassigned' },
  { view: 'mine', label: 'Assigned to you' },
  { view: 'waiting_support', label: 'Waiting for support' },
  { view: 'refund_review', label: 'Refund review' },
];

/**
 * The support desk's entry on a console page: the live count of each work view, read
 * from the same inbox route the desk uses, and the way in. Cases are worked in the
 * desk itself (`/admin/support`).
 */
export default function SupportTicketQueuePanel() {
  const [counts, setCounts] = useState<Readonly<Record<SupportDeskView, number>> | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const response = await fetch(`${SUPPORT_STAFF_TICKETS_PATH}?view=all_open`, {
        cache: 'no-store',
      });
      const body: unknown = await response.json().catch(() => null);
      if (!response.ok)
        throw new Error(apiErrorMessage(body, 'The support counts could not be loaded.'));
      setCounts((body as SupportDeskInboxPage).counts);
    } catch (loadError) {
      setError(toUserMessage(loadError, 'The support counts could not be loaded.'));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <section
      aria-labelledby="support-desk-entry"
      className="rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="support-desk-entry" className="text-lg font-semibold">
          Support desk
        </h2>
        <a
          href={SUPPORT_DESK_PAGE_PATH}
          className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Open the support desk
        </a>
      </div>
      {error ? (
        <div role="alert" className="mt-3 flex items-center gap-3 text-sm">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => void load()}
            className="underline underline-offset-2"
          >
            Try again
          </button>
        </div>
      ) : counts === null ? (
        <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner size="sm" /> Loading counts
        </div>
      ) : counts.all_open === 0 ? (
        <EmptyState
          className="py-6"
          title="No open support cases"
          description="A case appears here when a customer asks for a person from the support team."
        />
      ) : (
        <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {SUMMARY_VIEWS.map(({ view, label }) => (
            <div key={view}>
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="text-xl tabular-nums">
                <a
                  href={`${SUPPORT_DESK_PAGE_PATH}?view=${view}`}
                  className={`underline-offset-2 hover:underline ${
                    view === 'overdue' && counts[view] > 0 ? 'text-destructive-text' : ''
                  }`}
                >
                  {counts[view]}
                </a>
              </dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
