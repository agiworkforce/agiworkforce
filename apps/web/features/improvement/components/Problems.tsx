'use client';

import { useEffect, useRef, useState } from 'react';
import {
  IMPROVEMENT_ISSUE_KINDS,
  IMPROVEMENT_SEVERITIES,
  IMPROVEMENT_SURFACES,
} from '@agiworkforce/cloud-contracts/improvement';
import { Button, EmptyState } from '@agiworkforce/ui';

import {
  ISSUE_GROUPS,
  type ConsoleIssueRow,
  type IssueListQuery,
} from '@/lib/improvement/console/contract';

import { count, formatAgo } from '../lib/format';
import {
  ISSUE_GROUP_LABEL,
  ISSUE_KIND_LABEL,
  ISSUE_STATUS_LABEL,
  SEVERITY_LABEL,
  SURFACE_LABEL,
  surfaceList,
} from '../lib/labels';
import { useIssues } from '../lib/queries';
import {
  Choices,
  FIELD_CLASS,
  FilterSelect,
  IssueLink,
  LoadError,
  Loading,
  Mark,
  ShowMore,
  StaleNotice,
  severityTone,
} from './ConsoleParts';

const SEARCH_DELAY_MS = 300;

export type IssueFilters = Omit<IssueListQuery, 'cursor'>;

function IssueItem({ issue, now }: { issue: ConsoleIssueRow; now: number }) {
  return (
    <li className="flex flex-col gap-1.5 border-t border-border py-3">
      <div className="flex flex-wrap items-center gap-2">
        <Mark tone={severityTone(issue.severity)}>{SEVERITY_LABEL[issue.severity]}</Mark>
        <Mark tone={issue.status === 'reopened' ? 'warning' : 'plain'}>
          {ISSUE_STATUS_LABEL[issue.status]}
        </Mark>
        {issue.agentsWaitForPerson ? <Mark tone="warning">Agents wait for you</Mark> : null}
        <span className="text-xs text-muted-foreground">{ISSUE_KIND_LABEL[issue.kind]}</span>
      </div>
      <p className="text-sm font-medium">
        <IssueLink issue={issue} />
      </p>
      <p className="break-words text-xs text-muted-foreground">
        {surfaceList(issue.surfaces)}. {count(issue.reportCount, 'report', 'reports')} from{' '}
        {count(issue.accountCount, 'account', 'accounts')}
        {issue.lastReportedAt ? `, last ${formatAgo(issue.lastReportedAt, now)}` : ''}.
        {issue.assigneeName ? ` With ${issue.assigneeName}.` : ''}
      </p>
    </li>
  );
}

/** Searches once typing stops. What was typed since then is never replaced by an older search. */
function Search({ value, onSearch }: { value: string; onSearch: (text: string | null) => void }) {
  const [text, setText] = useState(value);
  const searched = useRef(value);
  const latest = useRef(onSearch);
  useEffect(() => {
    latest.current = onSearch;
  }, [onSearch]);
  useEffect(() => {
    if (value === searched.current) return;
    searched.current = value;
    setText(value);
  }, [value]);
  useEffect(() => {
    const next = text.trim();
    if (next === searched.current) return;
    const timer = window.setTimeout(() => {
      searched.current = next;
      latest.current(next || null);
    }, SEARCH_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [text]);
  return (
    <input
      type="search"
      aria-label="Search problems"
      placeholder="Search, or a number such as AGI-12"
      value={text}
      maxLength={200}
      onChange={(event) => setText(event.target.value)}
      className={`basis-full sm:basis-64 sm:flex-1 ${FIELD_CLASS}`}
    />
  );
}

export function Problems({
  filters,
  now,
  onFilter,
}: {
  filters: IssueFilters;
  now: number;
  onFilter: (changes: Record<string, string | null>) => void;
}) {
  const issues = useIssues(filters);
  const filtered = Boolean(
    filters.q || filters.kind || filters.surface || filters.severity || filters.status,
  );
  return (
    <div className="flex flex-col gap-4">
      <Choices
        label="Which problems"
        values={ISSUE_GROUPS}
        labels={ISSUE_GROUP_LABEL}
        counts={issues.first?.counts}
        active={filters.group}
        onSelect={(group) => onFilter({ group: group === 'open' ? null : group, status: null })}
      />
      <div className="flex flex-wrap gap-2">
        <Search value={filters.q ?? ''} onSearch={(q) => onFilter({ q })} />
        <FilterSelect
          label="App"
          any="Every app"
          values={IMPROVEMENT_SURFACES}
          labels={SURFACE_LABEL}
          value={filters.surface}
          onChange={(surface) => onFilter({ surface })}
        />
        <FilterSelect
          label="Kind"
          any="Every kind"
          values={IMPROVEMENT_ISSUE_KINDS}
          labels={ISSUE_KIND_LABEL}
          value={filters.kind}
          onChange={(kind) => onFilter({ kind })}
        />
        <FilterSelect
          label="Severity"
          any="Every severity"
          values={IMPROVEMENT_SEVERITIES}
          labels={SEVERITY_LABEL}
          value={filters.severity}
          onChange={(severity) => onFilter({ severity })}
        />
      </div>
      {filters.status ? (
        <p className="flex flex-wrap items-center gap-2 text-sm">
          Only “{ISSUE_STATUS_LABEL[filters.status]}”
          <Button
            type="button"
            size="sm"
            variant="ghost"
            onClick={() => onFilter({ status: null })}
          >
            Show every status
          </Button>
        </p>
      ) : null}
      {issues.isPending ? (
        <Loading what="problems" />
      ) : !issues.first ? (
        <LoadError error={issues.error} what="Problems" onRetry={issues.refetch} />
      ) : (
        <>
          <StaleNotice show={issues.isError} />
          {issues.rows.length === 0 ? (
            <EmptyState
              title={filtered ? 'No problem matches' : 'No problems here'}
              description={
                filtered
                  ? 'Change the search or the filters.'
                  : 'A problem appears when the analyst reads a report nothing recorded explains.'
              }
            />
          ) : (
            <ul>
              {issues.rows.map((issue) => (
                <IssueItem key={issue.id} issue={issue} now={now} />
              ))}
            </ul>
          )}
          <ShowMore
            has={issues.hasNextPage}
            loading={issues.isFetchingNextPage}
            onMore={issues.fetchNextPage}
          />
        </>
      )}
    </div>
  );
}
