import { FileSpreadsheet } from 'lucide-react';
import React, { useCallback, useId, useMemo, useState } from 'react';
import { copyTextToClipboard } from '../../lib/clipboard';
import { cn } from '../../lib/utils';
import { ScrollEdgeCues, useScrollEdges } from '../ScrollEdgeCue';
import {
  columnLetters,
  isNumericCell,
  parseSheetGrid,
  SPREADSHEET_COLUMN_CAP,
  SPREADSHEET_ROW_CAP,
} from '../../lib/tabular';
import type { Artifact } from '../../lib/types';
import {
  cellEdges,
  cellPaint,
  columnPx,
  frozenPanes,
  layoutMerges,
  mergeAnchorOf,
  pointsToPx,
  readableInk,
  rowPx,
  sheetFontFamily,
  spillWidths,
} from '../../lib/workbook-look';
import { lookKey, type SheetLook } from '../../lib/workbook-styles';

export interface SpreadsheetSheet {
  name: string;
  content: string;
  /** The worksheet row number of the content's first line. */
  firstRow?: number;
  /** Formula text by worksheet address, such as "B4" to "=SUM(B2:B3)". */
  formulas?: ReadonlyMap<string, string>;
  /** How the worksheet looks in the file; without it the sheet is a plain grid. */
  look?: SheetLook;
}

export interface SpreadsheetArtifactProps {
  artifact: Artifact;
  /** Worksheets of a workbook, in tab order. Each has a tab, a single sheet included. */
  sheets?: readonly SpreadsheetSheet[];
  className?: string;
  /** @deprecated The renderer is always read-only; kept for API compatibility. */
  readOnly?: boolean;
}

type CellPosition = { r: number; c: number };

const FIRST_CELL: CellPosition = { r: 0, c: 0 };
const COPIED_RESET_MS = 1500;
const ROW_HEADER_PX = 40;
const COLUMN_HEADER_PX = 24;
const LIST_MARKER_PX = 14;
const LIST_SCAN_FACTOR = 4;
// Every step stays below --z-control, which the sticky column header uses to cover the body.
const SHEET_LAYER = {
  frozenColumn: 1,
  frozenRow: 3,
  frozenCorner: 5,
  rowHeader: 7,
  frozenRowHeader: 8,
} as const;

function sheetLayer(step: number): string {
  return `calc(var(--z-content) + ${step})`;
}
const EMPTY_ROWS: string[][] = [];
const EMPTY_KEYS: ReadonlySet<number> = new Set();

export function listCells(look: SheetLook | null, rowLimit: number, columnLimit: number) {
  if (!look || look.lists.length === 0) return EMPTY_KEYS;
  const keys = new Set<number>();
  let budget = Math.max(1, rowLimit * columnLimit) * LIST_SCAN_FACTOR;
  for (const range of look.lists) {
    for (let r = range.row; r < Math.min(range.row + range.rows, rowLimit); r += 1) {
      for (let c = range.column; c < Math.min(range.column + range.columns, columnLimit); c += 1) {
        budget -= 1;
        if (budget < 0) return keys;
        keys.add(lookKey(r, c));
      }
    }
  }
  return keys;
}

const ARROW_STEPS: Record<string, [number, number] | undefined> = {
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
};

function SheetTabs({
  sheets,
  activeIndex,
  onSelect,
}: {
  sheets: readonly SpreadsheetSheet[];
  activeIndex: number;
  onSelect: (index: number) => void;
}) {
  return (
    <div
      role="tablist"
      aria-label="Worksheets"
      className="flex shrink-0 items-center gap-1 overflow-x-auto border-t border-border px-2 py-1"
      data-testid="spreadsheet-sheet-tabs"
    >
      {sheets.map((sheet, index) => (
        <button
          key={`${sheet.name}-${index}`}
          type="button"
          role="tab"
          aria-selected={index === activeIndex}
          onClick={() => onSelect(index)}
          className={cn(
            'min-h-7 shrink-0 rounded-md px-3 text-xs transition-colors motion-reduce:transition-none pointer-coarse:min-h-11',
            'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
            index === activeIndex
              ? 'bg-muted font-medium text-foreground'
              : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground',
          )}
        >
          {sheet.name}
        </button>
      ))}
    </div>
  );
}

