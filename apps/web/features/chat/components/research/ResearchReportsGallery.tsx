'use client';

/**
 * ResearchReportsGallery
 *
 * Every Deep Research report this user owns, newest first, the durable
 * counterpart to ResearchPanel's per-conversation Report tab.
 *
 * `GET /api/research/reports` has always supported "newest reports for the
 * caller" (no `conversationId`), RLS-scoped through `getUserScopedDb`, but the
 * only caller in the repo always passed a conversationId, so a user could
 * never reach a report from an older chat. This is that missing call site; the
 * read endpoint, the RLS isolation, and the detail renderer
 * (`ResearchReportView`) already existed.
 *
 * Nothing is synthesized: the list renders exactly the rows the server returns,
 * and the detail pane reuses the same view the Report tab does. The list
 * response already carries the full report body, so opening one costs no second
 * request.
 */

import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft, Telescope, TriangleAlert } from 'lucide-react';
import {
  isPausedResearchReport,
  modelDisplayNameById,
  type ResearchReport,
} from '@agiworkforce/types';
import { Button, translateUiPlural } from '@agiworkforce/ui';
import { cn } from '@shared/lib/utils';
import { saveTextFileToLibrary } from '../../services/library-save';
import { ResearchReportView, type ResearchFollowUpHandler } from './ResearchReportView';
import { toUserMessage } from '@/lib/user-error-message';
import { translateDaysAgoLabel } from '@agiworkforce/ui';

/** How many reports the gallery asks for (endpoint caps the query at 100). */
const GALLERY_LIMIT = 50;

/**
 * The row shape `GET /api/research/reports` returns: the `ResearchReport`
 * contract plus the run linkage the service adds (`PersistedResearchReport`).
 * Only the fields this list renders are declared, the service type itself is
 * `server-only` and cannot be imported into a client component.
 */
type GalleryReport = ResearchReport & { query?: string; model?: string; provider?: string };

interface ReportsPage {
  reports?: GalleryReport[];
  nextCursor?: string | null;
}

function ReportRow({ report, onOpen }: { report: GalleryReport; onOpen: () => void }) {
  // Prefer the synthesized title, fall back to the question the run started
  // from. An interrupted run can legitimately have neither.
  const label = report.title.trim() || report.query?.trim() || 'Untitled report';
  const incomplete = report.status !== 'completed';

  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        className={cn(
          'flex w-full items-start gap-2.5 rounded-lg border border-border bg-card p-2.5 text-start',
          'transition-colors hover:border-border hover:bg-muted',
        )}
      >
        <Telescope className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-[13px] font-medium text-foreground">{label}</span>
          <span className="mt-0.5 block truncate text-caption text-muted-foreground">
            {translateDaysAgoLabel(report.createdAt)}
            {`, ${translateUiPlural('chat', 'counts.sources', report.sourcesConsulted, {
              one: '{{count}} source',
              other: '{{count}} sources',
            })}`}
            {report.model ? `, ${modelDisplayNameById(report.model)}` : ''}
          </span>
        </span>
        {incomplete && (
          <span
            className="mt-0.5 flex shrink-0 items-center gap-1 rounded-compact bg-muted px-1.5 py-0.5 text-caption font-medium text-muted-foreground"
            title={report.error ?? undefined}
          >
            <TriangleAlert className="h-2.5 w-2.5" aria-hidden="true" />
            {isPausedResearchReport(report) ? 'paused' : report.status}
          </span>
        )}
      </button>
    </li>
  );
}

export function saveReportToLibrary(file: File, reportId: string): Promise<void> {
  return saveTextFileToLibrary(file, 'That report could not be saved to your library', reportId);
}

export function ReportsLoadFailed({
  message,
  onRetry,
}: {
  message: string | null;
  onRetry: () => void;
}) {
  return (
    <div role="alert" className="flex flex-col items-center gap-3 px-4 py-6 text-center">
      <p className="text-xs text-danger">{message}</p>
      <Button type="button" variant="outline" size="sm" onClick={onRetry}>
        Retry
      </Button>
    </div>
  );
}

interface ResearchReportsGalleryProps {
  /** Host-injected follow-up send, forwarded to whichever report is open. */
  onAskFollowUp?: ResearchFollowUpHandler;
}

