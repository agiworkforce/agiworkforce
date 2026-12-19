import type { AgentEventSource } from '@agiworkforce/types';
import { normalizeSourceUrlKey } from '@agiworkforce/utils/source-url';

import {
  citationUrlKey,
  citedMarkerEvidence,
  markerNumbers,
  numberingAgreesWithSpans,
  verifiedCitationOffsets,
} from './citation-offsets';
import { forwardBoundary } from './forward-boundary';

export interface MessageResearchSource extends AgentEventSource {
  favicon?: string;
  publishedDate?: string;
  retrievedAt?: string;
  citationIndex?: number;
  /** The number the server showed the model this source under, when it stored one. */
  position?: number;
}

export interface MessageSearchResult {
  title: string;
  url: string;
  snippet?: unknown;
  publishedDate?: string;
  retrievedAt?: string;
  provenance?: { retrievedAt?: string };
  favicon?: string;
  position?: number;
}

export interface MessageSearchResponse {
  query?: string;
  results?: MessageSearchResult[];
  sources?: string[];
}

export type MessageSearchResults = MessageSearchResponse | MessageSearchResult[];

export interface MessageResearchSourceMetadata {
  searchResults?: MessageSearchResults;
  citations?: Array<{ type?: string; cited_text?: string; title?: string; url?: string }>;
  /** Where each provider citation arrived in the answer; see `CitationOffsets`. */
  citationOffsets?: unknown;
}

export interface CollectedMessageSources {
  searchSources: MessageResearchSource[];
  searchQuery: string | undefined;
  citationsByMarker: MessageResearchSource[];
}

const MIN_ENCODED_RUN_CHARS = 64;
const ENCODED_RUN = /[A-Za-z0-9+/=_-]+/g;
const CONTROL_CHARACTERS = /[^\P{Cc}\t\n\r]/gu;
const SEPARATOR_CHARACTERS = /[-_]/g;
const MAX_SEPARATOR_SHARE = 0.05;
const MIN_OPAQUE_SHARE = 0.5;

function isEncodedRun(run: string): boolean {
  if (run.length < MIN_ENCODED_RUN_CHARS) return false;
  if (!/[A-Z]/.test(run) || !/[a-z]/.test(run) || !/[0-9]/.test(run)) return false;
  const separators = run.match(SEPARATOR_CHARACTERS)?.length ?? 0;
  return separators / run.length < MAX_SEPARATOR_SHARE;
}

function isOpaque(text: string): boolean {
  const visible = text.replace(/\s+/g, '').length;
  if (visible === 0) return false;
  let encoded = 0;
  for (const [run] of text.matchAll(ENCODED_RUN)) {
    if (isEncodedRun(run)) encoded += run.length;
  }
  return encoded / visible >= MIN_OPAQUE_SHARE;
}

// A native search result reuses the snippet field for the provider's opaque
// encrypted_content token; it is never shown, receipted or persisted for display.
export function displaySourceSnippet(value: unknown): string {
  if (typeof value !== 'string') return '';
  const text = value.replace(CONTROL_CHARACTERS, '').trim();
  return text && !isOpaque(text) ? plainSnippetText(text) : '';
}

