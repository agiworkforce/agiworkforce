'use client';

import {
  IMPROVEMENT_SURFACES,
  IMPROVEMENT_VERDICTS,
} from '@agiworkforce/cloud-contracts/improvement';
import { Button, EmptyState } from '@agiworkforce/ui';

import { REPORT_GROUPS, type ReportListQuery } from '@/lib/improvement/console/contract';

import { count } from '../lib/format';
import { REPORT_GROUP_LABEL, SURFACE_LABEL, VERDICT_LABEL } from '../lib/labels';
import { useReports } from '../lib/queries';
import { useConsoleAction } from '../lib/useConsoleAction';
import type { ImprovementViewer } from '../lib/viewer';
import {
  Choices,
  FilterSelect,
  LINK_CLASS,
  LoadError,
  Loading,
  ShowMore,
  StaleNotice,
} from './ConsoleParts';
import { ReportCard } from './ReportCard';

export type ReportFilters = Omit<ReportListQuery, 'cursor'>;

/** Reading a page of this list is recorded as staff access to what people wrote. */
export function Reports({
  filters,
  viewer,
  now,
  onFilter,
}: {
  filters: ReportFilters;
  viewer: ImprovementViewer;
  now: number;
  onFilter: (changes: Record<string, string | null>) => void;
}) {
  const reports = useReports(filters);
  const action = useConsoleAction();
  const notTaken = reports.first?.notTaken ?? 0;
  return (
    <div className="flex flex-col gap-4">
      <Choices
        label="Which reports"
        values={REPORT_GROUPS}
        labels={REPORT_GROUP_LABEL}
        counts={reports.first?.counts}
        active={filters.group}
        onSelect={(group) => onFilter({ reports: group === 'all' ? null : group })}
      />
      <div className="flex flex-wrap gap-2">
        <FilterSelect
          label="App"
          any="Every app"
          values={IMPROVEMENT_SURFACES}
          labels={SURFACE_LABEL}
          value={filters.surface}
          onChange={(surface) => onFilter({ surface })}
        />
        <FilterSelect
          label="Result"
          any="Every result"
          values={IMPROVEMENT_VERDICTS}
          labels={VERDICT_LABEL}
          value={filters.verdict}
          onChange={(verdict) => onFilter({ verdict })}
        />
      </div>
      {filters.issueId ? (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Only the reports of {reports.rows[0]?.issueRef ?? 'one problem'}
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onFilter({ reported: null })}
          >
            Show every report
          </Button>
        </p>
      ) : null}
      {notTaken > 0 ? (
        <p className="text-sm text-muted-foreground">
          {count(notTaken, 'more report is', 'more reports are')} stored and not in this list yet:
          the analyst takes them while the engine is on.{' '}
          {viewer.feedbackHref ? (
            <a href={viewer.feedbackHref} className={LINK_CLASS}>
              Read them in Feedback
            </a>
          ) : null}
        </p>
      ) : null}
      {action.outlet}
      {reports.isPending ? (
        <Loading what="reports" />
      ) : !reports.first ? (
        <LoadError error={reports.error} what="Reports" onRetry={reports.refetch} />
      ) : (
        <>
          <StaleNotice show={reports.isError} />
          {reports.rows.length === 0 ? (
            <EmptyState
              title="No reports here"
              description="Reports people send from every app, and technical support cases, are listed here."
            />
          ) : (
            <ul>
              {reports.rows.map((report) => (
                <ReportCard
                  key={report.id}
                  report={report}
                  source={report.source}
                  viewer={viewer}
                  now={now}
                  action={action}
                  namesIssue
                />
              ))}
            </ul>
          )}
          <ShowMore
            has={reports.hasNextPage}
            loading={reports.isFetchingNextPage}
            onMore={reports.fetchNextPage}
          />
        </>
      )}
    </div>
  );
}
