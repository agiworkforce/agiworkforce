/**
 * Works out an arithmetic expression a model wrote, so a sum in an answer is
 * checked by doing it again rather than by asking a model whether it looks right.
 */
type Token =
  | { kind: 'number'; value: number }
  | { kind: 'name'; value: string }
  | { kind: 'symbol'; value: string };

const MAX_EXPRESSION_CHARS = 500;
const MAX_NESTING = 40;

const FUNCTIONS: Readonly<Record<string, (args: readonly number[]) => number>> = {
  sqrt: ([x = NaN]) => Math.sqrt(x),
  abs: ([x = NaN]) => Math.abs(x),
  ln: ([x = NaN]) => Math.log(x),
  log: ([x = NaN]) => Math.log10(x),
  log10: ([x = NaN]) => Math.log10(x),
  log2: ([x = NaN]) => Math.log2(x),
  exp: ([x = NaN]) => Math.exp(x),
  round: ([x = NaN, digits = 0]) => {
    const scale = 10 ** digits;
    return Math.round(x * scale) / scale;
  },
  floor: ([x = NaN]) => Math.floor(x),
  ceil: ([x = NaN]) => Math.ceil(x),
  min: (args) => (args.length > 0 ? Math.min(...args) : NaN),
  max: (args) => (args.length > 0 ? Math.max(...args) : NaN),
  sum: (args) => args.reduce((total, value) => total + value, 0),
};

const CONSTANTS: Readonly<Record<string, number>> = { pi: Math.PI, e: Math.E };

function tokenize(source: string): Token[] | null {
  const tokens: Token[] = [];
  let rest = source.replace(/[×·]/gu, '*').replace(/÷/gu, '/').replace(/[−–]/gu, '-');
  while (rest.length > 0) {
    const space = /^\s+/u.exec(rest);
    if (space) {
      rest = rest.slice(space[0].length);
      continue;
    }
    // A comma groups digits only in full groups of three; elsewhere it separates arguments.
    const number = /^(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?(?:e[+-]?\d+)?|^\.\d+/iu.exec(rest);
    if (number) {
      tokens.push({ kind: 'number', value: Number(number[0].replace(/,/gu, '')) });
      rest = rest.slice(number[0].length);
      continue;
    }
    const name = /^[a-z][a-z0-9]*/iu.exec(rest);
    if (name) {
      tokens.push({ kind: 'name', value: name[0].toLowerCase() });
      rest = rest.slice(name[0].length);
      continue;
    }
    const symbol = /^(?:\*\*|[-+*/^%(),$€£])/u.exec(rest);
    if (!symbol) return null;
    if (!'$€£'.includes(symbol[0])) {
      tokens.push({ kind: 'symbol', value: symbol[0] === '**' ? '^' : symbol[0] });
    }
    rest = rest.slice(symbol[0].length);
  }
  return tokens;
}

/** The value of an arithmetic expression, or null when it is not one. */
export function calculate(expression: string): number | null {
  if (expression.length === 0 || expression.length > MAX_EXPRESSION_CHARS) return null;
  const tokens = tokenize(expression);
  if (!tokens || tokens.length === 0) return null;
  let at = 0;
  let depth = 0;
  let valid = true;

  const symbolIs = (value: string): boolean => {
    const token = tokens[at];
    return token?.kind === 'symbol' && token.value === value;
  };
  const take = (value: string): boolean => {
    if (!symbolIs(value)) return false;
    at += 1;
    return true;
  };

  function sum(): number {
    let left = product();
    for (;;) {
      if (take('+')) left += product();
      else if (take('-')) left -= product();
      else return left;
    }
  }
  function product(): number {
    let left = signed();
    for (;;) {
      if (take('*')) left *= signed();
      else if (take('/')) left /= signed();
      else return left;
    }
  }
  function signed(): number {
    if (take('-')) return -signed();
    if (take('+')) return signed();
    return power();
  }
  function power(): number {
    const base = percent();
    return take('^') ? base ** signed() : base;
  }
  function percent(): number {
    let value = atom();
    while (take('%')) value /= 100;
    return value;
  }
  function atom(): number {
    const token = tokens?.[at];
    depth += 1;
    try {
      if (!token || depth > MAX_NESTING) return fail();
      if (token.kind === 'number') {
        at += 1;
        return token.value;
      }
      if (token.kind === 'name') {
        at += 1;
        const fn = FUNCTIONS[token.value];
        if (fn && take('(')) {
          const args = [sum()];
          while (take(',')) args.push(sum());
          return take(')') ? fn(args) : fail();
        }
        return CONSTANTS[token.value] ?? fail();
      }
      if (take('(')) {
        const value = sum();
        return take(')') ? value : fail();
      }
      return fail();
    } finally {
      depth -= 1;
    }
  }
  function fail(): number {
    valid = false;
    at = tokens?.length ?? 0;
    return NaN;
  }

  const value = sum();
  return valid && at === tokens.length && Number.isFinite(value) ? value : null;
}

const MAGNITUDES: Readonly<Record<string, number>> = {
  k: 1e3,
  thousand: 1e3,
  m: 1e6,
  million: 1e6,
  b: 1e9,
  bn: 1e9,
  billion: 1e9,
  t: 1e12,
  trillion: 1e12,
};

interface StatedNumber {
  value: number;
  /** Half of the last digit written, which is how far a correctly rounded figure may be off. */
  tolerance: number;
}

/** A figure as an answer states it: "$1,240", "12.5%", "3.2 million". */
export function readStatedNumber(text: string): StatedNumber | null {
  const match = /^[^\d.+-]*([+-]?(?:\d{1,3}(?:,\d{3})+|\d+)?(?:\.(\d+))?)\s*(%|[a-z]+)?/iu.exec(
    text.trim(),
  );
  const digits = match?.[1];
  if (!digits || !/\d/u.test(digits)) return null;
  const unit = match?.[3]?.toLowerCase();
  const scale = unit === '%' ? 0.01 : ((unit ? MAGNITUDES[unit] : undefined) ?? 1);
  const value = Number(digits.replace(/,/gu, ''));
  if (!Number.isFinite(value)) return null;
  return { value: value * scale, tolerance: 0.5 * 10 ** -(match?.[2]?.length ?? 0) * scale };
}

export type SumCheck =
  | { result: 'passed'; value: number }
  | { result: 'failed'; value: number }
  | { result: 'not_checked' };

/**
 * Whether a stated figure is what its expression gives. A percentage may be
 * written against an expression that gives the fraction or the whole number.
 */
export function checkSum(expression: string, stated: string): SumCheck {
  const value = calculate(expression);
  const claim = readStatedNumber(stated);
  if (value === null || claim === null) return { result: 'not_checked' };
  const near = (candidate: number): boolean =>
    Math.abs(candidate - value) <=
    Math.max(claim.tolerance * 1.0001, Math.abs(value) * 1e-9, Number.EPSILON);
  const matches =
    near(claim.value) ||
    (stated.includes('%') &&
      Math.abs(claim.value * 100 - value) <= Math.max(claim.tolerance * 100.01, 1e-9));
  return { result: matches ? 'passed' : 'failed', value };
}