const TABLE_RULE_CELL = /^:?-{2,}:?$/;
const LINE_MARKER = /^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+)/;
const EMPHASIS = /(?<![\w*])([*_])(?=\S)([^*_\n]*?\S)\1(?![\w*])/g;
const INLINE_CODE = /`([^`]*)`/g;
const SPACE = /\s/;
const EMPHASIS_DELIMITERS = ['**', '__', '~~'] as const;

/** A markdown table's rule row, such as `| --- | :-: |`, which carries no text. */
function isTableRuleLine(line: string): boolean {
  const row = line.trim();
  const cells = (row.startsWith('|') ? row.slice(1) : row).split('|');
  if (cells.length < 2) return false;
  const last = cells.length - 1;
  return cells.every((cell, index) => {
    const text = cell.trim();
    return (index === last && text === '') || TABLE_RULE_CELL.test(text);
  });
}

/** A table row as words: the outer pipes dropped and each cell break shown as a dot. */
function plainTableRow(line: string): string {
  const opened = line.trimStart();
  const withoutOpening = opened.startsWith('|') ? opened.slice(1) : line;
  const closed = withoutOpening.trimEnd();
  const cells = (closed.endsWith('|') ? closed.slice(0, -1) : withoutOpening).split('|');
  const last = cells.length - 1;
  return cells
    .map((cell, index) => {
      const fromLeft = index > 0 ? cell.trimStart() : cell;
      return index < last ? fromLeft.trimEnd() : fromLeft;
    })
    .join(' \u00b7 ');
}

/**
 * Replaces each `opener label](target)` with its label. Both searches only move
 * forward and remember the answer, so text full of unclosed brackets is read once.
 */
function withoutBracketedLinks(text: string, opener: '![' | '[', minLabelLength: number): string {
  let out = '';
  let copied = 0;
  let closeAt = -2;
  let parenAt = -2;
  let at = text.indexOf(opener);
  while (at !== -1) {
    const labelStart = at + opener.length;
    if (closeAt !== -1 && closeAt < labelStart) closeAt = text.indexOf(']', labelStart);
    if (closeAt === -1) break;
    let resume = at + 1;
    if (closeAt - labelStart >= minLabelLength && text[closeAt + 1] === '(') {
      if (parenAt !== -1 && parenAt < closeAt + 2) parenAt = text.indexOf(')', closeAt + 2);
      if (parenAt === -1) break;
      out += text.slice(copied, at) + text.slice(labelStart, closeAt);
      copied = parenAt + 1;
      resume = copied;
    }
    at = text.indexOf(opener, resume);
  }
  return out + text.slice(copied);
}

/** Replaces `**bold**`, `__bold__` and `~~struck~~` with their words, as a pass over the text. */
function withoutStrongAndStrike(text: string): string {
  const spent = new Set<string>();
  let out = '';
  let copied = 0;
  let at = 0;
  while (at < text.length - 1) {
    const delimiter = EMPHASIS_DELIMITERS.find((candidate) => text.startsWith(candidate, at));
    const opens =
      delimiter !== undefined &&
      !spent.has(delimiter) &&
      at + 2 < text.length &&
      !SPACE.test(text[at + 2]!);
    if (opens) {
      let close = text.indexOf(delimiter, at + 3);
      while (close !== -1 && SPACE.test(text[close - 1]!))
        close = text.indexOf(delimiter, close + 1);
      if (close === -1) {
        spent.add(delimiter);
      } else {
        out += text.slice(copied, at) + text.slice(at + 2, close);
        copied = close + 2;
        at = copied;
        continue;
      }
    }
    at += 1;
  }
  return out + text.slice(copied);
}

/** Source text read from a page arrives as markdown; the panel shows it as plain words. */
function plainSnippetText(text: string): string {
  const lines = text
    .split('\n')
    .filter((line) => !isTableRuleLine(line))
    .map((line) => {
      const unmarked = line.replace(LINE_MARKER, '');
      return (unmarked.includes('|') ? plainTableRow(unmarked) : unmarked).trim();
    })
    .join('\n');
  return withoutStrongAndStrike(
    withoutBracketedLinks(withoutBracketedLinks(lines, '![', 0), '[', 1).replace(INLINE_CODE, '$1'),
  )
    .replace(EMPHASIS, '$2')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
/** Where a citation can begin: the whole `[n]` marker, or only the opening of a link or autolink. */
const CITING_REFERENCE_START =
  /(?<!\[)\[(\d{1,3})\](?![(:]|\[(?!\d{1,3}\]))|\]\((https?:\/\/)(?=[^\s)])|<(https?:\/\/)(?=[^\s>])/g;

type CitingReference = { readonly marker: string } | { readonly url: string };

/**
 * Every `[n]` marker, `](https://...)` link target and `<https://...>` autolink in `text`,
 * in order. Only the fixed opening of a link is matched by pattern; its address and end are
 * found by forward searches that are remembered, so a run of unclosed links is read once.
 */
function* citingReferences(text: string): Generator<CitingReference> {
  const starts = new RegExp(CITING_REFERENCE_START.source, 'g');
  const nextSpaceOrParen = forwardBoundary(text, /[\s)]/g);
  const nextParen = forwardBoundary(text, /\)/g);
  const nextSpaceOrAngle = forwardBoundary(text, /[\s>]/g);
  for (let start = starts.exec(text); start !== null; start = starts.exec(text)) {
    const [opening, marker, linkScheme] = start;
    if (marker !== undefined) {
      yield { marker };
      continue;
    }
    const addressStart = start.index + (linkScheme !== undefined ? 2 : 1);
    const addressEnd = (linkScheme !== undefined ? nextSpaceOrParen : nextSpaceOrAngle)(
      start.index + opening.length,
    );
    if (linkScheme !== undefined) {
      const close = nextParen(addressEnd);
      if (close === text.length) continue;
      starts.lastIndex = close + 1;
    } else {
      if (text[addressEnd] !== '>') continue;
      starts.lastIndex = addressEnd + 1;
    }
    yield { url: text.slice(addressStart, addressEnd) };
  }
}

