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

/** Words that scale the figure before them. One letter is not enough: "12 m" is as likely metres. */
const MAGNITUDES: Readonly<Record<string, number>> = {
  k: 1e3,
  thousand: 1e3,
  mio: 1e6,
  million: 1e6,
  millions: 1e6,
  mln: 1e6,
  bn: 1e9,
  billion: 1e9,
  billions: 1e9,
  mrd: 1e9,
  tn: 1e12,
  trillion: 1e12,
  trillions: 1e12,
};
const UNCLEAR_LETTERS: Readonly<Record<string, number>> = { m: 1e6, b: 1e9, t: 1e12 };

interface StatedNumber {
  value: number;
  /** Half of the last digit written, which is how far a correctly rounded figure may be off. */
  tolerance: number;
}

function reading(whole: string, fraction: string, exponent: number): StatedNumber {
  return {
    value: Number(`${whole || '0'}.${fraction || '0'}`) * 10 ** exponent,
    tolerance: 0.5 * 10 ** (exponent - fraction.length),
  };
}

/**
 * Every value a written number may stand for. "15.750" is fifteen thousand in
 * German and fifteen and three quarters in English, and only the sum can tell.
 */
function readings(digits: string, exponent: number): StatedNumber[] {
  // A space or an apostrophe groups thousands and does nothing else.
  if (/[ '’]/u.test(digits) && !/^\d{1,3}(?:[ '’]\d{3})+(?:[.,]\d+)?$/u.test(digits)) return [];
  const separators = [...digits.matchAll(/[.,]/gu)];
  const plain = digits.replace(/[ '’]/gu, '');
  if (separators.length === 0) return [reading(plain, '', exponent)];
  const last = Math.max(plain.lastIndexOf('.'), plain.lastIndexOf(','));
  const tail = plain.slice(last + 1);
  const kinds = new Set(separators.map(([mark]) => mark));
  const found: StatedNumber[] = [];
  const grouped = /^\d{1,3}(?:[.,]\d{3})+$/u.test(plain);
  // One kind of mark, repeated or before three digits, may only group.
  if (kinds.size === 1 && grouped) found.push(reading(plain.replace(/[.,]/gu, ''), '', exponent));
  const mark = plain[last] ?? '.';
  const decimalOnce = plain.indexOf(mark) === last;
  if (decimalOnce) found.push(reading(plain.slice(0, last).replace(/[.,]/gu, ''), tail, exponent));
  return found;
}

const STATED =
  /^(\()?\s*([+-])?\s*[$€£¥₹]?\s*([+-])?(\d[\d.,'’ ]*?|[.,]\d+)(?:\s*(?:e|[*x]\s*10\s*\^)\s*([+-]?\d+))?\s*(%)?\s*(\p{L}+)?\s*(\))?[.,;:]?$/iu;

/**
 * What a figure may mean as an answer states it: "$1,240", "15.750 €", "12,5 %",
 * "3.2 million", "(5)". Empty when the whole of it is not understood, because a
 * figure that was only half read must never be called wrong.
 */
export function readStatedNumbers(text: string): StatedNumber[] {
  const plain = text
    .normalize('NFKC')
    .replace(/[\s\u00a0\u202f]+/gu, ' ')
    .replace(/[−–‒]/gu, '-')
    .replace(/×/gu, '*')
    .replace(/^(?:about|around|approximately|approx\.?|roughly|circa|ca\.?|~|≈|=)\s*/iu, '')
    .replace(/\s*(?:USD|EUR|GBP|JPY|CHF|INR|Rs\.?|[$€£¥₹])\s*$/iu, '')
    .replace(/^(?:USD|EUR|GBP|JPY|CHF|INR|Rs\.?)\s*/iu, '')
    .trim();
  const match = STATED.exec(plain);
  if (!match) return [];
  const [, open, sign, innerSign, digits = '', exponent, percent, unit, close] = match;
  if (Boolean(open) !== Boolean(close)) return [];
  const negative = Boolean(open) || sign === '-' || innerSign === '-';
  const bases = readings(digits.trim(), Number(exponent ?? 0));
  const word = unit?.toLowerCase();
  const scales = percent
    ? [0.01, 1]
    : word === undefined
      ? [1]
      : MAGNITUDES[word]
        ? [MAGNITUDES[word], 1]
        : UNCLEAR_LETTERS[word]
          ? [1, UNCLEAR_LETTERS[word]]
          : [1];
  return bases.flatMap(({ value, tolerance }) =>
    scales.map((scale) => ({
      value: (negative ? -value : value) * scale,
      tolerance: tolerance * scale,
    })),
  );
}

export type SumCheck =
  | { result: 'passed'; value: number }
  | { result: 'failed'; value: number }
  | { result: 'not_checked' };

/**
 * Whether a stated figure is what its expression gives. It is wrong only when no
 * way of reading it fits: the figure is written in the person's language and
 * with the person's units, and neither makes it a mistake.
 */
export function checkSum(expression: string, stated: string): SumCheck {
  const value = calculate(expression);
  const claims = readStatedNumbers(stated);
  if (value === null || claims.length === 0) return { result: 'not_checked' };
  const matches = claims.some(
    (claim) =>
      Math.abs(claim.value - value) <=
      Math.max(claim.tolerance * 1.0001, Math.abs(value) * 1e-9, Number.EPSILON),
  );
  return { result: matches ? 'passed' : 'failed', value };
}