function truncationNote(shownRows: number, totalRows: number, shownColumns: number, total: number) {
  const parts: string[] = [];
  if (totalRows > shownRows) parts.push(`Showing first ${shownRows} of ${totalRows} rows.`);
  if (total > shownColumns) parts.push(`Showing first ${shownColumns} of ${total} columns.`);
  if (parts.length === 0) return null;
  return `${parts.join(' ')} Download the file for the full data.`;
}

/**
 * A read-only worksheet: lettered columns, numbered rows, one selected cell whose
 * formula or value shows in the formula bar, and a tab per worksheet.
 */
export function SpreadsheetArtifact({ artifact, sheets, className }: SpreadsheetArtifactProps) {
  const idBase = useId();
  const [sheetIndex, setSheetIndex] = useState(0);
  const workbookSheets = sheets && sheets.length > 0 ? sheets : null;
  const activeIndex = workbookSheets ? Math.min(sheetIndex, workbookSheets.length - 1) : 0;
  const activeSheet = workbookSheets?.[activeIndex] ?? null;
  const content = activeSheet ? activeSheet.content : artifact.content;
  const firstRow = activeSheet?.firstRow ?? 1;
  const formulas = activeSheet?.formulas;
  const look = activeSheet?.look ?? null;
  const grid = useMemo(() => parseSheetGrid(content), [content]);

  const { ref: scrollRef, edges: scrollEdges } = useScrollEdges<HTMLDivElement>();
  const [selected, setSelected] = useState<CellPosition | null>(FIRST_CELL);
  const [copiedCell, setCopiedCell] = useState(false);

  const selectSheet = useCallback((index: number) => {
    setSheetIndex(index);
    setSelected(FIRST_CELL);
  }, []);

  const totalRows = grid ? Math.max(grid.rows.length, look?.rows ?? 0) : 0;
  const totalColumns = grid ? Math.max(grid.width, look?.columns ?? 0) : 0;
  const shownRows = useMemo(() => {
    if (!grid) return EMPTY_ROWS;
    const rows = grid.rows.slice(0, SPREADSHEET_ROW_CAP);
    const drawn = Math.min(totalRows, SPREADSHEET_ROW_CAP);
    while (rows.length < drawn) rows.push([]);
    return rows;
  }, [grid, totalRows]);
  const shownWidth = Math.min(totalColumns, SPREADSHEET_COLUMN_CAP);
  const choiceCells = useMemo(
    () => listCells(look, shownRows.length, shownWidth),
    [look, shownRows.length, shownWidth],
  );
  const listHintId = `${idBase}-list-hint`;
  const layout = useMemo(() => {
    if (!look) return null;
    const merges = layoutMerges(look.merges, shownRows.length, shownWidth);
    let tableWidth = ROW_HEADER_PX;
    for (let column = 0; column < shownWidth; column += 1) tableWidth += columnPx(look, column);
    return {
      merges,
      frozen: frozenPanes(look, shownRows.length, shownWidth),
      spill: spillWidths(shownRows, look, merges, isNumericCell, shownRows.length, shownWidth),
      tableWidth,
    };
  }, [look, shownRows, shownWidth]);
  const note = grid ? truncationNote(shownRows.length, totalRows, shownWidth, totalColumns) : null;

  const activeCell =
    selected && selected.r < shownRows.length && selected.c < shownWidth ? selected : null;
  const activeAddress = activeCell
    ? `${columnLetters(activeCell.c)}${firstRow + activeCell.r}`
    : '';
  const activeValue = activeCell ? (shownRows[activeCell.r]?.[activeCell.c] ?? '') : '';
  const activeContents = activeCell ? (formulas?.get(activeAddress) ?? activeValue) : '';
  const cellId = (cell: CellPosition) => `${idBase}-cell-${cell.r}-${cell.c}`;

  const copySelected = useCallback(async () => {
    if (!activeCell) return;
    // The shared helper falls back to a selection copy and tells the user when both fail.
    if (await copyTextToClipboard(activeValue)) {
      setCopiedCell(true);
      setTimeout(() => setCopiedCell(false), COPIED_RESET_MS);
    } else {
      setCopiedCell(false);
    }
  }, [activeCell, activeValue]);

  const moveSelection = useCallback(
    (rowStep: number, columnStep: number, toEdge: boolean) => {
      const lastRow = shownRows.length - 1;
      const lastColumn = shownWidth - 1;
      if (lastRow < 0 || lastColumn < 0) return;
      setSelected((prev) => {
        if (!prev) return FIRST_CELL;
        const merged = layout ? mergeAnchorOf(layout.merges, prev.r, prev.c) : null;
        const fromRow = merged && rowStep > 0 ? merged.row + merged.rows - 1 : prev.r;
        const fromColumn = merged && columnStep > 0 ? merged.column + merged.columns - 1 : prev.c;
        const r = toEdge && rowStep !== 0 ? (rowStep > 0 ? lastRow : 0) : fromRow + rowStep;
        const c =
          toEdge && columnStep !== 0 ? (columnStep > 0 ? lastColumn : 0) : fromColumn + columnStep;
        const target = {
          r: Math.max(0, Math.min(lastRow, r)),
          c: Math.max(0, Math.min(lastColumn, c)),
        };
        const anchor = layout ? mergeAnchorOf(layout.merges, target.r, target.c) : null;
        return anchor ? { r: anchor.row, c: anchor.column } : target;
      });
    },
    [layout, shownRows.length, shownWidth],
  );

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === 'Escape') {
        setSelected(null);
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'c' && activeCell) {
        e.preventDefault();
        void copySelected();
        return;
      }
      const toEdge = e.metaKey || e.ctrlKey;
      const step = ARROW_STEPS[e.key];
      if (step) {
        e.preventDefault();
        moveSelection(step[0], step[1], toEdge);
        return;
      }
      if (e.key === 'Home' || e.key === 'End') {
        e.preventDefault();
        moveSelection(toEdge ? (e.key === 'Home' ? -1 : 1) : 0, e.key === 'Home' ? -1 : 1, true);
      }
    },
    [activeCell, copySelected, moveSelection],
  );

  if (!grid) {
    return (
      <div
        className={cn('flex flex-col overflow-hidden rounded-lg border bg-background', className)}
        data-testid="spreadsheet-artifact-fallback"
      >
        <div className="flex items-center gap-2 border-b px-3 py-2 text-muted-foreground">
          <FileSpreadsheet className="h-3.5 w-3.5" aria-hidden="true" />
          <span className="text-xs">
            This content couldn&apos;t be parsed as a table, showing it as text.
          </span>
        </div>
        <pre className="max-h-[400px] overflow-auto whitespace-pre-wrap break-words p-3 text-xs text-foreground">
          {content}
        </pre>
        {workbookSheets && (
          <SheetTabs sheets={workbookSheets} activeIndex={activeIndex} onSelect={selectSheet} />
        )}
      </div>
    );
  }

  const columns = Array.from({ length: shownWidth }, (_, index) => index);

  return (
    <div
      className={cn(
        'flex h-full flex-col overflow-hidden rounded-lg border bg-background',
        className,
      )}
      data-testid="spreadsheet-artifact"
    >
      <div
        className="flex h-9 shrink-0 items-center gap-2 border-b border-border px-2 text-xs"
        data-testid="spreadsheet-formula-bar"
      >
        <output
          className="w-14 shrink-0 truncate font-mono text-muted-foreground tabular-nums"
          aria-label="Selected cell"
          data-testid="spreadsheet-cell-address"
        >
          {activeAddress}
        </output>
        <span className="shrink-0 italic text-muted-foreground" aria-hidden="true">
          fx
        </span>
        <output
          className="min-w-0 flex-1 truncate text-foreground"
          aria-label="Cell contents"
          data-testid="spreadsheet-cell-contents"
        >
          {activeContents}
        </output>
        <span className="shrink-0 text-caption text-muted-foreground" aria-live="polite">
          {copiedCell ? 'Cell copied' : ''}
        </span>
      </div>

      <div className="relative flex min-h-0 flex-1 flex-col">
        <div
          ref={scrollRef}
          className={cn(
            'relative min-h-0 flex-1 overflow-auto',
            look ? 'bg-[var(--plate-fill)] text-[color:var(--plate-on-fill)]' : 'bg-background',
          )}
          data-testid={look ? 'spreadsheet-styled-sheet' : undefined}
        >
          <table
            role="grid"
            tabIndex={0}
            onKeyDown={handleKeyDown}
            aria-label={artifact.title || 'Spreadsheet'}
            aria-activedescendant={activeCell ? cellId(activeCell) : undefined}
            className={cn(
              'border-separate border-spacing-0 text-xs outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring',
              look && 'table-fixed',
            )}
            style={
              look && layout
                ? {
                    width: layout.tableWidth,
                    fontSize: pointsToPx(look.font.size),
                    fontFamily: sheetFontFamily(look.font.family),
                    lineHeight: 1.2,
                  }
                : undefined
            }
            data-testid="spreadsheet-table"
          >
            {look && (
              <colgroup>
                <col style={{ width: ROW_HEADER_PX }} />
                {columns.map((column) => (
                  <col key={column} style={{ width: columnPx(look, column) }} />
                ))}
              </colgroup>
            )}
            <thead className="sticky top-0 z-[var(--z-control)]">
              <tr role="row">
                <td
                  aria-hidden="true"
                  className="sticky start-0 z-[var(--z-control)] w-10 min-w-10 border-b border-e border-border bg-muted"
                />
                {columns.map((column) => (
                  <th
                    key={column}
                    role="columnheader"
                    scope="col"
                    className={cn(
                      'h-6 border-b border-e border-border bg-muted px-2 text-center font-normal text-muted-foreground select-none',
                      !look && 'min-w-20',
                      activeCell?.c === column &&
                        (look
                          ? 'bg-border text-foreground'
                          : 'bg-muted-foreground/15 text-foreground'),
                    )}
                    style={
                      layout && column < layout.frozen.columns
                        ? {
                            position: 'sticky',
                            left: ROW_HEADER_PX + (layout.frozen.columnOffsets[column] ?? 0),
                            zIndex: sheetLayer(SHEET_LAYER.frozenColumn),
                          }
                        : undefined
                    }
                  >
                    {columnLetters(column)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {shownRows.map((row, rowIndex) => (
                <tr key={rowIndex} role="row">
                  <th
                    role="rowheader"
                    scope="row"
                    className={cn(
                      'sticky start-0 border-b border-e border-border bg-muted px-1 text-center font-normal tabular-nums text-muted-foreground select-none',
                      !look && 'h-6',
                      activeCell?.r === rowIndex &&
                        (look
                          ? 'bg-border text-foreground'
                          : 'bg-muted-foreground/15 text-foreground'),
                    )}
                    style={
                      look
                        ? {
                            height: rowPx(look, rowIndex),
                            zIndex: sheetLayer(SHEET_LAYER.rowHeader),
                            ...(layout && rowIndex < layout.frozen.rows
                              ? {
                                  zIndex: sheetLayer(SHEET_LAYER.frozenRowHeader),
                                  top: COLUMN_HEADER_PX + (layout.frozen.rowOffsets[rowIndex] ?? 0),
                                }
                              : null),
                          }
                        : undefined
                    }
                  >
                    {firstRow + rowIndex}
                  </th>
                  {columns.map((column) => {
                    const value = row[column] ?? '';
                    const isSelected = activeCell?.r === rowIndex && activeCell.c === column;
                    if (!look || !layout) {
                      return (
                        <td
                          key={column}
                          id={cellId({ r: rowIndex, c: column })}
                          role="gridcell"
                          aria-selected={isSelected || undefined}
                          onClick={() => setSelected({ r: rowIndex, c: column })}
                          className={cn(
                            'h-6 max-w-80 cursor-default truncate whitespace-nowrap border-b border-e border-border px-2 text-foreground',
                            isNumericCell(value) && 'text-end tabular-nums',
                            isSelected && 'outline outline-2 -outline-offset-2 outline-primary',
                          )}
                        >
                          {value}
                        </td>
                      );
                    }
                    const key = lookKey(rowIndex, column);
                    if (layout.merges.covered.has(key)) return null;
                    const span = layout.merges.anchors.get(key);
                    const styleIndex = look.cells.get(key);
                    const style = styleIndex === undefined ? undefined : look.styles[styleIndex];
                    const paint = cellPaint(
                      look,
                      style,
                      cellEdges(look, layout.merges, rowIndex, column),
                      look.gridlines,
                    );
                    const spill = layout.spill.get(key);
                    const frozenRow = rowIndex < layout.frozen.rows;
                    const frozenColumn = column < layout.frozen.columns;
                    const sticky: React.CSSProperties = {};
                    if (frozenRow || frozenColumn) {
                      sticky.position = 'sticky';
                      sticky.zIndex = sheetLayer(
                        (frozenRow && frozenColumn
                          ? SHEET_LAYER.frozenCorner
                          : frozenRow
                            ? SHEET_LAYER.frozenRow
                            : SHEET_LAYER.frozenColumn) + (spill ? 1 : 0),
                      );
                      if (frozenRow) {
                        sticky.top = COLUMN_HEADER_PX + (layout.frozen.rowOffsets[rowIndex] ?? 0);
                      }
                      if (frozenColumn) {
                        sticky.left = ROW_HEADER_PX + (layout.frozen.columnOffsets[column] ?? 0);
                      }
                    }
                    const numeric = isNumericCell(value);
                    const light = paint.fill !== null && readableInk(paint.fill) === 'light';
                    const choices = choiceCells.has(key);
                    const endPadding = paint.style.paddingRight;
                    return (
                      <td
                        key={column}
                        id={cellId({ r: rowIndex, c: column })}
                        role="gridcell"
                        aria-selected={isSelected || undefined}
                        aria-describedby={choices ? listHintId : undefined}
                        colSpan={span?.columns}
                        rowSpan={span?.rows}
                        onClick={() => setSelected({ r: rowIndex, c: column })}
                        className={cn(
                          'cursor-default px-[3px]',
                          spill
                            ? 'relative z-[var(--z-content)] overflow-visible'
                            : 'overflow-hidden',
                          choices && 'relative',
                          paint.wrap ? 'whitespace-pre-wrap break-words' : 'whitespace-nowrap',
                          look.gridlines && 'border-b border-r border-[color:var(--plate-rule)]',
                          (frozenRow || frozenColumn) && 'bg-[var(--plate-fill)]',
                          light && 'text-[color:var(--plate-on-fill-inverse)]',
                          !paint.align && numeric && 'text-end tabular-nums',
                          isSelected && 'outline outline-2 -outline-offset-2 outline-primary',
                        )}
                        style={{
                          ...paint.style,
                          ...(choices
                            ? {
                                paddingRight:
                                  (typeof endPadding === 'number' ? endPadding : 3) +
                                  LIST_MARKER_PX,
                              }
                            : null),
                          ...sticky,
                          ...(span && span.rows > 1 ? null : { height: rowPx(look, rowIndex) }),
                        }}
                      >
                        {spill ? (
                          <span
                            className="block overflow-hidden whitespace-nowrap"
                            style={{ width: Number.isFinite(spill) ? spill : 'max-content' }}
                          >
                            {value}
                          </span>
                        ) : paint.wrap && look.rowHeights.has(rowIndex) ? (
                          <span
                            className="block overflow-hidden"
                            style={{ maxHeight: rowPx(look, rowIndex) }}
                          >
                            {value}
                          </span>
                        ) : (
                          value
                        )}
                        {choices && (
                          <span
                            aria-hidden="true"
                            className="pointer-events-none absolute inset-y-0 right-0 flex w-3.5 items-center justify-center opacity-60 select-none"
                            data-testid="spreadsheet-list-marker"
                          >
                            ▾
                          </span>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
          {choiceCells.size > 0 && (
            <span id={listHintId} className="sr-only">
              Has a list of choices
            </span>
          )}
        </div>
        {look ? null : <ScrollEdgeCues edges={scrollEdges} />}
      </div>

      {note && (
        <div
          className="shrink-0 border-t border-border px-3 py-1.5 text-caption text-muted-foreground"
          data-testid="spreadsheet-truncation-note"
        >
          {note}
        </div>
      )}

      {workbookSheets && (
        <SheetTabs sheets={workbookSheets} activeIndex={activeIndex} onSelect={selectSheet} />
      )}
    </div>
  );
}