function splitInlineCode(segment: string): string[] {
  return segment.split(/(`+[^`]*`+)/);
}

function storedPosition(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

/**
 * The source a `[n]` marker names. In a list whose sources carry numbers, only
 * the source numbered `n` answers, wherever it sits; a list with no numbers at
 * all (a provider's own citations, a host's plain list) is read by position. An
 * `n` that matches nothing names nothing, so the reader sees no chip rather
 * than someone else's page.
 */
export function citationForMarker<T extends object>(
  citations: readonly T[],
  marker: number,
): T | undefined {
  if (citations.some((citation) => citationNumber(citation) !== undefined)) {
    return citations.find((citation) => citationNumber(citation) === marker);
  }
  return citations[marker - 1];
}

function citationNumber(citation: object): number | undefined {
  const value = (citation as { citationIndex?: unknown }).citationIndex;
  return typeof value === 'number' ? value : undefined;
}

/** The highest `[n]` a list can answer: its top stored number, or its length. */
export function highestCitationMarker(citations: readonly object[]): number {
  let highest = 0;
  for (const citation of citations) {
    highest = Math.max(highest, citationNumber(citation) ?? 0);
  }
  return highest > 0 ? highest : citations.length;
}

/**
 * Adds a frame's sources to a turn's list. A page already listed keeps its
 * place and gains the number a later frame carries; a number, once set, never
 * moves, because the model has already been shown it. Numbered sources are
 * kept in number order, so a list cut to fit a stored row keeps the lowest.
 */
export function mergeNumberedSearchResults<T extends { url: string; position?: number }>(
  existing: readonly T[],
  incoming: readonly T[],
): T[] {
  const merged = [...existing];
  const indexByKey = new Map(
    merged.map((source, index) => [normalizeSourceUrlKey(source.url), index]),
  );
  for (const source of incoming) {
    const key = normalizeSourceUrlKey(source.url);
    const at = indexByKey.get(key);
    if (at === undefined) {
      indexByKey.set(key, merged.length);
      merged.push(source);
      continue;
    }
    const current = merged[at]!;
    const position = storedPosition(source.position);
    if (storedPosition(current.position) === undefined && position !== undefined) {
      merged[at] = { ...current, position };
    }
  }
  return merged
    .map((source, arrival) => ({ source, arrival }))
    .sort((left, right) => {
      const a = storedPosition(left.source.position) ?? Number.POSITIVE_INFINITY;
      const b = storedPosition(right.source.position) ?? Number.POSITIVE_INFINITY;
      return a === b ? left.arrival - right.arrival : a - b;
    })
    .map(({ source }) => source);
}

function normalizeUrlKey(url: string | undefined): string | null {
  const trimmed = url?.trim();
  if (!trimmed) return null;
  return normalizeSourceUrlKey(trimmed);
}

/**
 * A turn's sources and the page each `[n]` names. Given the answer text and
 * the citation offsets stored with it, a number the model wrote itself is
 * resolved from the citation it closes, whichever way the model counted; see
 * `resolveMarkersFromCitedSpans`.
 */
export function collectMessageResearchSources(
  metadata: MessageResearchSourceMetadata | undefined,
  content?: string,
): CollectedMessageSources {
  const collected = collectListedSources(metadata);
  if (content === undefined) return collected;
  const offsets = verifiedCitationOffsets(content, metadata?.citationOffsets);
  return offsets ? resolveMarkersFromCitedSpans(content, offsets, collected, metadata) : collected;
}

function collectListedSources(
  metadata: MessageResearchSourceMetadata | undefined,
): CollectedMessageSources {
  const collected: MessageResearchSource[] = [];
  let searchQuery: string | undefined;
  let numbered = false;

  const searchResults = metadata?.searchResults;
  if (searchResults) {
    searchQuery = Array.isArray(searchResults) ? undefined : searchResults.query;
    const results = Array.isArray(searchResults) ? searchResults : (searchResults.results ?? []);
    numbered = results.some((result) => storedPosition(result.position) !== undefined);
    results.forEach((result, index) => {
      if (!result.url) return;
      const snippet = displaySourceSnippet(result.snippet);
      const retrievedAt = result.retrievedAt ?? result.provenance?.retrievedAt;
      const position = storedPosition(result.position);
      collected.push({
        url: result.url,
        title: result.title || '',
        ...(snippet ? { snippet } : {}),
        favicon: result.favicon,
        ...(result.publishedDate ? { publishedDate: result.publishedDate } : {}),
        ...(retrievedAt ? { retrievedAt } : {}),
        ...(numbered
          ? position
            ? { citationIndex: position, position }
            : {}
          : { citationIndex: index + 1 }),
      });
    });
    if (!Array.isArray(searchResults)) {
      (searchResults.sources ?? []).forEach((url) => {
        if (!url || collected.some((source) => source.url === url)) return;
        collected.push({
          url,
          title: '',
          ...(numbered ? {} : { citationIndex: collected.length + 1 }),
        });
      });
    }
  }

  const annotationCitations = (metadata?.citations ?? []).filter(
    (citation): citation is { url: string; title: string; cited_text?: string; type?: string } =>
      Boolean(citation.url && citation.title),
  );
  // Native search delivers the pages searched and the pages cited as two lists
  // that only partly overlap; a cited page missing from the search list must
  // still count as a source and resolve its [n] marker.
  const collectedKeys = new Set(
    collected.flatMap((source) => {
      const key = normalizeUrlKey(source.url);
      return key ? [key] : [];
    }),
  );
  for (const citation of annotationCitations) {
    const key = normalizeUrlKey(citation.url);
    if (key && collectedKeys.has(key)) continue;
    if (key) collectedKeys.add(key);
    collected.push({
      url: citation.url,
      title: citation.title,
      snippet: citation.cited_text,
      ...(numbered ? {} : { citationIndex: collected.length + 1 }),
    });
  }

  const deduped = dedupeResearchSources(collected);
  const dedupedByUrl = new Map(deduped.map((source) => [source.url, source]));

  const citationsByMarker =
    annotationCitations.length > 0
      ? annotationCitations.map((citation, index) => ({
          url: citation.url,
          title: citation.title,
          snippet: citation.cited_text,
          citationIndex: index + 1,
        }))
      : numbered
        ? deduped.filter((source) => source.citationIndex !== undefined)
        : collected.map(
            (source, index) =>
              dedupedByUrl.get(source.url) ?? { ...source, citationIndex: index + 1 },
          );

  return { searchSources: deduped, searchQuery, citationsByMarker };
}

const SOURCE_SECTION_WORDS = ['sources', 'references', 'citations', 'works cited'] as const;

function skipSpace(text: string, at: number): number {
  let i = at;
  while (i < text.length && /\s/.test(text[i]!)) i += 1;
  return i;
}

function skipEmphasis(text: string, at: number): number {
  return text.startsWith('**', at) || text.startsWith('__', at) ? at + 2 : at;
}

function skipOne(text: string, at: number, char: string): number {
  return text[at] === char ? at + 1 : at;
}

/**
 * The length of a "Sources:" style heading at the start of a line, or null.
 * Scanned by hand rather than with one regular expression, whose adjacent
 * optional whitespace runs backtrack quadratically on model text full of tabs.
 */
function sourceSectionLabelLength(line: string): number | null {
  let i = skipSpace(line, 0);
  let hashes = 0;
  while (hashes < 6 && line[i + hashes] === '#') hashes += 1;
  if (hashes > 0) i = skipSpace(line, i + hashes);
  i = skipSpace(line, skipEmphasis(line, i));
  const rest = line.slice(i, i + 12).toLowerCase();
  const word = SOURCE_SECTION_WORDS.find((candidate) => rest.startsWith(candidate));
  if (!word) return null;
  i += word.length;
  i = skipSpace(line, skipOne(line, skipSpace(line, i), ':'));
  i = skipSpace(line, skipEmphasis(line, i));
  i = skipSpace(line, skipOne(line, i, ':'));
  return i;
}

/** Drops trailing list punctuation and whitespace in one pass from the end. */
function trimEntryTail(text: string): string {
  let end = text.length;
  while (end > 0 && /[;,.\s]/.test(text[end - 1]!)) end -= 1;
  return text.slice(0, end).trim();
}
const SOURCE_LIST_ENTRY = /\[(\d{1,3})\]:?\s*([^[\n]*)/g;
const SOURCE_LIST_URL = /https?:\/\/[^\s<>)\]]+/;

function compactName(text: string): string {
  return text
    .toLowerCase()
    .replace(/^www\./, '')
    .replace(/[^a-z0-9]/g, '');
}

function hostOf(url: string): string {
  return sourceHost(url) ?? '';
}

/**
 * The pages a source list the model wrote itself gives its numbers: a
 * "Sources" heading followed by `[n]` entries, or a "Sources: [1] Dell.com;
 * [2] ..." line. An entry names its page by URL, or by a title or site name
 * that matches exactly one known page; an entry that matches none, or more
 * than one, names nothing. The answer text can carry instructions from a
 * searched page, so a written URL names a page only when the provider itself
 * returned that page; it never makes a new source or chip.
 */
function modelSourceList(
  content: string,
  pages: readonly { url: string; title?: string }[],
): Map<number, string> {
  const listed = new Map<number, string>();
  const lines = content.split('\n');
  let inSection = false;
  let insideFence = false;
  for (const line of lines) {
    if (FENCE.test(line)) {
      insideFence = !insideFence;
      inSection = false;
      continue;
    }
    if (insideFence) continue;
    const labelLength = sourceSectionLabelLength(line);
    const label = labelLength !== null;
    const rest = label ? line.slice(labelLength) : line;
    if (label && rest.trim() === '') {
      inSection = true;
      continue;
    }
    const opensWithEntry = /^\s*(?:[-*+]\s+)?\[\d{1,3}\]/.test(rest);
    if (!(label && opensWithEntry) && !(inSection && opensWithEntry)) {
      if (line.trim() !== '') inSection = false;
      continue;
    }
    for (const match of rest.matchAll(SOURCE_LIST_ENTRY)) {
      const n = Number(match[1]);
      const text = trimEntryTail(match[2] ?? '');
      const url = SOURCE_LIST_URL.exec(text)?.[0];
      const page = url ? knownPage(url, pages) : uniquePageNamed(text, pages);
      if (n >= 1 && page && !listed.has(n)) listed.set(n, page);
    }
  }
  return listed;
}

function knownPage(
  url: string,
  pages: readonly { url: string; title?: string }[],
): string | undefined {
  const key = citationUrlKey(url);
  return key ? pages.find((page) => citationUrlKey(page.url) === key)?.url : undefined;
}

function uniquePageNamed(
  name: string,
  pages: readonly { url: string; title?: string }[],
): string | undefined {
  const wanted = compactName(name.replace(/[*_`]/g, ''));
  if (wanted.length < 3) return undefined;
  const matches = new Map<string, string>();
  for (const page of pages) {
    const host = compactName(hostOf(page.url));
    const site = compactName(hostOf(page.url).split('.').slice(0, -1).join('.'));
    const title = compactName(page.title ?? '');
    if (wanted === host || wanted === site || wanted === title) {
      const key = normalizeUrlKey(page.url);
      if (key) matches.set(key, page.url);
    }
  }
  return matches.size === 1 ? [...matches.values()][0] : undefined;
}

