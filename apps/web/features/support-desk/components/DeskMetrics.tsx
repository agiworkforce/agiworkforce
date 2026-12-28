'use client';

import { useId, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Spinner } from '@agiworkforce/ui';
import {
  SUPPORT_CASE_CATEGORY_LABEL,
  SUPPORT_STAFF_METRICS_PATH,
  type SupportDurationStat,
  type SupportMetricsView,
} from '@agiworkforce/cloud-contracts/support';

import { toUserMessage } from '@/lib/user-error-message';
import { apiErrorMessage } from '@/shared/utils/api-error';

import { formatDateTime, formatDuration } from '../lib/desk-format';
import { DeskLoadError } from './DeskLoadError';

const WINDOWS = [
  { id: '1', label: 'Last 24 hours', days: 1 },
  { id: '7', label: 'Last 7 days', days: 7 },
  { id: '30', label: 'Last 30 days', days: 30 },
] as const;

const DAY_MS = 86_400_000;
const POLL_MS = 60_000;

async function fetchMetrics(from: string, to: string): Promise<SupportMetricsView> {
  const params = new URLSearchParams({ from, to });
  const response = await fetch(`${SUPPORT_STAFF_METRICS_PATH}?${params}`, { cache: 'no-store' });
  const body: unknown = await response.json().catch(() => null);
  if (!response.ok) throw new Error(apiErrorMessage(body, 'The metrics could not be loaded.'));
  return body as SupportMetricsView;
}

function duration(stat: SupportDurationStat): string {
  if (stat.count === 0 || stat.medianMinutes === null) return 'No data';
  const median = formatDuration(stat.medianMinutes * 60_000);
  const p90 = stat.p90Minutes === null ? null : formatDuration(stat.p90Minutes * 60_000);
  return p90
    ? `${median} median, ${p90} at p90 (${stat.count})`
    : `${median} median (${stat.count})`;
}

function Row({
  label,
  value,
  hint,
  metric,
}: {
  label: string;
  value: string;
  hint?: string;
  /** The metric's key, so a check can find its value by test id. */
  metric?: keyof SupportMetricsView;
}) {
  return (
    <div className="flex items-baseline justify-between gap-4 border-b border-border py-2">
      <dt className="text-sm text-muted-foreground">
        {label}
        {hint ? <span className="block text-xs">{hint}</span> : null}
      </dt>
      <dd
        data-testid={metric ? `desk-metric-${metric}` : undefined}
        className="text-right text-sm tabular-nums"
      >
        {value}
      </dd>
    </div>
  );
}

/**
 * Operational metrics, each counted from stored rows by the metrics route for the
 * chosen window; nothing here is estimated or typed in.
 */
export function DeskMetrics() {
  const [windowId, setWindowId] = useState<(typeof WINDOWS)[number]['id']>('7');
  const selectId = useId();
  const range = useMemo(() => {
    const days = WINDOWS.find((entry) => entry.id === windowId)?.days ?? 7;
    const to = new Date();
    // Rounded to the minute so the query key holds still between polls.
    to.setSeconds(0, 0);
    return { from: new Date(to.getTime() - days * DAY_MS).toISOString(), to: to.toISOString() };
  }, [windowId]);
  const metrics = useQuery({
    queryKey: ['support-desk', 'metrics', range.from, range.to],
    queryFn: () => fetchMetrics(range.from, range.to),
    refetchInterval: POLL_MS,
    refetchIntervalInBackground: false,
  });
  const data = metrics.data;

  return (
    <section
      aria-label="Support metrics"
      className="flex min-h-0 flex-1 flex-col overflow-y-auto p-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold">Metrics</h2>
        <div className="flex items-center gap-2">
          <label htmlFor={selectId} className="text-xs text-muted-foreground">
            Window
          </label>
          <select
            id={selectId}
            value={windowId}
            onChange={(event) => setWindowId(event.target.value as typeof windowId)}
            className="min-h-9 rounded-lg border border-border bg-background px-2 text-sm"
          >
            {WINDOWS.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {metrics.isPending ? (
        <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner size="sm" /> Counting
        </div>
      ) : metrics.isError || !data ? (
        <DeskLoadError
          message={toUserMessage(metrics.error, 'The metrics could not be loaded.')}
          onRetry={() => void metrics.refetch()}
        />
      ) : (
        <div className="mt-4 grid gap-8 lg:grid-cols-2">
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground">Right now</h3>
            <dl>
              <Row label="Unassigned cases" metric="unassigned" value={String(data.unassigned)} />
              <Row
                label="Handled by a person"
                metric="activeHuman"
                value={String(data.activeHuman)}
              />
              <Row label="Overdue" metric="overdue" value={String(data.overdue)} />
              <Row
                label="Pending refund requests"
                metric="pendingRefunds"
                value={String(data.pendingRefunds)}
              />
            </dl>
            <h3 className="mt-6 text-xs font-semibold text-muted-foreground">In this window</h3>
            <dl>
              <Row
                label="Conversations"
                metric="conversations"
                value={String(data.conversations)}
              />
              <Row
                label="Resolved by the assistant"
                metric="aiResolved"
                hint="The customer confirmed it solved the problem"
                value={String(data.aiResolved)}
              />
              <Row
                label="Escalated to a person"
                metric="escalated"
                value={String(data.escalated)}
              />
              <Row label="Cases opened" metric="casesOpened" value={String(data.casesOpened)} />
              <Row label="Reopened" metric="reopened" value={String(data.reopened)} />
              <Row label="First response" value={duration(data.firstResponse)} />
              <Row label="Time to resolution" value={duration(data.resolutionTime)} />
              <Row
                label="Response deadlines met"
                value={
                  data.sla.complianceRate === null
                    ? 'No deadlines in this window'
                    : `${Math.round(data.sla.complianceRate * 100)}% (${data.sla.met} met, ${data.sla.breached} missed)`
                }
              />
              <Row
                label="Satisfaction"
                value={
                  data.csat.average === null
                    ? 'No ratings'
                    : `${data.csat.average.toFixed(1)} of 5 (${data.csat.responses} ratings)`
                }
              />
            </dl>
          </div>
          <div>
            <h3 className="text-xs font-semibold text-muted-foreground">Top categories</h3>
            {data.topCategories.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">No cases in this window.</p>
            ) : (
              <dl>
                {data.topCategories.map((entry) => (
                  <Row
                    key={entry.category}
                    label={SUPPORT_CASE_CATEGORY_LABEL[entry.category]}
                    value={String(entry.count)}
                  />
                ))}
              </dl>
            )}
            <h3 className="mt-6 text-xs font-semibold text-muted-foreground">
              Questions the assistant could not answer ({data.unansweredQuestions.count})
            </h3>
            {data.unansweredQuestions.recent.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">None in this window.</p>
            ) : (
              <ul className="mt-2 flex flex-col gap-2">
                {data.unansweredQuestions.recent.map((entry) => (
                  <li key={`${entry.conversationId}-${entry.at}`} className="text-sm">
                    <span className="line-clamp-2">{entry.question}</span>
                    <span className="text-xs text-muted-foreground">
                      <span className="font-mono">{entry.referenceId}</span>,{' '}
                      {formatDateTime(entry.at)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <p className="mt-6 text-xs text-muted-foreground">
              Counted from support records at {formatDateTime(data.generatedAt)}.
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
