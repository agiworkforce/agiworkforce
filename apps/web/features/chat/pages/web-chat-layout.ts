import { useCallback, useLayoutEffect, useState } from 'react';
import type { ShellLayout, ShellSidebarMode } from '@shared/components/layout/app-shell-layout';
import { MIN_SHARED_ROW } from '../components/side-panel/side-panel-place';

export function resolveChatSidebarMode(
  layout: ShellLayout,
  sidePanelOpen: boolean,
): ShellSidebarMode {
  if (layout.sidebarMode === 'drawer') return 'drawer';
  if (layout.tier === 'tablet' && sidePanelOpen) return 'drawer';
  return layout.sidebarMode;
}

/** The chat, the panel and the open list do not fit beside each other. */
export function panelCrowdsChat({
  viewportWidth,
  sidebarWidth,
}: {
  viewportWidth: number;
  sidebarWidth: number;
}): boolean {
  return viewportWidth - sidebarWidth < MIN_SHARED_ROW;
}

/**
 * closed: no docking panel beside a persistent sidebar.
 * held: the panel folded the sidebar for as long as it stays open.
 * free: the panel is open and leaves the sidebar to the person.
 */
export type PanelSidebarLatch = 'closed' | 'held' | 'free';

export interface PanelSidebarLatchInput {
  panelOpen: boolean;
  sidebarExpanded: boolean;
  crowds: () => boolean;
}

/**
 * The verdict is taken once, when the panel opens, and kept until it closes.
 * Re-deciding while it is open would let the collapse it causes (a wider row)
 * or a later resize undo it, and would fight a person who expands the sidebar
 * again. Collapsing the sidebar themself while held hands it back to them.
 */
export function nextPanelSidebarLatch(
  latch: PanelSidebarLatch,
  { panelOpen, sidebarExpanded, crowds }: PanelSidebarLatchInput,
): PanelSidebarLatch {
  if (!panelOpen) return 'closed';
  if (latch === 'closed') return sidebarExpanded && crowds() ? 'held' : 'free';
  if (latch === 'held' && !sidebarExpanded) return 'free';
  return latch;
}

/**
 * Folds an open persistent sidebar while a docking panel is
 * open and would otherwise squeeze the chat column. The collapse never writes
 * the persisted `sidebarCollapsed`: while held, the sidebar toggle only hands
 * the sidebar back, showing the person's own expanded sidebar again.
 */
export function usePanelSidebarLatch({
  panelOpen,
  sidebarCollapsed,
  setSidebarCollapsed,
  sidebarWidth,
}: {
  panelOpen: boolean;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  sidebarWidth: number;
}): { shownCollapsed: boolean; toggleSidebar: () => void } {
  const sidebarExpanded = !sidebarCollapsed;
  const [latch, setLatch] = useState<PanelSidebarLatch>('closed');

  // A layout effect so the collapse lands before the first paint of the panel.
  useLayoutEffect(() => {
    setLatch((current) =>
      nextPanelSidebarLatch(current, {
        panelOpen,
        sidebarExpanded,
        crowds: () => panelCrowdsChat({ viewportWidth: window.innerWidth, sidebarWidth }),
      }),
    );
  }, [panelOpen, sidebarExpanded, sidebarWidth]);

  const held = panelOpen && latch === 'held';
  const toggleSidebar = useCallback(() => {
    if (held) {
      setLatch('free');
      return;
    }
    setSidebarCollapsed(!sidebarCollapsed);
  }, [held, setSidebarCollapsed, sidebarCollapsed]);

  return { shownCollapsed: sidebarCollapsed || held, toggleSidebar };
}