/**
 * The page each `[n]` names, read from the citations the answer's own markers
 * close. The model writes every number itself and counts either by search
 * result or by first use, so no list position can be trusted on its own:
 *
 * - a source list the model wrote is honoured first;
 * - a number whose marker closes the citation of one page names that page,
 *   even a page the search list dropped;
 * - a number no span covers falls back to the list numbering only when that
 *   numbering agrees with every span, and never onto a page another number
 *   already names;
 * - a number two spans give different pages names nothing.
 */
function resolveMarkersFromCitedSpans(
  content: string,
  offsets: readonly { offset: number; url: string }[],
  listed: CollectedMessageSources,
  metadata: MessageResearchSourceMetadata | undefined,
): CollectedMessageSources {
  const citedPages = (metadata?.citations ?? []).filter(
    (citation): citation is { url: string; title?: string; cited_text?: string } =>
      Boolean(citation.url),
  );
  const pages: Array<{ url: string; title?: string; snippet?: string }> = [
    ...listed.searchSources,
    ...citedPages.map((citation) => ({
      url: citation.url,
      title: citation.title,
      snippet: citation.cited_text,
    })),
    ...offsets.map(({ url }) => ({ url })),
  ];
  const pageByKey = new Map<string, { url: string; title?: string; snippet?: string }>();
  for (const page of pages) {
    const key = citationUrlKey(page.url);
    if (!key) continue;
    const known = pageByKey.get(key);
    if (!known) pageByKey.set(key, { ...page });
    else if (!known.title && page.title) known.title = page.title;
  }

  const evidence = citedMarkerEvidence(content, offsets);
  const sourceList = modelSourceList(content, [...pageByKey.values()]);
  const fallbackUrl = (n: number) => citationForMarker(listed.citationsByMarker, n)?.url;
  const fallbackAgrees = numberingAgreesWithSpans(evidence, fallbackUrl);
  const namedBy = new Map<string, number>();
  for (const [n, url] of [...evidence.resolved, ...sourceList]) {
    const key = citationUrlKey(url);
    if (key && !namedBy.has(key)) namedBy.set(key, n);
  }

  const numbers = [...new Set([...markerNumbers(content), ...sourceList.keys()])];
  const citationsByMarker: MessageResearchSource[] = [];
  for (const n of numbers) {
    let url = sourceList.get(n);
    if (!url && !evidence.conflicted.has(n)) url = evidence.resolved.get(n);
    if (!url && !evidence.conflicted.has(n) && fallbackAgrees) {
      const fallback = fallbackUrl(n);
      const key = citationUrlKey(fallback);
      const owner = key ? namedBy.get(key) : undefined;
      if (owner === undefined || owner === n) url = fallback;
    }
    const page = pageByKey.get(citationUrlKey(url) ?? '');
    if (!page) continue;
    citationsByMarker.push({
      url: page.url,
      title: page.title || hostOf(page.url) || page.url,
      ...(page.snippet ? { snippet: page.snippet } : {}),
      citationIndex: n,
    });
  }

  const listedKeys = new Set(
    listed.searchSources.flatMap((source) => {
      const key = citationUrlKey(source.url);
      return key ? [key] : [];
    }),
  );
  const numbered = listed.searchSources.some((source) => source.position !== undefined);
  const searchSources = [...listed.searchSources];
  for (const cited of citationsByMarker) {
    const key = citationUrlKey(cited.url);
    if (!key || listedKeys.has(key)) continue;
    listedKeys.add(key);
    const { citationIndex: _marker, ...page } = cited;
    searchSources.push(numbered ? page : { ...page, citationIndex: searchSources.length + 1 });
  }

  return { searchSources, searchQuery: listed.searchQuery, citationsByMarker };
}

