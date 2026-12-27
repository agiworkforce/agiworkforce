'use client';

import { useMemo } from 'react';
import {
  useInfiniteQuery,
  useQuery,
  useQueryClient,
  type QueryClient,
} from '@tanstack/react-query';
import type {
  SupportDeskCaseDetail,
  SupportDeskInboxPage,
  SupportDeskInboxQuery,
  SupportDeskMutationResponse,
  SupportStaffMessageView,
} from '@agiworkforce/cloud-contracts/support';

import { fetchCase, fetchInbox, pollCase } from './desk-api';

/** D-2026-12-13-09: the desk polls; a case it has open polls faster than the inbox. */
export const INBOX_POLL_MS = 15_000;
export const CASE_POLL_MS = 5_000;

export const deskKeys = {
  all: ['support-desk'] as const,
  inbox: (query: Partial<SupportDeskInboxQuery>) => ['support-desk', 'inbox', query] as const,
  case: (ticketId: string) => ['support-desk', 'case', ticketId] as const,
};

export interface DeskInbox {
  /** Every page loaded so far as one list; the counts are the first page's, which the server gives whole. */
  page: SupportDeskInboxPage | undefined;
  isPending: boolean;
  isError: boolean;
  error: unknown;
  isFetching: boolean;
  dataUpdatedAt: number;
  hasNextPage: boolean;
  isFetchingNextPage: boolean;
  refetch: () => unknown;
  fetchNextPage: () => unknown;
}

/** The inbox for a view and its filters, polled, with "show more" loading the next page. */
export function useDeskInbox(query: Partial<SupportDeskInboxQuery>): DeskInbox {
  const result = useInfiniteQuery({
    queryKey: deskKeys.inbox(query),
    queryFn: ({ pageParam }) => fetchInbox({ ...query, cursor: pageParam }),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor ?? undefined,
    refetchInterval: INBOX_POLL_MS,
    refetchIntervalInBackground: false,
    placeholderData: (previous) => previous,
    retry: 1,
  });
  const page = useMemo<SupportDeskInboxPage | undefined>(() => {
    const pages = result.data?.pages;
    const first = pages?.[0];
    if (!pages || !first) return undefined;
    const seen = new Set<string>();
    const cases = pages
      .flatMap((entry) => entry.cases)
      .filter((row) => (seen.has(row.ticketId) ? false : (seen.add(row.ticketId), true)));
    return { ...first, cases, nextCursor: pages[pages.length - 1]?.nextCursor ?? null };
  }, [result.data]);
  return {
    page,
    isPending: result.isPending,
    isError: result.isError,
    error: result.error,
    isFetching: result.isFetching,
    dataUpdatedAt: result.dataUpdatedAt,
    hasNextPage: result.hasNextPage,
    isFetchingNextPage: result.isFetchingNextPage,
    refetch: result.refetch,
    fetchNextPage: result.fetchNextPage,
  };
}

function mergeMessages(
  current: readonly SupportStaffMessageView[],
  incoming: readonly SupportStaffMessageView[],
): SupportStaffMessageView[] {
  if (incoming.length === 0) return [...current];
  const bySeq = new Map(current.map((message) => [message.seq, message]));
  for (const message of incoming) bySeq.set(message.seq, message);
  return [...bySeq.values()].sort((a, b) => a.seq - b.seq);
}

/**
 * A case's detail. The first read takes the whole case; each poll asks only for
 * thread rows after the last seq held, and reads the whole case again only when its
 * version or last change moved (someone assigned it, added a note, changed status).
 */
export function useDeskCase(ticketId: string | null) {
  const client = useQueryClient();
  return useQuery({
    queryKey: deskKeys.case(ticketId ?? 'none'),
    enabled: ticketId !== null,
    queryFn: async () => {
      const id = ticketId as string;
      const cached = client.getQueryData<SupportDeskCaseDetail>(deskKeys.case(id));
      if (!cached || cached.nextAfter === 0) return fetchCase(id);
      const poll = await pollCase(id, cached.nextAfter);
      const moved =
        poll.version !== cached.case.version || poll.updatedAt !== cached.case.updatedAt;
      const base = moved ? await fetchCase(id) : cached;
      return {
        ...base,
        conversation: moved ? base.conversation : poll.conversation,
        messages: mergeMessages(mergeMessages(cached.messages, base.messages), poll.messages),
        nextAfter: Math.max(cached.nextAfter, base.nextAfter, poll.nextAfter),
      };
    },
    refetchInterval: CASE_POLL_MS,
    refetchIntervalInBackground: false,
    retry: 1,
  });
}

/**
 * Folds a write's answer into the cached case so the desk shows it before the next
 * poll. A poll already in flight read the case before this write, so it is cancelled
 * first; otherwise it would land after and put the older version back.
 */
export async function applyMutation(
  client: QueryClient,
  ticketId: string,
  response: SupportDeskMutationResponse,
): Promise<void> {
  await client.cancelQueries({ queryKey: deskKeys.case(ticketId), exact: true });
  client.setQueryData<SupportDeskCaseDetail>(deskKeys.case(ticketId), (current) =>
    current
      ? {
          ...current,
          case: response.case,
          conversation: response.conversation,
          messages: mergeMessages(current.messages, response.messages),
          // The poll cursor stays where it was: rows another writer added between the
          // last poll and this write have lower seqs than this write's and must still arrive.
          nextAfter: current.nextAfter,
        }
      : current,
  );
  void client.invalidateQueries({ queryKey: ['support-desk', 'inbox'] });
}

/** After a stale write: drop the cache and read the case whole. */
export async function reloadCase(
  client: QueryClient,
  ticketId: string,
): Promise<SupportDeskCaseDetail> {
  await client.cancelQueries({ queryKey: deskKeys.case(ticketId), exact: true });
  const detail = await fetchCase(ticketId);
  client.setQueryData(deskKeys.case(ticketId), detail);
  void client.invalidateQueries({ queryKey: ['support-desk', 'inbox'] });
  return detail;
}
