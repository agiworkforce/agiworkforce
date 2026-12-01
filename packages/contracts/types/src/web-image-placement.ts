import type { InteractiveCard, WebImagesCardBody } from './interactive-cards';

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const ATX_OPENING = /^\s{0,3}#{1,6}(?=\s)/;
const BOLD_OPENING = /^\s{0,3}(?:\*\*|__)/;
const LINE_TERMINATOR = /[\n\r\u2028\u2029]/;
const DAY_NUMBER = /\bday\s*(\d{1,3})\b/i;
const MIN_WORD_LENGTH = 4;
const MIN_SHARED_WORDS = 2;
const IGNORED_WORDS = new Set([
  'with',
  'from',
  'into',
  'that',
  'this',
  'your',
  'their',
  'photos',
  'images',
  'pictures',
  'view',
  'views',
]);

interface Section {
  line: number;
  day: number | null;
  words: ReadonlySet<string>;
}

function words(text: string): Set<string> {
  return new Set(
    text
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .split(/[^\p{L}\p{N}]+/u)
      .filter((word) => word.length >= MIN_WORD_LENGTH && !IGNORED_WORDS.has(word)),
  );
}

function dayOf(text: string): number | null {
  const match = DAY_NUMBER.exec(text);
  return match ? Number(match[1]) : null;
}

/** The end of `text` without trailing whitespace, then `#` characters, then whitespace again. */
function headingEnd(text: string): number {
  let end = text.trimEnd().length;
  while (end > 0 && text[end - 1] === '#') end -= 1;
  return text.slice(0, end).trimEnd().length;
}

/** The title of an ATX heading line (`## Day 1 ##`), or null when the line is not one. */
function atxHeadingText(line: string): string | null {
  const opening = ATX_OPENING.exec(line);
  if (!opening) return null;
  const rest = line.slice(opening[0].length);
  const titleEnd = headingEnd(rest);
  // The title is the shortest run that leaves only a closing sequence; it starts after the
  // longest gap of spaces, or one character later when that run would be empty.
  for (let start = rest.length - rest.trimStart().length; start >= 1; start -= 1) {
    const end = Math.max(start + 1, titleEnd);
    if (end > rest.length) continue;
    const title = rest.slice(start, end);
    if (!LINE_TERMINATOR.test(title)) return title;
    if (end === titleEnd) return null;
  }
  return null;
}

/** The text of a line that is one bold phrase (`**Day 1: Paris**:`), or null. */
function boldLineText(line: string): string | null {
  const opening = BOLD_OPENING.exec(line);
  if (!opening) return null;
  let tail = line.length;
  while (tail > 0 && /[\s:.]/.test(line[tail - 1]!)) tail -= 1;
  const closing = line.slice(tail - 2, tail);
  if (tail - 2 <= opening[0].length || (closing !== '**' && closing !== '__')) return null;
  const text = line.slice(opening[0].length, tail - 2);
  return LINE_TERMINATOR.test(text) ? null : text;
}

function sections(lines: readonly string[]): Section[] {
  const found: Section[] = [];
  let fence: string | null = null;
  lines.forEach((line, index) => {
    const opener = FENCE.exec(line)?.[1];
    if (opener) {
      if (fence === null) fence = opener[0]!;
      else if (opener[0] === fence) fence = null;
      return;
    }
    if (fence !== null) return;
    const heading = atxHeadingText(line) ?? boldLineText(line);
    if (heading) found.push({ line: index, day: dayOf(heading), words: words(heading) });
  });
  return found;
}

function score(row: WebImagesCardBody, section: Section): number {
  const label = `${row.title ?? ''} ${row.query}`;
  const day = dayOf(label);
  if (day !== null && section.day !== null)
    return day === section.day ? Number.MAX_SAFE_INTEGER : 0;
  let shared = 0;
  for (const word of words(label)) if (section.words.has(word)) shared += 1;
  return shared >= MIN_SHARED_WORDS ? shared : 0;
}

function placementLine(row: WebImagesCardBody): string | null {
  const first = row.images[0];
  if (!first) return null;
  return `![${(row.title ?? row.query).replace(/[[\]]/g, '')}](${first.imageUrl})`;
}

function referenced(row: WebImagesCardBody, markdown: string): boolean {
  return row.images.some((image) => markdown.includes(image.imageUrl));
}

/**
 * Puts each photo row the answer did not place itself under the section it
 * belongs to: the heading naming the same day, or failing that the heading
 * sharing the most words with the row's title. A row that matches no heading
 * is left out, so it leads the answer instead of guessing a place for it.
 */
export function placeWebImageRows(markdown: string, cards: readonly InteractiveCard[]): string {
  const rows = cards.flatMap((card) =>
    card.recognized && card.kind === 'web-images.v1' && !referenced(card.body, markdown)
      ? [card.body]
      : [],
  );
  if (rows.length === 0) return markdown;
  const lines = markdown.split('\n');
  const available = sections(lines);
  const insertAfter = new Map<number, string>();
  for (const row of rows) {
    const line = placementLine(row);
    if (!line) continue;
    let best: Section | null = null;
    let bestScore = 0;
    for (const section of available) {
      if (insertAfter.has(section.line)) continue;
      const value = score(row, section);
      if (value > bestScore) {
        best = section;
        bestScore = value;
      }
    }
    if (best) insertAfter.set(best.line, line);
  }
  if (insertAfter.size === 0) return markdown;
  return lines
    .flatMap((text, index) => {
      const line = insertAfter.get(index);
      return line ? [text, '', line, ''] : [text];
    })
    .join('\n');
}
