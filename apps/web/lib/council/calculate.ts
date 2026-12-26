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

/** The most a figure that is said to be rounded to a five may be off. */
const FIVES = 0.03;

/** Said to be rounded, "50,000" counts to its last digit that is not zero, and "85" to the next five. */
function reading(
  whole: string,
  fraction: string,
  exponent: number,
  rounded: boolean,
): StatedNumber {
  const zeros = rounded ? (/[1-9](0+)$/u.exec(whole + fraction)?.[1]?.length ?? 0) : 0;
  const value = Number(`${whole || '0'}.${fraction || '0'}`) * 10 ** exponent;
  const digit = 10 ** (exponent - fraction.length + zeros);
  const fives = rounded && fraction === '' && /\d50*$/u.test(whole);
  return {
    value,
    tolerance: Math.max(0.5 * digit, fives ? Math.min(2.5 * digit, value * FIVES) : 0),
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
  const grouped = /^[1-9]\d{0,2}(?:[.,]\d{3})+$/u.test(plain);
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

/**
 * Words before a figure that say how exact it is, in the languages of the interface.
 * "Just over 12,000" and "more than 12,000" are right for 12,120, and wrong for 11,000.
 */
const HEDGES = {
  above: [
    'just over|slightly over|a little over|well over|(?:just |slightly |a little )?more than|over|above|exceeding|upwards of|at least|(?:no|not) less than|>=?|≥',
    'gut|(?:etwas |deutlich )?über|(?:etwas |deutlich )?mehr als|mindestens|wenigstens',
    'un peu plus de|plus de|au moins|au-delà de|(?:algo |poco |un poco )?más de|al menos|por lo menos|como mínimo',
    '(?:pouco )?mais de|pelo menos|no mínimo|acima de|(?:poco )?più di|(?:poco )?oltre|almeno',
    '(?:чуть |немного )?(?:более|больше)(?: чем)?|свыше|не менее|не меньше',
    '超过|超過|至少|多于|高于|少なくとも|최소|적어도|कम से कम|أكثر من|ما يزيد عن|ما لا يقل عن|على الأقل',
  ],
  below: [
    'just under|slightly under|a little under|well under|(?:just |slightly |a little )?less than|under|below|up to|at most|(?:no|not) more than|<=?|≤',
    "knapp unter|unter|weniger als|bis zu|höchstens|maximal|(?:un peu )?moins de|jusqu[’']à|au plus|menos de|hasta|como máximo|até|no máximo|abaixo de|meno di|fino a|al massimo",
    '(?:чуть |немного )?(?:менее|меньше)(?: чем)?|не более|не больше|до',
    '不到|不足|少于|低于|至多|最多|최대|अधिकतम|أقل من|حتى|على الأكثر',
  ],
  about: [
    '~|≈|about|around|approximately|approx|roughly|nearly|almost|close to|near|some|(?:an )?estimated|est|in the region of|(?:in|on) the order of|circa|ca',
    'etwa|rund|ungefähr|knapp|fast|beinahe|nahezu|annähernd|geschätzt(?:e|en)?|environ|env|presque|près de|quelque|autour de|à peu près|un peu moins de',
    'aproximadamente|aprox|alrededor de|cerca de|casi|unos|unas|en torno a|quase|por volta de|perto de|uns|umas|quasi|intorno a|pressoché',
    'около|примерно|приблизительно|почти|порядка|約|约|大约|大約|およそ|ほぼ|近|将近|接近|约为|약|대략|거의|लगभग|करीब|तकरीबन|حوالي|نحو|تقريبًا|تقريبا|قرابة|ما يقارب',
  ],
} as const;
type Hedge = keyof typeof HEDGES;
const HEDGE = String.raw`(?:(${HEDGES.above.join('|')})|(${HEDGES.below.join('|')})|(${HEDGES.about.join('|')}))(?!\p{Script=Latin}|\p{Script=Cyrillic})\.?`;
const HEDGED = new RegExp(`^${HEDGE}\\s*`, 'iu');
/** The same said after a figure, which some languages do. */
const HEDGE_AFTER =
  /^\s*(?:円|元|원|ドル|人|%|％)?\s*(?:(\+|以上|超|余り|あまり|余|多|强|強|이상|넘게|से अधिक|से ज़्यादा|से ज्यादा)|(未満|以下|以内|弱|미만|이하|से कम)|(ほど|くらい|ぐらい|前後|左右|上下|정도|가량|के करीब|or so\b))/iu;

/** Reads the hedge out of a match whose first three groups are above, below and about. */
function hedgeIn(match: RegExpExecArray | null): Hedge | null {
  return (['above', 'below', 'about'] as const).find((_, index) => match?.[index + 1]) ?? null;
}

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
  hedge: Hedge | null;
}

/** Text with one kind of space, dash and multiplication sign. */
function evened(text: string): string {
  return text
    .normalize('NFKC')
    .replace(/[\s\u00a0\u202f]+/gu, ' ')
    .replace(/[−–‒]/gu, '-')
    .replace(/×/gu, '*')
    .trim();
}

/**
 * What a figure may mean as an answer states it: "$1,240", "15.750 €", "12,5 %",
 * "3.2 million", "(5)". Empty when the whole of it is not understood, because a
 * figure that was only half read must never be called wrong.
 */
export function readStatedNumbers(text: string): Stated {
  const written = evened(text).replace(/^= ?/u, '');
  const hedge = hedgeIn(HEDGED.exec(written));
  const figure = written.replace(HEDGED, '');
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
    hedge,
  };
  const match = STATED.exec(plain);
  if (!match) return nothing;
  const [, open, sign, innerSign, digits = '', exponent, percent, word, close] = match;
  if (Boolean(open) !== Boolean(close)) return nothing;
  const negative = Boolean(open) || sign === '-' || innerSign === '-';
  const bases = readings(digits.trim(), Number(exponent ?? 0), hedge !== null);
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
    hedge,
  };
}

