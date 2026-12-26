import { useCallback, useLayoutEffect, useState } from 'react';
import { SIDEBAR_EXPANDED_WIDTH } from '@agiworkforce/ui';
import type { ShellLayout, ShellSidebarMode } from '@shared/components/layout/app-shell-layout';
import { minChatAreaWidth, readCompactGutter } from '../components/useRoomToDock';

export type SecondaryPanel = 'work' | 'research' | 'council' | 'artifacts' | 'sources' | 'agent';

export interface SecondaryPanelFlags {
  work: boolean;
  research: boolean;
  council: boolean;
  artifacts: boolean;
  sources: boolean;
  agent: boolean;
}

export const CLOSED_SECONDARY_PANELS: SecondaryPanelFlags = {
  work: false,
  research: false,
  council: false,
  artifacts: false,
  sources: false,
  agent: false,
};

export function resolveSecondaryPanel(
  active: SecondaryPanel | null,
  previous: SecondaryPanelFlags,
  current: SecondaryPanelFlags,
): SecondaryPanel | null {
  if (current.artifacts && !previous.artifacts) return 'artifacts';
  if (current.research && !previous.research) return 'research';
  if (current.council && !previous.council) return 'council';
  if (current.sources && !previous.sources) return 'sources';
  if (current.agent && !previous.agent) return 'agent';
  if (current.work && !previous.work && active === null) return 'work';
  if (active && current[active]) return active;
  if (current.artifacts) return 'artifacts';
  if (current.research) return 'research';
  if (current.council) return 'council';
  if (current.sources) return 'sources';
  if (current.agent) return 'agent';
  if (current.work) return 'work';
  return null;
}

export function resolveChatSidebarMode(
  layout: ShellLayout,
  secondaryPanelOpen: boolean,
): ShellSidebarMode {
  if (layout.sidebarMode === 'drawer') return 'drawer';
  if (layout.tier === 'tablet' && secondaryPanelOpen) return 'rail';
  return layout.sidebarMode;
}

/** The right-slot panels that dock beside the chat at the shared side-panel width. */
export function isDockingSidePanel(panel: SecondaryPanel | null): boolean {
  return panel === 'artifacts' || panel === 'research' || panel === 'council';
}

export interface PanelCrowdingInput {
  viewportWidth: number;
  sidebarWidth: number;
  panelWidth: number;
  gutter: number;
}

/** A panel at the person's chosen width, beside the expanded sidebar, would leave the chat column short. */
export function panelCrowdsChat({
  viewportWidth,
  sidebarWidth,
  panelWidth,
  gutter,
}: PanelCrowdingInput): boolean {
  return viewportWidth - sidebarWidth - panelWidth < minChatAreaWidth(gutter);
}

/**
 * closed: no docking panel beside a persistent sidebar.
 * held: the panel collapsed the sidebar to its rail for as long as it stays open.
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
 * Collapses an expanded persistent sidebar to its rail while a docking panel is
 * open and would otherwise squeeze the chat column. The collapse never writes
 * the persisted `sidebarCollapsed`: while held, the sidebar toggle only hands
 * the sidebar back, showing the person's own expanded sidebar again.
 */
export function usePanelSidebarLatch({
  panelOpen,
  sidebarCollapsed,
  setSidebarCollapsed,
  panelWidth,
}: {
  panelOpen: boolean;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  panelWidth: number;
}): { shownCollapsed: boolean; toggleSidebar: () => void } {
  const sidebarExpanded = !sidebarCollapsed;
  const [latch, setLatch] = useState<PanelSidebarLatch>('closed');

  // A layout effect so the collapse lands before the first paint of the panel.
  useLayoutEffect(() => {
    setLatch((current) =>
      nextPanelSidebarLatch(current, {
        panelOpen,
        sidebarExpanded,
        crowds: () =>
          panelCrowdsChat({
            viewportWidth: window.innerWidth,
            sidebarWidth: SIDEBAR_EXPANDED_WIDTH,
            panelWidth,
            gutter: readCompactGutter(document.documentElement),
          }),
      }),
    );
  }, [panelOpen, sidebarExpanded, panelWidth]);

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
