import type { CSSProperties } from 'react';
import {
  lookKey,
  type CellBorderEdge,
  type CellStyle,
  type LookMerge,
  type SheetLook,
} from './workbook-styles';

const MAX_FROZEN_ROWS = 10;
const MAX_FROZEN_COLUMNS = 5;
const MAX_FROZEN_PX = 240;
const PX_PER_POINT = 4 / 3;
const INDENT_PX = 9;
const CELL_PADDING_PX = 3;
const MERGE_SCAN_FACTOR = 4;
const LIGHT_INK_BELOW_LUMINANCE = 0.179;

const SANS_FALLBACK = 'ui-sans-serif, system-ui, sans-serif';
const FONT_STACKS: readonly [RegExp, string][] = [
  [/^(arial|helvetica|liberation sans)/i, `Arial, "Liberation Sans", Helvetica, ${SANS_FALLBACK}`],
  [/^(calibri|carlito)/i, `Calibri, Carlito, ${SANS_FALLBACK}`],
  [/^(times|liberation serif|cambria|georgia)/i, '"Times New Roman", "Liberation Serif", serif'],
  [/^(courier|consolas|menlo|monaco|liberation mono)/i, '"Courier New", Consolas, monospace'],
];

export function sheetFontFamily(name: string | null): string | undefined {
  if (!name) return undefined;
  for (const [pattern, stack] of FONT_STACKS) if (pattern.test(name)) return stack;
  return `"${name}", ${SANS_FALLBACK}`;
}

export function pointsToPx(points: number): number {
  return Math.round(points * PX_PER_POINT * 100) / 100;
}

function luminance(hex: string): number {
  const linear = (channel: number) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  };
  const red = linear(Number.parseInt(hex.slice(0, 2), 16));
  const green = linear(Number.parseInt(hex.slice(2, 4), 16));
  const blue = linear(Number.parseInt(hex.slice(4, 6), 16));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** Whether text with no colour of its own reads on a fill as light or dark ink. */
export function readableInk(fill: string): 'light' | 'dark' {
  return luminance(fill) < LIGHT_INK_BELOW_LUMINANCE ? 'light' : 'dark';
}

export interface MergeSpan {
  row: number;
  column: number;
  rows: number;
  columns: number;
}

export interface MergeLayout {
  anchors: ReadonlyMap<number, MergeSpan>;
  covered: ReadonlyMap<number, MergeSpan>;
}

/** The merged ranges that fit a shown grid, without overlaps, with bounded work. */
export function layoutMerges(
  merges: readonly LookMerge[],
  rowLimit: number,
  columnLimit: number,
): MergeLayout {
  const anchors = new Map<number, MergeSpan>();
  const covered = new Map<number, MergeSpan>();
  let budget = Math.max(1, rowLimit * columnLimit) * MERGE_SCAN_FACTOR;
  for (const merge of merges) {
    if (merge.row >= rowLimit || merge.column >= columnLimit) continue;
    const rows = Math.min(merge.rows, rowLimit - merge.row);
    const columns = Math.min(merge.columns, columnLimit - merge.column);
    if (rows * columns <= 1) continue;
    budget -= rows * columns;
    if (budget < 0) break;
    const span: MergeSpan = { row: merge.row, column: merge.column, rows, columns };
    let free = true;
    for (let r = merge.row; free && r < merge.row + rows; r += 1) {
      for (let c = merge.column; c < merge.column + columns; c += 1) {
        if (anchors.has(lookKey(r, c)) || covered.has(lookKey(r, c))) {
          free = false;
          break;
        }
      }
    }
    if (!free) continue;
    anchors.set(lookKey(merge.row, merge.column), span);
    for (let r = merge.row; r < merge.row + rows; r += 1) {
      for (let c = merge.column; c < merge.column + columns; c += 1) {
        if (r !== merge.row || c !== merge.column) covered.set(lookKey(r, c), span);
      }
    }
  }
  return { anchors, covered };
}

/** The anchor cell of the merged range that holds a cell, or the cell itself. */
export function mergeAnchorOf(
  layout: MergeLayout,
  row: number,
  column: number,
): MergeSpan | { row: number; column: number; rows: 1; columns: 1 } {
  return (
    layout.covered.get(lookKey(row, column)) ??
    layout.anchors.get(lookKey(row, column)) ?? {
      row,
      column,
      rows: 1,
      columns: 1,
    }
  );
}

export function columnPx(look: SheetLook, column: number): number {
  return look.columnWidths[column] ?? look.columnWidths[look.columnWidths.length - 1] ?? 64;
}

export function rowPx(look: SheetLook, row: number): number {
  return look.rowHeights.get(row) ?? look.defaultRowHeight;
}

export interface FrozenPanes {
  rows: number;
  columns: number;
  /** Pixels from the top of the first body row to the top of each frozen row. */
  rowOffsets: readonly number[];
  /** Pixels from the left of the first grid column to the left of each frozen column. */
  columnOffsets: readonly number[];
}

/**
 * The frozen rows and columns that stay on screen. A pane taller or wider than a small
 * panel would leave no room to scroll, so panes past a bound are cut short.
 */
export function frozenPanes(look: SheetLook, rowLimit: number, columnLimit: number): FrozenPanes {
  const rowOffsets: number[] = [];
  let top = 0;
  while (
    rowOffsets.length < Math.min(look.frozenRows, rowLimit, MAX_FROZEN_ROWS) &&
    top + rowPx(look, rowOffsets.length) <= MAX_FROZEN_PX
  ) {
    rowOffsets.push(top);
    top += rowPx(look, rowOffsets.length - 1);
  }
  const columnOffsets: number[] = [];
  let left = 0;
  while (
    columnOffsets.length < Math.min(look.frozenColumns, columnLimit, MAX_FROZEN_COLUMNS) &&
    left + columnPx(look, columnOffsets.length) <= MAX_FROZEN_PX
  ) {
    columnOffsets.push(left);
    left += columnPx(look, columnOffsets.length - 1);
  }
  return { rows: rowOffsets.length, columns: columnOffsets.length, rowOffsets, columnOffsets };
}

