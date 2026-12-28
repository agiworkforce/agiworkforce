'use client';

import { useInfiniteQuery } from '@tanstack/react-query';
import {
  WORKSPACE_SUPPORT_ACCESS_PATH,
  WorkspaceSupportAccessPageSchema,
  type WorkspaceSupportAccessPage,
} from '@agiworkforce/cloud-contracts';
import { getAuthToken } from '@shared/lib/get-auth-token';

export const SUPPORT_ACCESS_QUERY_KEY = ['workspace', 'support-access'] as const;

/** Null for anybody but an owner or admin of the workspace, which is no failure. */
async function fetchPage(cursor: string | null): Promise<WorkspaceSupportAccessPage | null> {
  const token = await getAuthToken();
  if (!token) throw new Error('User not authenticated');
  const query = cursor ? `?${new URLSearchParams({ cursor }).toString()}` : '';
  const res = await fetch(`${WORKSPACE_SUPPORT_ACCESS_PATH}${query}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 403) return null;
  if (!res.ok) throw new Error(`Support access unreadable (${res.status}).`);
  return WorkspaceSupportAccessPageSchema.parse(await res.json());
}

export function useSupportAccess() {
  return useInfiniteQuery({
    queryKey: SUPPORT_ACCESS_QUERY_KEY,
    queryFn: ({ pageParam }) => fetchPage(pageParam),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last?.nextCursor ?? undefined,
    staleTime: 30 * 1000,
    meta: { errorMessage: 'Failed to load support access' },
  });
}
