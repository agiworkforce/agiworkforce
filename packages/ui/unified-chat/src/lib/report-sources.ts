import {
  findCitationIndexForUrl,
  isFootnoteDefinitionMarker,
} from '../components/markdown/citationMarkers';

const SOURCES_HEADING =
  /^(?:#{1,6}\s*(?:(?:\*\*|__)\s*)?|(?:\*\*|__)\s*|\s*)(?:sources|references|citations|works cited)\s*(?::\s*)?(?:(?:\*\*|__)\s*)?$/i;

/**
 * A deep-research report ends with a numbered source list whose entries are raw
 * provider redirect URLs, hundreds of characters each. The Sources panel already
 * lists the same sources by domain, so the tail is duplicated and unreadable.
 * Inline [n] citations stay; only the trailing block goes.
 *
 * Nothing is dropped unless the trailing block is really just that list, so a
 * report whose last section happens to be titled "Sources" but carries prose
 * survives intact.
 */
const SOURCES_LABEL_WITH_ENTRIES =
  /^(?:\*\*|__)?\s*(?:sources|references|citations|works cited)\s*:\s*(?:(?:\*\*|__)\s*)?(\S.*)$/i;

interface TrailingSourceBlock {
  bodyEnd: number;
  entries: string[];
}

function findTrailingSourceBlock(lines: readonly string[]): TrailingSourceBlock | null {
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]!.trim();
    const inline = SOURCES_LABEL_WITH_ENTRIES.exec(line);
    if (!SOURCES_HEADING.test(line) && !(inline && isCitationOnlyLine(inline[1]!))) continue;
    const rest = lines.slice(index + 1);
    if (!isSourceListOnly(rest)) return null;
    return { bodyEnd: index, entries: inline ? [inline[1]!, ...rest] : rest };
  }

  return null;
}

export function stripTrailingSourceList(markdown: string): string {
  const lines = markdown.split('\n');
  const block = findTrailingSourceBlock(lines);
  return block ? lines.slice(0, block.bodyEnd).join('\n').trimEnd() : markdown;
}

/**
 * The answer as shown: a trailing source list duplicates the list the app
 * draws under a turn that has sources, so it goes, unless the user asked for
 * the list in the answer itself ("list every source with its URL at the end"),
 * in which case it is the answer they asked for and stays.
 */
export function withoutDuplicateSourceList(
  markdown: string,
  turn: { hasSources: boolean; sourceListAsked: boolean },
): string {
  if (!turn.hasSources || turn.sourceListAsked) return markdown;
  return stripTrailingSourceList(markdown);
}