function literal(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
}

/**
 * The figure with what its sentence says right around it: how exact it is, and
 * "million" or "percent" after it. A model that copies out only the number leaves
 * those behind.
 */
function inItsSentence(figure: string, sentence: string): string {
  const match = new RegExp(
    String.raw`(?:(?<![\p{Script=Latin}\p{Script=Cyrillic}])${HEDGE}\s*[$€£¥₹]?\s*)?(?<![\d.,])${literal(figure)}(?!\d|[.,]\d)(?=\s*(%|(?:${PERCENT_WORDS})(?!\p{L})|[\p{L}\p{M}]+)?)`,
    'iu',
  ).exec(sentence);
  if (!match) return figure;
  const word = match.at(-1) ?? '';
  const counts = word === '%' || PERCENT.test(word) || readUnit(word).scales[0] !== 1;
  const unit = /\d$/u.test(figure) && counts ? word : '';
  const rest = sentence.slice(match.index + match[0].length).trimStart();
  const hedge = hedgeIn(match) ?? hedgeIn(HEDGE_AFTER.exec(rest.slice(unit.length)));
  const sign = hedge ? { above: '>', below: '<', about: '~' }[hedge] : '';
  return `${sign} ${figure} ${unit}`;
}

/** English words for what goes down or is missing, which is written without its sign. */
const LESS = String.raw`\b(?:(?:decreas|declin|reduc|shr[aiu]nk|discount|differen|avoid|slow|sav(?:e|ing)|drop|trim)\p{L}*|falls?|fell|fallen|falling|cuts?|cutting|lower(?:s|ed|ing)?|cheaper|smaller|fewer|loses?|loss(?:es)?|lost|losing|deficit|short(?:er|fall)?|gap|minus|negative|down|off)\b`;
/** What has to stand after its figure to say so: "3,000 under budget", but not "under $500". */
const LESS_AFTER = String.raw`(?:${LESS}|\b(?:less|under|below)\b)`;
const RISING = String.raw`\b(?:(?:increas|rais|improv|climb|gain)\p{L}*|ris(?:e|es|en|ing)|rose|gr(?:ows?|ew|own|owing|owth))\b`;
/** "Up" counts right before a figure, because it is part of other verbs: "eats up the value by 20%". */
const RISE = String.raw`(?:${RISING}|\bup\b(?=(?:\s+(?!to\b)\p{L}+){0,2}\s*[~≈$€£¥₹]?\d))`;
/** Words for an amount that somebody has, which is above zero. */
const HAVING = String.raw`\b(?:profits?|surplus(?:es)?|earn(?:s|ed|ing|ings)?|returns?|returned|income|positive(?:\s+\p{L}+){0,3})\b`;
const HAVING_AFTER = String.raw`\b(?:left|remain(?:s|ing)?|too high|profit|surplus|income|return)\b`;
const RISE_FROM_BASE = String.raw`\b(?:higher|more)\b`;

