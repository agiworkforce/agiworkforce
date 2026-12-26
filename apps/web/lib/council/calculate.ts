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

interface MathFunction {
  least: number;
  most: number;
  run(args: readonly number[]): number;
}

const ofOne = (run: (x: number) => number): MathFunction => ({
  least: 1,
  most: 1,
  run: ([x = NaN]) => run(x),
});
const ofMany = (run: (args: readonly number[]) => number): MathFunction => ({
  least: 2,
  most: Infinity,
  run,
});

const FUNCTIONS: Readonly<Record<string, MathFunction>> = {
  sqrt: ofOne(Math.sqrt),
  abs: ofOne(Math.abs),
  ln: ofOne(Math.log),
  log: ofOne(Math.log10),
  log10: ofOne(Math.log10),
  log2: ofOne(Math.log2),
  exp: ofOne(Math.exp),
  floor: ofOne(Math.floor),
  ceil: ofOne(Math.ceil),
  round: {
    least: 1,
    most: 2,
    run: ([x = NaN, digits = 0]) => {
      const scale = 10 ** digits;
      return Math.round(x * scale) / scale;
    },
  },
  min: ofMany((args) => Math.min(...args)),
  max: ofMany((args) => Math.max(...args)),
  sum: ofMany((args) => args.reduce((total, value) => total + value, 0)),
};

const CONSTANTS: Readonly<Record<string, number>> = { pi: Math.PI, e: Math.E };

/** A comma groups digits only in full groups of three. */
const GROUPED_NUMBER = /^(?:\d{1,3}(?:,\d{3})+(?!\d)|\d+)(?:\.\d+)?(?:e[+-]?\d+)?|^\.\d+/iu;
const PLAIN_NUMBER = /^\d+(?:\.\d+)?(?:e[+-]?\d+)?|^\.\d+/iu;

function tokenize(source: string, groupedInCalls: boolean): Token[] | null {
  const tokens: Token[] = [];
  /** For each open parenthesis, whether it holds the arguments of a function. */
  const calls: boolean[] = [];
  let rest = source.replace(/[×·]/gu, '*').replace(/÷/gu, '/').replace(/[−–]/gu, '-');
  while (rest.length > 0) {
    const space = /^\s+/u.exec(rest);
    if (space) {
      rest = rest.slice(space[0].length);
      continue;
    }
    const grouped = groupedInCalls || !calls.includes(true);
    const number = (grouped ? GROUPED_NUMBER : PLAIN_NUMBER).exec(rest);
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
    if (symbol[0] === '(') calls.push(tokens.at(-1)?.kind === 'name');
    if (symbol[0] === ')') calls.pop();
    if (!'$€£'.includes(symbol[0])) {
      tokens.push({ kind: 'symbol', value: symbol[0] === '**' ? '^' : symbol[0] });
    }
    rest = rest.slice(symbol[0].length);
  }
  return tokens;
}

