import { useEffect } from 'react';
import { create } from 'zustand';

interface PinnedSidebarState {
  width: number;
}

// Overlays mounted above the navigator (toasts, the workspace MFA banner) cannot
// read the drawer's state, so the sidebar says how wide it is while it is pinned
// beside the current page, and zero while a page covers it or it is gone.
const usePinnedSidebarStore = create<PinnedSidebarState>()(() => ({ width: 0 }));

export function usePinnedSidebarWidth(): number {
  return usePinnedSidebarStore((state) => state.width);
}

export function usePublishPinnedSidebarWidth(width: number): void {
  useEffect(() => {
    usePinnedSidebarStore.setState({ width });
  }, [width]);
  useEffect(() => () => usePinnedSidebarStore.setState({ width: 0 }), []);
}
