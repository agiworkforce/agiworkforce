/**
 * Conditional formatting of a worksheet, as the file states it: the rules a sheet holds under
 * `conditionalFormatting`, and the look they give the cells whose values meet them.
 *
 * The rules are read from the sheet part and evaluated against the values the file already
 * holds (stored numbers, cached formula results, text); nothing here calculates a cell. The
 * predicate of an `expression` rule is a small formula over those values, which this file
 * evaluates alone: comparisons, arithmetic, AND, OR, NOT, ABS, MOD, ISBLANK, ROW and COLUMN.
 * A rule that uses anything else, and the rule kinds that draw no fill or font (data bars and
 * icon sets), are left unpainted rather than guessed at. Every collection is bounded.
 */

const MAX_RULES = 200;
const MAX_RANGES_PER_BLOCK = 100;
const MAX_FORMULA_CHARS = 300;
const MAX_EVALUATIONS = 400_000;
const MAX_SCALE_STOPS = 3;
const MAX_REFERENCE_ROW = 1_048_576;
const MAX_REFERENCE_COLUMN = 16_384;

type Attributes = Readonly<Record<string, string>>;

export interface CellOverride {
  /** Six hex digits, no "#". */
  fill?: string;
  /** Six hex digits, no "#". */
  color?: string;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  strike?: boolean;
}

export type ConditionalValue = number | string | null;

export interface ConditionalValues {
  /** The value of a cell by worksheet row and column, both from zero; null for an empty cell. */
  at(row: number, column: number): ConditionalValue;
}

interface Area {
  top: number;
  left: number;
  bottom: number;
  right: number;
}

interface Stop {
  type: string;
  val: string | undefined;
}

interface Rule {
  order: number;
  type: string;
  operator: string | undefined;
  dxfId: number | null;
  priority: number;
  stopIfTrue: boolean;
  text: string | undefined;
  rank: number;
  percent: boolean;
  bottom: boolean;
  aboveAverage: boolean;
  equalAverage: boolean;
  stdDev: boolean;
  formulas: string[];
  stops: Stop[];
  colors: Attributes[];
  unsupported: boolean;
}

export interface ConditionalBlock {
  ranges: Area[];
  rules: Rule[];
}

function letters(text: string): number {
  let column = 0;
  for (const letter of text.toUpperCase()) column = column * 26 + letter.charCodeAt(0) - 64;
  return column - 1;
}

const SQREF_PART = /^\$?([A-Za-z]{1,3})\$?(\d{1,7})(?::\$?([A-Za-z]{1,3})\$?(\d{1,7}))?$/;

function sqref(raw: string | undefined): Area[] {
  const areas: Area[] = [];
  for (const part of (raw ?? '').split(/\s+/)) {
    if (areas.length >= MAX_RANGES_PER_BLOCK) break;
    const match = SQREF_PART.exec(part);
    if (!match) continue;
    const left = letters(match[1]!);
    const top = Number(match[2]) - 1;
    const right = match[3] ? letters(match[3]) : left;
    const bottom = match[4] ? Number(match[4]) - 1 : top;
    if (top < 0 || bottom < top || right < left || right >= MAX_REFERENCE_COLUMN) continue;
    areas.push({ top, left, bottom, right });
  }
  return areas;
}

function wholeNumber(raw: string | undefined, fallback: number): number {
  return raw !== undefined && /^-?\d{1,9}$/.test(raw.trim()) ? Number(raw) : fallback;
}

function on(raw: string | undefined, fallback: boolean): boolean {
  const value = raw?.trim().toLowerCase();
  if (value === '1' || value === 'true') return true;
  if (value === '0' || value === 'false') return false;
  return fallback;
}

/** Collects the conditional formatting of one worksheet part, fed its elements as they are read. */
export class ConditionalFormatReader {
  private readonly blocks: ConditionalBlock[] = [];
  private block: ConditionalBlock | null = null;
  private rule: Rule | null = null;
  private formula: string[] | null = null;
  private inScale = false;
  private count = 0;

