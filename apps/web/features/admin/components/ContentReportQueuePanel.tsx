'use client';
import { AgiMark } from '@agiworkforce/ui';

import { useSession } from '@/lib/identity/client';
import { AlertTriangle, Flag, RefreshCw } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';

import {
  fetchContentReportQueue,
  reviewContentReport,
  type AdminContentReport,
  type AdminContentReportCounts,
  type ContentReportStatus,
} from '../services/content-report-queue-client';
import { toUserMessage } from '@/lib/user-error-message';

const CONTENT_TAKEDOWN_HREF = '/admin#safety';

const OPEN_STATUSES: readonly ContentReportStatus[] = ['received', 'in_review'];
const RESOLVED_STATUSES: readonly ContentReportStatus[] = ['actioned', 'dismissed'];

const DISPOSITIONS: ReadonlyArray<{ status: ContentReportStatus; label: string }> = [
  { status: 'in_review', label: 'Claim' },
  { status: 'actioned', label: 'Actioned' },
  { status: 'dismissed', label: 'Dismissed' },
];

function formatTimestamp(value: string): string {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export default function ContentReportQueuePanel() {
  const { getToken } = useSession();
  const [view, setView] = useState<'open' | 'resolved'>('open');
  const [reports, setReports] = useState<AdminContentReport[]>([]);
  const [counts, setCounts] = useState<AdminContentReportCounts | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [pendingId, setPendingId] = useState<string | null>(null);
  const [actionResult, setActionResult] = useState<string | null>(null);

  const viewRef = useRef(view);
  const loadGeneration = useRef(0);

  const loadQueue = useCallback(async () => {
    const generation = ++loadGeneration.current;
    const requestedView = viewRef.current;
    const isCurrent = () =>
      generation === loadGeneration.current && requestedView === viewRef.current;
    setLoading(true);
    setLoadError(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Admin session token is unavailable');
      const data = await fetchContentReportQueue(
        token,
        requestedView === 'open' ? OPEN_STATUSES : RESOLVED_STATUSES,
      );
      if (!isCurrent()) return;
      setReports(data.reports);
      setCounts(data.counts);
    } catch (error) {
      if (!isCurrent()) return;
      setLoadError(toUserMessage(error, 'Unable to load content reports'));
    } finally {
      if (isCurrent()) setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    viewRef.current = view;
    void loadQueue();
  }, [loadQueue, view]);

  async function applyDisposition(report: AdminContentReport, status: ContentReportStatus) {
    if (pendingId) return;
    const note = (notes[report.id] ?? '').trim();
    if (status !== 'in_review' && !note) {
      setActionResult('A reviewer note is required to action or dismiss a report.');
      return;
    }

    setPendingId(report.id);
    setActionResult(null);
    try {
      const token = await getToken();
      if (!token) throw new Error('Admin session token is unavailable');
      const updated = await reviewContentReport(token, report.id, status, note);
      setActionResult(`Report ${updated.clientReportId} marked ${updated.status}.`);
      setNotes((current) => ({ ...current, [report.id]: '' }));
      await loadQueue();
    } catch (error) {
      setActionResult(toUserMessage(error, 'Review failed'));
    } finally {
      setPendingId(null);
    }
  }

  return (
    <section className="space-y-4" aria-labelledby="content-report-queue-title">
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div>
          <p className="font-mono text-sm uppercase text-info-text">Trust and safety</p>
          <h2 id="content-report-queue-title" className="mt-1 text-h2 text-foreground">
            Content report queue
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Reports flagged from web and mobile. Reviewed within {counts?.slaHours ?? 24} hours;
            resolving one writes an audited decision. To unpublish shared content, open the{' '}
            <a
              href={CONTENT_TAKEDOWN_HREF}
              className="underline underline-offset-2 hover:text-foreground"
            >
              takedown control
            </a>{' '}
            and paste the share link.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <select
            aria-label="Queue view"
            value={view}
            onChange={(event) => {
              setReports([]);
              setView(event.target.value as 'open' | 'resolved');
            }}
            className="rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground"
          >
            <option value="open">Open</option>
            <option value="resolved">Resolved</option>
          </select>
          <button
            type="button"
            onClick={() => void loadQueue()}
            disabled={loading}
            className="inline-flex items-center justify-center gap-2 rounded-md border border-border bg-card px-3 py-2 text-sm text-foreground hover:bg-accent hover:text-accent-foreground disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? (
              <AgiMark spinning className="h-4 w-4" aria-hidden="true" />
            ) : (
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
            )}
            Refresh
          </button>
        </div>
      </div>

      {loadError ? (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-md border border-danger-fill/30 bg-danger-fill/10 p-3 text-sm text-danger-text"
        >
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          {loadError}
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4" aria-busy={loading}>
        {[
          ['Awaiting review', counts?.received],
          ['In review', counts?.in_review],
          ['Past SLA', counts?.overdue],
          ['Actioned', counts?.actioned],
        ].map(([label, value]) => (
          <div key={String(label)} className="rounded-md border border-border bg-card p-4">
            <p className="text-sm uppercase text-muted-foreground">{label}</p>
            <p className="mt-2 font-mono text-2xl text-foreground">
              {loading ? '…' : counts ? (value ?? 0) : 'Unknown'}
            </p>
          </div>
        ))}
      </div>

      <ul className="space-y-3">
        {reports.map((report) => (
          <li
            key={report.id}
            data-testid="content-report-row"
            className="rounded-md border border-border bg-card p-4"
          >
            <div className="flex flex-wrap items-center gap-2">
              <Flag className="h-4 w-4 text-warning-text" aria-hidden="true" />
              <span className="text-sm text-foreground">{report.category}</span>
              <span className="rounded-md border border-border bg-muted px-2 py-1 text-sm text-muted-foreground">
                {report.status}
              </span>
              {report.overdue ? (
                <span className="rounded-md border border-danger-fill/30 bg-danger-fill/10 px-2 py-1 text-sm text-danger-text">
                  Past SLA · due {formatTimestamp(report.dueAt)}
                </span>
              ) : null}
              <span className="ms-auto text-sm text-muted-foreground">
                {formatTimestamp(report.createdAt)}
              </span>
            </div>

            <p className="mt-3 whitespace-pre-wrap break-words text-sm text-foreground">
              {report.contentExcerpt || 'No excerpt was submitted with this report.'}
            </p>
            {report.userNote ? (
              <p className="mt-2 whitespace-pre-wrap break-words text-sm text-muted-foreground">
                Reporter note: {report.userNote}
              </p>
            ) : null}
            {report.asset ? (
              <p className="mt-2 break-all text-sm text-muted-foreground">
                Reported {report.asset.kind} reference, as the reporter sent it and never opened
                here: <code className="font-mono">{report.asset.reference}</code>
                {report.asset.inlineHeaderOnly
                  ? ' (inline data: only its header was sent, the bytes stayed on the reporter’s device)'
                  : null}
              </p>
            ) : null}
            <p className="mt-2 font-mono text-sm text-muted-foreground">
              conversation {report.conversationId} · message {report.messageId}
              {report.subject ? ` · ${report.subject.kind} ${report.subject.id}` : null} · reporter{' '}
              {report.userId ?? 'anonymous'}
            </p>

            {report.reviewerNote ? (
              <p className="mt-2 text-sm text-muted-foreground">
                Decision by {report.reviewerId ?? 'unknown'}: {report.reviewerNote}
              </p>
            ) : null}

            {report.status === 'actioned' || report.status === 'dismissed' ? null : (
              <div className="mt-3 grid gap-2 lg:grid-cols-[minmax(240px,1fr)_auto]">
                <label className="space-y-1 text-sm text-muted-foreground">
                  Reviewer decision note
                  <input
                    value={notes[report.id] ?? ''}
                    onChange={(event) =>
                      setNotes((current) => ({ ...current, [report.id]: event.target.value }))
                    }
                    maxLength={2000}
                    className="w-full rounded-md border border-border bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"
                    placeholder="What you decided and why"
                  />
                </label>
                <div className="flex flex-wrap items-end gap-2">
                  {DISPOSITIONS.filter(
                    (disposition) =>
                      disposition.status !== 'in_review' || report.status === 'received',
                  ).map((disposition) => (
                    <button
                      key={disposition.status}
                      type="button"
                      disabled={pendingId === report.id}
                      onClick={() => void applyDisposition(report, disposition.status)}
                      className="rounded-md border border-info-fill/30 bg-info-fill/10 px-3 py-2 text-sm text-info-text hover:bg-info-fill/20 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      {disposition.label}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </li>
        ))}
        {!loading && !loadError && reports.length === 0 ? (
          <li className="rounded-md border border-border bg-card px-4 py-8 text-center text-muted-foreground">
            {view === 'open' ? 'No content report is waiting for review.' : 'No resolved reports.'}
          </li>
        ) : null}
      </ul>

      <p className="text-sm text-foreground" aria-live="polite">
        {actionResult}
      </p>
    </section>
  );
}
