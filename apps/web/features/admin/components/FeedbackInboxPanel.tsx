'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useConfirmAction } from '@agiworkforce/ui';
import { FEEDBACK_SOURCES, type FeedbackSource } from '@agiworkforce/cloud-contracts';
import {
  SUPPORT_REPORT_FIELDS,
  SUPPORT_REPORT_FIELD_LABEL,
  TICKET_STATUS_LABEL,
  type SupportReportContext,
} from '@agiworkforce/cloud-contracts/support';

import { accountHref, type AccountsPage } from '../lib/account-links';
import {
  FEEDBACK_KINDS,
  FEEDBACK_LISTS,
  FEEDBACK_STATUS_FILTERS,
  type FeedbackInboxPage,
  type FeedbackList,
  type FeedbackRow,
  type FeedbackStatusFilter,
} from '../lib/feedback-inbox';
import {
  feedbackScreenshotUrl,
  operatorAction,
  operatorRead,
} from '../services/founder-console-client';
import { FEEDBACK_TRIAGE_STATUSES, type FeedbackTriageStatus } from '../lib/feedback-triage';
import { formatDateTime } from '../lib/operator-format';
import { ACTION_CLASS } from '../lib/operator-styles';
import { toUserMessage } from '@/lib/user-error-message';

const SUPPORT_CASE_PATH = '/admin/support?case=';

const STATUS_LABEL: Record<FeedbackStatusFilter, string> = {
  new: 'New',
  read: 'Read',
  resolved: 'Resolved',
  all: 'All',
};

const LIST_LABEL: Record<FeedbackList, string> = { reports: 'Reports', ratings: 'Ratings' };

const KIND_LABEL: Record<(typeof FEEDBACK_KINDS)[number], string> = {
  bug: 'Bugs',
  feature: 'Ideas',
  general: 'General',
};

const SOURCE_LABEL: Record<FeedbackSource, string> = {
  desktop: 'Desktop',
  web: 'Web',
  vscode: 'VS Code',
  cli: 'CLI',
  chrome: 'Chrome',
  mobile: 'iOS and Android',
};

const SELECT_CLASS =
  'min-h-9 rounded-lg border border-border bg-background px-3 text-sm outline-none focus-visible:border-foreground/40';

interface Filters {
  list: FeedbackList;
  status: FeedbackStatusFilter;
  kind: string;
  source: string;
}

const FIRST_FILTERS: Filters = { list: 'reports', status: 'new', kind: '', source: '' };

function chipClass(active: boolean): string {
  return `rounded-full border px-4 py-1.5 text-sm transition-colors ${
    active ? 'border-primary bg-primary/10' : 'border-border bg-card hover:border-foreground/20'
  }`;
}

