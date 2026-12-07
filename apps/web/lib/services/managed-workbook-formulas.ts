import 'server-only';

/**
 * The value of a formula in a workbook the server builds, worked out where the
 * workbook is built so the file opens showing numbers without a sandbox.
 *
 * The result is written into the file as the cell's cached value, which every
 * reader that does not calculate (the in-app preview, Quick Look, mobile) shows
 * as it is. So it follows Excel's rules exactly or gives no value at all: an
 * unsupported function, an Excel error (#DIV/0!, #VALUE!), a cycle or anything
 * this parser does not know leaves the cell unresolved, never a guessed number.
 */

export type FormulaValue = number | string | boolean;

/** What a cell holds as a formula operand. `undefined` is an empty cell. */
export type CellOperand = FormulaValue | undefined;

export interface CellArea {
  startRow: number;
  endRow: number;
  startColumn: number;
  endColumn: number;
}

export interface FormulaWorkbook {
  /** Index of the sheet whose name matches, ignoring case, or -1. */
  sheetIndex(name: string): number;
  /**
   * The values of the written, non-empty cells inside `area`, or `null` when one
   * of them is a formula with no value or the workbook's read budget is spent.
   */
  cells(sheet: number, area: CellArea): CellOperand[] | null;
}

/** Functions this calculator evaluates. Any other function leaves the cell unresolved. */
export const CALCULATED_FUNCTIONS = [
  'SUM',
  'AVERAGE',
  'MIN',
  'MAX',
  'COUNT',
  'COUNTA',
  'ROUND',
  'ROUNDUP',
  'ROUNDDOWN',
  'INT',
  'MOD',
  'ABS',
  'IF',
  'AND',
  'OR',
  'NOT',
] as const;

const CALCULATED = new Set<string>(CALCULATED_FUNCTIONS);
const MAX_SIGNIFICANT_DIGITS = 15;
const MAX_FORMULA_LENGTH = 8_192;
/** Excel's limit on the text a cell holds; a longer result is #VALUE! there. */
export const MAX_CELL_TEXT_LENGTH = 32_767;

/**
 * Functions that reach outside the workbook (the network, files, other
 * programs, add-ins) or resolve a reference from text. A generated workbook
 * never carries them in any form, live or as text.
 */
const OUTSIDE_FUNCTIONS: ReadonlySet<string> = new Set([
  'WEBSERVICE',
  'FILTERXML',
  'HYPERLINK',
  'INDIRECT',
  'RTD',
  'CALL',
  'REGISTER',
  'REGISTER.ID',
  'EXEC',
  'DDE',
  'INFO',
  'CELL',
  'IMAGE',
  'IMPORTXML',
  'IMPORTDATA',
  'IMPORTHTML',
  'IMPORTFEED',
  'IMPORTRANGE',
]);
const FUNCTION_NAME = /([A-Za-z_][A-Za-z0-9_.]*)\s*\(/g;
/** External links, DDE and file paths: `[Book.xlsx]`, `cmd|...`, `://`, `file:`, UNC paths. */
const OUTSIDE_REFERENCE = /[[\]|]|:\/\/|\bfile:|\\\\/i;
const URL_TEXT = /:\/\/|\bfile:/i;

function withoutStringLiterals(formula: string): string {
  return formula.replace(/"(?:[^"]|"")*"/g, (literal) => ' '.repeat(literal.length));
}

/** Every function a formula names, anywhere in it, including branches IF would not take. */
export function formulaFunctionNames(formula: string): string[] {
  return [...withoutStringLiterals(formula).matchAll(FUNCTION_NAME)].map((match) =>
    match[1]!.toUpperCase().replace(/^(?:_XL(?:FN|WS|PM|UDF)\.)+/, ''),
  );
}

/**
 * Why a formula may not appear in a generated workbook at all, or `null`. The
 * whole formula is read as text, so a function nested in an untaken IF branch,
 * an IFERROR fallback, a CHOOSE option or a short-circuited AND/OR is found too.
 */
export function formulaRefusal(formula: string): string | null {
  const outside = formulaFunctionNames(formula).find((name) => OUTSIDE_FUNCTIONS.has(name));
  if (outside) return `${outside} reaches outside the workbook`;
  if (OUTSIDE_REFERENCE.test(withoutStringLiterals(formula))) {
    return 'it refers to another file or program';
  }
  return null;
}

class Unresolved extends Error {}

const unresolved = (): never => {
  throw new Unresolved();
};

