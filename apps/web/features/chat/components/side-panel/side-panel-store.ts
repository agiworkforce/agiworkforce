'use client';

import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export type SidePanelPage = 'files' | 'research' | 'agent' | 'side-chat' | 'browser';

export type SidePanelTab =
  | { id: SidePanelPage; kind: SidePanelPage }
  | { id: string; kind: 'file'; artifactId: string }
  | { id: string; kind: 'council'; runId: string };

export interface SidePanelView {
  open: boolean;
  tabs: readonly SidePanelTab[];
  /** The tab on show, or null for the page a new tab starts on. */
  activeId: string | null;
  /** The tab on show was not asked for: it came forward when the one before it was closed. */
  cameForward?: true;
}

export const OVERVIEW_SECTIONS = [
  'files',
  'sources',
  'side-chats',
  'connections',
  'progress',
  'about',
] as const;
export type OverviewSectionId = (typeof OVERVIEW_SECTIONS)[number];

export const CLOSED_SIDE_PANEL: SidePanelView = { open: false, tabs: [], activeId: null };
/** The steps are in the answer already, so here they start as their one-line result. */
const FOLDED_AT_FIRST: readonly OverviewSectionId[] = ['progress'];
export const NEW_CHAT_VIEW = 'new';
const MAX_VIEWS = 50;

export const MIN_SIDE_PANEL_SHARE = 0.2;
export const MAX_SIDE_PANEL_SHARE = 0.78;
export const DEFAULT_SIDE_PANEL_SHARE = 0.5;

export function clampSidePanelShare(share: number): number {
  if (!Number.isFinite(share)) return DEFAULT_SIDE_PANEL_SHARE;
  return Math.min(MAX_SIDE_PANEL_SHARE, Math.max(MIN_SIDE_PANEL_SHARE, share));
}

export function pageTab(kind: SidePanelPage): SidePanelTab {
  return { id: kind, kind };
}

export function fileTab(artifactId: string): SidePanelTab {
  return { id: `file:${artifactId}`, kind: 'file', artifactId };
}

export function councilTab(runId: string): SidePanelTab {
  return { id: `council:${runId}`, kind: 'council', runId };
}

/** Puts a tab on show, taking over the tab of an older version of the same file or council. */
export function showTab(
  view: SidePanelView,
  tab: SidePanelTab,
  sameFile: ReadonlySet<string> = new Set(),
  continuedFrom?: string,
): SidePanelView {
  const index = view.tabs.findIndex(
    (entry) =>
      entry.id === tab.id ||
      (tab.kind === 'file' && entry.kind === 'file' && sameFile.has(entry.artifactId)) ||
      (tab.kind === 'council' && entry.kind === 'council' && entry.runId === continuedFrom),
  );
  if (view.open && view.activeId === tab.id && view.tabs[index]?.id === tab.id) return view;
  const tabs =
    index < 0
      ? [...view.tabs, tab]
      : view.tabs.map((entry, position) => (position === index ? tab : entry));
  return { open: true, tabs, activeId: tab.id };
}

/** Closing the tab on show moves to its neighbour, and the last one closes the panel. */
export function closeTab(view: SidePanelView, id: string): SidePanelView {
  const index = view.tabs.findIndex((entry) => entry.id === id);
  if (index < 0) return view;
  const tabs = view.tabs.filter((entry) => entry.id !== id);
  if (view.activeId !== id) return { ...view, tabs };
  const next = tabs[index] ?? tabs[index - 1] ?? null;
  if (!next) return { open: false, tabs, activeId: null };
  return { open: view.open, tabs, activeId: next.id, cameForward: true };
}

interface SidePanelState {
  viewKey: string;
  views: Readonly<Record<string, SidePanelView>>;
  fullView: boolean;
  /** The part of the free width the panel takes. */
  share: number;
  overviewOpen: boolean;
  overviewOrder: readonly OverviewSectionId[];
  overviewFolded: readonly OverviewSectionId[];
  sideChats: Readonly<Record<string, readonly string[]>>;
  shownSideChat: Readonly<Record<string, string | null>>;
  sideDrafts: Readonly<Record<string, string>>;
  pageRequest: { address: string | null; key: number };
}

interface SidePanelActions {
  enterChat: (key: string, adopt: boolean) => void;
  change: (update: (view: SidePanelView) => SidePanelView) => void;
  setFullView: (fullView: boolean) => void;
  setShare: (share: number) => void;
  setOverviewOpen: (open: boolean) => void;
  moveOverviewSection: (id: OverviewSectionId, before: OverviewSectionId | null) => void;
  foldOverviewSection: (id: OverviewSectionId, folded: boolean) => void;
  rememberSideChat: (parentId: string, id: string) => void;
  showSideChat: (parentId: string, id: string | null) => void;
  setSideDraft: (parentId: string, text: string) => void;
  askForPage: (address: string | null) => void;
  reset: () => void;
}

