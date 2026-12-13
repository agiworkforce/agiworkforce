import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { useTierStore } from '@/src/features/billing/store';

type TierState = ReturnType<typeof useTierStore.getState>;

export function isPlanKnown(state: TierState): boolean {
  return state.lastRefreshedAt !== null || state.capabilityHandshakeReceived;
}

// One record of the last plan request for every composer, so a composer that
// opens after the request failed offers Retry instead of waiting for a
// request that is no longer running.
const usePlanLoadStore = create<{ failed: boolean }>(() => ({ failed: false }));

export function usePlanLoadFailed(): boolean {
  const planKnown = useTierStore(isPlanKnown);
  const refreshing = useTierStore((s) => s.isRefreshing);
  const failed = usePlanLoadStore((s) => s.failed);
  const wasRefreshing = useRef(refreshing);

  useEffect(() => {
    const started = refreshing && !wasRefreshing.current;
    const ended = !refreshing && wasRefreshing.current;
    wasRefreshing.current = refreshing;
    if (planKnown || started) {
      if (usePlanLoadStore.getState().failed) usePlanLoadStore.setState({ failed: false });
    } else if (ended) {
      usePlanLoadStore.setState({ failed: true });
    }
  }, [planKnown, refreshing]);

  return failed && !planKnown && !refreshing;
}

export async function retryPlanLoad(): Promise<boolean> {
  const loaded = await useTierStore.getState().refreshTier();
  const state = useTierStore.getState();
  if (!loaded && !state.isRefreshing && !isPlanKnown(state)) {
    usePlanLoadStore.setState({ failed: true });
  }
  return loaded;
}