const LINK = String.raw`(?:\s+(?:by|of|is|was|are|were|equals|another|an?))*`;
const TO_WHOM = String.raw`(?:\s+(?:you|us|them|me|him|her|(?:the|your|our|their|its)\s+\p{L}+))?`;
const SUBJECT = String.raw`(?:you|we|they|it|he|she|i|by)\b`;
const NOT_LINKED = String.raw`(?:after|with|despite|on|from|for|if|and|but|or|when|while|to|in|at|by|of|as|than)\b`;

/**
 * Whether one of the words says something of this figure and not of another: "falls
 * by 20%", "cuts the bill by 20%", "the loss for May is $5", "20% lower". The words in
 * between must not say the opposite.
 */
function saysOf(
  figure: string,
  text: string,
  words: { before: string; by: string; after: string; opposite: string },
): boolean {
  const start = String.raw`[\s:~≈($€£¥₹]*(?:${HEDGE.replaceAll(/\?<\w+>/gu, '?:')})?[\s$€£¥₹]*(?<![\d.,])${figure}(?!\d|[.,]\d)`;
  const end = String.raw`(?<![\d.,])${figure}\s*(?:%|percent\b)?`;
  return [
    String.raw`${words.before}${TO_WHOM}${LINK}${start}`,
    String.raw`${words.before}\s+(?:between|on|in|from|for|to|at)(?:\s+[\p{L}\d.,'’-]+){1,2}?\s+of${start}`,
    String.raw`${words.before}\s+(?:between|on|in|from|for|to|at)(?:\s+[\p{L}\d.,'’-]+){1,5}?\s+(?:is|was)${start}`,
    String.raw`${words.by}\s+by${start}`,
    String.raw`${end}(?:\s+(?!${NOT_LINKED})\p{L}+|\s+(?:a|per|each|every)\s+\p{L}+|\s+in)?\s*${words.after}`,
  ].some((pattern) => {
    const [found] = new RegExp(pattern, 'iu').exec(text) ?? [];
    return found !== undefined && !new RegExp(words.opposite, 'iu').test(found);
  });
}

/** Which way the sentence says a figure goes, as far as its words are clear. */
function directionOf(figure: string, sentence: string): 'more' | 'less' | null {
  const digits = /\d(?:[\d.,]*\d)?/u.exec(figure)?.[0] ?? '';
  const text = sentence.includes(digits) ? sentence : `${sentence} ${figure}`;
  const less = saysOf(literal(digits), text, {
    before: LESS,
    by: String.raw`${LESS}(?:\s+(?!${SUBJECT})[\p{L}\d.,'’-]+){0,4}`,
    after: LESS_AFTER,
    opposite: RISE,
  });
  // "Rising rates eat up the value by 20%": more words in between can hold a verb of their own.
  const compared = figure.includes('%') ? `|${RISE_FROM_BASE}` : '';
  const more = saysOf(literal(digits), text, {
    before: `(?:${RISE}|${HAVING}${compared})`,
    by: String.raw`${RISING}(?:\s+(?:the|your|our|their|its)\s+\p{L}+(?:\s+\p{L}+)?|\s+\p{L}+)?`,
    after: `(?:${RISE}|${HAVING_AFTER}${compared})`,
    opposite: LESS_AFTER,
  });
  return less === more ? null : less ? 'less' : 'more';
}

export type SumCheck =
  | { result: 'passed'; value: number }
  | { result: 'failed'; value: number }
  | { result: 'not_checked' };

function near(reading: StatedNumber, value: number): boolean {
  const allowed = Math.max(reading.tolerance * 1.0001, Math.abs(value) * 1e-9, Number.EPSILON);
  return Math.abs(reading.value - value) <= allowed;
}

/** Whether a value is on the side of the figure that its words leave open. */
function onSide(hedge: Hedge | null, reading: StatedNumber, value: number): boolean {
  const over = Math.abs(value) - Math.abs(reading.value);
  const same = Math.abs(over) <= Math.abs(value) * 1e-9;
  return same || (hedge === 'above' ? over > 0 : hedge === 'below' ? over < 0 : true);
}

function fits(
  readings: readonly StatedNumber[],
  value: number,
  hedge: Hedge | null = null,
): boolean {
  return readings.some((reading) => near(reading, value) && onSide(hedge, reading, value));
}

const BIGGEST_IN_SHORT = 1e6;
/** How far from its bound a value is still what the bound is about: "less than 1%" is said of 0.2%. */
const BOUND_REACHES = 10;

