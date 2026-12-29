import { pageTextCuts } from './elementReader';
import { MAX_PAGE_TEXT_CHARACTERS, PAGE_TEXT_EXCERPT_NOTICE } from './in-page-panel/pageActions';

/**
 * Reading a page past the capture limit. A read names a character offset (`start`) or a phrase
 * (`find`) in the page's collapsed, sanitized text, and the answer says how long that text is and
 * where the next part starts, so a long page is read in order with no gap and no repeat.
 */

/**
 * One part of a page. Smaller than the panel's own bound, so the panel never trims a part's tail
 * after `nextStart` has already moved past it.
 */
export const PAGE_WINDOW_CHARACTERS =
  MAX_PAGE_TEXT_CHARACTERS - PAGE_TEXT_EXCERPT_NOTICE.length - 500;

/** Text beyond this is not read at all; about a thousand printed pages. */
export const MAX_FULL_PAGE_TEXT_CHARACTERS = 2_000_000;
export const MAX_PAGE_FIND_CHARACTERS = 200;
export const MAX_PAGE_FIND_MATCHES = 20;
const FIND_CONTEXT_CHARACTERS = 300;
/** What surrounds a match is cut around whole keys and runs, so it can be longer; to this at most. */
const MAX_FIND_EXCERPT_CHARACTERS = 1_500;

export interface PageTextWindowRequest {
  start?: number;
  find?: string;
}

export interface PageTextWindow {
  text: string;
  totalLength: number;
  /** Where the next part starts; absent when this part reaches the end of the page. */
  nextStart?: number;
  /** For a `find` read: how many places matched, counting those not shown. */
  matchCount?: number;
}

/**
 * Validates a window request arriving from another context. Returns null for a request with no
 * window, and throws for a malformed one, so a bad request is refused rather than read as the
 * page's first part.
 */
export function parsePageTextWindowRequest(value: {
  start?: unknown;
  find?: unknown;
}): PageTextWindowRequest | null {
  const { start, find } = value;
  if (start === undefined && find === undefined) return null;
  if (start !== undefined && find !== undefined)
    throw new Error('Read the page by offset or by phrase, not both.');
  if (start !== undefined) {
    if (
      typeof start !== 'number' ||
      !Number.isSafeInteger(start) ||
      start < 0 ||
      start > MAX_FULL_PAGE_TEXT_CHARACTERS
    )
      throw new Error('The page offset is invalid.');
    return { start };
  }
  if (typeof find !== 'string') throw new Error('The search phrase is invalid.');
  const phrase = find.trim();
  if (!phrase || phrase.length > MAX_PAGE_FIND_CHARACTERS)
    throw new Error(`The search phrase must be 1 to ${MAX_PAGE_FIND_CHARACTERS} characters.`);
  return { find: phrase };
}

/**
 * Cuts one part out of the page's full text. `fullText` must already be collapsed and sanitized
 * (offsets are into that form). A phrase is matched as plain text, ignoring case, never as a pattern.
 */
export function windowPageText(
  fullText: string,
  request: PageTextWindowRequest,
  maxCharacters = PAGE_WINDOW_CHARACTERS,
): PageTextWindow {
  const text = fullText.slice(0, MAX_FULL_PAGE_TEXT_CHARACTERS);
  const totalLength = text.length;
  if (request.find !== undefined) return findInPageText(text, request.find, maxCharacters);
  const start = Math.min(request.start ?? 0, totalLength);
  const end = Math.min(start + maxCharacters, totalLength);
  return {
    text: text.slice(start, end),
    totalLength,
    ...(end < totalLength ? { nextStart: end } : {}),
  };
}

function findInPageText(text: string, phrase: string, maxCharacters: number): PageTextWindow {
  const totalLength = text.length;
  // Lower-casing can change a string's length for a few scripts; then offsets would drift, so the
  // search falls back to matching case exactly.
  const lowered = text.toLowerCase();
  const caseless = lowered.length === text.length;
  const haystack = caseless ? lowered : text;
  const needle = caseless ? phrase.toLowerCase() : phrase;
  const cuts = pageTextCuts(text);
  const parts: string[] = [];
  let matchCount = 0;
  let budget = maxCharacters;
  let shownUntil = -1;
  let full = false;
  for (let at = haystack.indexOf(needle); at !== -1; at = haystack.indexOf(needle, at + 1)) {
    matchCount += 1;
    if (full || at < shownUntil) continue;
    const matchEnd = at + needle.length;
    let from = cuts.after(Math.max(0, at - FIND_CONTEXT_CHARACTERS));
    if (from > at) from = cuts.before(at);
    let to = cuts.before(Math.min(totalLength, matchEnd + FIND_CONTEXT_CHARACTERS));
    if (to < matchEnd) to = cuts.after(matchEnd);
    const around =
      to - from > MAX_FIND_EXCERPT_CHARACTERS
        ? `[inside ${to - from} characters that are a private key or have no space, left out]`
        : text.slice(from, to);
    const part = `[Match at character ${at}]\n${around}`;
    full = part.length > budget;
    if (full) continue;
    parts.push(part);
    full = parts.length >= MAX_PAGE_FIND_MATCHES;
    budget -= part.length + 2;
    shownUntil = to;
  }
  return {
    text: parts.join('\n\n'),
    totalLength,
    matchCount,
  };
}

/**
 * The line that tells the model which part of the page it was given and how to read on. Written by
 * the extension, outside the page's own text.
 */
export function describePageTextWindow(
  request: PageTextWindowRequest | null,
  window: Pick<PageTextWindow, 'totalLength' | 'nextStart' | 'matchCount'>,
): string {
  if (request?.find !== undefined) {
    const shown = window.matchCount ?? 0;
    if (shown === 0)
      return `No place on this page (${window.totalLength} characters) contains "${request.find}".`;
    return `Places on this page containing "${request.find}": ${shown}, each shown with its character offset and surrounding text. The page has ${window.totalLength} characters; read from an offset with start.`;
  }
  const start = request?.start ?? 0;
  const end = window.nextStart ?? window.totalLength;
  if (start >= window.totalLength && window.totalLength > 0)
    return `The page has ${window.totalLength} characters, so nothing starts at character ${start}.`;
  return window.nextStart !== undefined
    ? `Characters ${start} to ${end} of ${window.totalLength}. Read on with start ${window.nextStart}, or search with find.`
    : `Characters ${start} to ${end} of ${window.totalLength}, the end of the page.`;
}
