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

type ValueCell =
  | { kind: 'empty' }
  | { kind: 'text'; text: string }
  | { kind: 'number'; value: number; format: string | null };

export type WrittenCell =
  | ValueCell
  | {
      kind: 'formula';
      formula: string;
      value: number | null;
      format: string | null;
      /** Set when the formula is known to calculate to an error in any spreadsheet program. */
      error?: FormulaErrorCode;
    };

/** The one error the evaluator can prove: a division by zero, as Excel and LibreOffice show it. */
export const DIVISION_BY_ZERO = '#DIV/0!';
export type FormulaErrorCode = typeof DIVISION_BY_ZERO;

/** A cell of a whole workbook, whose formulas may give text or a logical as well as a number. */
export type WorkbookCell =
  | ValueCell
  | { kind: 'formula'; formula: string; value: FormulaValue | null; format: string | null };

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

/** The spreadsheet grid: a reference past it is an error in a spreadsheet program. */
const GRID_ROWS = 1_048_576;
const GRID_COLUMNS = 16_384;
/** Cell reads one workbook may spend on cached values; past it formulas calculate on open. */
export const MAX_WORKBOOK_CELL_VISITS = 1_000_000;
/** Cell positions all formulas of one workbook may visit together in `writtenWorkbook`. */
export const MAX_FORMULA_CELL_VISITS = MAX_WORKBOOK_CELL_VISITS;
/** Formula cells one evaluation may chain through before the rest calculate on open. */
const MAX_FORMULA_CHAIN = 24;
/** Parentheses and function calls one formula may nest. */
const MAX_EXPRESSION_NESTING = 16;

export interface EvaluationBudget {
  remaining: number;
}

export function workbookEvaluationBudget(): EvaluationBudget {
  return { remaining: MAX_WORKBOOK_CELL_VISITS };
}

interface CellRange {
  startRow: number;
  endRow: number;
  startColumn: number;
  endColumn: number;
}

