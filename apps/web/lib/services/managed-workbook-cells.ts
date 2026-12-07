import 'server-only';

import { MAX_GENERATED_FILE_BYTES } from '@/lib/server/generated-file-persist';

import {
  evaluateFormula,
  type CellOperand,
  type FormulaValue,
  type FormulaWorkbook,
} from './managed-workbook-formulas';

export interface ColumnFormat {
  column: string;
  format: string;
}

export type WrittenCell =
  | { kind: 'empty' }
  | { kind: 'text'; text: string }
  | { kind: 'number'; value: number; format: string | null }
  | {
      kind: 'formula';
      formula: string;
      value: FormulaValue | null;
      format: string | null;
    };

const CANONICAL_DECIMAL = /^-?(0|[1-9]\d*)(\.\d+)?$/;
const PERCENT = /^(-?(?:0|[1-9]\d*)(?:\.(\d+))?)%$/;
const CURRENCY = /^(-)?([$€£₹])((?:0|[1-9]\d{0,2}(?:,\d{3})+|[1-9]\d*))(?:\.(\d+))?$/;
const ISO_DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MAX_EXACT_SIGNIFICANT_DIGITS = 15;
const MAX_GENERAL_FORMAT_DIGITS = 11;
const MAX_FORMAT_CODE_LENGTH = 64;
const DATE_FORMAT = 'yyyy-mm-dd';
const UNIX_EPOCH_SERIAL = 25_569;
const MS_PER_DAY = 86_400_000;
const FIRST_SERIAL_DATE_YEAR = 1900;

export function exactCellNumber(text: string): number | undefined {
  if (!CANONICAL_DECIMAL.test(text)) return undefined;
  const significant = text.replace(/[-.]/g, '').replace(/^0+/, '');
  return significant.length <= MAX_EXACT_SIGNIFICANT_DIGITS ? Number(text) : undefined;
}

export function isNumericCellText(text: string): boolean {
  const number = exactCellNumber(text);
  return (
    number !== undefined &&
    String(number) === text &&
    text.replace(/\D/g, '').length <= MAX_GENERAL_FORMAT_DIGITS
  );
}

function fixedFormat(decimals: number, prefix = ''): string {
  return `${prefix}#,##0${decimals > 0 ? `.${'0'.repeat(decimals)}` : ''}`;
}

function percentFormat(decimals: number): string {
  return `0${decimals > 0 ? `.${'0'.repeat(decimals)}` : ''}%`;
}

function isoDateSerial(text: string): number | undefined {
  const match = ISO_DATE.exec(text);
  if (!match) return undefined;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  if (year < FIRST_SERIAL_DATE_YEAR) return undefined;
  const time = Date.UTC(year, month - 1, day);
  const date = new Date(time);
  if (date.getUTCFullYear() !== year || date.getUTCMonth() !== month - 1) return undefined;
  if (date.getUTCDate() !== day) return undefined;
  return time / MS_PER_DAY + UNIX_EPOCH_SERIAL;
}

/**
 * Reads a written value the way a person typed it: a decimal keeps the places it was
 * written with, a percentage, an amount with a currency sign and an ISO date become
 * numbers with the format that shows them as written. Anything else stays text.
 */
export function numberFromText(text: string): { value: number; format: string | null } | null {
  const trimmed = text.trim();
  if (isNumericCellText(trimmed)) return { value: Number(trimmed), format: null };
  const exact = exactCellNumber(trimmed);
  const places = trimmed.split('.')[1]?.length ?? 0;
  if (exact !== undefined && places > 0 && !Object.is(exact, -0)) {
    return { value: exact, format: fixedFormat(places) };
  }
  const percent = PERCENT.exec(trimmed);
  if (percent) {
    const value = exactCellNumber(percent[1]!);
    if (value !== undefined) {
      return {
        value: Number((value / 100).toPrecision(MAX_EXACT_SIGNIFICANT_DIGITS)),
        format: percentFormat(percent[2]?.length ?? 0),
      };
    }
  }
  const currency = CURRENCY.exec(trimmed);
  if (currency) {
    const digits = `${currency[3]!.replace(/,/g, '')}${currency[4] ? `.${currency[4]}` : ''}`;
    const value = exactCellNumber(digits);
    if (value !== undefined) {
      return {
        value: currency[1] ? -value : value,
        format: fixedFormat(currency[4]?.length ?? 0, `"${currency[2]}"`),
      };
    }
  }
  const serial = isoDateSerial(trimmed);
  if (serial !== undefined) return { value: serial, format: DATE_FORMAT };
  return null;
}