  open(name: string, attributes: Attributes): void {
    if (name === 'conditionalFormatting') {
      this.block = { ranges: sqref(attributes['sqref']), rules: [] };
    } else if (name === 'cfRule') {
      if (!this.block || this.count >= MAX_RULES) {
        this.rule = null;
        return;
      }
      const dxf = attributes['dxfId'];
      this.rule = {
        order: this.count,
        type: attributes['type'] ?? '',
        operator: attributes['operator'],
        dxfId: dxf !== undefined && /^\d{1,9}$/.test(dxf.trim()) ? Number(dxf) : null,
        priority: wholeNumber(attributes['priority'], Number.MAX_SAFE_INTEGER),
        stopIfTrue: on(attributes['stopIfTrue'], false),
        text: attributes['text'],
        rank: wholeNumber(attributes['rank'], 10),
        percent: on(attributes['percent'], false),
        bottom: on(attributes['bottom'], false),
        aboveAverage: on(attributes['aboveAverage'], true),
        equalAverage: on(attributes['equalAverage'], false),
        stdDev: attributes['stdDev'] !== undefined,
        formulas: [],
        stops: [],
        colors: [],
        unsupported: false,
      };
      this.count += 1;
      this.block.rules.push(this.rule);
    } else if (!this.rule) {
      return;
    } else if (name === 'formula') {
      this.formula = [];
    } else if (name === 'colorScale') {
      this.inScale = true;
    } else if (name === 'dataBar' || name === 'iconSet') {
      this.rule.unsupported = true;
    } else if (name === 'cfvo' && this.inScale) {
      if (this.rule.stops.length >= MAX_SCALE_STOPS) this.rule.unsupported = true;
      else this.rule.stops.push({ type: attributes['type'] ?? '', val: attributes['val'] });
    } else if (name === 'color' && this.inScale) {
      if (this.rule.colors.length >= MAX_SCALE_STOPS) this.rule.unsupported = true;
      else this.rule.colors.push(attributes);
    }
  }

  text(value: string): void {
    this.formula?.push(value);
  }

  close(name: string): void {
    if (name === 'formula' && this.formula && this.rule) {
      const text = this.formula.join('').trim();
      if (text.length > MAX_FORMULA_CHARS) this.rule.unsupported = true;
      this.rule.formulas.push(text);
      this.formula = null;
    } else if (name === 'colorScale') {
      this.inScale = false;
    } else if (name === 'cfRule') {
      this.rule = null;
    } else if (name === 'conditionalFormatting') {
      if (this.block && this.block.ranges.length > 0 && this.block.rules.length > 0) {
        this.blocks.push(this.block);
      }
      this.block = null;
      this.rule = null;
    }
  }

  get formats(): readonly ConditionalBlock[] {
    return this.blocks;
  }
}

// ---------------------------------------------------------------------------------------------
// The predicate formulas of `cellIs` operands and `expression` rules.

type Scalar = number | string | boolean | null;

type Node =
  | { kind: 'literal'; value: Scalar }
  | { kind: 'cell'; row: number; rowAbsolute: boolean; column: number; columnAbsolute: boolean }
  | { kind: 'unary'; operand: Node }
  | { kind: 'binary'; operator: string; left: Node; right: Node }
  | { kind: 'call'; name: string; args: Node[] };

const TOKEN =
  /\s*(?:(\d+(?:\.\d+)?(?:[eE][+-]?\d+)?)|"((?:[^"]|"")*)"|(\$?[A-Za-z]{1,3}\$?\d{1,7})(?![\w(!.])|([A-Za-z][A-Za-z0-9.]*)(?=\()|(TRUE|FALSE)(?![\w(])|(<=|>=|<>|[-+*/<>=(),&]))/y;

interface Token {
  kind: 'number' | 'text' | 'cell' | 'function' | 'boolean' | 'symbol';
  text: string;
}

function tokenize(formula: string): Token[] | null {
  const tokens: Token[] = [];
  let at = 0;
  const source = formula.trim().replace(/^=/, '');
  while (at < source.length) {
    TOKEN.lastIndex = at;
    const match = TOKEN.exec(source);
    if (!match) return source.slice(at).trim() === '' ? tokens : null;
    at = TOKEN.lastIndex;
    if (match[1] !== undefined) tokens.push({ kind: 'number', text: match[1] });
    else if (match[2] !== undefined)
      tokens.push({ kind: 'text', text: match[2].replace(/""/g, '"') });
    else if (match[3] !== undefined) tokens.push({ kind: 'cell', text: match[3] });
    else if (match[4] !== undefined)
      tokens.push({ kind: 'function', text: match[4].toUpperCase() });
    else if (match[5] !== undefined) tokens.push({ kind: 'boolean', text: match[5] });
    else if (match[6] !== undefined) tokens.push({ kind: 'symbol', text: match[6] });
  }
  return tokens;
}

