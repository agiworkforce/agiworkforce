import { MAX_QUICK_WRITE_TEXT_LENGTH } from '@agiworkforce/local-runtime-contract';

const LINE_FEED = 0x0a;
const TAB = 0x09;
/** Zero-width, direction-changing and byte-order characters, as first and last code points. */
const INVISIBLE: ReadonlyArray<readonly [number, number]> = [
  [0x200b, 0x200f],
  [0x202a, 0x202e],
  [0x2060, 0x2064],
  [0x2066, 0x2069],
  [0xfeff, 0xfeff],
];
/** Next line, line separator and paragraph separator. */
const OTHER_LINE_BREAKS: ReadonlySet<number> = new Set([0x85, 0x2028, 0x2029]);

function kept(char: string): string {
  const code = char.codePointAt(0) ?? 0;
  if (code === LINE_FEED || OTHER_LINE_BREAKS.has(code)) return '\n';
  if (code === TAB) return char;
  if (code < 0x20 || (code >= 0x7f && code <= 0x9f)) return '';
  return INVISIBLE.some(([first, last]) => code >= first && code <= last) ? '' : char;
}

/**
 * Text as it may be put into another app. Control, invisible and
 * direction-changing characters are dropped, so what lands is what the person
 * saw in the panel.
 */
export function insertableText(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = Array.from(raw.replace(/\r\n?/gu, '\n'), kept).join('').trim();
  return text === '' || text.length > MAX_QUICK_WRITE_TEXT_LENGTH ? null : text;
}
