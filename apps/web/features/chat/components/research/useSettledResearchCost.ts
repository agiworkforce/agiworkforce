'use client';

import { useEffect, useState } from 'react';
import { creditsFromMicrousd, formatCreditAmount, formatPlanShare } from '@agiworkforce/types';

export const SETTLEMENT_RETRY_MS = 8_000;

/**
 * What a finished run cost, ready to show. Credits are stated only for a run
 * that bought or given credits paid for; a run the plan paid for is a share of
 * the plan's week (owner decision 2026-12-02).
 */
const settledByRequest = new Map<string, string>();

async function readSettledCost(requestId: string, signal: AbortSignal): Promise<string | null> {
  const response = await fetch(`/api/research/reports?requestId=${encodeURIComponent(requestId)}`, {
    signal,
    credentials: 'same-origin',
  });
  if (!response.ok) return null;
  const body = (await response.json()) as {
    report?: { settledCostMicrousd?: unknown; planSharePercent?: unknown };
  };
  const microusd = body.report?.settledCostMicrousd;
  if (typeof microusd === 'number' && Number.isFinite(microusd) && microusd >= 0) {
    return formatCreditAmount(creditsFromMicrousd(microusd));
  }
  const share = body.report?.planSharePercent;
  return typeof share === 'number' && Number.isFinite(share) ? formatPlanShare(share) : null;
}

export function useSettledResearchCost(
  requestId: string | undefined,
  ended: boolean,
): string | null {
  const [cost, setCost] = useState<string | null>(() =>
    requestId ? (settledByRequest.get(requestId) ?? null) : null,
  );

  useEffect(() => {
    if (!requestId || !ended) return;
    const known = settledByRequest.get(requestId);
    if (known !== undefined) {
      setCost(known);
      return;
    }
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    const read = async (retriesLeft: number): Promise<void> => {
      try {
        const settled = await readSettledCost(requestId, controller.signal);
        if (settled !== null) {
          settledByRequest.set(requestId, settled);
          setCost(settled);
          return;
        }
      } catch {
        if (controller.signal.aborted) return;
      }
      if (retriesLeft > 0)
        retry = setTimeout(() => void read(retriesLeft - 1), SETTLEMENT_RETRY_MS);
    };
    void read(1);
    return () => {
      controller.abort();
      if (retry) clearTimeout(retry);
    };
  }, [ended, requestId]);

  return cost;
}