export function columnLabel(index: number): string {
  let label = '';
  let remaining = index + 1;
  while (remaining > 0) {
    const remainder = (remaining - 1) % 26;
    label = String.fromCharCode(65 + remainder) + label;
    remaining = Math.floor((remaining - 1) / 26);
  }
  return label;
}

export function columnIndex(letters: string): number {
  let index = 0;
  for (const letter of letters.toUpperCase()) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

function isHeaderRow(rows: (string | number)[][]): boolean {
  const first = rows[0]?.filter((value) => typeof value === 'number' || value.trim() !== '');
  if (rows.length < 2 || !first || first.length === 0) return false;
  if (first.some((value) => typeof value === 'number' || value.trim().startsWith('='))) {
    return false;
  }
  const labels = first.filter((value) => numberFromText(String(value)) === null).length;
  return labels * 2 > first.length;
}

export function validFormatCode(code: string): boolean {
  const trimmed = code.trim();
  return trimmed.length > 0 && trimmed.length <= MAX_FORMAT_CODE_LENGTH;
}

/** Cell positions all formulas of one workbook may visit together. */
export const MAX_FORMULA_CELL_VISITS = 1_000_000;
const MAX_REFERENCED_CELLS = 10_000;

const REFERENCE =
  /(^|[^A-Za-z0-9_!$."'])\$?([A-Za-z]{1,3})\$?(\d+)(?::\$?([A-Za-z]{1,3})\$?(\d+))?(?![A-Za-z0-9_(!])/g;

function withoutStrings(formula: string): string {
  return formula.replace(/"[^"]*"/g, (literal) => ' '.repeat(literal.length));
}

/**
 * Written cells of this sheet a formula reads; references to other sheets are
 * left out. Ranges are clamped to the written rows and columns, and at most
 * `MAX_REFERENCED_CELLS` positions are visited, so `A1:XFD1048576` costs nothing.
 */
function referencedCells(formula: string, written: WrittenCell[][]): WrittenCell[] {
  const out: WrittenCell[] = [];
  let visited = 0;
  for (const match of withoutStrings(formula).matchAll(REFERENCE)) {
    const startColumn = columnIndex(match[2]!);
    const startRow = Number(match[3]) - 1;
    const endColumn = match[4] ? columnIndex(match[4]) : startColumn;
    const endRow = match[5] ? Number(match[5]) - 1 : startRow;
    const lastRow = Math.min(Math.max(startRow, endRow), written.length - 1);
    for (let row = Math.min(startRow, endRow); row <= lastRow; row += 1) {
      const cells = written[row] ?? [];
      const lastColumn = Math.min(Math.max(startColumn, endColumn), cells.length - 1);
      for (let column = Math.min(startColumn, endColumn); column <= lastColumn; column += 1) {
        visited += 1;
        if (visited > MAX_REFERENCED_CELLS) return out;
        const cell = cells[column];
        if (cell && cell.kind !== 'empty') out.push(cell);
      }
    }
  }
  return out;
}

function typedCells(
  rows: (string | number)[][],
  columnFormats: readonly ColumnFormat[] = [],
): WrittenCell[][] {
  const stated = new Map(
    columnFormats
      .filter((entry) => validFormatCode(entry.format))
      .map((entry) => [columnIndex(entry.column.trim()), entry.format.trim()]),
  );
  const header = isHeaderRow(rows);
  return rows.map((row, rowIndex) =>
    row.map((raw, column): WrittenCell => {
      const columnFormat = rowIndex === 0 && header ? null : (stated.get(column) ?? null);
      if (typeof raw === 'number') {
        return { kind: 'number', value: raw, format: columnFormat };
      }
      const text = raw.trim();
      if (text === '') return { kind: 'empty' };
      if (text.startsWith('=')) {
        return { kind: 'formula', formula: text.slice(1), value: null, format: columnFormat };
      }
      if (rowIndex === 0 && header) return { kind: 'text', text: raw };
      const parsed = numberFromText(text);
      if (!parsed) return { kind: 'text', text: raw };
      return { kind: 'number', value: parsed.value, format: columnFormat ?? parsed.format };
    }),
  );
}

export interface WrittenSheetSource {
  name: string;
  rows: (string | number)[][];
  columnFormats?: readonly ColumnFormat[];
}

/**
 * Types every cell of every sheet: a header row stays text, written values keep
 * the format they were typed in or the column's stated format, and a formula
 * carries the value Excel would show for it (`managed-workbook-formulas.ts`),
 * reading cells of any sheet, plus the shared format of the cells it reads.
 * A formula that value cannot be given for keeps `value: null`.
 */
export function writtenWorkbook(sheets: readonly WrittenSheetSource[]): WrittenCell[][][] {
  const cells = sheets.map((sheet) => typedCells(sheet.rows, sheet.columnFormats));
  const names = sheets.map((sheet) => sheet.name.trim().toLowerCase());
  const state = new Map<string, 'pending' | 'done'>();
  let cachedText = 0;
  const settle = (sheet: number, row: number, column: number): CellOperand | null => {
    const cell = cells[sheet]?.[row]?.[column];
    if (!cell || cell.kind === 'empty') return undefined;
    if (cell.kind === 'number') return cell.value;
    if (cell.kind === 'text') return cell.text;
    const key = `${sheet}:${row}:${column}`;
    if (state.get(key) === 'pending') return null;
    if (state.get(key) !== 'done') {
      state.set(key, 'pending');
      let value = evaluateFormula(cell.formula, sheet, workbook);
      // Cached text is bounded per workbook by the size a generated file may have, so
      // many cells copying one long text cannot build an unbounded sheet; formulas past
      // the bound go the way of any formula left uncalculated.
      if (typeof value === 'string') {
        if (cachedText + value.length > MAX_GENERATED_FILE_BYTES) value = null;
        else cachedText += value.length;
      }
      // An empty text result cannot be stored as a cached value the package check accepts.
      cell.value = value === '' ? null : value;
      if (!cell.format && typeof cell.value !== 'string' && typeof cell.value !== 'boolean') {
        cell.format = inheritedFormat(cells[sheet]!, cell.formula);
      }
      state.set(key, 'done');
    }
    return cell.value;
  };
  // One budget for the whole workbook: every cell position a range visits counts,
  // so no formula set can make the calculator walk more than this many.
  let budget = MAX_FORMULA_CELL_VISITS;
  const workbook: FormulaWorkbook = {
    sheetIndex: (name) => names.indexOf(name.trim().toLowerCase()),
    cells: (sheet, area) => {
      const rows = cells[sheet] ?? [];
      const values: CellOperand[] = [];
      const lastRow = Math.min(area.endRow, rows.length - 1);
      for (let row = area.startRow; row <= lastRow; row += 1) {
        budget -= 1;
        if (budget < 0) return null;
        const lastColumn = Math.min(area.endColumn, (rows[row]?.length ?? 0) - 1);
        for (let column = area.startColumn; column <= lastColumn; column += 1) {
          budget -= 1;
          if (budget < 0) return null;
          const value = settle(sheet, row, column);
          if (value === null) return null;
          if (value !== undefined) values.push(value);
        }
      }
      return values;
    },
  };
  cells.forEach((rows, sheet) =>
    rows.forEach((row, rowIndex) => row.forEach((_, column) => settle(sheet, rowIndex, column))),
  );
  return cells;
}

/** One sheet on its own; a reference to another sheet gives no value. */
export function writtenCells(
  rows: (string | number)[][],
  columnFormats: readonly ColumnFormat[] = [],
): WrittenCell[][] {
  return writtenWorkbook([{ name: '', rows, columnFormats }])[0]!;
}

function inheritedFormat(cells: WrittenCell[][], formula: string): string | null {
  const formats = new Set<string>();
  for (const cell of referencedCells(formula, cells)) {
    if ((cell.kind === 'number' || cell.kind === 'formula') && cell.format) {
      formats.add(cell.format);
    }
  }
  return formats.size === 1 ? [...formats][0]! : null;
}