const FUNCTIONS: Readonly<Record<string, readonly [number, number]>> = {
  AND: [1, 8],
  OR: [1, 8],
  NOT: [1, 1],
  ABS: [1, 1],
  MOD: [2, 2],
  ISBLANK: [1, 1],
  ROW: [0, 0],
  COLUMN: [0, 0],
};
const MAX_DEPTH = 12;

function compileFormula(formula: string): Node | null {
  const tokens = tokenize(formula);
  if (!tokens || tokens.length === 0) return null;
  let at = 0;
  let failed = false;
  const peek = () => tokens[at];
  const symbol = (text: string) => peek()?.kind === 'symbol' && peek()!.text === text;
  const fail = (): Node => {
    failed = true;
    return { kind: 'literal', value: null };
  };

  const comparison = (depth: number): Node => {
    let left = additive(depth);
    for (;;) {
      const token = peek();
      if (
        !token ||
        token.kind !== 'symbol' ||
        !['<', '<=', '>', '>=', '=', '<>'].includes(token.text)
      ) {
        return left;
      }
      at += 1;
      left = { kind: 'binary', operator: token.text, left, right: additive(depth) };
    }
  };
  const additive = (depth: number): Node => {
    let left = multiplicative(depth);
    while (symbol('+') || symbol('-')) {
      const operator = tokens[at]!.text;
      at += 1;
      left = { kind: 'binary', operator, left, right: multiplicative(depth) };
    }
    return left;
  };
  const multiplicative = (depth: number): Node => {
    let left = unary(depth);
    while (symbol('*') || symbol('/')) {
      const operator = tokens[at]!.text;
      at += 1;
      left = { kind: 'binary', operator, left, right: unary(depth) };
    }
    return left;
  };
  const unary = (depth: number): Node => {
    if (symbol('-')) {
      at += 1;
      return { kind: 'unary', operand: unary(depth) };
    }
    if (symbol('+')) {
      at += 1;
      return unary(depth);
    }
    return primary(depth);
  };
  const primary = (depth: number): Node => {
    const token = peek();
    if (!token || depth > MAX_DEPTH) return fail();
    at += 1;
    if (token.kind === 'number') return { kind: 'literal', value: Number(token.text) };
    if (token.kind === 'text') return { kind: 'literal', value: token.text };
    if (token.kind === 'boolean') return { kind: 'literal', value: token.text === 'TRUE' };
    if (token.kind === 'cell') {
      const match = /^(\$?)([A-Za-z]{1,3})(\$?)(\d{1,7})$/.exec(token.text);
      const row = match ? Number(match[4]) - 1 : -1;
      const column = match ? letters(match[2]!) : -1;
      if (!match || row < 0 || row >= MAX_REFERENCE_ROW || column >= MAX_REFERENCE_COLUMN) {
        return fail();
      }
      return {
        kind: 'cell',
        row,
        rowAbsolute: match[3] === '$',
        column,
        columnAbsolute: match[1] === '$',
      };
    }
    if (token.kind === 'function') {
      const limits = FUNCTIONS[token.text];
      if (!limits || !symbol('(')) return fail();
      at += 1;
      const args: Node[] = [];
      if (!symbol(')')) {
        for (;;) {
          args.push(comparison(depth + 1));
          if (symbol(',')) {
            at += 1;
            continue;
          }
          break;
        }
      }
      if (!symbol(')')) return fail();
      at += 1;
      if (args.length < limits[0] || args.length > limits[1]) return fail();
      return { kind: 'call', name: token.text, args };
    }
    if (token.text === '(') {
      const inner = comparison(depth + 1);
      if (!symbol(')')) return fail();
      at += 1;
      return inner;
    }
    return fail();
  };

  const root = comparison(0);
  return failed || at !== tokens.length ? null : root;
}

interface CellPosition {
  row: number;
  column: number;
}

interface EvaluationContext {
  values: ConditionalValues;
  /** The top-left cell of the rule's first range, which relative references are written from. */
  anchor: CellPosition;
  cell: CellPosition;
}

function typeRank(value: Scalar): number {
  return typeof value === 'number' ? 1 : typeof value === 'string' ? 2 : 3;
}

