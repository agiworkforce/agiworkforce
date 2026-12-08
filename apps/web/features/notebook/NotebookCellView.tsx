'use client';

import { KeyboardEvent, useId } from 'react';
import { Play, Trash2 } from 'lucide-react';
import { Spinner } from '@agiworkforce/ui';
import { NOTEBOOK_CELL_LANGUAGES, type NotebookCellOutput } from '@agiworkforce/types';
import { MarkdownContent } from '@agiworkforce/unified-chat';
import { sanitizeNotebookOutputHTML } from '@shared/utils/html-sanitizer';
import type { NotebookCell, NotebookCellKind } from './hooks/useNotebookCells';
import styles from './NotebookPanel.module.css';

function CellOutput({ output }: { output: NotebookCellOutput }) {
  if (output.kind === 'image') {
    return (
      <img
        className={styles['outputImage']}
        src={`data:image/png;base64,${output.data}`}
        alt="Cell output"
      />
    );
  }
  if (output.kind === 'html') {
    return (
      <div
        className={styles['outputTable']}
        // llm-guardrail-allow: a sandbox DataFrame repr, sanitized before it reaches the DOM.
        // eslint-disable-next-line no-restricted-syntax -- WEB-37: the repr passes sanitizeNotebookOutputHTML first
        dangerouslySetInnerHTML={{ __html: sanitizeNotebookOutputHTML(output.data) }}
      />
    );
  }
  return (
    <pre className={output.kind === 'error' ? styles['outputError'] : styles['outputStream']}>
      {output.data}
    </pre>
  );
}

export interface NotebookCellViewProps {
  cell: NotebookCell;
  index: number;
  canRemove: boolean;
  disabled: boolean;
  runDisabled?: boolean;
  registerTextarea: (cellId: string, element: HTMLTextAreaElement | null) => void;
  onChangeCode: (cellId: string, code: string) => void;
  onChangeLanguage: (cellId: string, language: NotebookCell['language']) => void;
  onChangeKind: (cellId: string, kind: NotebookCellKind) => void;
  onRun: (cellId: string) => void;
  onRunAndAdvance: (cellId: string) => void;
  onRemove: (cellId: string) => void;
}

export function NotebookCellView({
  cell,
  index,
  canRemove,
  disabled,
  runDisabled = disabled,
  registerTextarea,
  onChangeCode,
  onChangeLanguage,
  onChangeKind,
  onRun,
  onRunAndAdvance,
  onRemove,
}: NotebookCellViewProps) {
  const languageFieldId = useId();
  const codeFieldId = useId();
  const kindFieldId = useId();
  const isMarkdown = cell.kind === 'markdown';

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key !== 'Enter' || isMarkdown) return;
    if (event.shiftKey) {
      event.preventDefault();
      if (runDisabled) return;
      onRunAndAdvance(cell.id);
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      event.preventDefault();
      if (runDisabled) return;
      onRun(cell.id);
    }
  }

  return (
    <div className={styles['cell']} data-cell-status={cell.status} data-cell-kind={cell.kind}>
      <div className={styles['cellHeader']}>
        <span className={styles['cellIndex']}>{isMarkdown ? 'md' : `[${index + 1}]`}</span>
        <label className={styles['srOnly']} htmlFor={kindFieldId}>
          Cell type
        </label>
        <select
          id={kindFieldId}
          className={styles['languageSelect']}
          value={cell.kind}
          disabled={disabled}
          onChange={(event) => onChangeKind(cell.id, event.target.value as NotebookCellKind)}
        >
          <option value="code">code</option>
          <option value="markdown">markdown</option>
        </select>
        {!isMarkdown && (
          <>
            <label className={styles['srOnly']} htmlFor={languageFieldId}>
              Cell language
            </label>
            <select
              id={languageFieldId}
              className={styles['languageSelect']}
              value={cell.language}
              disabled={disabled}
              onChange={(event) =>
                onChangeLanguage(cell.id, event.target.value as NotebookCell['language'])
              }
            >
              {NOTEBOOK_CELL_LANGUAGES.map((language) => (
                <option key={language} value={language}>
                  {language}
                </option>
              ))}
            </select>
          </>
        )}
        <div className={styles['cellActions']}>
          {!isMarkdown && (
            <button
              type="button"
              className={styles['iconButton']}
              aria-label={`Run cell ${index + 1}`}
              disabled={runDisabled || !cell.code.trim()}
              onClick={() => onRun(cell.id)}
            >
              {cell.status === 'running' ? <Spinner size="sm" /> : <Play size={13} />}
            </button>
          )}
          {canRemove && (
            <button
              type="button"
              className={styles['iconButton']}
              aria-label={`Delete cell ${index + 1}`}
              disabled={disabled}
              onClick={() => onRemove(cell.id)}
            >
              <Trash2 size={13} />
            </button>
          )}
        </div>
      </div>
      <label className={styles['srOnly']} htmlFor={codeFieldId}>
        Cell {index + 1} {isMarkdown ? 'notes' : 'code'}
      </label>
      <textarea
        id={codeFieldId}
        ref={(element) => registerTextarea(cell.id, element)}
        className={styles['cellCode']}
        value={cell.code}
        disabled={disabled}
        spellCheck={isMarkdown}
        placeholder={
          isMarkdown
            ? 'Markdown notes. This cell is never executed.'
            : 'Shift+Enter to run and add a cell, Cmd/Ctrl+Enter to run in place'
        }
        onChange={(event) => onChangeCode(cell.id, event.target.value)}
        onKeyDown={handleKeyDown}
      />
      {isMarkdown && cell.code.trim() && (
        <div className={styles['cellNotes']}>
          <MarkdownContent content={cell.code} />
        </div>
      )}
      {cell.outputs.length > 0 && (
        <div className={styles['cellOutputs']} aria-live="polite">
          {cell.outputs.map((output, outputIndex) => (
            <CellOutput key={`${cell.id}-${outputIndex}`} output={output} />
          ))}
        </div>
      )}
      {cell.error &&
        !cell.outputs.some((output) => output.kind === 'error' && output.data === cell.error) && (
          <div className={styles['outputError']} role="alert">
            {cell.error}
          </div>
        )}
    </div>
  );
}