const BODY_MARKER = /(?<!\[)\[(\d{1,3})\](?![(]|\[(?!\d{1,3}\]))/g;
const FENCE_LINE = /^\s{0,3}(`{3,}|~{3,})/;
const NUMBERED_SOURCE_LINE = /^\s*(?:[-*]\s*)?(?:\[(\d{1,3})\]:?|(\d{1,3})[.)])\s+/;
const SOURCE_URL = /https?:\/\/[^\s<>)\]]+/g;
const SOURCE_HEADING_END = /\b(?:sources|references|citations|works cited|urls|links)\s*:?$/i;
const URL_TRAILING_PUNCTUATION = '.,;';

function withoutTrailingCharacters(text: string, characters: string): string {
  let end = text.length;
  while (end > 0 && characters.includes(text[end - 1]!)) end -= 1;
  return text.slice(0, end);
}

interface NumberedSourceLine {
  declared: number;
  text: string;
  /** Where the entry sits in the answer's lines. */
  line: number;
}

function numberedSourceLines(lines: readonly string[]): NumberedSourceLine[] {
  const entries: NumberedSourceLine[] = [];
  let insideFence = false;

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? '';
    if (FENCE_LINE.test(line)) {
      insideFence = !insideFence;
      continue;
    }
    if (insideFence) continue;
    const heading = line
      .trim()
      .replace(/^#{1,6}\s*/, '')
      .replaceAll('**', '')
      .replaceAll('__', '')
      .trim();
    if (heading.length > 120 || !SOURCE_HEADING_END.test(heading)) continue;

    const sectionEntries: NumberedSourceLine[] = [];
    for (let next = index + 1; next < lines.length; next += 1) {
      const candidate = lines[next]?.trim() ?? '';
      if (!candidate) continue;
      if (FENCE_LINE.test(candidate)) break;
      const match = NUMBERED_SOURCE_LINE.exec(candidate);
      if (!match) break;
      sectionEntries.push({
        declared: Number(match[1] ?? match[2]),
        text: candidate,
        line: next,
      });
    }
    entries.push(...sectionEntries);
  }

  return entries;
}

interface DeliveredSource {
  url: string;
  title?: string;
  citationIndex?: number;
}

const BARE_HOST =
  /(?<![@\w.-])((?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,})(\/[^\s,;)"'\]]*)?/gi;
const QUOTED_TITLE = /["“]([^"”\n]{3,})["”]/;
const MIN_NAME_CHARS = 4;

function hostOfUrl(url: string): string {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return '';
  }
}

function pathSegments(path: string): string[] {
  return path
    .toLowerCase()
    .split('/')
    .filter((segment) => segment.length > 0);
}

function compact(text: string): string {
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function titleWords(text: string): Set<string> {
  const words = text
    .normalize('NFKD')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word.length > 0)
    .map((word) => (word.length > 3 && word.endsWith('s') ? word.slice(0, -1) : word));
  return new Set(words);
}

/** 1-based positions of the delivered sources that `matches` accepts. */
function positionsWhere(
  citations: readonly DeliveredSource[],
  matches: (source: DeliveredSource) => boolean,
): number[] {
  return citations.flatMap((source, index) => (matches(source) ? [index + 1] : []));
}

/** The sources a bare `site.com/path` names: same site or a subdomain, and the path as a prefix. */
function sourcesAtBareHost(text: string, citations: readonly DeliveredSource[]): number[] {
  for (const match of text.matchAll(BARE_HOST)) {
    const host = match[1]!.toLowerCase().replace(/^www\./, '');
    const wanted = pathSegments(withoutTrailingCharacters(match[2] ?? '', '.'));
    const found = positionsWhere(citations, (source) => {
      const sourceHost = hostOfUrl(source.url);
      if (sourceHost !== host && !sourceHost.endsWith(`.${host}`)) return false;
      let path = '';
      try {
        path = new URL(source.url).pathname;
      } catch {
        return false;
      }
      const segments = pathSegments(path);
      return wanted.every((segment, index) => segments[index] === segment);
    });
    if (found.length > 0) return found;
  }
  return [];
}

/** The sources whose title holds every word of the quoted title, plurals folded. */
function sourcesTitled(text: string, citations: readonly DeliveredSource[]): number[] {
  const quoted = QUOTED_TITLE.exec(text)?.[1];
  if (!quoted) return [];
  const wanted = [...titleWords(quoted)];
  if (wanted.length === 0) return [];
  return positionsWhere(citations, (source) => {
    const words = titleWords(source.title ?? '');
    return wanted.every((word) => words.has(word));
  });
}

/**
 * Drops each "(...)" aside, up to the first ")" after its "(", and keeps an
 * unclosed "(" with the rest of the text. One pass: a regular expression for
 * this rescans the remainder from every "(" when no ")" follows.
 */
function withoutAsides(text: string): string {
  let kept = '';
  let at = 0;
  while (at < text.length) {
    const open = text.indexOf('(', at);
    if (open === -1) return kept + text.slice(at);
    const close = text.indexOf(')', open + 1);
    if (close === -1) return kept + text.slice(at);
    kept += text.slice(at, open);
    at = close + 1;
  }
  return kept;
}

/** The sources whose site or title carries the entry's leading name, such as "Wirecutter (NYT)". */
function sourcesNamed(text: string, citations: readonly DeliveredSource[]): number[] {
  const lead = withoutAsides(text.split(',')[0] ?? '').replace(/[*_`"“”]/g, '');
  const name = compact(lead);
  if (name.length < MIN_NAME_CHARS) return [];
  return positionsWhere(
    citations,
    (source) =>
      compact(hostOfUrl(source.url)).includes(name) || compact(source.title ?? '').includes(name),
  );
}

/**
 * The delivered sources an entry written without a full URL can mean: those
 * every clue it gives agrees on (a bare site address, a quoted title, a leading
 * outlet name). Clues that name no delivered source are ignored; `null` when
 * the clues contradict each other.
 */
function sourcesAnEntryNames(text: string, citations: readonly DeliveredSource[]): number[] | null {
  const clues = [
    sourcesAtBareHost(text, citations),
    sourcesTitled(text, citations),
    sourcesNamed(text, citations),
  ].filter((found) => found.length > 0);
  if (clues.length === 0) return [];
  const agreed = clues.reduce((kept, found) => kept.filter((position) => found.includes(position)));
  return agreed.length > 0 ? agreed : null;
}

type EntryReading =
  | { declared: number; kind: 'url'; resolved: number }
  | { declared: number; kind: 'named'; candidates: number[] };

/**
 * The number each source-list entry stands for in the delivered list.
 *
 * An entry with a full URL names that page; an entry that writes a URL the
 * turn never delivered, or several URLs, makes the whole list unreadable. An
 * entry written as a site name, bare address or title is matched against the
 * delivered sources; one whose clues contradict each other makes the list
 * unreadable. When at least one entry names exactly the source the delivered
 * numbering gives its number and no entry names another, the model used that
 * numbering and an entry no clue resolves keeps it; with no such entry nothing
 * shows which numbering the list follows, so the list is unreadable. When any
 * entry names another source, the model renumbered: only entries that name
 * exactly one source are mapped, and a body marker left unmapped turns linking
 * off rather than guess.
 */
function mapNumberedSources(
  entries: readonly NumberedSourceLine[],
  citations: readonly DeliveredSource[],
): Map<number, number> | null {
  const numbered = citations.some((citation) => citation.citationIndex !== undefined);
  const numberAt = (position: number) => citations[position - 1]?.citationIndex ?? position;
  const positionOf = (declared: number): number | undefined => {
    if (!numbered) return declared >= 1 && declared <= citations.length ? declared : undefined;
    const at = citations.findIndex((citation) => citation.citationIndex === declared);
    return at === -1 ? undefined : at + 1;
  };

  const readings: EntryReading[] = [];
  for (const entry of entries) {
    const urls = [...entry.text.matchAll(SOURCE_URL)].map((match) =>
      withoutTrailingCharacters(match[0] ?? '', URL_TRAILING_PUNCTUATION),
    );
    if (urls.length > 1) return null;
    if (urls.length === 1) {
      const at = findCitationIndexForUrl(urls[0]!, citations);
      if (at === undefined) return null;
      readings.push({ declared: entry.declared, kind: 'url', resolved: numberAt(at) });
      continue;
    }
    const candidates = sourcesAnEntryNames(entry.text.replace(NUMBERED_SOURCE_LINE, ''), citations);
    if (!candidates) return null;
    readings.push({ declared: entry.declared, kind: 'named', candidates });
  }

  const renumbered = readings.some((reading) => {
    if (reading.kind === 'url') return reading.resolved !== reading.declared;
    if (reading.candidates.length === 0) return false;
    const own = positionOf(reading.declared);
    return own === undefined || !reading.candidates.includes(own);
  });
  const keepsToolNumbers = readings.some((reading) =>
    reading.kind === 'url'
      ? reading.resolved === reading.declared
      : reading.candidates.length === 1 && reading.candidates[0] === positionOf(reading.declared),
  );
  if (!renumbered && !keepsToolNumbers) return null;

  const mapping = new Map<number, number>();
  for (const reading of readings) {
    let resolved: number | undefined;
    if (reading.kind === 'url') resolved = reading.resolved;
    else if (reading.candidates.length === 1) resolved = numberAt(reading.candidates[0]!);
    else if (!renumbered && positionOf(reading.declared) !== undefined) resolved = reading.declared;
    if (resolved === undefined) continue;
    if (mapping.has(reading.declared) && mapping.get(reading.declared) !== resolved) return null;
    mapping.set(reading.declared, resolved);
  }
  return mapping;
}

export interface ReconciledCitationMarkers {
  markdown: string;
  canLinkNumericCitations: boolean;
}

export function reconcileCitationMarkersFromSourceList(
  markdown: string,
  citations: readonly DeliveredSource[],
): ReconciledCitationMarkers {
  if (citations.length === 0) return { markdown, canLinkNumericCitations: true };
  const lines = markdown.split('\n');
  const entries = numberedSourceLines(lines);
  if (entries.length === 0) return { markdown, canLinkNumericCitations: true };

  const mapping = mapNumberedSources(entries, citations);
  if (!mapping) return { markdown, canLinkNumericCitations: false };

  // The list's own entry numbers are not citations: an entry the answer never
  // cites and no clue resolves is kept as plain text, escaped so no linker reads
  // it as a marker, rather than unlinking the rest of the answer.
  const listLines = new Set(entries.map((entry) => entry.line));
  let insideFence = false;
  let hasUnmappedMarker = false;
  const rewritten = lines.map((line, lineIndex) => {
    if (FENCE_LINE.test(line)) {
      insideFence = !insideFence;
      return line;
    }
    if (insideFence) return line;
    return line
      .split(/(`+[^`]*`+)/)
      .map((part) => {
        if (part.startsWith('`')) return part;
        return part.replace(BODY_MARKER, (whole, declared: string, offset: number) => {
          if (isFootnoteDefinitionMarker(part, offset, whole.length)) return whole;
          const mapped = mapping.get(Number(declared));
          if (mapped === undefined) {
            if (!listLines.has(lineIndex)) {
              hasUnmappedMarker = true;
              return whole;
            }
            return `\\[${declared}\\]`;
          }
          return `[${mapped}]`;
        });
      })
      .join('');
  });

  return hasUnmappedMarker
    ? { markdown, canLinkNumericCitations: false }
    : { markdown: rewritten.join('\n'), canLinkNumericCitations: true };
}

function isSourceListOnly(rest: string[]): boolean {
  let entries = 0;
  for (const raw of rest) {
    const line = raw.trim();
    if (!line) continue;
    if (/^(?:[-*]\s+|\d+[.)]\s+|\\?\[\d+\\?\])/.test(line)) {
      entries += 1;
      continue;
    }
    // A wrapped URL continues the entry above it rather than starting prose.
    if (entries > 0 && !/\s/.test(line)) continue;
    return false;
  }
  return true;
}