function compareScalars(operator: string, left: Scalar, right: Scalar): boolean {
  const a = left ?? (typeof right === 'string' ? '' : typeof right === 'boolean' ? false : 0);
  const b = right ?? (typeof left === 'string' ? '' : typeof left === 'boolean' ? false : 0);
  let order: number;
  if (typeRank(a) !== typeRank(b)) order = typeRank(a) - typeRank(b);
  else if (typeof a === 'string' && typeof b === 'string') {
    const [x, y] = [a.toLowerCase(), b.toLowerCase()];
    order = x < y ? -1 : x > y ? 1 : 0;
  } else order = Number(a) - Number(b);
  switch (operator) {
    case '<':
      return order < 0;
    case '<=':
      return order <= 0;
    case '>':
      return order > 0;
    case '>=':
      return order >= 0;
    case '=':
      return order === 0;
    default:
      return order !== 0;
  }
}

function numberOf(value: Scalar): number | null {
  if (typeof value === 'number') return value;
  if (value === null) return 0;
  if (typeof value === 'boolean') return value ? 1 : 0;
  const parsed = Number(value.trim());
  return value.trim() !== '' && Number.isFinite(parsed) ? parsed : null;
}

function truthy(value: Scalar): boolean {
  if (typeof value === 'number') return value !== 0;
  if (typeof value === 'boolean') return value;
  return false;
}

function evaluate(node: Node, context: EvaluationContext): Scalar {
  switch (node.kind) {
    case 'literal':
      return node.value;
    case 'cell': {
      const row = node.rowAbsolute ? node.row : node.row + context.cell.row - context.anchor.row;
      const column = node.columnAbsolute
        ? node.column
        : node.column + context.cell.column - context.anchor.column;
      if (row < 0 || column < 0) return null;
      return context.values.at(row, column);
    }
    case 'unary': {
      const value = numberOf(evaluate(node.operand, context));
      return value === null ? null : -value;
    }
    case 'binary': {
      const left = evaluate(node.left, context);
      const right = evaluate(node.right, context);
      if (['<', '<=', '>', '>=', '=', '<>'].includes(node.operator)) {
        return compareScalars(node.operator, left, right);
      }
      const [a, b] = [numberOf(left), numberOf(right)];
      if (a === null || b === null) return null;
      if (node.operator === '+') return a + b;
      if (node.operator === '-') return a - b;
      if (node.operator === '*') return a * b;
      return b === 0 ? null : a / b;
    }
    case 'call': {
      const args = node.args.map((arg) => evaluate(arg, context));
      switch (node.name) {
        case 'AND':
          return args.every(truthy);
        case 'OR':
          return args.some(truthy);
        case 'NOT':
          return !truthy(args[0] ?? null);
        case 'ABS': {
          const value = numberOf(args[0] ?? null);
          return value === null ? null : Math.abs(value);
        }
        case 'MOD': {
          const [a, b] = [numberOf(args[0] ?? null), numberOf(args[1] ?? null)];
          return a === null || b === null || b === 0 ? null : a - b * Math.floor(a / b);
        }
        case 'ISBLANK': {
          const value = args[0] ?? null;
          return value === null;
        }
        case 'ROW':
          return context.cell.row + 1;
        default:
          return context.cell.column + 1;
      }
    }
  }
}

// ---------------------------------------------------------------------------------------------
// Which cells a rule formats, and how.

export interface ConditionalInput {
  blocks: readonly ConditionalBlock[];
  /** The worksheet rows and columns the sheet draws, both from zero; rules paint only inside. */
  grid: { top: number; bottom: number; columns: number };
  values: ConditionalValues;
  /** The look of a differential style by its index, or null when it is missing or empty. */
  differential(index: number): CellOverride | null;
  /** The six hex digits of a colour element's attributes, or null. */
  colour(attributes: Attributes): string | null;
  /** A number that identifies a cell, the same on every call for the same worksheet cell. */
  key(row: number, column: number): number;
}

type Matcher = (position: CellPosition, value: ConditionalValue) => CellOverride | null;

function cellsOf(block: ConditionalBlock, grid: ConditionalInput['grid']): CellPosition[] {
  const cells: CellPosition[] = [];
  for (const range of block.ranges) {
    const bottom = Math.min(range.bottom, grid.bottom);
    const right = Math.min(range.right, grid.columns - 1);
    for (let row = Math.max(range.top, grid.top); row <= bottom; row += 1) {
      for (let column = range.left; column <= right; column += 1) cells.push({ row, column });
    }
  }
  return cells;
}

