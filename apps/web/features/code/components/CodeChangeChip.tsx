'use client';

import { useId, useState } from 'react';
import { useConfirmAction } from '@agiworkforce/ui';
import { CLOUD_CODE_CHANGE_VERBS, type CloudCodeAgentStep } from '@agiworkforce/types';
import {
  codeTurnFileChanges,
  workspacePathKey,
  type CodeTurnFileChange,
} from '../code-turn-changes';
import { CODE_TURN_COPY } from '../code-turn-copy';
import { DiffBody } from './CodeDiffFile';
import { FoldChevron, LineCounts } from './CodeTurnSteps';
import styles from '../CodeTurn.module.css';

const MAX_FILES_SHOWN = 8;

type UndoState = 'idle' | 'working' | 'undone' | 'failed';

export interface CodeChangeChipProps {
  steps: readonly Pick<CloudCodeAgentStep, 'change'>[];
  /** Opens a file the turn wrote; absent where the surface has nothing to open it in. */
  onOpenFile?: ((path: string) => void) | undefined;
  /**
   * Puts the turn's files back; resolves true when it did. Absent where the
   * session has nothing to put them back to, and then no Undo is offered.
   */
  onUndo?: ((paths: string[]) => Promise<boolean>) | undefined;
  /** False where the handler asks for its own confirmation, as a rewind does. */
  confirmUndo?: boolean | undefined;
  /**
   * What Undo puts a file back to: `commit` for a session with a repository, or
   * `checkpoint`, how the file stood before this turn, which needs every file of
   * the turn to have been kept.
   */
  undoBasis?: 'commit' | 'checkpoint' | undefined;
  /** Files a later turn changed again; undoing this turn loses that change too. */
  laterEdits?: readonly string[] | undefined;
}

/** One changed file. It opens in the page's file pane, or in place where there is none. */
function FileRow({
  file,
  onOpenFile,
}: {
  file: CodeTurnFileChange;
  onOpenFile?: ((path: string) => void) | undefined;
}) {
  const [open, setOpen] = useState(false);
  const diffId = useId();
  const opensPane = onOpenFile !== undefined && file.kind !== 'deleted';
  const line = (
    <>
      <span className={styles['fileVerb']}>{CLOUD_CODE_CHANGE_VERBS[file.kind]}</span>
      <span className={styles['object']} title={file.path}>
        <bdi>{file.path}</bdi>
      </span>
      <span className={styles['result']}>
        <LineCounts added={file.added ?? 0} removed={file.removed ?? 0} />
      </span>
    </>
  );
  if (opensPane) {
    return (
      <li>
        <button type="button" className={styles['file']} onClick={() => onOpenFile(file.path)}>
          {line}
        </button>
      </li>
    );
  }
  if (file.diff === '') {
    return (
      <li>
        <span className={styles['file']}>{line}</span>
      </li>
    );
  }
  return (
    <li>
      <button
        type="button"
        className={styles['file']}
        aria-expanded={open}
        aria-controls={open ? diffId : undefined}
        onClick={() => setOpen((shown) => !shown)}
      >
        {line}
        <FoldChevron open={open} />
      </button>
      {open && (
        <div id={diffId} className={styles['fileDiff']}>
          <DiffBody body={file.diff} />
        </div>
      )}
    </li>
  );
}

/** The end of a turn's work: each file it changed with its line counts, and Undo. */
export function CodeChangeChip({
  steps,
  onOpenFile,
  onUndo,
  confirmUndo = true,
  undoBasis = 'commit',
  laterEdits = [],
}: CodeChangeChipProps) {
  const [state, setState] = useState<UndoState>('idle');
  const [showAll, setShowAll] = useState(false);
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
    if (undoBasis === 'checkpoint') {
      const later = new Set(laterEdits.map(workspacePathKey));
      confirm({
        title: CODE_TURN_COPY.undoCheckpointTitle(paths),
        description: CODE_TURN_COPY.undoCheckpointDescription(
          paths,
          paths.filter((path) => later.has(workspacePathKey(path))),
        ),
        confirmLabel: CODE_TURN_COPY.undoConfirm,
        onConfirm: undo,
      });
      return;
    }
    confirm({
      title: CODE_TURN_COPY.undoTitle(paths.length),
      description: CODE_TURN_COPY.undoDescription(paths.length),
      confirmLabel: CODE_TURN_COPY.undoConfirm,
      onConfirm: undo,
    });
  };
  const canUndo =
    onUndo !== undefined && (undoBasis === 'commit' || files.every((file) => file.undoable));

  const shown = showAll ? files : files.slice(0, MAX_FILES_SHOWN);
  const hidden = files.length - shown.length;
  const total = (count: (file: CodeTurnFileChange) => number | null) =>
    files.reduce((sum, file) => sum + (count(file) ?? 0), 0);
  return (
    <div className={styles['card']} role="group" aria-label={CODE_TURN_COPY.changesLabel}>
      <div className={styles['cardHead']}>
        <span className={styles['cardTitle']}>{CODE_TURN_COPY.changedFiles(files.length)}</span>
        {files.length > 1 && (
          <LineCounts added={total((file) => file.added)} removed={total((file) => file.removed)} />
        )}
        {canUndo && state !== 'undone' && (
          <button
            type="button"
            className={styles['cardAction']}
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
        <span role="status" className={styles['cardNote']}>
          {state === 'undone' ? CODE_TURN_COPY.undone : ''}
        </span>
      </div>
      <ul className={styles['files']}>
        {shown.map((file) => (
          <FileRow key={file.path} file={file} onOpenFile={onOpenFile} />
        ))}
      </ul>
      {hidden > 0 && (
        <button type="button" className={styles['moreButton']} onClick={() => setShowAll(true)}>
          {CODE_TURN_COPY.moreFiles(hidden)}
        </button>
      )}
      {dialog}
    </div>
  );
}