type Token =
  | { type: 'number'; value: number }
  | { type: 'string'; value: string }
  | { type: 'boolean'; value: boolean }
  | {
      type: 'ref';
      sheet: string | null;
      startColumn: number;
      startRow: number;
      endColumn: number;
      endRow: number;
    }
  | { type: 'function'; name: string }
  | { type: 'op'; value: string };

function columnNumber(letters: string): number {
  let index = 0;
  for (const letter of letters.toUpperCase()) index = index * 26 + (letter.charCodeAt(0) - 64);
  return index - 1;
}

const STRING = /^"((?:[^"]|"")*)"/;
const SHEET_PREFIX = /^(?:'((?:[^']|'')+)'|([A-Za-z_][A-Za-z0-9_.]*))!/;
const CELL_RANGE =
  /^\$?([A-Za-z]{1,3})\$?(\d{1,7})(?::\$?([A-Za-z]{1,3})\$?(\d{1,7}))?(?![A-Za-z0-9_.(!])/;
const FUNCTION = /^([A-Za-z][A-Za-z0-9.]*)(?=\s*\()/;
const BOOLEAN = /^(TRUE|FALSE)(?![A-Za-z0-9_.(])/i;
const NUMBER = /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?/;
const OPERATOR = /^(?:<>|<=|>=|[-+*/^&%(),=<>])/;

function tokenize(formula: string): Token[] {
  const tokens: Token[] = [];
  let rest = formula;
  for (;;) {
    rest = rest.replace(/^\s+/, '');
    if (!rest) return tokens;
    let match: RegExpExecArray | null;
    if ((match = STRING.exec(rest))) {
      tokens.push({ type: 'string', value: match[1]!.replace(/""/g, '"') });
    } else if ((match = SHEET_PREFIX.exec(rest))) {
      const sheet = match[1] !== undefined ? match[1].replace(/''/g, "'") : match[2]!;
      const range = CELL_RANGE.exec(rest.slice(match[0].length));
      if (!range) return unresolved();
      tokens.push(rangeToken(sheet, range));
      rest = rest.slice(match[0].length + range[0].length);
      continue;
    } else if ((match = CELL_RANGE.exec(rest))) {
      tokens.push(rangeToken(null, match));
    } else if ((match = FUNCTION.exec(rest))) {
      tokens.push({ type: 'function', name: match[1]!.toUpperCase() });
    } else if ((match = BOOLEAN.exec(rest))) {
      tokens.push({ type: 'boolean', value: match[1]!.toUpperCase() === 'TRUE' });
    } else if ((match = NUMBER.exec(rest))) {
      tokens.push({ type: 'number', value: Number(match[0]) });
    } else if ((match = OPERATOR.exec(rest))) {
      tokens.push({ type: 'op', value: match[0] });
    } else {
      return unresolved();
    }
    rest = rest.slice(match[0].length);
  }
}

function rangeToken(sheet: string | null, match: RegExpExecArray): Token {
  const startColumn = columnNumber(match[1]!);
  const startRow = Number(match[2]) - 1;
  const endColumn = match[3] ? columnNumber(match[3]) : startColumn;
  const endRow = match[4] ? Number(match[4]) - 1 : startRow;
  if (startRow < 0 || endRow < 0) return unresolved();
  return {
    type: 'ref',
    sheet,
    startColumn: Math.min(startColumn, endColumn),
    startRow: Math.min(startRow, endRow),
    endColumn: Math.max(startColumn, endColumn),
    endRow: Math.max(startRow, endRow),
  };
}

/** A reference result: the cells it covers, kept apart from a plain value for functions. */
interface Reference {
  kind: 'reference';
  /** Non-empty cells only, except that a one-cell reference always holds its one value. */
  cells: CellOperand[];
  single: boolean;
}

type Operand = FormulaValue | undefined | Reference;

function isReference(value: Operand): value is Reference {
  return typeof value === 'object' && value !== null && value.kind === 'reference';
}

/** Excel's significant-digit limit, so no 0.30000000000000004 is stored. */
export function excelNumber(value: number): number {
  if (!Number.isFinite(value)) return unresolved();
  const rounded = Number(value.toPrecision(MAX_SIGNIFICANT_DIGITS));
  return Object.is(rounded, -0) ? 0 : rounded;
}

function decimalShift(value: number, digits: number): number {
  // Shifting through the decimal text, not a binary multiply, so 1.005 to two places is 1.01.
  return Number(`${Math.abs(value).toPrecision(MAX_SIGNIFICANT_DIGITS)}e${digits}`);
}

function roundTo(value: number, digits: number, mode: 'half' | 'up' | 'down'): number {
  if (!Number.isFinite(digits)) return unresolved();
  const places = Math.trunc(digits);
  const shifted = decimalShift(value, places);
  const whole =
    mode === 'half'
      ? Math.floor(Number(shifted.toPrecision(MAX_SIGNIFICANT_DIGITS)) + 0.5)
      : mode === 'up'
        ? Math.ceil(Number(shifted.toPrecision(MAX_SIGNIFICANT_DIGITS)))
        : Math.floor(Number(shifted.toPrecision(MAX_SIGNIFICANT_DIGITS)));
  const magnitude = Number(`${whole}e${-places}`);
  return excelNumber(value < 0 ? -magnitude : magnitude);
}

function generalText(value: number): string {
  return String(excelNumber(value));
}

function toNumber(value: FormulaValue | undefined): number {
  if (value === undefined) return 0;
  if (typeof value === 'number') return value;
  if (typeof value === 'boolean') return value ? 1 : 0;
  // Text in arithmetic is #VALUE! unless Excel would read it as a number; typed numbers
  // are already numeric cells, so any text left here is not one.
  return unresolved();
}

function toText(value: FormulaValue | undefined): string {
  if (value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'boolean') return value ? 'TRUE' : 'FALSE';
  return generalText(value);
}

function toBoolean(value: FormulaValue | undefined): boolean {
  if (value === undefined) return false;
  if (typeof value === 'boolean') return value;
  if (typeof value === 'number') return value !== 0;
  const upper = value.toUpperCase();
  if (upper === 'TRUE') return true;
  if (upper === 'FALSE') return false;
  return unresolved();
}

const TYPE_RANK = { number: 0, string: 1, boolean: 2 } as const;

function compare(left: FormulaValue | undefined, right: FormulaValue | undefined): number {
  // An empty cell compares as 0, "" or FALSE, whichever the other side is.
  const a = left === undefined ? emptyLike(right) : left;
  const b = right === undefined ? emptyLike(left) : right;
  const rankA = TYPE_RANK[typeof a as keyof typeof TYPE_RANK];
  const rankB = TYPE_RANK[typeof b as keyof typeof TYPE_RANK];
  if (rankA !== rankB) return rankA - rankB;
  if (typeof a === 'string' && typeof b === 'string') {
    const x = a.toLowerCase();
    const y = b.toLowerCase();
    return x === y ? 0 : x < y ? -1 : 1;
  }
  const x = Number(a);
  const y = Number(b);
  return x === y ? 0 : x < y ? -1 : 1;
}

function emptyLike(other: FormulaValue | undefined): FormulaValue {
  if (typeof other === 'string') return '';
  if (typeof other === 'boolean') return false;
  return 0;
}

class FormulaParser {
  private position = 0;

  constructor(
    private readonly tokens: Token[],
    private readonly sheet: number,
    private readonly workbook: FormulaWorkbook,
  ) {}

  evaluate(): FormulaValue {
    const value = this.scalar(this.comparison());
    if (this.position !== this.tokens.length) return unresolved();
    return value === undefined ? 0 : value;
  }

  private peekOp(...ops: string[]): string | null {
    const token = this.tokens[this.position];
    return token?.type === 'op' && ops.includes(token.value) ? token.value : null;
  }

  private expectOp(op: string): void {
    if (this.peekOp(op) === null) unresolved();
    this.position += 1;
  }

  /** A single value: a one-cell reference reads that cell; a larger range is not a value. */
  private scalar(operand: Operand): FormulaValue | undefined {
    if (!isReference(operand)) return operand;
    if (!operand.single) return unresolved();
    return operand.cells[0];
  }

  private comparison(): Operand {
    let left = this.concatenation();
    for (
      let op = this.peekOp('=', '<>', '<', '>', '<=', '>=');
      op;
      op = this.peekOp('=', '<>', '<', '>', '<=', '>=')
    ) {
      this.position += 1;
      const order = compare(this.scalar(left), this.scalar(this.concatenation()));
      left =
        op === '='
          ? order === 0
          : op === '<>'
            ? order !== 0
            : op === '<'
              ? order < 0
              : op === '>'
                ? order > 0
                : op === '<='
                  ? order <= 0
                  : order >= 0;
    }
    return left;
  }

  private concatenation(): Operand {
    let left = this.additive();
    while (this.peekOp('&')) {
      this.position += 1;
      left = toText(this.scalar(left)) + toText(this.scalar(this.additive()));
      if (left.length > MAX_CELL_TEXT_LENGTH) return unresolved();
    }
    return left;
  }

  private additive(): Operand {
    let left = this.multiplicative();
    for (let op = this.peekOp('+', '-'); op; op = this.peekOp('+', '-')) {
      this.position += 1;
      const a = toNumber(this.scalar(left));
      const b = toNumber(this.scalar(this.multiplicative()));
      left = excelNumber(op === '+' ? a + b : a - b);
    }
    return left;
  }

  private multiplicative(): Operand {
    let left = this.power();
    for (let op = this.peekOp('*', '/'); op; op = this.peekOp('*', '/')) {
      this.position += 1;
      const a = toNumber(this.scalar(left));
      const b = toNumber(this.scalar(this.power()));
      if (op === '/' && b === 0) return unresolved();
      left = excelNumber(op === '*' ? a * b : a / b);
    }
    return left;
  }

  private power(): Operand {
    let left = this.unary();
    while (this.peekOp('^')) {
      this.position += 1;
      const base = toNumber(this.scalar(left));
      const exponent = toNumber(this.scalar(this.unary()));
      if (base === 0 && exponent <= 0) return unresolved();
      left = excelNumber(base ** exponent);
    }
    return left;
  }

  private unary(): Operand {
    const sign = this.peekOp('-', '+');
    if (sign) {
      this.position += 1;
      const value = this.unary();
      return sign === '-' ? excelNumber(-toNumber(this.scalar(value))) : value;
    }
    return this.percent();
  }

  private percent(): Operand {
    let value = this.primary();
    while (this.peekOp('%')) {
      this.position += 1;
      value = excelNumber(toNumber(this.scalar(value)) / 100);
    }
    return value;
  }

  private primary(): Operand {
    const token = this.tokens[this.position];
    if (!token) return unresolved();
    this.position += 1;
    switch (token.type) {
      case 'number':
        return token.value;
      case 'string':
        return token.value;
      case 'boolean':
        return token.value;
      case 'ref':
        return this.reference(token);
      case 'function':
        return this.call(token.name);
      case 'op':
        if (token.value !== '(') return unresolved();
        {
          const value = this.comparison();
          this.expectOp(')');
          return value;
        }
    }
  }

  private reference(token: Extract<Token, { type: 'ref' }>): Reference {
    const sheet = token.sheet === null ? this.sheet : this.workbook.sheetIndex(token.sheet);
    if (sheet < 0) return unresolved();
    const cells = this.workbook.cells(sheet, token);
    if (cells === null) return unresolved();
    const single = token.startRow === token.endRow && token.startColumn === token.endColumn;
    if (single && cells.length === 0) cells.push(undefined);
    return { kind: 'reference', cells, single };
  }

  private args(): Operand[] {
    this.expectOp('(');
    const args: Operand[] = [];
    if (this.peekOp(')')) {
      this.position += 1;
      return args;
    }
    for (;;) {
      args.push(this.comparison());
      if (this.peekOp(',')) {
        this.position += 1;
        continue;
      }
      this.expectOp(')');
      return args;
    }
  }

  private call(name: string): Operand {
    if (name === 'IF') return this.ifCall();
    const args = this.args();
    switch (name) {
      case 'SUM':
        return excelNumber(numbersOf(args).reduce((total, value) => total + value, 0));
      case 'AVERAGE': {
        const values = numbersOf(args);
        if (values.length === 0) return unresolved();
        return excelNumber(values.reduce((total, value) => total + value, 0) / values.length);
      }
      case 'MIN':
      case 'MAX': {
        // Excel gives 0 for MIN or MAX over no numbers.
        const values = numbersOf(args);
        if (values.length === 0) return 0;
        return values.reduce((best, value) =>
          name === 'MIN' ? Math.min(best, value) : Math.max(best, value),
        );
      }
      case 'COUNT':
        return countOf(args, (value) => typeof value === 'number');
      case 'COUNTA':
        return countOf(args, (value) => value !== undefined);
      case 'ROUND':
      case 'ROUNDUP':
      case 'ROUNDDOWN': {
        if (args.length !== 2) return unresolved();
        const value = toNumber(this.scalar(args[0]!));
        const digits = toNumber(this.scalar(args[1]!));
        return roundTo(
          value,
          digits,
          name === 'ROUND' ? 'half' : name === 'ROUNDUP' ? 'up' : 'down',
        );
      }
      case 'INT':
        if (args.length !== 1) return unresolved();
        return excelNumber(Math.floor(toNumber(this.scalar(args[0]!))));
      case 'MOD': {
        if (args.length !== 2) return unresolved();
        const number = toNumber(this.scalar(args[0]!));
        const divisor = toNumber(this.scalar(args[1]!));
        if (divisor === 0) return unresolved();
        return excelNumber(number - divisor * Math.floor(number / divisor));
      }
      case 'ABS':
        if (args.length !== 1) return unresolved();
        return Math.abs(toNumber(this.scalar(args[0]!)));
      case 'AND':
      case 'OR': {
        const values = logicalsOf(args);
        if (values.length === 0) return unresolved();
        return name === 'AND' ? values.every(Boolean) : values.some(Boolean);
      }
      case 'NOT':
        if (args.length !== 1) return unresolved();
        return !toBoolean(this.scalar(args[0]!));
      default:
        return unresolved();
    }
  }

  /** IF evaluates only the branch it takes, as Excel does, so the other may hold an error. */
  private ifCall(): Operand {
    this.expectOp('(');
    const condition = toBoolean(this.scalar(this.comparison()));
    // With no third argument a false condition gives FALSE.
    let taken: Operand = false;
    let index = 0;
    while (this.peekOp(',')) {
      this.position += 1;
      index += 1;
      if (index > 2) return unresolved();
      if (index === 1 ? condition : !condition) {
        taken = this.peekOp(',', ')') ? 0 : this.comparison();
      } else {
        this.skipArgument();
      }
    }
    this.expectOp(')');
    if (index === 0) return unresolved();
    return isReference(taken) ? this.scalar(taken) : taken;
  }

  /** Steps over one argument without evaluating it, keeping parentheses balanced. */
  private skipArgument(): void {
    let depth = 0;
    while (this.position < this.tokens.length) {
      const token = this.tokens[this.position]!;
      if (token.type === 'op') {
        if (token.value === '(') depth += 1;
        else if (token.value === ')') {
          if (depth === 0) return;
          depth -= 1;
        } else if (token.value === ',' && depth === 0) return;
      }
      this.position += 1;
    }
  }
}

/** Numbers an aggregate reads: references skip text, booleans and empty cells; typed text is #VALUE!. */
function numbersOf(args: Operand[]): number[] {
  const values: number[] = [];
  for (const arg of args) {
    if (isReference(arg)) {
      for (const cell of arg.cells) if (typeof cell === 'number') values.push(cell);
    } else if (typeof arg === 'number') values.push(arg);
    else if (typeof arg === 'boolean') values.push(arg ? 1 : 0);
    else if (arg === undefined) values.push(0);
    else return unresolved();
  }
  return values;
}

function countOf(args: Operand[], counts: (value: CellOperand) => boolean): number {
  let total = 0;
  for (const arg of args) {
    if (isReference(arg)) {
      for (const cell of arg.cells) if (counts(cell)) total += 1;
    } else if (counts(arg)) total += 1;
  }
  return total;
}

function logicalsOf(args: Operand[]): boolean[] {
  const values: boolean[] = [];
  for (const arg of args) {
    if (isReference(arg)) {
      for (const cell of arg.cells) {
        if (typeof cell === 'boolean') values.push(cell);
        else if (typeof cell === 'number') values.push(cell !== 0);
      }
    } else values.push(toBoolean(arg));
  }
  return values;
}

/**
 * The value of `formula` (without its leading `=`) in `sheet`, or `null` when it
 * cannot be given exactly as Excel would show it.
 */
export function evaluateFormula(
  formula: string,
  sheet: number,
  workbook: FormulaWorkbook,
): FormulaValue | null {
  if (formula.length > MAX_FORMULA_LENGTH || formulaRefusal(formula) || URL_TEXT.test(formula)) {
    return null;
  }
  try {
    const tokens = tokenize(formula);
    // Every function in the formula, taken branch or not, must be one this calculator knows:
    // a formula written live with a cached value carries nothing else.
    if (tokens.some((token) => token.type === 'function' && !CALCULATED.has(token.name))) {
      return null;
    }
    const value = new FormulaParser(tokens, sheet, workbook).evaluate();
    if (typeof value === 'string' && value.length > MAX_CELL_TEXT_LENGTH) return null;
    return typeof value === 'number' ? excelNumber(value) : value;
  } catch (error) {
    if (error instanceof Unresolved) return null;
    throw error;
  }
}