function edgeCss(edge: CellBorderEdge): string {
  return `${edge.width}px ${edge.line} #${edge.color}`;
}

export interface CellEdges {
  top: CellBorderEdge | null;
  right: CellBorderEdge | null;
  bottom: CellBorderEdge | null;
  left: CellBorderEdge | null;
}

/**
 * The borders to draw on one cell. A border between two cells is drawn once, by the cell
 * above or to the left of it when both set one, and a merged range takes its edges from the
 * cells along its outline.
 */
export function cellEdges(
  look: SheetLook,
  layout: MergeLayout,
  row: number,
  column: number,
): CellEdges {
  const span = layout.anchors.get(lookKey(row, column)) ?? {
    row,
    column,
    rows: 1,
    columns: 1,
  };
  const styleAt = (r: number, c: number): CellStyle | undefined => {
    const index = look.cells.get(lookKey(r, c));
    return index === undefined ? undefined : look.styles[index];
  };
  const lastRow = row + span.rows - 1;
  const lastColumn = column + span.columns - 1;
  const above = row > 0 ? styleAt(row - 1, column)?.bottom : null;
  const before = column > 0 ? styleAt(row, column - 1)?.right : null;
  return {
    top: above ? null : (styleAt(row, column)?.top ?? null),
    left: before ? null : (styleAt(row, column)?.left ?? null),
    right: styleAt(row, lastColumn)?.right ?? null,
    bottom: styleAt(lastRow, column)?.bottom ?? null,
  };
}

export interface CellPaint {
  style: CSSProperties;
  /** The fill, when the cell has one, so text with no colour of its own can pick its ink. */
  fill: string | null;
  align: CellStyle['align'];
  wrap: boolean;
}

/** Inline styles for one cell, built only from validated values the reader produced. */
export function cellPaint(
  look: SheetLook,
  style: CellStyle | undefined,
  edges: CellEdges,
  hasGridlines: boolean,
): CellPaint {
  const paint: CSSProperties = {};
  const fill = style?.fill ?? null;
  if (fill) paint.backgroundColor = `#${fill}`;
  if (style?.color) paint.color = `#${style.color}`;
  if (style?.bold) paint.fontWeight = 700;
  if (style?.italic) paint.fontStyle = 'italic';
  if (style?.underline || style?.strike) {
    paint.textDecoration = [style.underline ? 'underline' : '', style.strike ? 'line-through' : '']
      .filter(Boolean)
      .join(' ');
  }
  if (style?.size && style.size !== look.font.size) paint.fontSize = pointsToPx(style.size);
  if (style?.family && style.family !== look.font.family) {
    paint.fontFamily = sheetFontFamily(style.family);
  }
  paint.verticalAlign = style?.vertical ?? 'bottom';
  if (style?.align) paint.textAlign = style.align;
  const indent = style?.indent ?? 0;
  const side = style?.align === 'right' ? 'paddingRight' : 'paddingLeft';
  if (indent > 0) paint[side] = CELL_PADDING_PX + indent * INDENT_PX;
  if (edges.top) paint.borderTop = edgeCss(edges.top);
  if (edges.left) paint.borderLeft = edgeCss(edges.left);
  if (edges.right) paint.borderRight = edgeCss(edges.right);
  if (edges.bottom) paint.borderBottom = edgeCss(edges.bottom);
  if (hasGridlines && fill) {
    if (!edges.right) paint.borderRightColor = `#${fill}`;
    if (!edges.bottom) paint.borderBottomColor = `#${fill}`;
  }
  return { style: paint, fill, align: style?.align ?? null, wrap: style?.wrap ?? false };
}

/**
 * For each text cell that can run on into the empty cells to its right, as Excel does, the
 * width in pixels it may use. A cell stops at the next cell that holds a value or begins
 * a merged range; one that reaches the last shown column runs on as far as its text goes,
 * and has an infinite width.
 */
export function spillWidths(
  rows: readonly (readonly string[])[],
  look: SheetLook,
  layout: MergeLayout,
  isNumeric: (value: string) => boolean,
  rowLimit: number,
  columnLimit: number,
): ReadonlyMap<number, number> {
  const widths = new Map<number, number>();
  for (let r = 0; r < Math.min(rowLimit, rows.length); r += 1) {
    const row = rows[r]!;
    for (let c = 0; c < columnLimit; c += 1) {
      const value = row[c] ?? '';
      if (value === '' || isNumeric(value)) continue;
      const key = lookKey(r, c);
      if (layout.anchors.has(key) || layout.covered.has(key)) continue;
      const style = look.cells.get(key);
      const cellStyle = style === undefined ? undefined : look.styles[style];
      if (cellStyle?.wrap || cellStyle?.align === 'center' || cellStyle?.align === 'right')
        continue;
      let width = columnPx(look, c);
      let reach = c + 1;
      while (reach < columnLimit) {
        const reachKey = lookKey(r, reach);
        if (
          (row[reach] ?? '') !== '' ||
          layout.anchors.has(reachKey) ||
          layout.covered.has(reachKey)
        ) {
          break;
        }
        width += columnPx(look, reach);
        reach += 1;
      }
      if (reach >= columnLimit && columnLimit > c + 1) width = Number.POSITIVE_INFINITY;
      if (width > columnPx(look, c)) widths.set(key, width);
    }
  }
  return widths;
}