function evaluate(expression: string, groupedInCalls: boolean): number | null {
  if (expression.length === 0 || expression.length > MAX_EXPRESSION_CHARS) return null;
  const tokens = tokenize(expression, groupedInCalls);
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
          const fits = args.length >= fn.least && args.length <= fn.most;
          return take(')') && fits ? fn.run(args) : fail();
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

/**
 * The values an expression can have. In "sum(1,250, 300)" the first comma may
 * separate or group; separating comes first, as in any function.
 */
function valuesOf(expression: string): number[] {
  return [...new Set([false, true].flatMap((grouped) => evaluate(expression, grouped) ?? []))];
}

/** The value of an arithmetic expression, or null when it is not one. */
export function calculate(expression: string): number | null {
  return valuesOf(expression)[0] ?? null;
}

/** Words that scale the figure before them, in the languages of the interface. */
const MAGNITUDES: ReadonlyMap<string, number> = new Map(
  (
    [
      [1e3, 'k thousand tausend tsd mil mila mille тыс тысяча тысячи тысяч ألف آلاف हजार हज़ार'],
      [1e5, 'lakh lakhs lac lacs लाख'],
      [
        1e6,
        'mio mln million millions millionen millón millones milhão milhões milione milioni млн миллион миллиона миллионов مليون ملايين मिलियन',
      ],
      [1e7, 'crore crores करोड़'],
      [
        1e9,
        'bn billion billions mrd md mds mld milliarde milliarden milliard milliards millardo millardos bilhão bilhões miliardo miliardi млрд миллиард миллиарда миллиардов مليار مليارات अरब बिलियन',
      ],
      [
        1e12,
        'tn trillion trillions billionen trilhão trilhões трлн триллион триллиона триллионов تريليون',
      ],
    ] as const
  ).flatMap(([scale, words]) =>
    words.split(' ').map((word): [string, number] => [word.normalize('NFKC'), scale]),
  ),
);
/** What the same word is in another language: a German or French billion is a million millions. */
const ELSEWHERE: ReadonlyMap<string, number> = new Map([
  ['billion', 1e12],
  ['billions', 1e12],
  ['trillion', 1e18],
  ['trillions', 1e18],
  ['mil', 1e6],
]);
const LETTERS: ReadonlyMap<string, number> = new Map([
  ['m', 1e6],
  ['b', 1e9],
  ['t', 1e12],
]);
/** Chinese, Japanese and Korean multiply these: 千万 is a thousand times ten thousand. */
const CHARACTERS: ReadonlyMap<string, number> = new Map(
  (
    [
      [10, '十십'],
      [1e2, '百백'],
      [1e3, '千천'],
      [1e4, '万萬만'],
      [1e8, '亿億억'],
      [1e12, '兆조'],
    ] as const
  ).flatMap(([scale, characters]) =>
    [...characters].map((character): [string, number] => [character, scale]),
  ),
);

/** Scales a sum can be worked out in without saying so, as a table in millions is. */
const THOUSANDS = [1e3, 1e6, 1e9];
const INDIAN = [1e5, 1e7];
const EAST_ASIAN = [1e4, 1e8];

interface Unit {
  scales: number[];
  /** A scale the word has in another language, which neither confirms nor refutes. */
  elsewhere?: number | undefined;
  /** False for a word that may convert the figure: 90 minutes are "1.5 hours". */
  known: boolean;
  /** Scales the sum behind the figure may have left out. */
  leftOut: readonly number[];
}

function readUnit(unit: string | undefined): Unit {
  if (unit === undefined) return { scales: [1], known: true, leftOut: THOUSANDS };
  const word = unit.toLowerCase();
  const scale = MAGNITUDES.get(word);
  if (scale) {
    const leftOut = INDIAN.includes(scale) ? [...THOUSANDS, ...INDIAN] : THOUSANDS;
    return { scales: [scale, 1], elsewhere: ELSEWHERE.get(word), known: true, leftOut };
  }
  const letter = LETTERS.get(word);
  // "3M" are millions; "12 m" is as likely metres.
  if (letter) return { scales: [letter, 1], known: unit !== word, leftOut: THOUSANDS };
  const characters = [...word];
  const end = characters.findIndex((character) => !CHARACTERS.has(character));
  const run = end < 0 ? characters : characters.slice(0, end);
  const product = run.reduce((total, character) => total * (CHARACTERS.get(character) ?? 1), 1);
  return { scales: [product, 1], known: end < 0, leftOut: [...THOUSANDS, ...EAST_ASIAN] };
}

interface StatedNumber {
  value: number;
  /** Half of the last digit that counts, which is how far a correctly rounded figure may be off. */
  tolerance: number;
}

/** Said to be rounded, "50,000" counts to its last digit that is not zero. */
function reading(
  whole: string,
  fraction: string,
  exponent: number,
  rounded: boolean,
): StatedNumber {
  const zeros = rounded ? (/[1-9](0+)$/u.exec(whole + fraction)?.[1]?.length ?? 0) : 0;
  return {
    value: Number(`${whole || '0'}.${fraction || '0'}`) * 10 ** exponent,
    tolerance: 0.5 * 10 ** (exponent - fraction.length + zeros),
  };
}

/**
 * Every value a written number may stand for. "15.750" is fifteen thousand in
 * German and fifteen and three quarters in English, and only the sum can tell.
 */
function readings(digits: string, exponent: number, rounded: boolean): StatedNumber[] {
  // A space or an apostrophe groups thousands and does nothing else.
  if (/[ '’]/u.test(digits) && !/^\d{1,3}(?:[ '’]\d{3})+(?:[.,]\d+)?$/u.test(digits)) return [];
  const separators = [...digits.matchAll(/[.,]/gu)];
  const plain = digits.replace(/[ '’]/gu, '');
  if (separators.length === 0) return [reading(plain, '', exponent, rounded)];
  const last = Math.max(plain.lastIndexOf('.'), plain.lastIndexOf(','));
  const tail = plain.slice(last + 1);
  const kinds = new Set(separators.map(([mark]) => mark));
  const found: StatedNumber[] = [];
  const grouped = /^\d{1,3}(?:[.,]\d{3})+$/u.test(plain);
  // One kind of mark, repeated or before three digits, may only group.
  if (kinds.size === 1 && grouped)
    found.push(reading(plain.replace(/[.,]/gu, ''), '', exponent, rounded));
  const mark = plain[last] ?? '.';
  const decimalOnce = plain.indexOf(mark) === last;
  if (decimalOnce)
    found.push(reading(plain.slice(0, last).replace(/[.,]/gu, ''), tail, exponent, rounded));
  return found;
}

const STATED =
  /^(\()?\s*([+-])?\s*[$€£¥₹]?\s*([+-])?(\d[\d.,'’ ]*?|[.,]\d+)(?:\s*(?:e|[*x]\s*10\s*\^)\s*([+-]?\d+))?\s*(%)?\s*([\p{L}\p{M}]+)?\s*(\))?[.,;:]?$/iu;

const ROUNDING = String.raw`(?:~|≈|(?:about|around|approximately|approx|roughly|nearly|almost|circa|ca|etwa|rund|ungefähr|knapp|environ|env|presque|près de|aproximadamente|aprox|alrededor de|cerca de|casi|unos|quase|por volta de|quasi|около|примерно|приблизительно|почти|約|约|大约|大約|およそ|ほぼ|약|대략|लगभग|करीब|حوالي|نحو|تقريبًا|تقريبا)\.?)`;
const ROUNDED = new RegExp(`^${ROUNDING}\\s*`, 'iu');
const PERCENT_WORDS =
  'percent|per cento?|pct|prozent|pour cent|por ciento|por cento|процент(?:а|ов)?|パーセント|퍼센트|प्रतिशत|في المئة|في المائة|بالمئة|بالمائة|٪';
const PERCENT = new RegExp(String.raw`\s*(?:${PERCENT_WORDS})\.?$`, 'iu');

interface Stated {
  readings: StatedNumber[];
  /** Readings that would make the figure right in another language than the usual one. */
  elsewhere: StatedNumber[];
  /** Whether a figure that fits no reading is wrong, and not only not understood. */
  known: boolean;
  unit: 'none' | 'percent' | 'word';
  leftOut: readonly number[];
}

/**
 * What a figure may mean as an answer states it: "$1,240", "15.750 €", "12,5 %",
 * "3.2 million", "(5)". Empty when the whole of it is not understood, because a
 * figure that was only half read must never be called wrong.
 */
export function readStatedNumbers(text: string): Stated {
  const written = text
    .normalize('NFKC')
    .replace(/[\s\u00a0\u202f]+/gu, ' ')
    .replace(/[−–‒]/gu, '-')
    .replace(/×/gu, '*')
    .replace(/^ ?= ?/u, '')
    .trim();
  const figure = written.replace(ROUNDED, '');
  const plain = figure
    .replace(/\s*(?:USD|EUR|GBP|JPY|CHF|INR|Rs\.?|dollars?|euros?|[$€£¥₹元円원])\s*$/iu, '')
    .replace(/^(?:USD|EUR|GBP|JPY|CHF|INR|Rs\.?)\s*/iu, '')
    .replace(PERCENT, '%')
    .trim();
  const nothing: Stated = {
    readings: [],
    elsewhere: [],
    known: false,
    unit: 'none',
    leftOut: [],
  };
  const match = STATED.exec(plain);
  if (!match) return nothing;
  const [, open, sign, innerSign, digits = '', exponent, percent, word, close] = match;
  if (Boolean(open) !== Boolean(close)) return nothing;
  const negative = Boolean(open) || sign === '-' || innerSign === '-';
  const bases = readings(digits.trim(), Number(exponent ?? 0), figure !== written);
  const unit = readUnit(word);
  const scaled = (scales: readonly number[]) =>
    bases.flatMap(({ value, tolerance }) =>
      scales.map((scale) => ({
        value: (negative ? -value : value) * scale,
        tolerance: tolerance * scale,
      })),
    );
  return {
    readings: scaled(percent ? [0.01, 1] : unit.scales),
    elsewhere: scaled(unit.elsewhere ? [unit.elsewhere] : []),
    known: unit.known,
    unit: percent ? 'percent' : word ? 'word' : 'none',
    leftOut: percent ? [] : unit.leftOut,
  };
}

function literal(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * The figure with what its sentence says right around it: "roughly" before it,
 * "million" or "percent" after it. A model that copies out only the number leaves
 * those behind.
 */
function inItsSentence(figure: string, sentence: string): string {
  const [, rounding = '', after = ''] =
    new RegExp(
      String.raw`(?:(?<![\p{Script=Latin}\p{Script=Cyrillic}])(${ROUNDING})\s*[$€£¥₹]?\s*)?(?<![\d.,])${literal(figure)}(?!\d|[.,]\d)\s*(%|(?:${PERCENT_WORDS})(?!\p{L})|[\p{L}\p{M}]+)?`,
      'iu',
    ).exec(sentence) ?? [];
  const counts = after === '%' || PERCENT.test(after) || readUnit(after).scales[0] !== 1;
  return `${rounding} ${figure} ${/\d$/u.test(figure) && counts ? after : ''}`;
}

/** English words for a change that is written without its sign: "falls by 20%", "a loss of $5". */
const LESS =
  /\b(?:(?:decreas|declin|reduc|shr[aiu]nk|discount|differen|avoid|slow|sav(?:e|ing)|drop)\p{L}*|falls?|fell|fallen|falling|cuts?|cutting|lower(?:s|ed)?|cheaper|less|fewer|loses?|loss(?:es)?|lost|losing|deficit|shortfall|gap|minus|down|below|under)\b/iu;
const MORE = String.raw`\b(?:increas\p{L}*|ris(?:e|es|en|ing)|rose|gr(?:ows?|ew|own|owing|owth)|gain\p{L}*|climb\p{L}*|higher|up(?!\s+to\b))\b`;
const ANY_MORE = new RegExp(MORE, 'iu');

/** Which way the sentence says a figure goes, as far as its words are clear. */
function directionOf(figure: string, sentence: string): 'more' | 'less' | null {
  const digits = /\d(?:[\d.,]*\d)?/u.exec(figure)?.[0] ?? '';
  const text = sentence.includes(digits) ? sentence : `${sentence} ${figure}`;
  if (LESS.test(text)) return ANY_MORE.test(text) ? null : 'less';
  // "After the rise it is 3,000" claims no rise of 3,000: the word has to belong to the figure.
  const claimed = new RegExp(
    String.raw`${MORE}(?:\s+(?:by|of|is|was|about|around|roughly|nearly|almost|approximately))*[\s:~($€£¥₹]*${literal(digits)}(?!\d|[.,]\d)|(?<![\d.,])${literal(digits)}\s*(?:%|percent)?\s*(?:${MORE}|more\b)`,
    'iu',
  );
  return claimed.test(text) ? 'more' : null;
}

export type SumCheck =
  | { result: 'passed'; value: number }
  | { result: 'failed'; value: number }
  | { result: 'not_checked' };

function fits(readings: readonly StatedNumber[], value: number): boolean {
  return readings.some(
    (reading) =>
      Math.abs(reading.value - value) <=
      Math.max(reading.tolerance * 1.0001, Math.abs(value) * 1e-9, Number.EPSILON),
  );
}

/** Whether the figure is right if the sum left out a step that a reader takes without being told. */
function fitsInShort({ readings, unit, leftOut }: Stated, value: number): boolean {
  const sizes = readings.map((reading) => ({ ...reading, value: Math.abs(reading.value) }));
  // In a table of millions, 1,200 + 300 is 1.5 billion.
  if (leftOut.some((scale) => fits(sizes, Math.abs(value) * scale))) return true;
  // 18,000 / 15,000 is a rise of 20%, and so is an index of 120.
  if (unit === 'percent') {
    return fits(sizes, Math.abs(value - 1) * 100) || fits(sizes, Math.abs(value - 100));
  }
  if (unit !== 'none') return false;
  // Five times 80 mg are 0.4 g.
  const larger = sizes.filter((size) => size.value > 0);
  if (THOUSANDS.some((scale) => fits(larger, Math.abs(value) / scale))) return true;
  // People who fill 3.25 buses need four.
  return readings.some(
    (reading) => reading.tolerance >= 0.5 && Math.abs(reading.value - value) < 1,
  );
}

/**
 * Whether a stated figure is what its expression gives, read with the sentence it
 * supports. It is wrong only when no way of reading it fits: the figure is written
 * in the person's language and with the person's units, and neither makes it a mistake.
 */
export function checkSum(expression: string, stated: string, sentence = ''): SumCheck {
  const values = valuesOf(expression);
  const figure = stated.trim();
  const claim = readStatedNumbers(inItsSentence(figure, sentence));
  const [first] = values;
  if (first === undefined || claim.readings.length === 0) return { result: 'not_checked' };
  const right = values.find((value) => fits(claim.readings, value));
  if (right !== undefined) return { result: 'passed', value: right };
  const opposite = values.find((value) => fits(claim.readings, -value));
  if (opposite !== undefined) {
    const direction = opposite < 0 ? directionOf(figure, sentence) : null;
    if (direction === null) return { result: 'not_checked' };
    return { result: direction === 'less' ? 'passed' : 'failed', value: opposite };
  }
  const sure =
    claim.known &&
    values.length === 1 &&
    !fits(claim.elsewhere, first) &&
    !fitsInShort(claim, first);
  return sure ? { result: 'failed', value: first } : { result: 'not_checked' };
}
