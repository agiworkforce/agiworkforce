'use client';

import type { ManagedMemoryCitations } from '@agiworkforce/types';
import type { MessageResearchSource } from '@agiworkforce/unified-chat/message-sources';
import { create } from 'zustand';

export type ResearchSource = MessageResearchSource;

export type ResearchPanelView = 'sources' | 'report' | 'activity' | 'library';

interface ResearchPanelState {
  panelOpen: boolean;
  messageId: string | null;
  cited: ResearchSource[];
  more: ResearchSource[];
  query?: string;
  memories: ManagedMemoryCitations | null;
  conversationId: string | null;
  view: ResearchPanelView;
  researchMessageId: string | null;
}

interface ResearchPanelActions {
  openResearchView: (
    conversationId: string | null,
    messageId: string,
    view: Extract<ResearchPanelView, 'report' | 'activity'>,
  ) => void;
  setView: (view: ResearchPanelView) => void;
  openPanel: (
    conversationId: string | null,
    messageId: string,
    cited: ResearchSource[],
    more: ResearchSource[],
    query?: string,
    memories?: ManagedMemoryCitations | null,
  ) => void;
  closePanel: () => void;
  togglePanel: () => void;
  setSources: (
    conversationId: string | null,
    messageId: string,
    cited: ResearchSource[],
    more: ResearchSource[],
    query?: string,
    memories?: ManagedMemoryCitations | null,
  ) => void;
  sourcesFor: (conversationId: string | null | undefined) => {
    messageId: string | null;
    cited: ResearchSource[];
    more: ResearchSource[];
    query?: string;
    memories: ManagedMemoryCitations | null;
  };
  reset: () => void;
}

const CLOSED_PANEL: ResearchPanelState = {
  panelOpen: false,
  messageId: null,
  cited: [],
  more: [],
  query: undefined,
  memories: null,
  conversationId: null,
  view: 'sources',
  researchMessageId: null,
};

export const useResearchPanelStore = create<ResearchPanelState & ResearchPanelActions>()(
  (set, get) => ({
    ...CLOSED_PANEL,

    openResearchView: (conversationId, messageId, view) =>
      set({ panelOpen: true, conversationId, researchMessageId: messageId, view }),
    setView: (view) => set({ view }),
    openPanel: (conversationId, messageId, cited, more, query, memories = null) =>
      set({
        panelOpen: true,
        messageId,
        cited,
        more,
        query,
        memories,
        conversationId,
        view: 'sources',
      }),
    closePanel: () => set({ panelOpen: false }),
    togglePanel: () => set((state) => ({ panelOpen: !state.panelOpen })),
    setSources: (conversationId, messageId, cited, more, query, memories = null) =>
      set((state) =>
        state.panelOpen && state.conversationId === conversationId
          ? state
          : { cited, more, query, memories, conversationId, messageId },
      ),
    sourcesFor: (conversationId) => {
      const state = get();
      if (!conversationId || state.conversationId !== conversationId) {
        return { messageId: null, cited: [], more: [], query: undefined, memories: null };
      }
      return {
        messageId: state.messageId,
        cited: state.cited,
        more: state.more,
        query: state.query,
        memories: state.memories,
      };
    },
    reset: () => set(CLOSED_PANEL),
  }),
);
