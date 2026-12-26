'use client';

import { Spinner } from '@agiworkforce/ui';

import { formatSpend } from '@/features/improvement/lib/format';
import { IMPROVEMENT_CONSOLE_PATH } from '@/lib/improvement/console/paths';

import { useImprovementOverview } from './ImprovementAttention';

/**
 * The improvement console's entry on a console page: whether agents work, the last day in
 * numbers and the way in. Problems and decisions are handled in the console itself.
 */
export default function ImprovementSummaryPanel() {
  const { overview, error, reload } = useImprovementOverview();
  const day = overview?.day;
  const figures = day
    ? [
        ['Needs you', overview.attention.length],
        ['Reports in', day.reports],
        ['New problems', day.newIssues],
        ['Came back', day.regressions],
        ['Fixes merged', day.fixesMerged],
        ['Problems fixed', day.issuesResolved],
        ['Work stopped', day.tasksFailed],
        ['Spent on models', formatSpend(day.spentMicrousd)],
      ]
    : [];
  return (
    <section
      aria-labelledby="improvement-entry"
      className="rounded-2xl border border-border bg-card p-5"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="improvement-entry" className="text-h5">
          Product improvement
        </h2>
        <a
          href={IMPROVEMENT_CONSOLE_PATH}
          className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary/90"
        >
          Open product improvement
        </a>
      </div>
      {error ? (
        <div role="alert" className="mt-3 flex flex-wrap items-center gap-3 text-sm">
          <span>{error}</span>
          <button type="button" onClick={reload} className="min-h-6 underline underline-offset-4">
            Try again
          </button>
        </div>
      ) : null}
      {overview ? (
        <>
          <p className="mt-2 text-sm text-muted-foreground">
            {overview.engine.enabled
              ? 'Agents are on. These are the last 24 hours.'
              : 'Agents are off: reports are stored and nothing reads them. These are the last 24 hours.'}
          </p>
          <dl className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            {figures.map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-muted-foreground">{label}</dt>
                <dd className="text-xl tabular-nums">{value}</dd>
              </div>
            ))}
          </dl>
        </>
      ) : error ? null : (
        <div className="mt-3 flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner size="sm" /> Loading the numbers
        </div>
      )}
    </section>
  );
}