/**
 * One entry per page, the first one seen. A list whose sources carry the
 * number the model saw keeps those numbers, in number order, and an entry
 * without one gets none; a list with no numbers is numbered in order.
 */
export function dedupeResearchSources<T extends MessageResearchSource>(
  sources: readonly T[],
): Array<T & { citationIndex?: number }> {
  const byKey = new Map<string, T>();

  for (const source of sources) {
    const key = normalizeUrlKey(source?.url);
    if (!key) continue;

    const existing = byKey.get(key);
    if (!existing) {
      byKey.set(key, { ...source });
      continue;
    }
    if (!existing.title && source.title) existing.title = source.title;
    if (!existing.snippet && source.snippet) existing.snippet = source.snippet;
    if (!existing.favicon && source.favicon) existing.favicon = source.favicon;
  }

  const unique = Array.from(byKey.values());
  if (!unique.some((source) => storedPosition(source.position) !== undefined)) {
    return unique.map((source, index) => ({ ...source, citationIndex: index + 1 }));
  }
  return mergeNumberedSearchResults<T>([], unique).map((source) => {
    const { citationIndex: _unnumbered, ...rest } = source;
    const position = storedPosition(source.position);
    return (position ? { ...rest, citationIndex: position } : rest) as T;
  });
}

function sourceHost(url: string | undefined): string | null {
  try {
    return url ? new URL(url).hostname.toLowerCase().replace(/^www\./, '') : null;
  } catch {
    return null;
  }
}

