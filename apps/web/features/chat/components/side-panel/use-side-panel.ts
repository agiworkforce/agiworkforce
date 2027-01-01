'use client';

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { useStore } from 'zustand';
import { useChatStore } from '@shared/stores/web-chat-store';
import { _sharedArtifactStore, useArtifactsStore } from '../../stores/artifacts-store';
import { useResearchPanelStore } from '../../stores/research-panel-store';
import { useCouncilPanelStore } from '@/features/council/stores/council-panel-store';
import { useStreamingArtifactStore } from '../../stores/streaming-artifact-store';
import { lineageTabs } from '../artifacts/artifact-lineage';
import {
  NEW_CHAT_VIEW,
  closeTab,
  councilTab,
  fileTab,
  pageTab,
  selectSidePanelView,
  showTab,
  useSidePanelStore,
  type SidePanelPage,
  type SidePanelTab,
  type SidePanelView,
} from './side-panel-store';

export interface SidePanelControls {
  open: boolean;
  tabs: readonly SidePanelTab[];
  active: SidePanelTab | null;
  fullView: boolean;
  show: () => void;
  hide: () => void;
  toggle: () => void;
  openStart: () => void;
  openPage: (page: SidePanelPage) => void;
  togglePage: (page: SidePanelPage) => void;
  toggleFiles: () => void;
  select: (id: string) => void;
  close: (id: string) => void;
}

function activeTab(view: SidePanelView): SidePanelTab | null {
  return view.open ? (view.tabs.find((tab) => tab.id === view.activeId) ?? null) : null;
}

function filesOf(conversationId: string | null) {
  return conversationId
    ? useArtifactsStore.getState().getConversationArtifacts(conversationId)
    : [];
}

function sameFileAs(artifactId: string, conversationId: string | null): ReadonlySet<string> {
  const tabs = lineageTabs(filesOf(conversationId));
  return tabs.find(({ memberIds }) => memberIds.has(artifactId))?.memberIds ?? new Set();
}

/** The file to show when the panel is asked for without naming one. */
function fileToShow(selectedId: string | null, conversationId: string | null): string | null {
  const streaming = useStreamingArtifactStore.getState().streaming;
  const mine = filesOf(conversationId);
  if (selectedId) {
    if (streaming?.artifactId === selectedId) return selectedId;
    if (mine.some((artifact) => artifact.id === selectedId)) return selectedId;
  }
  const streamingHere = streaming?.conversationId === conversationId ? streaming.artifactId : null;
  const files = mine.filter((artifact) => !artifact.onlyOpened);
  return lineageTabs(files)[0]?.artifact.id ?? streamingHere;
}

/**
 * One panel at the right of the chat, with its content as tabs. Files, research
 * and councils keep their own open flags, because messages all over the transcript
 * raise them: a raised flag brings its tab, and the tab on show lowers the rest.
 */
