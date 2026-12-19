'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { EMBEDDED_PAGE_PARAM, EMBEDDED_PAGE_PARAM_VALUE } from '@agiworkforce/types';
import type { HelpSearchResult } from '@/app/api/help/search/route';

export type HelpSearchState =
  | { kind: 'idle' }
  | { kind: 'searching' }
  | { kind: 'results'; results: HelpSearchResult[] }
  | { kind: 'empty' }
  | { kind: 'unavailable' }
  | { kind: 'error' };

export const HELP_SEARCH_DEBOUNCE_MS = 250;
export const HELP_SEARCH_MIN_QUERY_LENGTH = 2;

/** Debounced help article search over /api/help/search, cancelling the superseded request. */
export function useHelpSearch(query: string, options: { embedded?: boolean } = {}) {
  const [state, setState] = useState<HelpSearchState>({ kind: 'idle' });
  const [attempt, setAttempt] = useState(0);
  const inFlight = useRef<AbortController | null>(null);
  const embeddedMarker = options.embedded
    ? `&${EMBEDDED_PAGE_PARAM}=${EMBEDDED_PAGE_PARAM_VALUE}`
    : '';

  const run = useCallback(
    async (text: string) => {
      inFlight.current?.abort();
      const controller = new AbortController();
      inFlight.current = controller;
      setState({ kind: 'searching' });
      try {
        const response = await fetch(
          `/api/help/search?q=${encodeURIComponent(text)}${embeddedMarker}`,
          { signal: controller.signal, headers: { accept: 'application/json' } },
        );
        if (controller.signal.aborted) return;
        if (response.status === 503) {
          setState({ kind: 'unavailable' });
          return;
        }
        if (!response.ok) {
          setState({ kind: 'error' });
          return;
        }
        const body = (await response.json()) as { results?: HelpSearchResult[] };
        if (controller.signal.aborted) return;
        const results = body.results ?? [];
        setState(results.length > 0 ? { kind: 'results', results } : { kind: 'empty' });
      } catch {
        if (controller.signal.aborted) return;
        setState({ kind: 'error' });
      }
    },
    [embeddedMarker],
  );

  useEffect(() => {
    inFlight.current?.abort();
    const text = query.trim();
    setState({ kind: 'idle' });
    if (text.length < HELP_SEARCH_MIN_QUERY_LENGTH) return;
    const timer = setTimeout(() => void run(text), HELP_SEARCH_DEBOUNCE_MS);
    return () => {
      clearTimeout(timer);
      inFlight.current?.abort();
    };
  }, [query, run, attempt]);

  useEffect(() => () => inFlight.current?.abort(), []);

  const retry = useCallback(() => {
    setAttempt((value) => value + 1);
  }, []);

  return { state, retry };
}
