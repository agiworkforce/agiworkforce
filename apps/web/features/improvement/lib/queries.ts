'use client';

import { useMemo } from 'react';
import { useInfiniteQuery, useQuery } from '@tanstack/react-query';

import type {
  IssueListQuery,
  ReportListQuery,
  TaskListQuery,
} from '@/lib/improvement/console/contract';

import {
  fetchAgents,
  fetchApprovals,
  fetchAreas,
  fetchIssue,
  fetchIssues,
  fetchOverview,
  fetchReports,
  fetchTasks,
} from './api';

/** The console's staff rate limit is sized for these two intervals. */
export const LIST_POLL_MS = 15_000;
export const OPEN_ISSUE_POLL_MS = 5_000;

export const IMPROVEMENT_KEY = ['improvement'] as const;

const POLLED = {
  refetchInterval: LIST_POLL_MS,
  refetchIntervalInBackground: false,
  retry: 1,
} as const;

export const useOverview = () =>
  useQuery({ queryKey: [...IMPROVEMENT_KEY, 'overview'], queryFn: fetchOverview, ...POLLED });

export const useApprovals = () =>
  useQuery({ queryKey: [...IMPROVEMENT_KEY, 'approvals'], queryFn: fetchApprovals, ...POLLED });

export const useAgents = () =>
  useQuery({ queryKey: [...IMPROVEMENT_KEY, 'agents'], queryFn: fetchAgents, ...POLLED });

export const useAreas = () =>
  useQuery({ queryKey: [...IMPROVEMENT_KEY, 'areas'], queryFn: fetchAreas, ...POLLED });

export const useIssue = (issueId: string) =>
  useQuery({
    queryKey: [...IMPROVEMENT_KEY, 'issue', issueId],
    queryFn: () => fetchIssue(issueId),
    ...POLLED,
    refetchInterval: OPEN_ISSUE_POLL_MS,
  });

interface CursorPage {
  nextCursor: string | null;
}

function usePages<Page extends CursorPage, Row extends { id: string }>(
  key: readonly unknown[],
  fetchPage: (cursor: string | undefined) => Promise<Page>,
  rowsOf: (page: Page) => readonly Row[],
) {
  const result = useInfiniteQuery({
    queryKey: [...IMPROVEMENT_KEY, ...key],
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    placeholderData: (previous) => previous,
    ...POLLED,
  });
  const pages = result.data?.pages;
  // A row that changes while the list is read can move to the next page and appear twice.
  const rows = useMemo(() => {
    const seen = new Map<string, Row>();
    for (const page of pages ?? []) {
      for (const row of rowsOf(page)) if (!seen.has(row.id)) seen.set(row.id, row);
    }
    return [...seen.values()];
    // eslint-disable-next-line react-hooks/exhaustive-deps -- rowsOf is a constant of the list
  }, [pages]);
  return { ...result, rows, first: pages?.[0] };
}

export const useIssues = (query: Partial<IssueListQuery>) =>
  usePages(
    ['issues', query],
    (cursor) => fetchIssues({ ...query, cursor }),
    (page) => page.issues,
  );

export const useReports = (query: Partial<ReportListQuery>) =>
  usePages(
    ['reports', query],
    (cursor) => fetchReports({ ...query, cursor }),
    (page) => page.reports,
  );

export const useTasks = (query: Partial<TaskListQuery>) =>
  usePages(
    ['tasks', query],
    (cursor) => fetchTasks({ ...query, cursor }),
    (page) => page.tasks,
  );