const INITIAL: SidePanelState = {
  viewKey: NEW_CHAT_VIEW,
  views: {},
  fullView: false,
  share: DEFAULT_SIDE_PANEL_SHARE,
  overviewOpen: false,
  overviewOrder: OVERVIEW_SECTIONS,
  overviewFolded: FOLDED_AT_FIRST,
  sideChats: {},
  shownSideChat: {},
  sideDrafts: {},
  pageRequest: { address: null, key: 0 },
};

function keepNewest(views: Record<string, SidePanelView>): Record<string, SidePanelView> {
  const entries = Object.entries(views);
  return entries.length > MAX_VIEWS ? Object.fromEntries(entries.slice(-MAX_VIEWS)) : views;
}

function readSections(value: unknown): OverviewSectionId[] {
  if (!Array.isArray(value)) return [];
  return OVERVIEW_SECTIONS.filter((id) => value.includes(id)).sort(
    (left, right) => value.indexOf(left) - value.indexOf(right),
  );
}

function readOrder(value: unknown): OverviewSectionId[] {
  const known = readSections(value);
  return [...known, ...OVERVIEW_SECTIONS.filter((id) => !known.includes(id))];
}

export const useSidePanelStore = create<SidePanelState & SidePanelActions>()(
  persist(
    (set) => ({
      ...INITIAL,

      enterChat: (key, adopt) =>
        set((state) => {
          if (state.viewKey === key) return state;
          const { [state.viewKey]: leaving, ...others } = state.views;
          const views: Record<string, SidePanelView> = { ...others };
          if (adopt && leaving && !views[key]) views[key] = leaving;
          else if (leaving && state.viewKey !== NEW_CHAT_VIEW) views[state.viewKey] = leaving;
          return { viewKey: key, views, fullView: false };
        }),
      change: (update) =>
        set((state) => {
          const view = state.views[state.viewKey] ?? CLOSED_SIDE_PANEL;
          const next = update(view);
          if (next === view) return state;
          const others = { ...state.views };
          delete others[state.viewKey];
          return {
            views: keepNewest({ ...others, [state.viewKey]: next }),
            fullView: state.fullView && next.open,
          };
        }),
      setFullView: (fullView) => set({ fullView }),
      setShare: (share) => set({ share: clampSidePanelShare(share) }),
      setOverviewOpen: (overviewOpen) => set({ overviewOpen }),
      moveOverviewSection: (id, before) =>
        set((state) => {
          if (id === before) return state;
          const order = state.overviewOrder.filter((entry) => entry !== id);
          order.splice(before === null ? order.length : order.indexOf(before), 0, id);
          return { overviewOrder: order };
        }),
      foldOverviewSection: (id, folded) =>
        set((state) => {
          const others = state.overviewFolded.filter((entry) => entry !== id);
          return { overviewFolded: folded ? [...others, id] : others };
        }),
      rememberSideChat: (parentId, id) =>
        set((state) => {
          const known = state.sideChats[parentId] ?? [];
          if (known.includes(id)) return state;
          return { sideChats: { ...state.sideChats, [parentId]: [id, ...known] } };
        }),
      showSideChat: (parentId, id) =>
        set((state) => ({ shownSideChat: { ...state.shownSideChat, [parentId]: id } })),
      setSideDraft: (parentId, text) =>
        set((state) => ({ sideDrafts: { ...state.sideDrafts, [parentId]: text } })),
      askForPage: (address) =>
        set((state) => ({ pageRequest: { address, key: state.pageRequest.key + 1 } })),
      reset: () => set(INITIAL),
    }),
    {
      name: 'agi-side-panel',
      version: 1,
      partialize: ({ share, overviewOpen, overviewOrder, overviewFolded }) => ({
        share,
        overviewOpen,
        overviewOrder,
        overviewFolded,
      }),
      merge: (persisted, current) => {
        const kept = (persisted ?? {}) as Partial<SidePanelState>;
        return {
          ...current,
          share: clampSidePanelShare(kept.share ?? DEFAULT_SIDE_PANEL_SHARE),
          overviewOpen: kept.overviewOpen === true,
          overviewOrder: readOrder(kept.overviewOrder),
          overviewFolded: kept.overviewFolded ? readSections(kept.overviewFolded) : FOLDED_AT_FIRST,
        };
      },
    },
  ),
);

export function selectNeedsSideChat(state: SidePanelState): boolean {
  return (
    Object.keys(state.sideChats).length > 0 ||
    selectSidePanelView(state).tabs.some((tab) => tab.kind === 'side-chat')
  );
}

export function selectSidePanelView(state: SidePanelState): SidePanelView {
  return state.views[state.viewKey] ?? CLOSED_SIDE_PANEL;
}
