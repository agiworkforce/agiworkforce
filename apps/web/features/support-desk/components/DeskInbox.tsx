'use client';

import { useEffect, useId, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toUserMessage } from '@/lib/user-error-message';
import { Spinner } from '@agiworkforce/ui';
import {
  SUPPORT_CASE_CATEGORIES,
  SUPPORT_CASE_CATEGORY_LABEL,
  TICKET_PRIORITIES,
  TICKET_PRIORITY_LABEL,
  TICKET_STATUSES,
  TICKET_STATUS_LABEL,
  type SupportDeskInboxQuery,
  type SupportDeskView,
} from '@agiworkforce/cloud-contracts/support';

import { DESK_VIEW_LABEL, DESK_VIEW_ORDER } from '../lib/desk-format';
import {
  DESK_PANES,
  DESK_PANE_LABEL,
  REFUND_DECISIONS_LABEL,
  type DeskPane,
} from '../lib/desk-panes';
import { useNow } from '../lib/use-now';
import type { DeskInbox as DeskInboxQuery } from '../lib/use-desk-queries';
import { DeskCaseRow } from './DeskCaseRow';
import { DeskLoadError } from './DeskLoadError';

const SELECT_CLASS =
  'min-h-9 w-full rounded-lg border border-border bg-background px-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';

const SEARCH_DELAY_MS = 300;

