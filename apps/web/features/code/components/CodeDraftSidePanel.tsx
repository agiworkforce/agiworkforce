'use client';

import { useEffect, useId, useState } from 'react';
import { Folder, Globe, Smartphone, TerminalSquare } from '@agiworkforce/icons';
import { browserPaneSupported, simulatorPaneSupported } from '@/features/desktop-host';
import { LOCAL_CODE_COPY, LOCAL_PANEL_COPY } from '../local-code';
import { SIMULATOR_PANE_COPY } from '../simulator-pane';
import { LocalBrowserPanel } from './LocalBrowserPanel';
import { LocalFilesPanel } from './LocalFilesPanel';
import { LocalSimulatorPane } from './LocalSimulatorPane';
import { CodeToolSwitcher } from './CodeToolSwitcher';
import styles from '../CloudCodePage.module.css';

const UNAVAILABLE = { browser: false, simulator: false };
const TOOL_GLYPH_SIZE = 16;

export function useCodeSideTools(enabled: boolean) {
  const [available, setAvailable] = useState(UNAVAILABLE);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    void Promise.all([browserPaneSupported(), simulatorPaneSupported()]).then(
      ([browser, simulator]) => {
        if (active) setAvailable({ browser, simulator });
      },
    );
    return () => {
      active = false;
    };
  }, [enabled]);
  return enabled ? available : UNAVAILABLE;
}

export type DraftSideTool = 'launcher' | 'browser' | 'files' | 'simulator';

export function CodeDraftSidePanel({
  tool,
  available,
  expanded,
  filesRootId,
  filesFocusKey,
  terminalUnavailableReason,
  onOpenTerminal,
  onExpandedChange,
  onToolChange,
}: {
  tool: DraftSideTool;
  available: ReturnType<typeof useCodeSideTools>;
  expanded: boolean;
  filesRootId: string | null;
  filesFocusKey: number;
  terminalUnavailableReason?: string | undefined;
  onOpenTerminal: () => void;
  onExpandedChange: (expanded: boolean) => void;
  onToolChange: (tool: DraftSideTool | null) => void;
}) {
  const [floating, setFloating] = useState(false);
  const terminalHint = useId();
  const filesAvailable = filesRootId !== null;
  const toolSwitcher =
    tool === 'launcher' ? null : (
      <CodeToolSwitcher
        active={tool}
        onBrowser={available.browser ? () => onToolChange('browser') : undefined}
        onFiles={filesAvailable ? () => onToolChange('files') : undefined}
        onSimulator={
          available.simulator
            ? () => {
                setFloating(false);
                onToolChange('simulator');
              }
            : undefined
        }
        onTerminal={onOpenTerminal}
        terminalUnavailableReason={terminalUnavailableReason}
      />
    );
  if (tool === 'browser' && available.browser) {
    return (
      <LocalBrowserPanel
        address={null}
        addressKey={0}
        onClose={() => onToolChange('launcher')}
        toolSwitcher={toolSwitcher}
      />
    );
  }
  if (tool === 'files' && filesRootId !== null) {
    return (
      <LocalFilesPanel
        key={filesRootId}
        rootId={filesRootId}
        searchFocusKey={filesFocusKey}
        onClose={() => onToolChange('launcher')}
        toolSwitcher={toolSwitcher}
        readOnly
      />
    );
  }
  if (tool === 'simulator' && available.simulator) {
    return (
      <LocalSimulatorPane
        expanded={expanded}
        onToggleExpanded={() => onExpandedChange(!expanded)}
        floating={floating}
        onToggleFloating={() => {
          onExpandedChange(false);
          setFloating((value) => !value);
        }}
        onClose={() => onToolChange('launcher')}
        toolSwitcher={toolSwitcher}
      />
    );
  }

  return (
    <aside className={styles['panelShortcuts']} aria-label={LOCAL_PANEL_COPY.shortcuts}>
      <ul className={styles['panelShortcutList']}>
        {available.browser && (
          <li>
            <button
              type="button"
              className={styles['panelShortcutRow']}
              onClick={() => onToolChange('browser')}
            >
              <Globe size={TOOL_GLYPH_SIZE} aria-hidden="true" />
              <span>{LOCAL_CODE_COPY.browser}</span>
            </button>
          </li>
        )}
        <li>
          <button
            type="button"
            className={styles['panelShortcutRow']}
            disabled={!filesAvailable}
            title={filesAvailable ? LOCAL_CODE_COPY.filesShortcut : LOCAL_CODE_COPY.chooseFolder}
            aria-keyshortcuts={filesAvailable ? 'Control+P Meta+P' : undefined}
            aria-describedby={filesAvailable ? undefined : terminalHint}
            onClick={() => onToolChange('files')}
          >
            <Folder size={TOOL_GLYPH_SIZE} aria-hidden="true" />
            <span>{LOCAL_CODE_COPY.files}</span>
          </button>
        </li>
        <li>
          <button
            type="button"
            className={styles['panelShortcutRow']}
            disabled={terminalUnavailableReason !== undefined}
            title={terminalUnavailableReason}
            aria-describedby={terminalUnavailableReason ? terminalHint : undefined}
            onClick={onOpenTerminal}
          >
            <TerminalSquare size={TOOL_GLYPH_SIZE} aria-hidden="true" />
            <span className={styles['panelShortcutLabel']}>{LOCAL_PANEL_COPY.terminal}</span>
          </button>
          {terminalUnavailableReason && (
            <p id={terminalHint} className={styles['railEmpty']}>
              {terminalUnavailableReason}
            </p>
          )}
        </li>
        {available.simulator && (
          <li>
            <button
              type="button"
              className={styles['panelShortcutRow']}
              onClick={() => onToolChange('simulator')}
            >
              <Smartphone size={TOOL_GLYPH_SIZE} aria-hidden="true" />
              <span>{SIMULATOR_PANE_COPY.pane}</span>
            </button>
          </li>
        )}
      </ul>
    </aside>
  );
}