const MARKER_TOKEN = /\[\d{1,3}\]/;
const MARKER_TOKEN_G = /\[\d{1,3}\]/g;
// The second alternative of each consumes, and keeps, the text a failed attempt
// already scanned; no later start inside it can match, and retrying from each of
// them made a long crafted line quadratic.
const LINK_TOKEN_G = /(\[[^\]\n]*\]\([^)\n]*\))|\[[^\]\n]*(?:\]\([^)\n]*)?/g;
const BARE_HOST_TOKEN_G =
  /(\(?\b[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+\)?)|\b[a-z0-9][a-z0-9-]*/gi;

function removeMatchedTokens(text: string, pattern: RegExp): string {
  return text.replace(pattern, (whole, token: string | undefined) =>
    token === undefined ? whole : '',
  );
}

function isCitationOnlyLine(raw: string): boolean {
  const line = raw.trim();
  if (!line) return false;
  if (!MARKER_TOKEN.test(line)) return false;
  const residue = removeMatchedTokens(
    removeMatchedTokens(line.replace(MARKER_TOKEN_G, ''), LINK_TOKEN_G),
    BARE_HOST_TOKEN_G,
  ).replace(/[()\s,;·|]/g, '');
  return residue.length === 0;
}

export function stripTrailingCitationOnlyBlock(markdown: string): string {
  const lines = markdown.split('\n');
  let end = lines.length;
  while (end > 0 && lines[end - 1]!.trim() === '') end -= 1;
  let start = end;
  while (start > 0 && isCitationOnlyLine(lines[start - 1]!)) start -= 1;
  if (start === end) return markdown;
  return lines.slice(0, start).join('\n').trimEnd();
}
