'use client';

import { useState } from 'react';
import { useConfirmAction } from '@agiworkforce/ui';
import type { CloudCodeAgentStep } from '@agiworkforce/types';
import { codeTurnFileChanges } from '../code-turn-changes';
import { CODE_TURN_COPY } from '../code-turn-copy';
import styles from '../CodeTurn.module.css';

const MAX_FILES_SHOWN = 4;

type UndoState = 'idle' | 'working' | 'undone' | 'failed';

export interface CodeChangeChipProps {
  steps: readonly CloudCodeAgentStep[];
  /** Opens a file the turn wrote; absent where the surface has nothing to open it in. */
  onOpenFile?: ((path: string) => void) | undefined;
  /**
   * Puts the turn's files back; resolves true when it did. Absent where the
   * session has nothing to put them back to, and then no Undo is offered.
   */
  onUndo?: ((paths: string[]) => Promise<boolean>) | undefined;
  /** False where the handler asks for its own confirmation, as a rewind does. */
  confirmUndo?: boolean;
}

/** The end of a turn's work: each file it changed with its line counts, and Undo. */
export function CodeChangeChip({
  steps,
  onOpenFile,
  onUndo,
  confirmUndo = true,
}: CodeChangeChipProps) {
  const [state, setState] = useState<UndoState>('idle');
  const { confirm, dialog } = useConfirmAction();
  const files = codeTurnFileChanges(steps);
  if (files.length === 0) return null;

  const paths = files.map((file) => file.path);
  const undo = async () => {
    if (!onUndo) return;
    setState('working');
    try {
      setState((await onUndo(paths)) ? 'undone' : 'failed');
    } catch {
      setState('failed');
    }
  };
  const requestUndo = () => {
    if (!confirmUndo) {
      void undo();
      return;
    }
    confirm({
      title: CODE_TURN_COPY.undoTitle(paths.length),
      description: CODE_TURN_COPY.undoDescription(paths.length),
      confirmLabel: CODE_TURN_COPY.undoConfirm,
      onConfirm: undo,
    });
  };

  const shown = files.slice(0, MAX_FILES_SHOWN);
  const hidden = files.length - shown.length;
  return (
    <div className={styles['chip']} role="group" aria-label={CODE_TURN_COPY.changesLabel}>
      <ul className={styles['chipFiles']}>
        {shown.map((file) => (
          <li key={file.path} className={styles['chipFile']}>
            {onOpenFile && file.kind !== 'deleted' ? (
              <button
                type="button"
                className={styles['chipName']}
                title={file.path}
                onClick={() => onOpenFile(file.path)}
              >
                {file.path}
              </button>
            ) : (
              <span className={styles['chipName']} title={file.path}>
                {file.path}
              </span>
            )}
            {file.kind === 'deleted' ? (
              <span className={styles['chipNote']}>{CODE_TURN_COPY.deleted}</span>
            ) : (
              <span className={styles['counts']}>
                {file.added !== null && file.added > 0 && (
                  <span className={styles['added']}>{`+${file.added}`}</span>
                )}
                {file.removed !== null && file.removed > 0 && (
                  <span className={styles['removed']}>{`-${file.removed}`}</span>
                )}
              </span>
            )}
          </li>
        ))}
        {hidden > 0 && <li className={styles['chipNote']}>{CODE_TURN_COPY.moreFiles(hidden)}</li>}
      </ul>
      {onUndo && state !== 'undone' && (
        <button
          type="button"
          className={styles['chipAction']}
          disabled={state === 'working'}
          onClick={requestUndo}
        >
          {state === 'working'
            ? CODE_TURN_COPY.undoing
            : state === 'failed'
              ? CODE_TURN_COPY.undoFailed
              : CODE_TURN_COPY.undo}
        </button>
      )}
      {state === 'undone' && <span className={styles['chipNote']}>{CODE_TURN_COPY.undone}</span>}
      {dialog}
    </div>
  );
}
