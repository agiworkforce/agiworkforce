/**
 * Scaling a recipe the assistant wrote as prose: the leading amount of each
 * ingredient line and any metric amount in brackets ("½ cup (113 g) butter").
 */

const VULGAR: Record<string, number> = {
  '¼': 1 / 4,
  '½': 1 / 2,
  '¾': 3 / 4,
  '⅐': 1 / 7,
  '⅑': 1 / 9,
  '⅒': 1 / 10,
  '⅓': 1 / 3,
  '⅔': 2 / 3,
  '⅕': 1 / 5,
  '⅖': 2 / 5,
  '⅗': 3 / 5,
  '⅘': 4 / 5,
  '⅙': 1 / 6,
  '⅚': 5 / 6,
  '⅛': 1 / 8,
  '⅜': 3 / 8,
  '⅝': 5 / 8,
  '⅞': 7 / 8,
};
const VULGAR_CHARS = Object.keys(VULGAR).join('');

// 1½ | 1 1/2 | 1/2 | ½ | 1.5 | 2
const AMOUNT = `(?:\\d+\\s*[${VULGAR_CHARS}]|\\d+\\s+\\d+\\/\\d+|\\d+\\/\\d+|[${VULGAR_CHARS}]|\\d+(?:\\.\\d+)?)`;
const LEADING = new RegExp(
  `^(\\s*(?:[-*•]\\s*)?)(${AMOUNT})(?:\\s*(?:-|–|to)\\s*(${AMOUNT}))?`,
  'u',
);
const METRIC = new RegExp(`(\\(\\s*)(${AMOUNT})(\\s*(?:g|kg|ml|mL|l|L|oz|lb)\\b)`, 'gu');

export function parseAmount(text: string): number | null {
  const t = text.trim();
  let m = new RegExp(`^(\\d+)\\s*([${VULGAR_CHARS}])$`, 'u').exec(t);
  if (m) return Number(m[1]) + VULGAR[m[2]!]!;
  m = /^(\d+)\s+(\d+)\/(\d+)$/.exec(t);
  if (m) return Number(m[1]) + Number(m[2]) / Number(m[3]);
  m = /^(\d+)\/(\d+)$/.exec(t);
  if (m) return Number(m[2]) === 0 ? null : Number(m[1]) / Number(m[2]);
  if (t in VULGAR) return VULGAR[t]!;
  const n = Number(t);
  return Number.isFinite(n) ? n : null;
}

const EIGHTHS = ['', '⅛', '¼', '⅜', '½', '⅝', '¾', '⅞'];

/** Kitchen-friendly: eighths below 10, whole numbers above. */
export function formatAmount(value: number): string {
  if (value >= 10) return String(Math.round(value));
  const thirds = Math.round(value * 3);
  if (Math.abs(value * 3 - thirds) < 0.02 && thirds % 3 !== 0) {
    const whole = Math.floor(thirds / 3);
    return `${whole || ''}${thirds % 3 === 1 ? '⅓' : '⅔'}`;
  }
  const eighths = Math.round(value * 8);
  if (eighths === 0) return '⅛';
  const whole = Math.floor(eighths / 8);
  const rest = EIGHTHS[eighths % 8];
  return `${whole || (rest ? '' : '0')}${rest}`;
}

function formatMetric(value: number): string {
  return value >= 10 ? String(Math.round(value)) : String(Math.round(value * 10) / 10);
}

export function scaleIngredient(line: string, factor: number): string {
  if (factor === 1) return line;
  let out = line.replace(LEADING, (_match, lead: string, a: string, b?: string) => {
    const first = parseAmount(a);
    if (first === null) return _match;
    const second = b ? parseAmount(b) : null;
    const scaledFirst = formatAmount(first * factor);
    return second === null
      ? `${lead}${scaledFirst}`
      : `${lead}${scaledFirst}–${formatAmount(second * factor)}`;
  });
  out = out.replace(METRIC, (_m, open: string, amount: string, unit: string) => {
    const value = parseAmount(amount);
    return value === null ? _m : `${open}${formatMetric(value * factor)}${unit}`;
  });
  return out;
}

/** The number of servings or pieces a recipe makes, from its servings line or title. */
export function recipeBaseServings(servings: string, text = ''): number | null {
  const fromServings = /(\d+)/.exec(servings);
  if (fromServings) return Number(fromServings[1]);
  const fromText =
    /\b(?:makes|yields?|serves|servings?)\b[\s:*_]*(?:(?:about|around|approximately|roughly)\s*)?(\d{1,3})\b/i.exec(
      text,
    );
  return fromText ? Number(fromText[1]) : null;
}