function linkedSourceResolver<T extends MessageResearchSource>(
  sources: readonly T[],
): (url: string) => T | undefined {
  const byKey = new Map<string, T>();
  const byHost = new Map<string, T[]>();
  for (const source of sources) {
    const key = normalizeUrlKey(source.url);
    if (key && !byKey.has(key)) byKey.set(key, source);
    const host = sourceHost(source.url);
    if (host) byHost.set(host, [...(byHost.get(host) ?? []), source]);
  }
  return (url) => {
    const key = normalizeUrlKey(url);
    const exact = key ? byKey.get(key) : undefined;
    if (exact) return exact;
    const host = sourceHost(url);
    const sameHost = host ? byHost.get(host) : undefined;
    return sameHost?.length === 1 ? sameHost[0] : undefined;
  };
}

export function orderSourcesByCitation<T extends MessageResearchSource>(
  content: string,
  citationsByMarker: readonly T[],
  dedupedSources: readonly T[],
): { cited: T[]; more: T[] } {
  if (dedupedSources.length === 0) return { cited: [], more: [] };

  const resolveLink = linkedSourceResolver(dedupedSources);
  const citedKeys = new Set<string>();
  const cited: T[] = [];
  let insideFence = false;
  const cite = (source: T | undefined) => {
    if (!source?.url) return;
    const key = normalizeUrlKey(source.url);
    if (!key || citedKeys.has(key)) return;
    citedKeys.add(key);
    cited.push(source);
  };

  for (const line of content.split('\n')) {
    if (FENCE.test(line)) {
      insideFence = !insideFence;
      continue;
    }
    if (insideFence) continue;

    for (const part of splitInlineCode(line)) {
      if (part.startsWith('`')) continue;
      for (const reference of citingReferences(part)) {
        if ('marker' in reference) {
          const n = Number(reference.marker);
          if (Number.isInteger(n) && n >= 1) cite(citationForMarker(citationsByMarker, n));
          continue;
        }
        if (reference.url) cite(resolveLink(reference.url));
      }
    }
  }

  const more = dedupedSources.filter((source) => {
    const key = normalizeUrlKey(source.url);
    return !key || !citedKeys.has(key);
  });
  return { cited, more };
}

