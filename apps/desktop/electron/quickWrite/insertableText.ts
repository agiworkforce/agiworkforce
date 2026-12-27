import { MAX_QUICK_WRITE_TEXT_LENGTH } from '@agiworkforce/local-runtime-contract';

const LINE_FEED = 0x0a;
const TAB = 0x09;
/** Makes a digit with a form mark before it into a key. */
const KEYCAP = 0x20e3;
/** Joins letters of Persian and Indic words, and the parts of one emoji. */
const JOINERS: ReadonlySet<number> = new Set([0x200c, 0x200d]);
/** Zero-width, direction-changing, filler, byte-order and tag characters, first and last. */
const INVISIBLE: ReadonlyArray<readonly [number, number]> = [
  [0xad, 0xad],
  [0x34f, 0x34f],
  [0x61c, 0x61c],
  [0x115f, 0x1160],
  [0x17b4, 0x17b5],
  [0x180e, 0x180e],
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x206f],
  [0x3164, 0x3164],
  [0xfeff, 0xfeff],
  [0xffa0, 0xffa0],
  [0xe0000, 0xe007f],
];
/** Next line, line separator and paragraph separator. */
const OTHER_LINE_BREAKS: ReadonlySet<number> = new Set([0x85, 0x2028, 0x2029]);

/** Chooses how the character before it is drawn: an emoji, or a form of a Chinese character. */
function choosesForm(code: number): boolean {
  return (code >= 0xfe00 && code <= 0xfe0f) || (code >= 0xe0100 && code <= 0xe01ef);
}

function codeOf(char: string | undefined): number {
  return char?.codePointAt(0) ?? 0;
}

function canBeJoined(char: string | undefined): boolean {
  const code = codeOf(char);
  return (
    code > 0x7f &&
    !/\p{Script=Latin}/u.test(char ?? '') &&
    !INVISIBLE.some(([first, last]) => code >= first && code <= last)
  );
}

function kept(char: string, index: number, all: readonly string[]): string {
  const code = codeOf(char);
  if (code === LINE_FEED || OTHER_LINE_BREAKS.has(code)) return '\n';
  if (code === TAB) return char;
  if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return '';
  if (choosesForm(code)) {
    // One after a character that has such forms. More of them, or one elsewhere, only hide data.
    const base = all[index - 1] ?? '';
    const isKeycap = /[0-9#*]/u.test(base) && codeOf(all[index + 1]) === KEYCAP;
    const drawn = code > 0xffff ? /\p{Script=Han}/u : /[\p{Extended_Pictographic}\p{Script=Han}]/u;
    return isKeycap || drawn.test(base) ? char : '';
  }
  if (JOINERS.has(code)) {
    return canBeJoined(all[index - 1]) && canBeJoined(all[index + 1]) ? char : '';
  }
  return INVISIBLE.some(([first, last]) => code >= first && code <= last) ? '' : char;
}

/**
 * Text as it may be put into another app. Control, invisible and
 * direction-changing characters are dropped, so what lands is what the person
 * saw in the panel. Text that takes the place of a selection keeps the spaces
 * and line breaks at its ends, because the selection had them.
 */
export function insertableText(raw: unknown, takesAPlace = false): string | null {
  if (typeof raw !== 'string') return null;
  const clean = Array.from(raw.replace(/\r\n?/gu, '\n')).map(kept).join('');
  const text = takesAPlace ? clean : clean.trim();
  return text.trim() === '' || text.length > MAX_QUICK_WRITE_TEXT_LENGTH ? null : text;
}

/** Scripts written without spaces between words. */
const UNSPACED =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/u;
const STARTS_A_WORD = /^[\p{L}\p{N}]/u;
/** With the marks that follow a letter, and the full stops and question marks of other scripts. */
const ENDS_A_WORD =
  /[\p{L}\p{M}\p{N}.,;:!?%)\]}\u{2026}\u{201d}\u{2019}\u{964}\u{61f}\u{6d4}\u{60c}\u{61b}]$/u;

/**
 * Keeps a second dictation from running into the first, and a word put into the
 * middle of a sentence from running into the next.
 */
export function fitAtCursor(text: string, before: string | null, after: string | null): string {
  const joinsLeft =
    before !== null &&
    ENDS_A_WORD.test(before) &&
    STARTS_A_WORD.test(text) &&
    !UNSPACED.test(before) &&
    !UNSPACED.test(text.charAt(0));
  const joinsRight =
    after !== null &&
    STARTS_A_WORD.test(after) &&
    ENDS_A_WORD.test(text) &&
    !UNSPACED.test(after) &&
    !UNSPACED.test(text.charAt(text.length - 1));
  return `${joinsLeft ? ' ' : ''}${text}${joinsRight ? ' ' : ''}`;
}
