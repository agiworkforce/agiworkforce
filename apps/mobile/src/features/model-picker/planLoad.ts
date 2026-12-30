import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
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

const PLAN_RETRY_DELAYS_MS = [2_000, 5_000, 15_000, 30_000, 60_000];

/**
 * Asks again while the account's plan has never arrived. Right after a sign-in the session can take
 * seconds to be ready, and without this a paid account looks like a Free one until the app is left
 * and opened again.
 */
export function usePlanLoadUntilKnown(active: boolean, onLoaded: () => void): void {
  const planKnown = useTierStore(isPlanKnown);
  const loadedRef = useRef(onLoaded);
  loadedRef.current = onLoaded;

  useEffect(() => {
    if (!active || planKnown) return undefined;
    let stopped = false;
    let timer: ReturnType<typeof setTimeout>;
    const askAfterDelay = (attempt: number) => {
      const delay = PLAN_RETRY_DELAYS_MS[Math.min(attempt, PLAN_RETRY_DELAYS_MS.length - 1)];
      timer = setTimeout(() => {
        void (async () => {
          const loaded = AppState.currentState === 'active' && (await retryPlanLoad());
          if (loaded) loadedRef.current();
          else if (!stopped) askAfterDelay(attempt + 1);
        })();
      }, delay);
    };
    askAfterDelay(0);
    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [active, planKnown]);
}

export async function retryPlanLoad(): Promise<boolean> {
  const loaded = await useTierStore.getState().refreshTier();
  const state = useTierStore.getState();
  if (!loaded && !state.isRefreshing && !isPlanKnown(state)) {
    usePlanLoadStore.setState({ failed: true });
  }
  return loaded;
}