export function useSidePanel({
  enabled,
  conversationId,
}: {
  enabled: boolean;
  conversationId: string | null;
}): SidePanelControls {
  const view = useSidePanelStore(selectSidePanelView);
  const fullView = useSidePanelStore((state) => state.fullView);
  const filesOpen = useStore(_sharedArtifactStore, (state) => state.panelOpen);
  const selectedId = useStore(_sharedArtifactStore, (state) => state.selectedArtifactId);
  const researchOpen = useResearchPanelStore((state) => state.panelOpen);
  const councilOpen = useCouncilPanelStore((state) => state.panelOpen);
  const councilRunId = useCouncilPanelStore((state) => state.runId);
  const active = activeTab(view);

  useLayoutEffect(() => {
    if (!enabled) return;
    const { viewKey, enterChat } = useSidePanelStore.getState();
    const { streamingConversationIds, loadingConversationIds } = useChatStore.getState();
    const justSent =
      conversationId !== null &&
      viewKey === NEW_CHAT_VIEW &&
      [...streamingConversationIds, ...loadingConversationIds].includes(conversationId);
    enterChat(conversationId ?? NEW_CHAT_VIEW, justSent);
  }, [conversationId, enabled]);

  const settled = useRef<{
    key: string;
    files: boolean;
    research: boolean;
    council: boolean;
    file: string | null;
    run: string | null;
  }>({ key: '', files: false, research: false, council: false, file: null, run: null });
  useLayoutEffect(() => {
    if (!enabled) return;
    const { viewKey, change } = useSidePanelStore.getState();
    const before = settled.current;
    const now = {
      key: viewKey,
      files: filesOpen,
      research: researchOpen,
      council: councilOpen,
      file: selectedId,
      run: councilRunId,
    };
    settled.current = now;
    const setFilesOpen = _sharedArtifactStore.getState().setPanelOpen;

    if (before.key === viewKey) {
      if (filesOpen && (!before.files || before.file !== selectedId)) {
        const artifactId = fileToShow(selectedId, conversationId);
        change((shown) =>
          artifactId
            ? showTab(shown, fileTab(artifactId), sameFileAs(artifactId, conversationId))
            : showTab(shown, pageTab('files')),
        );
      } else if (researchOpen && !before.research) {
        change((shown) => showTab(shown, pageTab('research')));
      } else if (councilOpen && councilRunId && (!before.council || before.run !== councilRunId)) {
        const { continuedFrom } = useCouncilPanelStore.getState();
        change((shown) =>
          showTab(shown, councilTab(councilRunId), undefined, continuedFrom ?? undefined),
        );
      } else if (!filesOpen && before.files && active?.kind === 'file') {
        change((shown) => ({ ...shown, open: false }));
      } else if (!researchOpen && before.research && active?.kind === 'research') {
        change((shown) => ({ ...shown, open: false }));
      } else if (!councilOpen && before.council && active?.kind === 'council') {
        change((shown) => ({ ...shown, open: false }));
      }
    }

    const shown = activeTab(selectSidePanelView(useSidePanelStore.getState()));
    const showsFile = shown?.kind === 'file';
    if (showsFile && selectedId !== shown.artifactId) {
      _sharedArtifactStore.getState().selectArtifact(shown.artifactId);
      settled.current.file = shown.artifactId;
    }
    if (filesOpen !== showsFile) {
      setFilesOpen(showsFile);
      settled.current.files = showsFile;
    }
    const showsResearch = shown?.kind === 'research';
    if (researchOpen !== showsResearch) {
      useResearchPanelStore.getState().togglePanel();
      settled.current.research = showsResearch;
    }
    if (shown?.kind === 'council') {
      if (!councilOpen || councilRunId !== shown.runId) {
        if (councilRunId === shown.runId) useCouncilPanelStore.setState({ panelOpen: true });
        else useCouncilPanelStore.getState().open(shown.runId);
        settled.current.council = true;
        settled.current.run = shown.runId;
      }
    } else if (councilOpen) {
      useCouncilPanelStore.getState().close();
      settled.current.council = false;
    }
  }, [
    active,
    conversationId,
    councilOpen,
    councilRunId,
    enabled,
    filesOpen,
    researchOpen,
    selectedId,
    view,
  ]);

  const change = useSidePanelStore((state) => state.change);
  const openPage = useCallback(
    (page: SidePanelPage) => change((shown) => showTab(shown, pageTab(page))),
    [change],
  );
  const hide = useCallback(() => change((shown) => ({ ...shown, open: false })), [change]);
  const show = useCallback(() => change((shown) => ({ ...shown, open: true })), [change]);
  const toggle = useCallback(() => change((shown) => ({ ...shown, open: !shown.open })), [change]);
  const openStart = useCallback(
    () => change(({ tabs }) => ({ open: true, tabs, activeId: null })),
    [change],
  );
  const select = useCallback(
    (id: string) => change(({ tabs }) => ({ open: true, tabs, activeId: id })),
    [change],
  );
  const close = useCallback((id: string) => change((shown) => closeTab(shown, id)), [change]);
  const activeKind = active?.kind ?? null;
  const togglePage = useCallback(
    (page: SidePanelPage) => (activeKind === page ? hide() : openPage(page)),
    [activeKind, hide, openPage],
  );
  const toggleFiles = useCallback(() => {
    if (activeKind === 'file' || activeKind === 'files') hide();
    else _sharedArtifactStore.getState().setPanelOpen(true);
  }, [activeKind, hide]);

  return useMemo(
    () => ({
      open: view.open,
      tabs: view.tabs,
      active,
      fullView: fullView && view.open,
      show,
      hide,
      toggle,
      openStart,
      openPage,
      togglePage,
      toggleFiles,
      select,
      close,
    }),
    [
      active,
      close,
      fullView,
      hide,
      openPage,
      openStart,
      select,
      show,
      toggle,
      toggleFiles,
      togglePage,
      view.open,
      view.tabs,
    ],
  );
}

/** Forgets the tab of a file that is gone, such as one that was deleted. */
export function useDropMissingFiles(conversationId: string | null): void {
  const { getConversationArtifacts } = useArtifactsStore();
  const streamingId = useStreamingArtifactStore((state) => state.streaming?.artifactId ?? null);
  const ids = conversationId
    ? getConversationArtifacts(conversationId)
        .map((artifact) => artifact.id)
        .join(' ')
    : '';
  const seen = useRef('');
  useEffect(() => {
    const before = new Set(seen.current.split(' '));
    seen.current = ids;
    const kept = new Set(ids.split(' '));
    useSidePanelStore.getState().change((view) => {
      const gone = view.tabs.filter(
        (tab) =>
          tab.kind === 'file' &&
          before.has(tab.artifactId) &&
          !kept.has(tab.artifactId) &&
          tab.artifactId !== streamingId,
      );
      return gone.reduce((shown, tab) => closeTab(shown, tab.id), view);
    });
  }, [ids, streamingId]);
}