function ReportContext({ context }: { context: SupportReportContext }) {
  const entries = SUPPORT_REPORT_FIELDS.flatMap((field) => {
    const value = context[field];
    return value ? [{ field, label: SUPPORT_REPORT_FIELD_LABEL[field], value }] : [];
  });
  if (entries.length === 0) return null;
  return (
    <dl
      aria-label="Reporter-supplied context"
      className="mt-2 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-sm text-muted-foreground"
    >
      {entries.map(({ field, label, value }) => (
        <div key={field} className="contents">
          <dt>{label}</dt>
          <dd className="break-all font-mono">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

/**
 * The screenshot through the admin-gated read. When it cannot be loaded (the
 * file was cleaned up, or storage is unreachable) the inbox says so in one line
 * instead of a broken image, and keeps the cause out of view.
 */
function ScreenshotPreview({ storageKey }: { storageKey: string }) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <p data-testid="screenshot-unavailable" className="mt-3 text-sm text-muted-foreground">
        Screenshot unavailable
      </p>
    );
  }
  return (
    <a
      href={feedbackScreenshotUrl(storageKey)}
      target="_blank"
      rel="noopener noreferrer"
      className="mt-3 block max-w-md overflow-hidden rounded-lg border border-border"
    >
      <img
        src={feedbackScreenshotUrl(storageKey)}
        alt="Screenshot attached to this feedback"
        loading="lazy"
        className="block w-full"
        onError={() => setFailed(true)}
      />
    </a>
  );
}

/**
 * Everything users send through feedback. Opening the inbox and each
 * screenshot is recorded as staff access to user data by the server.
 */
export default function FeedbackInboxPanel({
  accounts,
  reportId = null,
  onShowAll,
}: {
  /** Where this viewer looks an account up; null when their role may not. */
  accounts: AccountsPage | null;
  /** Shows this one report instead of the list, for a link from its case. */
  reportId?: string | null;
  onShowAll?: () => void;
}) {
  const [page, setPage] = useState<FeedbackInboxPage | null>(null);
  const [filters, setFilters] = useState<Filters>(FIRST_FILTERS);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const { confirm, dialog } = useConfirmAction();
  /** The list on screen: an answer for one that was since replaced is dropped. */
  const listShown = useRef(0);

  const read = useCallback(
    ({ cursor, id }: { cursor?: string; id?: string } = {}) => {
      const params: Record<string, string> = { view: 'feedback' };
      const only = reportId ?? id;
      if (only) params['id'] = only;
      if (!reportId) {
        params['list'] = filters.list;
        params['status'] = filters.status;
        if (filters.kind) params['kind'] = filters.kind;
        if (filters.source) params['source'] = filters.source;
        if (cursor) params['cursor'] = cursor;
      }
      return operatorRead<FeedbackInboxPage>(params);
    },
    [filters, reportId],
  );

  const load = useCallback(async () => {
    const mine = ++listShown.current;
    setError(null);
    try {
      const first = await read();
      if (mine === listShown.current) setPage(first);
    } catch (e) {
      if (mine === listShown.current) setError(toUserMessage(e, 'Feedback could not be loaded.'));
    }
  }, [read]);

  useEffect(() => {
    setPage(null);
    void load();
  }, [load]);

  /**
   * Reads one changed report and the counts again, and leaves the rest of the list where it
   * is. `stays` says whether the report still belongs on screen.
   */
  async function refresh(id: string, stays: (row: FeedbackRow) => boolean) {
    const mine = listShown.current;
    try {
      const { feedback, counts, totals } = await read({ id });
      if (mine !== listShown.current) return;
      setPage(
        (held) =>
          held && {
            ...held,
            counts,
            totals,
            feedback: held.feedback.flatMap((row) =>
              row.id === id ? feedback.filter(stays) : [row],
            ),
          },
      );
    } catch (e) {
      if (mine === listShown.current) setError(toUserMessage(e, 'Feedback could not be loaded.'));
    }
  }

  async function showMore() {
    if (!page?.nextCursor) return;
    const mine = listShown.current;
    setLoadingMore(true);
    setError(null);
    try {
      const next = await read({ cursor: page.nextCursor });
      if (mine !== listShown.current) return;
      setPage((held) => ({ ...next, feedback: [...(held?.feedback ?? []), ...next.feedback] }));
    } catch (e) {
      if (mine === listShown.current) setError(toUserMessage(e, 'Feedback could not be loaded.'));
    } finally {
      setLoadingMore(false);
    }
  }

  async function setStatus(row: FeedbackRow, status: FeedbackTriageStatus) {
    setBusyId(row.id);
    setError(null);
    setNotice(null);
    try {
      await operatorAction({ action: 'feedback-status', feedbackId: row.id, status });
      setNotice(`Marked ${STATUS_LABEL[status].toLowerCase()}.`);
      await refresh(
        row.id,
        (changed) =>
          reportId !== null || filters.status === 'all' || changed.triageStatus === filters.status,
      );
    } catch (e) {
      setError(toUserMessage(e, 'The status did not change.'));
    } finally {
      setBusyId(null);
    }
  }

  function openTicket(row: FeedbackRow) {
    const who = row.email ?? row.userId ?? 'this account';
    confirm({
      title: `Open a support ticket for ${who}?`,
      description:
        'The ticket is opened in their name with this feedback as its first message, and they see it and your replies in their Help and Support. From then on this feedback has the status of the ticket.',
      confirmLabel: 'Open ticket',
      onConfirm: async () => {
        setBusyId(row.id);
        setError(null);
        try {
          const result = await operatorAction<{ ticketId: string; created: boolean }>({
            action: 'feedback-ticket',
            feedbackId: row.id,
          });
          setNotice(
            result.created
              ? 'Ticket opened. Reply to it in its case.'
              : 'This feedback already has a ticket. Reply to it in its case.',
          );
          // Under New it would leave the list, and the link to its case with it.
          await refresh(row.id, () => true);
        } catch (e) {
          setError(toUserMessage(e, 'The ticket was not opened.'));
        } finally {
          setBusyId(null);
        }
      },
    });
  }

  const change = (next: Partial<Filters>) => {
    setNotice(null);
    setFilters((current) => ({ ...current, ...next }));
  };

  return (
    <div className="flex flex-col gap-4">
      {dialog}
      {reportId ? (
        <button type="button" className="self-start text-sm underline" onClick={onShowAll}>
          Show all feedback
        </button>
      ) : (
        <>
          <div role="group" aria-label="Feedback list" className="flex flex-wrap gap-2">
            {FEEDBACK_LISTS.map((list) => (
              <button
                key={list}
                type="button"
                aria-pressed={filters.list === list}
                onClick={() =>
                  change({ list, status: list === 'ratings' ? 'all' : 'new', kind: '' })
                }
                className={chipClass(filters.list === list)}
              >
                {LIST_LABEL[list]}
                {page ? ` (${page.totals[list]})` : null}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div role="group" aria-label="Feedback status" className="flex flex-wrap gap-2">
              {FEEDBACK_STATUS_FILTERS.map((status) => (
                <button
                  key={status}
                  type="button"
                  aria-pressed={filters.status === status}
                  onClick={() => change({ status })}
                  className={chipClass(filters.status === status)}
                >
                  {STATUS_LABEL[status]}
                  {page ? ` (${page.counts[status]})` : null}
                </button>
              ))}
            </div>
            {filters.list === 'reports' ? (
              <select
                aria-label="Kind"
                value={filters.kind}
                onChange={(event) => change({ kind: event.target.value })}
                className={SELECT_CLASS}
              >
                <option value="">All kinds</option>
                {FEEDBACK_KINDS.map((kind) => (
                  <option key={kind} value={kind}>
                    {KIND_LABEL[kind]}
                  </option>
                ))}
              </select>
            ) : null}
            <select
              aria-label="Source"
              value={filters.source}
              onChange={(event) => change({ source: event.target.value })}
              className={SELECT_CLASS}
            >
              <option value="">All apps</option>
              {FEEDBACK_SOURCES.map((source) => (
                <option key={source} value={source}>
                  {SOURCE_LABEL[source]}
                </option>
              ))}
            </select>
          </div>
        </>
      )}

      {error ? (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p role="status" className="text-sm text-muted-foreground">
          {notice}
        </p>
      ) : null}

      {page === null && error ? (
        <button type="button" className="self-start text-sm underline" onClick={() => void load()}>
          Try again
        </button>
      ) : page === null ? (
        <p className="text-sm text-muted-foreground">Loading…</p>
      ) : page.feedback.length === 0 && !page.nextCursor ? (
        <p className="text-sm text-muted-foreground">Nothing here.</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {page.feedback.map((row) => (
            <li
              key={row.id}
              data-testid="feedback-item"
              className="rounded-2xl border border-border bg-card p-4"
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="text-sm font-medium">{row.subject || 'No subject'}</span>
                <span className="text-sm text-muted-foreground">
                  {STATUS_LABEL[row.triageStatus]} · {formatDateTime(row.createdAt)}
                </span>
              </div>
              <p className="mt-1 text-sm text-muted-foreground">
                {row.email ?? row.userId ?? 'Sent signed out'}
                {row.userId && accounts ? (
                  <>
                    {' · '}
                    <a
                      href={accountHref(accounts, row.userId)}
                      className="underline underline-offset-2"
                    >
                      Open account
                    </a>
                  </>
                ) : null}
              </p>
              {row.pagePath ? (
                <p className="mt-1 font-mono text-sm text-muted-foreground">{row.pagePath}</p>
              ) : null}
              {row.writtenAt ? (
                <p className="mt-1 text-sm text-muted-foreground">
                  Written {formatDateTime(row.writtenAt)}
                </p>
              ) : null}
              <p className="mt-2 whitespace-pre-wrap text-sm">{row.message}</p>
              <ReportContext context={row.context} />
              {row.diagnostics ? (
                <details className="mt-2 text-sm text-muted-foreground">
                  <summary className="cursor-pointer">Diagnostics</summary>
                  <pre
                    data-testid="feedback-diagnostics"
                    className="mt-1 whitespace-pre-wrap break-all font-mono"
                  >
                    {row.diagnostics}
                  </pre>
                </details>
              ) : null}
              {row.screenshotKey ? <ScreenshotPreview storageKey={row.screenshotKey} /> : null}
              <div className="mt-3 flex flex-wrap items-center gap-2">
                {row.supportCase ? (
                  <>
                    <a
                      href={`${SUPPORT_CASE_PATH}${encodeURIComponent(row.supportCase.ticketId)}`}
                      className={ACTION_CLASS}
                    >
                      Open the case
                    </a>
                    <span className="text-sm text-muted-foreground">
                      {row.supportCase.reference ? `${row.supportCase.reference} · ` : ''}
                      {TICKET_STATUS_LABEL[row.supportCase.status]}
                    </span>
                  </>
                ) : (
                  <>
                    {FEEDBACK_TRIAGE_STATUSES.filter((status) => status !== row.triageStatus).map(
                      (status) => (
                        <button
                          key={status}
                          type="button"
                          disabled={busyId === row.id}
                          onClick={() => void setStatus(row, status)}
                          className={ACTION_CLASS}
                        >
                          Mark {STATUS_LABEL[status].toLowerCase()}
                        </button>
                      ),
                    )}
                    {row.userId ? (
                      <button
                        type="button"
                        disabled={busyId === row.id}
                        onClick={() => openTicket(row)}
                        className={ACTION_CLASS}
                      >
                        Reply with a ticket
                      </button>
                    ) : null}
                  </>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
      {page?.nextCursor ? (
        <button
          type="button"
          disabled={loadingMore}
          onClick={() => void showMore()}
          className={`${ACTION_CLASS} self-start`}
        >
          {loadingMore ? 'Loading' : 'Show more'}
        </button>
      ) : null}
    </div>
  );
}
