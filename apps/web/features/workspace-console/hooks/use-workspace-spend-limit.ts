'use client';

import { useQuery } from '@tanstack/react-query';
import { getAuthToken } from '@shared/lib/get-auth-token';
import { addCsrfHeaders } from '@/lib/client/csrf';

export type SpendLimitEnforcement = 'off' | 'notify' | 'block';

interface SpendLimitState {
  configured: boolean;
  monthlyCapCredits: number | null;
  enforcement: SpendLimitEnforcement;
  alertThresholdPct: number;
  spentCredits: number;
  usedPct: number | null;
  overCap: boolean;
  overThreshold: boolean;
}

export interface SpendLimitResult {
  canManageLimit: boolean;
  state: SpendLimitState;
}

export const SPEND_LIMIT_ENDPOINT = '/api/settings/organization/spend-limit';
export const SPEND_LIMIT_QUERY_KEY = ['workspace', 'spend-limit'] as const;

export async function authedSpendLimitRequest(init?: RequestInit): Promise<Response> {
  const token = await getAuthToken();
  if (!token) throw new Error('User not authenticated');
  const headers = await addCsrfHeaders({
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  });
  return fetch(SPEND_LIMIT_ENDPOINT, { ...init, headers });
}

export function spendLimitRequestError(message: string, status: number): Error {
  return Object.assign(new Error(message), { status });
}

/** The workspace's monthly spend limit, or null for someone who may not see it. */
export function useWorkspaceSpendLimit() {
  return useQuery<SpendLimitResult | null, Error>({
    queryKey: SPEND_LIMIT_QUERY_KEY,
    queryFn: async () => {
      const res = await authedSpendLimitRequest();
      if (res.status === 403) return null;
      if (!res.ok) throw spendLimitRequestError('The spend limit could not be loaded.', res.status);
      return (await res.json()) as SpendLimitResult;
    },
    staleTime: 30_000,
  });
}