function shownText(value: ConditionalValue): string {
  return value === null ? '' : String(value);
}

function interpolate(from: string, to: string, share: number): string {
  const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  let out = '';
  for (const at of [0, 2, 4]) {
    const value = Math.round(channel(from, at) + (channel(to, at) - channel(from, at)) * share);
    out += Math.max(0, Math.min(255, value)).toString(16).padStart(2, '0');
  }
  return out.toUpperCase();
}

function percentile(sorted: readonly number[], share: number): number {
  const at = (sorted.length - 1) * Math.max(0, Math.min(1, share));
  const low = Math.floor(at);
  const high = Math.ceil(at);
  return sorted[low]! + (sorted[high]! - sorted[low]!) * (at - low);
}

function colourScale(
  rule: Rule,
  numbers: readonly number[],
  input: ConditionalInput,
): Matcher | null {
  if (rule.stops.length < 2 || rule.stops.length !== rule.colors.length || numbers.length === 0) {
    return null;
  }
  const colours = rule.colors.map((attributes) => input.colour(attributes));
  if (colours.some((colour) => colour === null)) return null;
  const sorted = [...numbers].sort((a, b) => a - b);
  const thresholds: number[] = [];
  for (const stop of rule.stops) {
    const given = stop.val === undefined ? null : Number(stop.val);
    let threshold: number;
    if (stop.type === 'min') threshold = sorted[0]!;
    else if (stop.type === 'max') threshold = sorted[sorted.length - 1]!;
    else if (stop.type === 'num' && given !== null && Number.isFinite(given)) threshold = given;
    else if (stop.type === 'percent' && given !== null && Number.isFinite(given)) {
      threshold = sorted[0]! + ((sorted[sorted.length - 1]! - sorted[0]!) * given) / 100;
    } else if (stop.type === 'percentile' && given !== null && Number.isFinite(given)) {
      threshold = percentile(sorted, given / 100);
    } else return null;
    thresholds.push(threshold);
  }
  return (_position, value) => {
    if (typeof value !== 'number') return null;
    let colour: string;
    if (value <= thresholds[0]!) colour = colours[0]!;
    else if (value >= thresholds[thresholds.length - 1]!) colour = colours[colours.length - 1]!;
    else {
      let segment = 0;
      while (segment < thresholds.length - 2 && value > thresholds[segment + 1]!) segment += 1;
      const span = thresholds[segment + 1]! - thresholds[segment]!;
      colour = interpolate(
        colours[segment]!,
        colours[segment + 1]!,
        span > 0 ? (value - thresholds[segment]!) / span : 0,
      );
    }
    return { fill: colour };
  };
}