export function ResearchReportsGallery({ onAskFollowUp }: ResearchReportsGalleryProps) {
  const [reports, setReports] = useState<GalleryReport[]>([]);
  const [state, setState] = useState<'loading' | 'loaded' | 'error'>('loading');
  const [error, setError] = useState<string | null>(null);
  const [openReport, setOpenReport] = useState<GalleryReport | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [moreError, setMoreError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  const loadMore = useCallback(async () => {
    if (!nextCursor) return;
    setLoadingMore(true);
    setMoreError(null);
    try {
      const response = await fetch(
        `/api/research/reports?limit=${GALLERY_LIMIT}&cursor=${encodeURIComponent(nextCursor)}`,
        { credentials: 'same-origin' },
      );
      if (!response.ok) throw new Error(`Could not load reports (${response.status})`);
      const body = (await response.json()) as ReportsPage;
      const older = body.reports ?? [];
      setReports((current) => {
        const known = new Set(current.map((report) => report.id));
        return [...current, ...older.filter((report) => !known.has(report.id))];
      });
      setNextCursor(body.nextCursor ?? null);
    } catch (fetchError) {
      setMoreError(toUserMessage(fetchError, 'Could not load older reports'));
    } finally {
      setLoadingMore(false);
    }
  }, [nextCursor]);

  const load = useCallback(async (signal: AbortSignal) => {
    setState('loading');
    setError(null);
    try {
      const response = await fetch(`/api/research/reports?limit=${GALLERY_LIMIT}`, {
        signal,
        credentials: 'same-origin',
      });
      if (!response.ok) throw new Error(`Could not load reports (${response.status})`);
      const body = (await response.json()) as ReportsPage;
      setReports(body.reports ?? []);
      setNextCursor(body.nextCursor ?? null);
      setState('loaded');
    } catch (fetchError) {
      if (signal.aborted) return;
      setError(toUserMessage(fetchError, 'Could not load reports'));
      setState('error');
    }
  }, []);

  const saveOpenReport = useCallback(async (file: File, reportId: string) => {
    await saveReportToLibrary(file, reportId);
    setReports((current) =>
      current.map((report) => (report.id === reportId ? { ...report, inLibrary: true } : report)),
    );
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [attempt, load]);

  if (openReport) {
    return (
      <div className="flex h-full min-h-0 flex-col" data-testid="research-reports-gallery-detail">
        <button
          type="button"
          onClick={() => setOpenReport(null)}
          className="flex shrink-0 items-center gap-1 border-b border-border px-4 py-1.5 text-caption text-muted-foreground transition-colors hover:text-foreground"
        >
          <ChevronLeft className="h-3 w-3" aria-hidden="true" />
          All reports
        </button>
        <div className="min-h-0 flex-1">
          <ResearchReportView
            report={openReport}
            onSaveToLibrary={saveOpenReport}
            {...(onAskFollowUp ? { onAskFollowUp } : {})}
          />
        </div>
      </div>
    );
  }

  if (state === 'loading') {
    return <p className="px-4 py-6 text-center text-xs text-muted-foreground">Loading reports…</p>;
  }
  if (state === 'error') {
    return <ReportsLoadFailed message={error} onRetry={() => setAttempt((count) => count + 1)} />;
  }
  if (reports.length === 0) {
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 py-12 text-center">
        <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-muted">
          <Telescope className="h-6 w-6 text-muted-foreground" />
        </div>
        <div>
          <p className="text-sm font-medium text-foreground">No reports yet</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Deep Research runs are saved here across all of your chats
          </p>
        </div>
      </div>
    );
  }

  return (
    <ul
      className="flex-1 space-y-1.5 overflow-y-auto p-3 [scrollbar-width:thin]"
      data-testid="research-reports-gallery"
    >
      {reports.map((report) => (
        <ReportRow key={report.id} report={report} onOpen={() => setOpenReport(report)} />
      ))}
      {moreError ? (
        <li role="alert" className="px-1 py-2 text-center text-xs text-danger">
          {moreError}
        </li>
      ) : null}
      {nextCursor ? (
        <li className="flex justify-center py-2">
          <button
            type="button"
            onClick={() => void loadMore()}
            disabled={loadingMore}
            className="rounded-lg border border-border px-3 py-1.5 text-caption text-muted-foreground transition-colors hover:text-foreground disabled:opacity-60"
          >
            {loadingMore ? 'Loading…' : 'Load older reports'}
          </button>
        </li>
      ) : null}
    </ul>
  );
}