/** Whether the sum can be one in thousands or millions: nothing in it is written out or says its scale. */
function mayBeInShort(expression: string, value: number): boolean {
  if (/(?<![\d.,])10\s*(?:\^|\*\*)|\de[+-]?\d/iu.test(expression)) return false;
  const numbers = (expression.match(/\d[\d,]*(?:\.\d+)?/gu) ?? []).map((number) =>
    Number(number.replaceAll(',', '')),
  );
  return [value, ...numbers].every((number) => Math.abs(number) < BIGGEST_IN_SHORT);
}

/** Whether the figure is right if the sum left out a step that a reader takes without being told. */
function fitsInShort(claim: Stated, value: number, expression: string): boolean {
  const { readings, unit, hedge } = claim;
  const sizes = readings.map((reading) => ({ ...reading, value: Math.abs(reading.value) }));
  const size = Math.abs(value);
  if (mayBeInShort(expression, value)) {
    // In a table of millions, 1,200 + 300 is 1.5 billion.
    if (claim.leftOut.some((scale) => fits(sizes, size * scale, hedge))) return true;
    // Five times 80 mg are 0.4 g.
    const larger = sizes.filter((reading) => reading.value > 0);
    if (unit === 'none' && size >= 1 && fits(larger, size / 1e3, hedge)) return true;
  }
  // 18,000 / 15,000 is a rise of 20%, and so is an index of 120.
  if (unit === 'percent') {
    const changes = [Math.abs(value - 1) * 100, Math.abs(value - 100)];
    if (changes.some((change) => fits(sizes, change, hedge))) return true;
  }
  if (unit === 'word') return false;
  // People who fill 3.25 buses need four, and two thirds are written as 66%.
  const counted = unit === 'percent' ? [size, size * 100] : [size];
  return sizes.some(
    (reading) =>
      reading.tolerance >= 0.5 && counted.some((count) => Math.abs(reading.value - count) < 1),
  );
}

/** Whether a figure given as a bound holds for a value too far from it to be what it rounds to. */
function holdsAsBound({ readings, unit, hedge }: Stated, value: number): boolean {
  if (hedge !== 'above' && hedge !== 'below') return false;
  // A share up to one is a fraction, so 50% is not "less than 1%".
  const meant = unit === 'percent' && Math.abs(value) <= 1 ? readings.slice(0, 1) : readings;
  return meant.some((reading) => {
    const ratio = Math.abs(value / reading.value);
    return onSide(hedge, reading, value) && ratio < BOUND_REACHES && ratio > 1 / BOUND_REACHES;
  });
}

/**
 * What an expression gives if it was written by the habits of prose: "1.250" for
 * twelve hundred and fifty, and "300 * 10^6" as the one number it is.
 */
function valuesInProse(expression: string): number[] {
  const german = expression.replace(/(?<![\d.,])\d{1,3}(?:\.\d{3})+(?![\d.,])/gu, (number) =>
    number.replaceAll('.', ''),
  );
  const scientific = expression.replace(
    /(\d(?:[\d,]*\d)?(?:\.\d+)?)\s*[*×]\s*10\s*(?:\^|\*\*)\s*(\d+)/gu,
    '($1 * 10 ^ $2)',
  );
  return [german, scientific].flatMap((written) =>
    written === expression ? [] : valuesOf(written),
  );
}

/**
 * Whether a stated figure is what its expression gives, read with the sentence it
 * supports. It is wrong only when no way of reading it fits: the figure is written
 * in the person's language and with the person's units, and neither makes it a mistake.
 */
export function checkSum(expression: string, stated: string, sentence = ''): SumCheck {
  const values = valuesOf(expression);
  const figure = evened(stated);
  const text = evened(sentence);
  const claim = readStatedNumbers(inItsSentence(figure, text));
  const [first] = values;
  if (first === undefined || claim.readings.length === 0) return { result: 'not_checked' };
  const right = values.find((value) => fits(claim.readings, value, claim.hedge));
  if (right !== undefined) return { result: 'passed', value: right };
  const opposite = values.find((value) => fits(claim.readings, -value, claim.hedge));
  if (opposite !== undefined) {
    const direction = opposite < 0 ? directionOf(figure, text) : null;
    if (direction === null) return { result: 'not_checked' };
    return { result: direction === 'less' ? 'passed' : 'failed', value: opposite };
  }
  const open =
    !claim.known ||
    values.length > 1 ||
    fits(claim.elsewhere, first, claim.hedge) ||
    fitsInShort(claim, first, expression) ||
    holdsAsBound(claim, first) ||
    valuesInProse(expression).some((value) => fits(claim.readings, value, claim.hedge));
  return open ? { result: 'not_checked' } : { result: 'failed', value: first };
}
