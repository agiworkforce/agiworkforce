'use client';

import { useEffect, useState } from 'react';
import { creditsFromMicrousd } from '@agiworkforce/types';

export const SETTLEMENT_RETRY_MS = 8_000;

const settledByRequest = new Map<string, number>();

async function readSettledCredits(requestId: string, signal: AbortSignal): Promise<number | null> {
  const response = await fetch(`/api/research/reports?requestId=${encodeURIComponent(requestId)}`, {
    signal,
    credentials: 'same-origin',
  });
  if (!response.ok) return null;
  const body = (await response.json()) as { report?: { settledCostMicrousd?: unknown } };
  const microusd = body.report?.settledCostMicrousd;
  return typeof microusd === 'number' && Number.isFinite(microusd) && microusd >= 0
    ? creditsFromMicrousd(microusd)
    : null;
}

export function useSettledResearchCredits(
  requestId: string | undefined,
  ended: boolean,
): number | null {
  const [credits, setCredits] = useState<number | null>(() =>
    requestId ? (settledByRequest.get(requestId) ?? null) : null,
  );

  useEffect(() => {
    if (!requestId || !ended) return;
    const known = settledByRequest.get(requestId);
    if (known !== undefined) {
      setCredits(known);
      return;
    }
    const controller = new AbortController();
    let retry: ReturnType<typeof setTimeout> | undefined;
    const read = async (retriesLeft: number): Promise<void> => {
      try {
        const settled = await readSettledCredits(requestId, controller.signal);
        if (settled !== null) {
          settledByRequest.set(requestId, settled);
          setCredits(settled);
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

  return credits;
}
