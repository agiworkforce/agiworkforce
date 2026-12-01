'use client';

import { useMemo } from 'react';
import { sessionOutputPaths } from '../code-panel';
import type { CodeFilePane } from '../hooks/use-code-file-pane';
import { CodeChangesPanel, type CodeChangesPanelProps } from './CodeChangesPanel';
import { CodeSessionFilePane } from './CodeSessionFilePane';

type PanelProps = Omit<CodeChangesPanelProps, 'outputPaths' | 'onOpenFile'>;

export interface CodeSessionAsideProps extends PanelProps {
  changesOpen: boolean;
  filePane: CodeFilePane;
  turnRunning: boolean;
}

export function CodeSessionAside({
  changesOpen,
  filePane,
  turnRunning,
  ...panel
}: CodeSessionAsideProps) {
  const { session, turns, entries, changes } = panel;
  const outputPaths = useMemo(
    () => sessionOutputPaths(turns, changes?.files ?? [], session.workspacePath),
    [changes, session.workspacePath, turns],
  );
  const revision = useMemo(
    () => [entries.length, ...turns.map((turn) => `${turn.id}:${turn.stopReason ?? ''}`)].join('|'),
    [entries.length, turns],
  );

  return (
    <>
      {filePane.visible && (
        <CodeSessionFilePane
          session={session}
          pane={filePane}
          outputPaths={outputPaths}
          revision={revision}
          turnRunning={turnRunning}
        />
      )}
      {changesOpen && !filePane.expanded && (
        <CodeChangesPanel
          {...panel}
          outputPaths={outputPaths}
          onOpenFile={filePane.openFile}
          compact={filePane.visible}
        />
      )}
    </>
  );
}
