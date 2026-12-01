'use client';

import { useCallback, useMemo, useState } from 'react';
import { sessionRelativePath } from '../code-panel';

interface FilePaneState {
  sessionId: string | null;
  tabs: string[];
  active: string | null;
  treeOpen: boolean;
  expanded: boolean;
}

const EMPTY: Omit<FilePaneState, 'sessionId'> = {
  tabs: [],
  active: null,
  treeOpen: false,
  expanded: false,
};

export interface CodeFilePane {
  tabs: string[];
  active: string | null;
  treeOpen: boolean;
  expanded: boolean;
  visible: boolean;
  openFile: (path: string) => void;
  selectTab: (path: string) => void;
  closeTab: (path: string) => void;
  setTreeOpen: (open: boolean) => void;
  setExpanded: (expanded: boolean) => void;
  close: () => void;
}

export function useCodeFilePane(
  sessionId: string | null,
  workspacePath: string | null | undefined,
): CodeFilePane {
  const [state, setState] = useState<FilePaneState>({ sessionId, ...EMPTY });
  const current: FilePaneState = state.sessionId === sessionId ? state : { sessionId, ...EMPTY };

  const update = useCallback(
    (change: (previous: FilePaneState) => Omit<FilePaneState, 'sessionId'>) =>
      setState((previous) => {
        const base: FilePaneState =
          previous.sessionId === sessionId ? previous : { sessionId, ...EMPTY };
        return { sessionId, ...change(base) };
      }),
    [sessionId],
  );

  const openFile = useCallback(
    (path: string) => {
      const relative = sessionRelativePath(path, workspacePath);
      if (!relative) return;
      update((previous) => ({
        ...previous,
        tabs: previous.tabs.includes(relative) ? previous.tabs : [...previous.tabs, relative],
        active: relative,
      }));
    },
    [update, workspacePath],
  );

  const selectTab = useCallback(
    (path: string) => update((previous) => ({ ...previous, active: path })),
    [update],
  );

  const closeTab = useCallback(
    (path: string) =>
      update((previous) => {
        const index = previous.tabs.indexOf(path);
        const tabs = previous.tabs.filter((tab) => tab !== path);
        const active =
          previous.active === path
            ? (tabs[Math.min(index, tabs.length - 1)] ?? null)
            : previous.active;
        return {
          ...previous,
          tabs,
          active,
          expanded: tabs.length === 0 && !previous.treeOpen ? false : previous.expanded,
        };
      }),
    [update],
  );

  const setTreeOpen = useCallback(
    (treeOpen: boolean) => update((previous) => ({ ...previous, treeOpen })),
    [update],
  );

  const setExpanded = useCallback(
    (expanded: boolean) => update((previous) => ({ ...previous, expanded })),
    [update],
  );

  const close = useCallback(() => update(() => EMPTY), [update]);

  return useMemo(
    () => ({
      tabs: current.tabs,
      active: current.active,
      treeOpen: current.treeOpen,
      expanded: current.expanded,
      visible: current.tabs.length > 0 || current.treeOpen,
      openFile,
      selectTab,
      closeTab,
      setTreeOpen,
      setExpanded,
      close,
    }),
    [
      current.tabs,
      current.active,
      current.treeOpen,
      current.expanded,
      openFile,
      selectTab,
      closeTab,
      setTreeOpen,
      setExpanded,
      close,
    ],
  );
}