/** Every `[n]` an answer cites outside code, in the order it first cites them. */
function citedMarkerNumbers(content: string): number[] {
  const numbers: number[] = [];
  let insideFence = false;
  for (const line of content.split('\n')) {
    if (FENCE.test(line)) {
      insideFence = !insideFence;
      continue;
    }
    if (insideFence) continue;
    for (const part of splitInlineCode(line)) {
      if (part.startsWith('`')) continue;
      for (const reference of citingReferences(part)) {
        if (!('marker' in reference)) continue;
        const n = Number(reference.marker);
        if (Number.isInteger(n) && n >= 1 && !numbers.includes(n)) numbers.push(n);
      }
    }
  }
  return numbers;
}

/**
 * A turn's numbered sources in the order a stored row should keep them: the
 * ones the answer cites, then the rest, each in number order. A stored row is
 * cut from the end to fit, and the number now travels with each source, so
 * putting the cited ones first is what keeps every `[n]` in the answer
 * resolvable after a reload. A list with no numbers is returned as it came.
 */
export function citedSourcesFirst<T extends { url: string; position?: number }>(
  content: string,
  sources: readonly T[],
): T[] {
  const ordered = mergeNumberedSearchResults<T>([], sources);
  if (!ordered.some((source) => storedPosition(source.position) !== undefined)) return ordered;
  const cited = new Set(citedMarkerNumbers(content));
  const isCited = (source: T) => cited.has(storedPosition(source.position) ?? 0);
  return [...ordered.filter(isCited), ...ordered.filter((source) => !isCited(source))];
}

export function citedSourceCount(
  content: string,
  citationsByMarker: readonly MessageResearchSource[],
  dedupedSources: readonly MessageResearchSource[],
): number {
  return orderSourcesByCitation(content, citationsByMarker, dedupedSources).cited.length;
}

export {
  SOURCE_FAVICON_DOMAIN_PARAM,
  SOURCE_FAVICON_PATH,
  sourceFaviconPathFor,
} from '@agiworkforce/types';

export {
  CITATION_OFFSETS_METADATA_KEY,
  CitationOffsetRecorder,
  type CitationOffsets,
} from './citation-offsets';
