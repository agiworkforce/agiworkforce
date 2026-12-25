'use client';

import { useEffect, useRef } from 'react';
import { getHostBridge, type HostPane } from '@agiworkforce/local-runtime-contract';
import { onAppCommand, type AppCommand } from '@shared/lib/app-commands';

const TOGGLE_COMMANDS: Record<HostPane, AppCommand> = {
  changes: 'toggle-changes',
  files: 'toggle-files',
};

/**
 * Lets the View menu of the desktop app show and hide one pane of a coding
 * session, and tells it whether there is one. A parent rendering a child that
 * owns the pane must leave the child's menu state alone.
 */
export function useShowPane(
  pane: HostPane,
  available: boolean,
  open: boolean,
  toggle: () => void,
  ownsPane = true,
): void {
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;

  useEffect(() => {
    if (!ownsPane || !available) return undefined;
    const host = getHostBridge();
    host?.setPaneState?.(pane, { available: true, open });
    return () => {
      host?.setPaneState?.(pane, { available: false, open: false });
    };
  }, [available, open, ownsPane, pane]);

  useEffect(() => {
    if (!ownsPane || !available) return undefined;
    return onAppCommand(TOGGLE_COMMANDS[pane], () => toggleRef.current());
  }, [available, ownsPane, pane]);
}