export function DeskInbox({
  query,
  counts,
  inbox,
  openCaseId,
  onSelectView,
  onFilter,
  onOpenCase,
  onPane,
  refundReviewHref,
}: {
  query: Partial<SupportDeskInboxQuery>;
  counts: Readonly<Record<SupportDeskView, number>> | null;
  inbox: DeskInboxQuery;
  openCaseId: string | null;
  onSelectView: (view: SupportDeskView) => void;
  onFilter: (changes: Record<string, string | null>) => void;
  onOpenCase: (ticketId: string) => void;
  onPane: (pane: DeskPane) => void;
  /** Shown to a viewer who may read refund reviews, which live on their own page. */
  refundReviewHref: string | null;
}) {
  const router = useRouter();
  const now = useNow();
  const ids = useId();
  const [search, setSearch] = useState(query.q ?? '');
  const [showFilters, setShowFilters] = useState(false);

  useEffect(() => {
    setSearch(query.q ?? '');
  }, [query.q]);

  useEffect(() => {
    if ((query.q ?? '') === search.trim()) return;
    const timer = window.setTimeout(() => onFilter({ q: search.trim() || null }), SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [search, query.q, onFilter]);

  const view = query.view ?? 'all_open';
  const activeFilters = [
    query.status,
    query.category,
    query.priority,
    query.assignee,
    query.refund,
  ].filter(Boolean).length;
  const page = inbox.page;

  return (
    <section aria-label={`${DESK_VIEW_LABEL[view]} cases`} className="flex min-h-0 flex-1 flex-col">
      <div className="flex flex-col gap-2 border-b border-border p-3">
        <label className="sr-only" htmlFor={`${ids}-view`}>
          View
        </label>
        <select
          id={`${ids}-view`}
          className={`${SELECT_CLASS} lg:hidden`}
          value={view}
          onChange={(event) => {
            const chosen = event.target.value;
            const pane = DESK_PANES.find((name) => name === chosen);
            if (pane) onPane(pane);
            else if (chosen === refundReviewHref) router.push(chosen);
            else onSelectView(chosen as SupportDeskView);
          }}
        >
          {DESK_VIEW_ORDER.map((name) => (
            <option key={name} value={name}>
              {DESK_VIEW_LABEL[name]}
              {counts ? ` (${counts[name]})` : ''}
            </option>
          ))}
          {DESK_PANES.map((pane) => (
            <option key={pane} value={pane}>
              {DESK_PANE_LABEL[pane]}
            </option>
          ))}
          {refundReviewHref ? (
            <option value={refundReviewHref}>{REFUND_DECISIONS_LABEL}</option>
          ) : null}
        </select>
        <div className="flex items-center gap-2">
          <label className="sr-only" htmlFor={`${ids}-search`}>
            Search cases
          </label>
          <input
            id={`${ids}-search`}
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Search cases"
            className="min-h-9 w-full min-w-0 rounded-lg border border-border bg-background px-3 text-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          />
          <button
            type="button"
            aria-expanded={showFilters}
            aria-controls={`${ids}-filters`}
            onClick={() => setShowFilters((open) => !open)}
            className="min-h-9 shrink-0 rounded-lg border border-border px-3 text-sm hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          >
            Filters{activeFilters > 0 ? ` (${activeFilters})` : ''}
          </button>
        </div>
        {showFilters ? (
          <div id={`${ids}-filters`} className="grid grid-cols-2 gap-2">
            <FilterSelect
              label="Status"
              value={query.status}
              options={TICKET_STATUSES.map((status) => [status, TICKET_STATUS_LABEL[status]])}
              onChange={(value) => onFilter({ status: value })}
            />
            <FilterSelect
              label="Priority"
              value={query.priority}
              options={TICKET_PRIORITIES.map((priority) => [
                priority,
                TICKET_PRIORITY_LABEL[priority],
              ])}
              onChange={(value) => onFilter({ priority: value })}
            />
            <FilterSelect
              label="Category"
              value={query.category}
              options={SUPPORT_CASE_CATEGORIES.map((category) => [
                category,
                SUPPORT_CASE_CATEGORY_LABEL[category],
              ])}
              onChange={(value) => onFilter({ category: value })}
            />
            <FilterSelect
              label="Assignee"
              value={
                query.assignee === 'me' || query.assignee === 'none' ? query.assignee : undefined
              }
              options={[
                ['me', 'Me'],
                ['none', 'Nobody'],
              ]}
              onChange={(value) => onFilter({ assignee: value })}
            />
            <FilterSelect
              label="Refund"
              value={query.refund}
              options={[
                ['pending', 'Refund pending'],
                ['any', 'Any refund request'],
                ['none', 'No pending refund'],
              ]}
              onChange={(value) => onFilter({ refund: value })}
            />
            {activeFilters > 0 ? (
              <button
                type="button"
                onClick={() =>
                  onFilter({
                    status: null,
                    category: null,
                    priority: null,
                    assignee: null,
                    refund: null,
                  })
                }
                className="min-h-9 self-end rounded-lg px-3 text-sm text-muted-foreground underline-offset-2 hover:underline"
              >
                Clear filters
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto" aria-busy={inbox.isFetching}>
        {inbox.isPending ? (
          <div className="flex items-center gap-2 p-4 text-sm text-muted-foreground">
            <Spinner size="sm" /> Loading cases
          </div>
        ) : inbox.isError && !page ? (
          <DeskLoadError
            message={toUserMessage(inbox.error, 'The inbox could not be loaded.')}
            onRetry={() => void inbox.refetch()}
          />
        ) : page && page.cases.length === 0 ? (
          <p className="p-4 text-sm text-muted-foreground">
            {query.q || activeFilters > 0
              ? 'No case matches these filters.'
              : `Nothing in ${DESK_VIEW_LABEL[view].toLowerCase()}.`}
          </p>
        ) : (
          <ul className="flex flex-col">
            {page?.cases.map((row) => (
              <li key={row.ticketId}>
                <DeskCaseRow
                  row={row}
                  now={now}
                  selected={row.ticketId === openCaseId}
                  onOpen={() => onOpenCase(row.ticketId)}
                />
              </li>
            ))}
          </ul>
        )}
        {inbox.isError && page ? (
          <p role="status" className="border-t border-border p-3 text-xs text-warning-text">
            Could not refresh. Showing the list from{' '}
            {new Date(inbox.dataUpdatedAt).toLocaleTimeString()}.
          </p>
        ) : null}
        {inbox.hasNextPage ? (
          <div className="border-t border-border p-3">
            <button
              type="button"
              disabled={inbox.isFetchingNextPage}
              onClick={() => void inbox.fetchNextPage()}
              className="inline-flex min-h-9 items-center gap-2 rounded-lg border border-border px-3 text-sm hover:bg-muted disabled:opacity-50"
            >
              {inbox.isFetchingNextPage ? <Spinner size="sm" /> : null}
              Show more cases
            </button>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string | undefined;
  options: readonly (readonly [string, string])[];
  onChange: (value: string | null) => void;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-1">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <select
        id={id}
        value={value ?? ''}
        onChange={(event) => onChange(event.target.value || null)}
        className={SELECT_CLASS}
      >
        <option value="">Any</option>
        {options.map(([optionValue, optionLabel]) => (
          <option key={optionValue} value={optionValue}>
            {optionLabel}
          </option>
        ))}
      </select>
    </div>
  );
}