const REFERENCE =
  /(^|[^A-Za-z0-9_!$."'])\$?([A-Za-z]{1,3})\$?(\d+)(?::\$?([A-Za-z]{1,3})\$?(\d+))?(?![A-Za-z0-9_(!])/g;

function withoutStrings(formula: string): string {
  return formula.replace(/"[^"]*"/g, (literal) => ' '.repeat(literal.length));
}

/** A 0-based inclusive range, or null when either corner lies outside the grid. */
function cellRange(
  startLetters: string,
  startDigits: string,
  endLetters = startLetters,
  endDigits = startDigits,
): CellRange | null {
  const corners = [
    [columnIndex(startLetters), Number(startDigits) - 1],
    [columnIndex(endLetters), Number(endDigits) - 1],
  ] as const;
  for (const [column, row] of corners) {
    if (column < 0 || column >= GRID_COLUMNS || row < 0 || row >= GRID_ROWS) return null;
  }
  return {
    startRow: Math.min(corners[0][1], corners[1][1]),
    endRow: Math.max(corners[0][1], corners[1][1]),
    startColumn: Math.min(corners[0][0], corners[1][0]),
    endColumn: Math.max(corners[0][0], corners[1][0]),
  };
}

function referencedRanges(formula: string): CellRange[] | null {
  const ranges: CellRange[] = [];
  for (const match of withoutStrings(formula).matchAll(REFERENCE)) {
    const range = cellRange(match[2]!, match[3]!, match[4], match[5]);
    if (!range) return null;
    ranges.push(range);
  }
  return ranges;
}

type Token =
  | { type: 'number'; value: number }
  | { type: 'range'; range: CellRange; single: boolean }
  | { type: 'name'; value: string }
  | { type: 'op'; value: string };

const TOKEN =
  /\s*(?:(\d+(?:\.\d+)?)|\$?([A-Za-z]{1,3})\$?(\d+)(?::\$?([A-Za-z]{1,3})\$?(\d+))?(?![A-Za-z0-9_(])|([A-Za-z]+)(?=\s*\()|([-+*/(),]))/y;

function tokenize(formula: string): Token[] | null {
  const tokens: Token[] = [];
  TOKEN.lastIndex = 0;
  const source = formula.trim();
  while (TOKEN.lastIndex < source.length) {
    const match = TOKEN.exec(source);
    if (!match) return null;
    if (match[1] !== undefined) tokens.push({ type: 'number', value: Number(match[1]) });
    else if (match[2] !== undefined) {
      const range = cellRange(match[2], match[3]!, match[4], match[5]);
      if (!range) return null;
      tokens.push({ type: 'range', range, single: match[4] === undefined });
    } else if (match[6] !== undefined) tokens.push({ type: 'name', value: match[6].toUpperCase() });
    else if (match[7] !== undefined) tokens.push({ type: 'op', value: match[7] });
    if (match[0].length === 0) return null;
  }
  return tokens;
}

function sum(values: number[]): number {
  let total = 0;
  for (const value of values) total += value;
  return total;
}

function extreme(values: number[], pick: (a: number, b: number) => boolean): number {
  if (values.length === 0) return 0;
  let best = values[0]!;
  for (const value of values) if (pick(value, best)) best = value;
  return best;
}

/**
 * A formula result known to be an error, kept apart from null ("cannot compute
 * here"): the first is an error in every spreadsheet program, the second is
 * only beyond this evaluator.
 */
const FORMULA_ERROR = Symbol(DIVISION_BY_ZERO);
type Evaluated = number | null | typeof FORMULA_ERROR;

const AGGREGATES: Record<string, (values: number[]) => Evaluated> = {
  SUM: sum,
  // Excel and LibreOffice give #DIV/0! for an average of no numbers.
  AVERAGE: (values) => (values.length > 0 ? sum(values) / values.length : FORMULA_ERROR),
  MIN: (values) => extreme(values, (a, b) => a < b),
  MAX: (values) => extreme(values, (a, b) => a > b),
  COUNT: (values) => values.length,
};

type CellRead = number | null | undefined | typeof TEXT_CELL | typeof FORMULA_ERROR;

const TEXT_CELL = Symbol('text');

/** Reads cells for one formula: each read spends the workbook budget, ranges stop at the data. */
interface CellReader {
  read(row: number, column: number): CellRead;
  /** Visits the range's written cells row by row; false when the budget cannot cover them. */
  each(range: CellRange, visit: (value: CellRead) => boolean): boolean;
}

class FormulaEvaluator {
  private position = 0;
  private nesting = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly cells: CellReader,
  ) {}

  evaluate(): Evaluated {
    const value = this.expression();
    return this.position === this.tokens.length ? value : null;
  }

  private peekOp(...ops: string[]): string | null {
    const token = this.tokens[this.position];
    return token?.type === 'op' && ops.includes(token.value) ? token.value : null;
  }

  private nested<T>(run: () => T | null): T | null {
    if (this.nesting >= MAX_EXPRESSION_NESTING) return null;
    this.nesting += 1;
    try {
      return run();
    } finally {
      this.nesting -= 1;
    }
  }

  private expression(): Evaluated {
    let value = this.term();
    for (let op = this.peekOp('+', '-'); op; op = this.peekOp('+', '-')) {
      this.position += 1;
      const right = this.term();
      // An error operand makes the whole expression an error, whatever the other side is.
      if (value === FORMULA_ERROR || right === FORMULA_ERROR) {
        value = FORMULA_ERROR;
        continue;
      }
      if (value === null || right === null) return null;
      value = op === '+' ? value + right : value - right;
    }
    return value;
  }

  private term(): Evaluated {
    let value = this.unary();
    for (let op = this.peekOp('*', '/'); op; op = this.peekOp('*', '/')) {
      this.position += 1;
      const right = this.unary();
      if (value === FORMULA_ERROR || right === FORMULA_ERROR || (op === '/' && right === 0)) {
        value = FORMULA_ERROR;
        continue;
      }
      if (value === null || right === null) return null;
      value = op === '*' ? value * right : value / right;
    }
    return value;
  }

  private unary(): Evaluated {
    let negative = false;
    for (let sign = this.peekOp('-', '+'); sign; sign = this.peekOp('-', '+')) {
      this.position += 1;
      if (sign === '-') negative = !negative;
    }
    const value = this.primary();
    return typeof value !== 'number' ? value : negative ? -value : value;
  }

  private primary(): Evaluated {
    const token = this.tokens[this.position];
    if (!token) return null;
    this.position += 1;
    if (token.type === 'number') return token.value;
    if (token.type === 'range') {
      if (!token.single) return null;
      const value = this.cells.read(token.range.startRow, token.range.startColumn);
      if (value === TEXT_CELL) return null;
      return value === undefined ? 0 : value;
    }
    if (token.type === 'op' && token.value === '(') {
      return this.nested(() => {
        const value = this.expression();
        if (this.peekOp(')') === null) return null;
        this.position += 1;
        return value;
      });
    }
    if (token.type === 'name') return this.nested(() => this.call(token.value));
    return null;
  }

  private call(name: string): Evaluated {
    const aggregate = AGGREGATES[name];
    if (!aggregate || this.peekOp('(') === null) return null;
    this.position += 1;
    const values: number[] = [];
    let errored = false;
    for (;;) {
      const token = this.tokens[this.position];
      if (token?.type === 'range') {
        this.position += 1;
        const read = this.cells.each(token.range, (value) => {
          if (value === null) return false;
          if (value === FORMULA_ERROR) errored = true;
          else if (typeof value === 'number') values.push(value);
          return true;
        });
        if (!read) return null;
      } else {
        const value = this.expression();
        if (value === null) return null;
        if (value === FORMULA_ERROR) errored = true;
        else values.push(value);
      }
      if (this.peekOp(',')) {
        this.position += 1;
        continue;
      }
      if (this.peekOp(')') === null) return null;
      this.position += 1;
      return errored ? FORMULA_ERROR : aggregate(values);
    }
  }
}

function roundCached(value: number): number {
  return Number(value.toPrecision(MAX_EXACT_SIGNIFICANT_DIGITS));
}

/** Visits the part of a range inside the written rows; false when the budget cannot cover it. */
function forEachWritten<T>(
  cells: readonly (readonly T[])[],
  range: CellRange,
  budget: EvaluationBudget,
  visit: (cell: T, row: number, column: number) => boolean,
): boolean {
  const lastRow = Math.min(range.endRow, cells.length - 1);
  let area = 0;
  for (let row = range.startRow; row <= lastRow; row += 1) {
    const width = Math.min(range.endColumn, cells[row]!.length - 1) - range.startColumn + 1;
    area += Math.max(width, 1);
    if (area > budget.remaining) {
      // A workbook this large calculates on open; later formulas stop at once.
      budget.remaining = 0;
      return false;
    }
  }
  budget.remaining -= area;
  for (let row = range.startRow; row <= lastRow; row += 1) {
    const cellsOfRow = cells[row]!;
    const lastColumn = Math.min(range.endColumn, cellsOfRow.length - 1);
    for (let column = range.startColumn; column <= lastColumn; column += 1) {
      if (!visit(cellsOfRow[column]!, row, column)) return false;
    }
  }
  return true;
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

/**
 * Types every cell of a sheet: a header row stays text, written values keep the
 * format they were typed in or the column's stated format, and a formula carries
 * the value it gives when it only adds, averages or does arithmetic on cells of
 * this sheet, plus the shared format of the cells it reads. The work is bounded by
 * the workbook's budget, the formula chain and the nesting limits; a formula past
 * any of them, or one that names a cell outside the grid, carries no value and the
 * spreadsheet program calculates it on open. A formula proven to be an error is
 * marked, which `formulaErrorCells` reads.
 */
export function writtenCells(
  rows: (string | number)[][],
  columnFormats: readonly ColumnFormat[] = [],
  budget: EvaluationBudget = workbookEvaluationBudget(),
): WrittenCell[][] {
  const cells = typedCells(rows, columnFormats);

  const state = new Map<string, 'pending' | 'done'>();
  const settle = (row: number, column: number, chain: number): CellRead => {
    const cell = cells[row]?.[column];
    if (!cell || cell.kind === 'empty') return undefined;
    if (cell.kind === 'number') return cell.value;
    if (cell.kind === 'text') return TEXT_CELL;
    const key = `${row}:${column}`;
    if (state.get(key) === 'pending') return null;
    if (state.get(key) !== 'done') {
      if (chain > MAX_FORMULA_CHAIN) return null;
      state.set(key, 'pending');
      const tokens = budget.remaining >= 1 ? tokenize(cell.formula) : null;
      if (tokens) budget.remaining -= 1;
      const reader: CellReader = {
        read: (at, column) => {
          if (budget.remaining < 1) return null;
          budget.remaining -= 1;
          return settle(at, column, chain + 1);
        },
        each: (range, visit) =>
          forEachWritten(cells, range, budget, (_, at, column) =>
            visit(settle(at, column, chain + 1)),
          ),
      };
      const value = tokens ? new FormulaEvaluator(tokens, reader).evaluate() : null;
      if (value === FORMULA_ERROR) cell.error = DIVISION_BY_ZERO;
      cell.value = typeof value !== 'number' || !Number.isFinite(value) ? null : roundCached(value);
      if (!cell.format) cell.format = inheritedFormat(cells, cell.formula, budget);
      state.set(key, 'done');
    }
    return cell.error ? FORMULA_ERROR : cell.value;
  };
  cells.forEach((row, rowIndex) => row.forEach((_, column) => settle(rowIndex, column, 0)));
  return cells;
}

function inheritedFormat(
  cells: readonly (readonly (WrittenCell | WorkbookCell)[])[],
  formula: string,
  budget: EvaluationBudget,
): string | null {
  const ranges = referencedRanges(formula);
  if (!ranges) return null;
  const formats = new Set<string>();
  for (const range of ranges) {
    const read = forEachWritten(cells, range, budget, (cell) => {
      if ((cell.kind === 'number' || cell.kind === 'formula') && cell.format) {
        formats.add(cell.format);
      }
      return formats.size <= 1;
    });
    if (!read || formats.size > 1) return null;
  }
  return formats.size === 1 ? [...formats][0]! : null;
}

export interface WrittenSheetSource {
  name: string;
  rows: (string | number)[][];
  columnFormats?: readonly ColumnFormat[];
}

function parenthesisDepth(formula: string): number {
  let depth = 0;
  let deepest = 0;
  for (const character of withoutStrings(formula)) {
    if (character === '(') deepest = Math.max(deepest, (depth += 1));
    else if (character === ')') depth -= 1;
  }
  return deepest;
}

/**
 * Types every cell of every sheet as `writtenCells` does, and gives a formula
 * the value Excel would show for it (`managed-workbook-formulas.ts`), reading
 * cells of any sheet, plus the shared format of the cells it reads. A formula
 * that value cannot be given for keeps `value: null`. The workbook budget, the
 * formula chain, the nesting limit and the grid bound `writtenCells` keeps hold
 * here too, and cached text is bounded by the size a generated file may have.
 */
export function writtenWorkbook(sheets: readonly WrittenSheetSource[]): WorkbookCell[][][] {
  const cells: WorkbookCell[][][] = sheets.map((sheet) =>
    typedCells(sheet.rows, sheet.columnFormats),
  );
  const names = sheets.map((sheet) => sheet.name.trim().toLowerCase());
  const budget = workbookEvaluationBudget();
  const state = new Map<string, 'pending' | 'done'>();
  let chain = 0;
  let cachedText = 0;
  const settle = (sheet: number, row: number, column: number): CellOperand | null => {
    const cell = cells[sheet]?.[row]?.[column];
    if (!cell || cell.kind === 'empty') return undefined;
    if (cell.kind === 'number') return cell.value;
    if (cell.kind === 'text') return cell.text;
    const key = `${sheet}:${row}:${column}`;
    if (state.get(key) === 'pending') return null;
    if (state.get(key) !== 'done') {
      if (chain > MAX_FORMULA_CHAIN) return null;
      state.set(key, 'pending');
      chain += 1;
      let value: FormulaValue | null;
      try {
        value =
          parenthesisDepth(cell.formula) > MAX_EXPRESSION_NESTING
            ? null
            : evaluateFormula(cell.formula, sheet, workbook);
      } finally {
        chain -= 1;
      }
      // Many cells copying one long text cannot build an unbounded sheet; formulas past
      // the bound go the way of any formula left uncalculated.
      if (typeof value === 'string') {
        if (cachedText + value.length > MAX_GENERATED_FILE_BYTES) value = null;
        else cachedText += value.length;
      }
      // An empty text result cannot be stored as a cached value the package check accepts.
      cell.value = value === '' ? null : value;
      if (!cell.format && typeof cell.value !== 'string' && typeof cell.value !== 'boolean') {
        cell.format = inheritedFormat(cells[sheet]!, cell.formula, budget);
      }
      state.set(key, 'done');
    }
    return cell.value;
  };
  const workbook: FormulaWorkbook = {
    sheetIndex: (name) => names.indexOf(name.trim().toLowerCase()),
    cells: (sheet, area) => {
      if (area.endRow >= GRID_ROWS || area.endColumn >= GRID_COLUMNS) return null;
      const values: CellOperand[] = [];
      const read = forEachWritten(cells[sheet] ?? [], area, budget, (_, row, column) => {
        const value = settle(sheet, row, column);
        if (value === null) return false;
        if (value !== undefined) values.push(value);
        return true;
      });
      return read ? values : null;
    },
  };
  cells.forEach((rows, sheet) =>
    rows.forEach((row, rowIndex) => row.forEach((_, column) => settle(sheet, rowIndex, column))),
  );
  return cells;
}

/**
 * The cells of these sheets whose formulas calculate to an error in any
 * spreadsheet program, as `Sheet!A1` once the workbook has more than one
 * sheet. Read before delivery so such a workbook is refused the same way
 * whether or not the Office engine can recalculate it.
 */
export function formulaErrorCells(
  sheets: readonly {
    readonly name: string;
    readonly rows: (string | number)[][];
    readonly columnFormats?: readonly ColumnFormat[];
  }[],
): string[] {
  const budget = workbookEvaluationBudget();
  const named = sheets.length > 1;
  return sheets.flatMap((sheet) =>
    writtenCells(sheet.rows, sheet.columnFormats, budget).flatMap((row, rowIndex) =>
      row.flatMap((cell, column) =>
        cell.kind === 'formula' && cell.error
          ? [
              `${named ? `${sheetReference(sheet.name)}!` : ''}${columnLabel(column)}${rowIndex + 1}`,
            ]
          : [],
      ),
    ),
  );
}

/** A sheet name as a formula writes it: quoted when it is not a bare word. */
export function sheetReference(name: string): string {
  return /^[A-Za-z_][A-Za-z0-9_.]*$/u.test(name) ? name : `'${name.replace(/'/g, "''")}'`;
}
