import { useSyncExternalStore } from 'react';

/** Below this height the nav, Projects and the footer leave Recents no room. */
export const SHORT_VIEWPORT_QUERY = '(max-height: 700px)';

function subscribe(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return () => undefined;
  }
  const query = window.matchMedia(SHORT_VIEWPORT_QUERY);
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

function getSnapshot(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return false;
  return window.matchMedia(SHORT_VIEWPORT_QUERY).matches;
}

export function useShortViewport(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, () => false);
}
