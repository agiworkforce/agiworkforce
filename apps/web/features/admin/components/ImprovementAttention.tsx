'use client';

import { useCallback, useEffect, useState } from 'react';
import { Spinner } from '@agiworkforce/ui';

import { AttentionList } from '@/features/improvement/components/NeedsYou';
import { fetchOverview } from '@/features/improvement/lib/api';
import type { ConsoleOverview } from '@/lib/improvement/console/contract';
import { toUserMessage } from '@/lib/user-error-message';

const REFRESH_MS = 60_000;

export interface OverviewLoad {
  overview: ConsoleOverview | null;
  error: string | null;
  reload: () => void;
}

/** The improvement overview for a console page, read again every minute while the page is seen. */
export function useImprovementOverview(): OverviewLoad {
  const [overview, setOverview] = useState<ConsoleOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setOverview(await fetchOverview());
      setError(null);
    } catch (cause) {
      setError(toUserMessage(cause, 'What needs you could not be loaded.'));
    }
  }, []);
  useEffect(() => {
    void load();
    const timer = window.setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    return () => window.clearInterval(timer);
  }, [load]);
  return { overview, error, reload: () => void load() };
}

/** First on the founder's day: what needs them, from product improvement and from support. */
export default function ImprovementAttention() {
  const { overview, error, reload } = useImprovementOverview();
  return (
    <section aria-labelledby="needs-you-title" className="flex flex-col gap-3">
      <h2 id="needs-you-title" className="text-h5">
        Needs you
      </h2>
      {error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
          <span>{error}</span>
          <button type="button" onClick={reload} className="min-h-6 underline underline-offset-4">
            Try again
          </button>
        </div>
      ) : null}
      {overview ? (
        <AttentionList items={overview.attention} />
      ) : error ? null : (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Spinner size="sm" /> Loading what needs you
        </div>
      )}
    </section>
  );
}
