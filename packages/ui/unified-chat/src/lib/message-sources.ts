import type { AgentEventSource } from '@agiworkforce/types';
import { normalizeSourceUrlKey } from '@agiworkforce/utils/source-url';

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

const TABLE_RULE_LINE = /^\s*\|?(?:\s*:?-{2,}:?\s*\|)+\s*(?::?-{2,}:?\s*)?$/;
const LINE_MARKER = /^\s{0,3}(?:#{1,6}\s+|>\s?|[-*+]\s+)/;
const TABLE_CELL_BREAK = /\s*\|\s*/g;
const MARKDOWN_IMAGE = /!\[([^\]]*)\]\([^)]*\)/g;
const MARKDOWN_LINK = /\[([^\]]+)\]\([^)]*\)/g;
const STRONG_OR_STRIKE = /(\*\*|__|~~)(?=\S)([^]*?\S)\1/g;
const EMPHASIS = /(?<![\w*])([*_])(?=\S)([^*_\n]*?\S)\1(?![\w*])/g;
const INLINE_CODE = /`([^`]*)`/g;

/** Source text read from a page arrives as markdown; the panel shows it as plain words. */
function plainSnippetText(text: string): string {
  return text
    .split('\n')
    .filter((line) => !TABLE_RULE_LINE.test(line))
    .map((line) => {
      const unmarked = line.replace(LINE_MARKER, '');
      return unmarked.includes('|')
        ? unmarked
            .replace(/^\s*\|/, '')
            .replace(/\|\s*$/, '')
            .replace(TABLE_CELL_BREAK, ' \u00b7 ')
        : unmarked;
    })
    .map((line) => line.trim())
    .join('\n')
    .replace(MARKDOWN_IMAGE, '$1')
    .replace(MARKDOWN_LINK, '$1')
    .replace(INLINE_CODE, '$1')
    .replace(STRONG_OR_STRIKE, '$2')
    .replace(EMPHASIS, '$2')
    .replace(/[ \t]+/g, ' ')
    .trim();
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const CITING_REFERENCE =
  /(?<!\[)\[(\d{1,3})\](?![(:]|\[(?!\d{1,3}\]))|\]\((https?:\/\/[^\s)]+)[^)]*\)|<(https?:\/\/[^\s>]+)>/g;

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

export function collectMessageResearchSources(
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
      for (const match of part.matchAll(CITING_REFERENCE)) {
        const [, marker, linkUrl, autolinkUrl] = match;
        if (marker !== undefined) {
          const n = Number(marker);
          if (Number.isInteger(n) && n >= 1) cite(citationForMarker(citationsByMarker, n));
          continue;
        }
        const url = linkUrl ?? autolinkUrl;
        if (url) cite(resolveLink(url));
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
      for (const [, marker] of part.matchAll(CITING_REFERENCE)) {
        const n = Number(marker);
        if (marker !== undefined && Number.isInteger(n) && n >= 1 && !numbers.includes(n)) {
          numbers.push(n);
        }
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
