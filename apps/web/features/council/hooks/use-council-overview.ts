'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CouncilOverviewReply, CouncilPreset } from '@agiworkforce/cloud-contracts';

import { councilApi, type CouncilApi } from '../lib/council-client';

export type CouncilOverviewState =
  | { status: 'loading' }
  | { status: 'error'; error: unknown }
  | { status: 'ready'; overview: CouncilOverviewReply };

/** What the account may set up, read when the setup opens. */
export function useCouncilOverview(
  enabled: boolean,
  api: CouncilApi = councilApi,
): CouncilOverviewState & {
  retry: () => void;
  setPresets: (update: (presets: CouncilPreset[]) => CouncilPreset[]) => void;
} {
  const [state, setState] = useState<CouncilOverviewState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return undefined;
    let cancelled = false;
    setState((current) => (current.status === 'ready' ? current : { status: 'loading' }));
    api.overview().then(
      (overview) => {
        if (!cancelled) setState({ status: 'ready', overview });
      },
      (error: unknown) => {
        if (!cancelled) {
          setState((current) =>
            current.status === 'ready' ? current : { status: 'error', error },
          );
        }
      },
    );
    return () => {
      cancelled = true;
    };
  }, [api, attempt, enabled]);

  const retry = useCallback(() => setAttempt((value) => value + 1), []);
  const setPresets = useCallback(
    (update: (presets: CouncilPreset[]) => CouncilPreset[]) =>
      setState((current) =>
        current.status === 'ready'
          ? {
              status: 'ready',
              overview: { ...current.overview, presets: update(current.overview.presets) },
            }
          : current,
      ),
    [],
  );

  return { ...state, retry, setPresets };
}
