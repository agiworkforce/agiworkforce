'use client';

import { create } from 'zustand';

export const COUNCIL_PANEL_VIEWS = ['progress', 'agents', 'findings', 'usage'] as const;
export type CouncilPanelView = (typeof COUNCIL_PANEL_VIEWS)[number];

interface CouncilPanelState {
  /** False where the chat has no room for a side panel, so nothing offers to open one. */
  available: boolean;
  panelOpen: boolean;
  runId: string | null;
  /** The council that went on as `runId`, whose page `runId` takes over. */
  continuedFrom: string | null;
  view: CouncilPanelView;
  agentId: string | null;
}

interface CouncilPanelActions {
  setAvailable: (available: boolean) => void;
  open: (runId: string, view?: CouncilPanelView, continuedFrom?: string) => void;
  setView: (view: CouncilPanelView) => void;
  openAgent: (agentId: string | null) => void;
  close: () => void;
}

export const useCouncilPanelStore = create<CouncilPanelState & CouncilPanelActions>()((set) => ({
  available: false,
  panelOpen: false,
  runId: null,
  continuedFrom: null,
  view: 'progress',
  agentId: null,
  setAvailable: (available) =>
    set(available ? { available } : { available, panelOpen: false, agentId: null }),
  open: (runId, view = 'progress', continuedFrom) =>
    set({ panelOpen: true, runId, continuedFrom: continuedFrom ?? null, view, agentId: null }),
  setView: (view) => set({ view, agentId: null }),
  openAgent: (agentId) => set({ view: 'agents', agentId }),
  close: () => set({ panelOpen: false }),
}));
