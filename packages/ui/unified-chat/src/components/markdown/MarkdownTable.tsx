import React, { useCallback, useEffect, useRef, useState } from 'react';
import { Check, Copy, Download, Maximize2, X } from 'lucide-react';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  useUiTranslation,
} from '@agiworkforce/ui';
import { toCsv, toTsv, type TabularData } from '../../lib/tabular';
import { cn } from '../../lib/utils';
import { ScrollEdgeCues, useScrollEdges } from '../ScrollEdgeCue';
import { downloadTextFile } from './downloadTextFile';

type CopyState = 'idle' | 'copied' | 'failed';

const TABLE_CLASS = 'w-full border-collapse text-sm [&_tbody>tr:last-child>td]:border-b-0';

const EXPANDED_TABLE_CLASS = cn(
  TABLE_CLASS,
  '[&_th]:sticky [&_th]:top-0 [&_th]:z-[var(--z-content-raised)] [&_th]:bg-background',
);

const ACTION_BUTTON_CLASS =
  'h-8 w-8 p-0 text-[var(--chat-text-muted)] hover:bg-[var(--chat-surface-hover)] hover:text-[var(--chat-text-primary)] [@media(pointer:coarse)]:h-11 [@media(pointer:coarse)]:w-11';

export function TableActionButton({
  label,
  onClick,
  children,
}: {
  label: string;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={ACTION_BUTTON_CLASS}
    >
      {children}
    </Button>
  );
}

function readTableData(table: HTMLTableElement): TabularData {
  const lines = Array.from(table.rows, (row) =>
    Array.from(row.cells, (cell) => (cell.textContent ?? '').trim()),
  );
  const columns = lines[0] ?? [];
  return {
    columns,
    rows: lines.slice(1),
    numericColumns: columns.map(() => false),
    source: 'delimited',
    delimiter: ',',
  };
}

function TableActions({
  onCopy,
  onDownload,
  copyState,
  children,
}: {
  onCopy: () => void;
  onDownload: () => void;
  copyState: CopyState;
  children?: React.ReactNode;
}) {
  const { t } = useUiTranslation('chat');
  const copyLabel =
    copyState === 'copied'
      ? t('markdownTable.copied', 'Table copied')
      : copyState === 'failed'
        ? t('markdownTable.copyFailed', 'Copy failed, clipboard unavailable')
        : t('markdownTable.copy', 'Copy table');
  return (
    <div className="flex items-center gap-1">
      {copyState === 'failed' && (
        <span role="status" className="px-1 text-xs text-[var(--chat-destructive-text)]">
          {copyLabel}
        </span>
      )}
      <TableActionButton label={copyLabel} onClick={onCopy}>
        {copyState === 'copied' ? (
          <Check className="h-4 w-4" aria-hidden="true" />
        ) : (
          <Copy className="h-4 w-4" aria-hidden="true" />
        )}
      </TableActionButton>
      <TableActionButton
        label={t('markdownTable.download', 'Download as CSV')}
        onClick={onDownload}
      >
        <Download className="h-4 w-4" aria-hidden="true" />
      </TableActionButton>
      {children}
    </div>
  );
}

export function MarkdownTable({
  children,
  actions,
  text,
  onDownload,
}: {
  children?: React.ReactNode;
  actions?: React.ReactNode;
  /** What Copy gives when the table was drawn from text that says it exactly. */
  text?: string;
  onDownload?: () => void;
}) {
  const { t } = useUiTranslation('chat');
  const tableRef = useRef<HTMLTableElement>(null);
  const { ref: scrollRef, edges } = useScrollEdges<HTMLDivElement>();
  const [expanded, setExpanded] = useState(false);
  const [copyState, setCopyState] = useState<CopyState>('idle');
  const resetTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current) clearTimeout(resetTimer.current);
    },
    [],
  );

  const handleCopy = useCallback(async () => {
    const table = tableRef.current;
    if (!table) return;
    if (resetTimer.current) clearTimeout(resetTimer.current);
    try {
      await navigator.clipboard.writeText(text ?? toTsv(readTableData(table)));
      setCopyState('copied');
      resetTimer.current = setTimeout(() => setCopyState('idle'), 2000);
    } catch {
      setCopyState('failed');
      resetTimer.current = setTimeout(() => setCopyState('idle'), 4000);
    }
  }, [text]);

  const handleDownload = useCallback(() => {
    const table = tableRef.current;
    if (!table) return;
    downloadTextFile(toCsv(readTableData(table)), 'table.csv', 'text/csv;charset=utf-8');
  }, []);

  const tableLabel = t('markdownTable.label', 'Table');
  const expandLabel = t('markdownTable.expand', 'Expand table');

  return (
    <div className="group/table relative mt-1 mb-3">
      <div
        data-markdown-table-actions=""
        className="flex justify-end rounded-md bg-[var(--chat-bg)] [@media(hover:hover)]:absolute [@media(hover:hover)]:bottom-full [@media(hover:hover)]:end-0 [@media(hover:hover)]:z-[var(--z-content-sticky)] pointer-events-none opacity-0 transition-opacity group-focus-within/table:pointer-events-auto group-focus-within/table:opacity-100 group-hover/table:pointer-events-auto group-hover/table:opacity-100 [@media(hover:none)]:pointer-events-auto motion-reduce:transition-none [@media(hover:none)]:opacity-100"
      >
        <TableActions
          onCopy={handleCopy}
          onDownload={onDownload ?? handleDownload}
          copyState={copyState}
        >
          {actions}
          <TableActionButton label={expandLabel} onClick={() => setExpanded(true)}>
            <Maximize2 className="h-4 w-4" aria-hidden="true" />
          </TableActionButton>
        </TableActions>
      </div>
      <div className="relative">
        <div
          ref={scrollRef}
          data-markdown-table-scroll=""
          className="max-w-full overflow-x-auto overscroll-x-contain focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--chat-focus-ring)]"
          role="region"
          aria-label={tableLabel}
          tabIndex={0}
        >
          <table ref={tableRef} className={TABLE_CLASS}>
            {children}
          </table>
        </div>
        <ScrollEdgeCues edges={edges} />
      </div>
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent
          hideCloseButton
          disableAnimation
          aria-describedby={undefined}
          className="inset-4 flex w-auto max-h-none translate-x-0 translate-y-0 flex-col gap-0 overflow-hidden bg-background p-0 backdrop-blur-none"
        >
          <div className="flex items-center justify-between gap-2 border-b border-border py-2 ps-4 pe-2">
            <DialogTitle className="text-sm font-semibold">{tableLabel}</DialogTitle>
            <TableActions onCopy={handleCopy} onDownload={handleDownload} copyState={copyState}>
              <DialogClose asChild>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label={t('markdownTable.close', 'Close expanded table')}
                  title={t('markdownTable.close', 'Close expanded table')}
                  className={ACTION_BUTTON_CLASS}
                >
                  <X className="h-4 w-4" aria-hidden="true" />
                </Button>
              </DialogClose>
            </TableActions>
          </div>
          <div
            className="min-h-0 flex-1 overflow-auto overscroll-contain px-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--chat-focus-ring)]"
            role="region"
            aria-label={tableLabel}
            tabIndex={0}
          >
            <table className={EXPANDED_TABLE_CLASS}>{children}</table>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
