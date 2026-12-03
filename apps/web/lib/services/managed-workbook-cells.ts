import 'server-only';

export interface ColumnFormat {
  column: string;
  format: string;
}

export type WrittenCell =
  | { kind: 'empty' }
  | { kind: 'text'; text: string }
  | { kind: 'number'; value: number; format: string | null }
  | { kind: 'formula'; formula: string; value: number | null; format: string | null };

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

const REFERENCE =
  /(^|[^A-Za-z0-9_!$."])\$?([A-Za-z]{1,3})\$?(\d+)(?::\$?([A-Za-z]{1,3})\$?(\d+))?(?![A-Za-z0-9_(])/g;

function withoutStrings(formula: string): string {
  return formula.replace(/"[^"]*"/g, (literal) => ' '.repeat(literal.length));
}

function referencedCells(formula: string): { row: number; column: number }[] {
  const cells: { row: number; column: number }[] = [];
  for (const match of withoutStrings(formula).matchAll(REFERENCE)) {
    const startColumn = columnIndex(match[2]!);
    const startRow = Number(match[3]) - 1;
    const endColumn = match[4] ? columnIndex(match[4]) : startColumn;
    const endRow = match[5] ? Number(match[5]) - 1 : startRow;
    for (let row = Math.min(startRow, endRow); row <= Math.max(startRow, endRow); row += 1) {
      for (
        let column = Math.min(startColumn, endColumn);
        column <= Math.max(startColumn, endColumn);
        column += 1
      ) {
        cells.push({ row, column });
      }
    }
  }
  return cells;
}

type Token =
  | { type: 'number'; value: number }
  | { type: 'range'; cells: { row: number; column: number }[] }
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
      tokens.push({ type: 'range', cells: referencedCells(match[0].trim()) });
    } else if (match[6] !== undefined) tokens.push({ type: 'name', value: match[6].toUpperCase() });
    else if (match[7] !== undefined) tokens.push({ type: 'op', value: match[7] });
    if (match[0].length === 0) return null;
  }
  return tokens;
}

const AGGREGATES: Record<string, (values: number[]) => number | null> = {
  SUM: (values) => values.reduce((total, value) => total + value, 0),
  AVERAGE: (values) =>
    values.length > 0 ? values.reduce((total, value) => total + value, 0) / values.length : null,
  MIN: (values) => (values.length > 0 ? Math.min(...values) : 0),
  MAX: (values) => (values.length > 0 ? Math.max(...values) : 0),
  COUNT: (values) => values.length,
};

type CellRead = number | null | undefined | typeof TEXT_CELL;

const TEXT_CELL = Symbol('text');

class FormulaEvaluator {
  private position = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly read: (cell: { row: number; column: number }) => CellRead,
  ) {}

  evaluate(): number | null {
    const value = this.expression();
    return this.position === this.tokens.length ? value : null;
  }

  private peekOp(...ops: string[]): string | null {
    const token = this.tokens[this.position];
    return token?.type === 'op' && ops.includes(token.value) ? token.value : null;
  }

  private expression(): number | null {
    let value = this.term();
    for (let op = this.peekOp('+', '-'); op; op = this.peekOp('+', '-')) {
      this.position += 1;
      const right = this.term();
      if (value === null || right === null) return null;
      value = op === '+' ? value + right : value - right;
    }
    return value;
  }

  private term(): number | null {
    let value = this.unary();
    for (let op = this.peekOp('*', '/'); op; op = this.peekOp('*', '/')) {
      this.position += 1;
      const right = this.unary();
      if (value === null || right === null || (op === '/' && right === 0)) return null;
      value = op === '*' ? value * right : value / right;
    }
    return value;
  }

  private unary(): number | null {
    const sign = this.peekOp('-', '+');
    if (sign) {
      this.position += 1;
      const value = this.unary();
      return value === null ? null : sign === '-' ? -value : value;
    }
    return this.primary();
  }

  private primary(): number | null {
    const token = this.tokens[this.position];
    if (!token) return null;
    this.position += 1;
    if (token.type === 'number') return token.value;
    if (token.type === 'range') {
      if (token.cells.length !== 1) return null;
      const value = this.read(token.cells[0]!);
      if (value === TEXT_CELL) return null;
      return value === undefined ? 0 : value;
    }
    if (token.type === 'op' && token.value === '(') {
      const value = this.expression();
      if (this.peekOp(')') === null) return null;
      this.position += 1;
      return value;
    }
    if (token.type === 'name') return this.call(token.value);
    return null;
  }

  private call(name: string): number | null {
    const aggregate = AGGREGATES[name];
    if (!aggregate || this.peekOp('(') === null) return null;
    this.position += 1;
    const values: number[] = [];
    for (;;) {
      const token = this.tokens[this.position];
      if (token?.type === 'range') {
        this.position += 1;
        for (const cell of token.cells) {
          const value = this.read(cell);
          if (value === null) return null;
          if (typeof value === 'number') values.push(value);
        }
      } else {
        const value = this.expression();
        if (value === null) return null;
        values.push(value);
      }
      if (this.peekOp(',')) {
        this.position += 1;
        continue;
      }
      if (this.peekOp(')') === null) return null;
      this.position += 1;
      return aggregate(values);
    }
  }
}

function roundCached(value: number): number {
  return Number(value.toPrecision(MAX_EXACT_SIGNIFICANT_DIGITS));
}

/**
 * Types every cell of a sheet: a header row stays text, written values keep the
 * format they were typed in or the column's stated format, and a formula carries
 * the value it gives when it only adds, averages or does arithmetic on cells of
 * this sheet, plus the shared format of the cells it reads.
 */
export function writtenCells(
  rows: (string | number)[][],
  columnFormats: readonly ColumnFormat[] = [],
): WrittenCell[][] {
  const stated = new Map(
    columnFormats
      .filter((entry) => validFormatCode(entry.format))
      .map((entry) => [columnIndex(entry.column.trim()), entry.format.trim()]),
  );
  const header = isHeaderRow(rows);
  const cells: WrittenCell[][] = rows.map((row, rowIndex) =>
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

  const state = new Map<string, 'pending' | 'done'>();
  const settle = (row: number, column: number): CellRead => {
    const cell = cells[row]?.[column];
    if (!cell || cell.kind === 'empty') return undefined;
    if (cell.kind === 'number') return cell.value;
    if (cell.kind === 'text') return TEXT_CELL;
    const key = `${row}:${column}`;
    if (state.get(key) === 'pending') return null;
    if (state.get(key) !== 'done') {
      state.set(key, 'pending');
      const tokens = tokenize(cell.formula);
      const value = tokens
        ? new FormulaEvaluator(tokens, (at) => settle(at.row, at.column)).evaluate()
        : null;
      cell.value = value === null || !Number.isFinite(value) ? null : roundCached(value);
      if (!cell.format) cell.format = inheritedFormat(cells, cell.formula);
      state.set(key, 'done');
    }
    return cell.value;
  };
  cells.forEach((row, rowIndex) => row.forEach((_, column) => settle(rowIndex, column)));
  return cells;
}

function inheritedFormat(cells: WrittenCell[][], formula: string): string | null {
  const formats = new Set<string>();
  for (const { row, column } of referencedCells(formula)) {
    const cell = cells[row]?.[column];
    if ((cell?.kind === 'number' || cell?.kind === 'formula') && cell.format) {
      formats.add(cell.format);
    }
  }
  return formats.size === 1 ? [...formats][0]! : null;
}