function ruleMatcher(
  rule: Rule,
  block: ConditionalBlock,
  cells: readonly CellPosition[],
  input: ConditionalInput,
): Matcher | null {
  if (rule.unsupported) return null;
  const anchor: CellPosition = { row: block.ranges[0]!.top, column: block.ranges[0]!.left };
  const context = (cell: CellPosition): EvaluationContext => ({
    values: input.values,
    anchor,
    cell,
  });
  const numbers = (): number[] =>
    cells.flatMap((cell) => {
      const value = input.values.at(cell.row, cell.column);
      return typeof value === 'number' ? [value] : [];
    });

  if (rule.type === 'colorScale') return colourScale(rule, numbers(), input);

  const style = rule.dxfId === null ? null : input.differential(rule.dxfId);
  if (!style) return null;
  const apply = (hit: boolean): CellOverride | null => (hit ? style : null);

  switch (rule.type) {
    case 'cellIs': {
      const operands = rule.formulas.map(compileFormula);
      const operator = rule.operator ?? '';
      const between = operator === 'between' || operator === 'notBetween';
      if (operands.length < (between ? 2 : 1) || operands.some((operand) => operand === null)) {
        return null;
      }
      const symbols: Readonly<Record<string, string>> = {
        lessThan: '<',
        lessThanOrEqual: '<=',
        greaterThan: '>',
        greaterThanOrEqual: '>=',
        equal: '=',
        notEqual: '<>',
      };
      if (!between && !symbols[operator]) return null;
      return (position, value) => {
        const at = context(position);
        const first = evaluate(operands[0]!, at);
        if (!between) return apply(compareScalars(symbols[operator]!, value, first));
        const inside =
          compareScalars('>=', value, first) &&
          compareScalars('<=', value, evaluate(operands[1]!, at));
        return apply(operator === 'between' ? inside : !inside);
      };
    }
    case 'expression': {
      const predicate = rule.formulas[0] ? compileFormula(rule.formulas[0]) : null;
      if (!predicate) return null;
      return (position) => apply(truthy(evaluate(predicate, context(position))));
    }
    case 'containsText':
    case 'notContainsText':
    case 'beginsWith':
    case 'endsWith': {
      const needle = rule.text?.toLowerCase();
      if (!needle) return null;
      return (_position, value) => {
        const text = shownText(value).toLowerCase();
        const hit =
          rule.type === 'beginsWith'
            ? text.startsWith(needle)
            : rule.type === 'endsWith'
              ? text.endsWith(needle)
              : text.includes(needle);
        return apply(rule.type === 'notContainsText' ? !hit : hit);
      };
    }
    case 'containsBlanks':
    case 'notContainsBlanks':
      return (_position, value) =>
        apply((value === null || value === '') === (rule.type === 'containsBlanks'));
    case 'duplicateValues':
    case 'uniqueValues': {
      const seen = new Map<string, number>();
      for (const cell of cells) {
        const value = input.values.at(cell.row, cell.column);
        if (value === null || value === '') continue;
        const key = `${typeof value}:${shownText(value).toLowerCase()}`;
        seen.set(key, (seen.get(key) ?? 0) + 1);
      }
      return (_position, value) => {
        if (value === null || value === '') return null;
        const count = seen.get(`${typeof value}:${shownText(value).toLowerCase()}`) ?? 0;
        return apply(rule.type === 'duplicateValues' ? count > 1 : count === 1);
      };
    }
    case 'top10': {
      const sorted = numbers().sort((a, b) => b - a);
      if (sorted.length === 0 || rule.rank < 1) return null;
      const take = Math.max(
        1,
        Math.min(
          sorted.length,
          rule.percent ? Math.floor((sorted.length * rule.rank) / 100) : rule.rank,
        ),
      );
      const edge = rule.bottom ? sorted[sorted.length - take]! : sorted[take - 1]!;
      return (_position, value) =>
        typeof value !== 'number' ? null : apply(rule.bottom ? value <= edge : value >= edge);
    }
    case 'aboveAverage': {
      if (rule.stdDev) return null;
      const all = numbers();
      if (all.length === 0) return null;
      const mean = all.reduce((sum, value) => sum + value, 0) / all.length;
      return (_position, value) => {
        if (typeof value !== 'number') return null;
        if (value === mean) return apply(rule.equalAverage);
        return apply(rule.aboveAverage ? value > mean : value < mean);
      };
    }
    default:
      return null;
  }
}

/**
 * The look the conditional formatting gives each cell inside the grid, keyed by `input.key`.
 * Rules apply in priority order; a property an earlier rule set is not changed by a later one,
 * and a rule marked stop-if-true ends the rules for its cell.
 */
export function conditionalOverrides(input: ConditionalInput): Map<number, CellOverride> {
  const result = new Map<number, CellOverride>();
  const stopped = new Set<number>();
  const rules = input.blocks
    .flatMap((block) => block.rules.map((rule) => ({ block, rule })))
    .sort((a, b) => a.rule.priority - b.rule.priority || a.rule.order - b.rule.order);
  let budget = MAX_EVALUATIONS;
  for (const { block, rule } of rules) {
    const cells = cellsOf(block, input.grid);
    if (cells.length > budget) break;
    const matcher = ruleMatcher(rule, block, cells, input);
    if (!matcher) continue;
    budget -= cells.length;
    for (const cell of cells) {
      const key = input.key(cell.row, cell.column);
      if (stopped.has(key)) continue;
      const matched = matcher(cell, input.values.at(cell.row, cell.column));
      if (!matched) continue;
      const current = result.get(key) ?? {};
      for (const property of Object.keys(matched) as (keyof CellOverride)[]) {
        if (current[property] === undefined)
          Object.assign(current, { [property]: matched[property] });
      }
      result.set(key, current);
      if (rule.stopIfTrue) stopped.add(key);
    }
  }
  return result;
}
