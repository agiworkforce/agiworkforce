import { stripTrailingSlashes } from '@agiworkforce/types';

import { forwardBoundary } from '../../lib/forward-boundary';

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const MARKER_RUN = /(?<!\])(?:\[\d{1,3}\])+(?![([])/g;
const DEFINITION_LINE_START = /^\s*(?:[-*]\s+)?$/;

/**
 * `[3]: https://...` at the start of a line defines a footnote; the same marker
 * ending a lead-in mid-line ("built-ins [3]:") is a citation.
 */
export function isFootnoteDefinitionMarker(text: string, offset: number, length: number): boolean {
  if (text[offset + length] !== ':') return false;
  return DEFINITION_LINE_START.test(text.slice(text.lastIndexOf('\n', offset - 1) + 1, offset));
}

function replaceMarkerRuns(text: string, replace: (run: string) => string): string {
  return text.replace(MARKER_RUN, (run, offset: number) =>
    isFootnoteDefinitionMarker(text, offset, run.length) ? run : replace(run),
  );
}

function containsMarkerRun(text: string): boolean {
  return Array.from(text.matchAll(MARKER_RUN)).some(
    (match) => !isFootnoteDefinitionMarker(text, match.index ?? 0, match[0].length),
  );
}

export const CITATION_HREF_PATTERN = /^#chat-citation-(\d{1,3})$/;
export const CITATION_GROUP_HREF_PATTERN = /^#chat-citations-(\d{1,3}(?:,\d{1,3})+)$/;

export function citationHref(oneBasedIndex: number): string {
  return `#chat-citation-${oneBasedIndex}`;
}

export function citationGroupHref(oneBasedIndices: readonly number[]): string {
  return `#chat-citations-${oneBasedIndices.join(',')}`;
}

const TRACKING_PARAM_PATTERN = /^(utm_[a-z_]+|fbclid|gclid|mc_[ce]id)$/i;

export function normalizeCitationUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const host = parsed.hostname.toLowerCase().replace(/^www\./, '');
    const path = stripTrailingSlashes(parsed.pathname);
    const params = Array.from(parsed.searchParams.entries())
      .filter(([key]) => !TRACKING_PARAM_PATTERN.test(key))
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    const query = params.map(([key, value]) => `${key}=${value}`).join('&');
    return `${host}${path}${query ? `?${query}` : ''}`;
  } catch {
    return null;
  }
}

function registrableDomain(url: string): string | null {
  try {
    return new URL(url).hostname.toLowerCase().replace(/^www\./, '');
  } catch {
    return null;
  }
}

function isBareDomainHref(url: string): boolean {
  try {
    const parsed = new URL(url);
    return stripTrailingSlashes(parsed.pathname) === '' && parsed.search === '';
  } catch {
    return false;
  }
}

/**
 * Resolves a plain inline link's href to a delivered source's 1-based
 * position, the same numbering `linkifyCitationMarkers` gives a `[n]`
 * marker, so a source cited both ways in one message gets one number.
 * Comparison ignores scheme, `www.`, a trailing slash, and tracking query
 * parameters (utm_*, fbclid, gclid, mc_cid/mc_eid) so a link the model
 * decorated with its own tracking params still matches a clean source URL.
 */
export function findCitationIndexForUrl(
  href: string,
  citations: readonly { url: string }[],
): number | undefined {
  const target = normalizeCitationUrl(href);
  if (!target) return undefined;

  for (let i = 0; i < citations.length; i++) {
    const citation = citations[i];
    if (citation && normalizeCitationUrl(citation.url) === target) return i + 1;
  }

  const domain = isBareDomainHref(href) ? registrableDomain(href) : null;
  if (domain) {
    const domainMatches: number[] = [];
    citations.forEach((citation, i) => {
      if (citation && registrableDomain(citation.url) === domain) domainMatches.push(i + 1);
    });
    if (domainMatches.length === 1) return domainMatches[0];
    if (domainMatches.length > 1) return undefined;
  }

  const prefixMatches: number[] = [];
  citations.forEach((citation, i) => {
    if (!citation) return;
    const citationTarget = normalizeCitationUrl(citation.url);
    if (!citationTarget || !citationTarget.startsWith(target)) return;
    const boundary = citationTarget[target.length];
    if (boundary === undefined || boundary === '/' || boundary === '?') {
      prefixMatches.push(i + 1);
    }
  });
  return prefixMatches.length === 1 ? prefixMatches[0] : undefined;
}

export interface CitationSpan {
  endIndex: number;
  positions: readonly number[];
}

function fencedRegions(markdown: string): Array<[number, number]> {
  const regions: Array<[number, number]> = [];
  let offset = 0;
  let openedAt: number | null = null;
  for (const line of markdown.split('\n')) {
    if (FENCE.test(line)) {
      if (openedAt === null) openedAt = offset;
      else {
        regions.push([openedAt, offset + line.length]);
        openedAt = null;
      }
    }
    offset += line.length + 1;
  }
  if (openedAt !== null) regions.push([openedAt, markdown.length]);
  return regions;
}

/**
 * A grounded segment often stops just short of the full stop that closes its
 * sentence, and a marker between the last word and that stop reads as a typo.
 * Only a terminator that ends the sentence moves the marker, so the dot in
 * `Node.js` never does.
 */
function afterSentencePunctuation(markdown: string, at: number): number {
  if (!'.!?'.includes(markdown[at] ?? '')) return at;
  const next = markdown[at + 1];
  return next === undefined || /\s/.test(next) ? at + 1 : at;
}

/**
 * Place `[n]` markers a provider reported as text spans rather than wrote into
 * its own prose. Google's grounding supports are the only source of citation
 * positions on a grounded Gemini turn: the model never sees the numbered list
 * its sources end up in, so its own prose cannot carry numbers that match.
 *
 * A turn whose text already carries a marker is left alone, since the model did
 * cite and a second pass would double every number.
 */
export function insertCitationMarkers(
  markdown: string,
  spans: readonly CitationSpan[],
  citationCount: number,
): string {
  if (!markdown || citationCount <= 0 || spans.length === 0) return markdown;
  if (containsMarkerRun(markdown)) return markdown;

  const fences = fencedRegions(markdown);
  const placed = new Map<number, number[]>();
  for (const span of spans) {
    const declared = Math.trunc(span.endIndex);
    if (!Number.isFinite(declared) || declared <= 0 || declared > markdown.length) continue;
    const at = afterSentencePunctuation(markdown, declared);
    if (fences.some(([start, end]) => at > start && at < end)) continue;
    const numbers = span.positions.filter(
      (n) => Number.isInteger(n) && n >= 1 && n <= citationCount,
    );
    if (numbers.length === 0) continue;
    const existing = placed.get(at) ?? [];
    placed.set(
      at,
      [...new Set([...existing, ...numbers])].sort((a, b) => a - b),
    );
  }
  if (placed.size === 0) return markdown;

  let out = markdown;
  for (const at of [...placed.keys()].sort((a, b) => b - a)) {
    const numbers = placed.get(at) as number[];
    out = `${out.slice(0, at)}${numbers.map((n) => `[${n}]`).join('')}${out.slice(at)}`;
  }
  return out;
}

export interface CitationAnchor {
  offset: number;
  marker: number;
}

const SENTENCE_TERMINATORS = '.!?';

function claimEnd(content: string, from: number): number {
  for (let index = Math.max(from, 0); index < content.length; index += 1) {
    const character = content[index];
    if (character === '\n') return index;
    if (SENTENCE_TERMINATORS.includes(character ?? '')) {
      const next = content[index + 1];
      if (next === undefined || /\s/.test(next)) return index;
    }
  }
  return content.length;
}

function lineStartsAt(content: string, index: number): number {
  return content.lastIndexOf('\n', Math.max(index - 1, 0)) + 1;
}

/**
 * A provider that cites inline sends each citation just before the text it
 * supports, so the claim is the sentence that text completes. Rows of a table
 * are left alone: a marker after the last pipe breaks the row.
 */
export function citationSpansFromAnchors(
  content: string,
  anchors: readonly CitationAnchor[],
): CitationSpan[] {
  const byEnd = new Map<number, Set<number>>();
  for (const anchor of anchors) {
    if (anchor.offset < 0 || anchor.offset >= content.length) continue;
    const end = claimEnd(content, anchor.offset);
    if (end <= 0) continue;
    if (content.slice(lineStartsAt(content, end), end).trimStart().startsWith('|')) continue;
    const markers = byEnd.get(end) ?? new Set<number>();
    markers.add(anchor.marker);
    byEnd.set(end, markers);
  }
  return [...byEnd.entries()].map(([endIndex, markers]) => ({
    endIndex,
    positions: [...markers].sort((a, b) => a - b),
  }));
}

export function readCitationSpans(value: unknown): CitationSpan[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    if (!entry || typeof entry !== 'object') return [];
    const { endIndex, positions } = entry as { endIndex?: unknown; positions?: unknown };
    if (typeof endIndex !== 'number' || !Number.isFinite(endIndex)) return [];
    if (!Array.isArray(positions)) return [];
    const cited = positions.filter((n): n is number => Number.isInteger(n) && n >= 1);
    return cited.length > 0 ? [{ endIndex, positions: cited }] : [];
  });
}

/**
 * A provider numbers its spans by its own result list; the answer shows the
 * delivered list, so each position is moved to where its page sits there and a
 * page that was never delivered loses its marker.
 */
export function deliveredCitationSpans(
  spans: readonly CitationSpan[],
  providerUrls: readonly string[],
  deliveredUrls: readonly string[],
): CitationSpan[] {
  const keyOf = (url: string) => normalizeCitationUrl(url) ?? url;
  const deliveredIndex = new Map<string, number>();
  deliveredUrls.forEach((url, index) => {
    const key = keyOf(url);
    if (!deliveredIndex.has(key)) deliveredIndex.set(key, index + 1);
  });
  return spans.flatMap((span) => {
    const positions = span.positions.flatMap((position) => {
      const url = providerUrls[position - 1];
      const delivered = url ? deliveredIndex.get(keyOf(url)) : undefined;
      return delivered === undefined ? [] : [delivered];
    });
    return positions.length > 0 ? [{ endIndex: span.endIndex, positions }] : [];
  });
}

const CITATION_MARKER_TEXT_PATTERN = /^(?:\[\d{1,3}\])+$/;
const URL_SCHEME_PREFIX = /^[a-z][a-z0-9+.-]*:\/\//i;
const WWW_PREFIX = /^www\./;

function bareLinkTextShape(text: string): string {
  return stripTrailingSlashes(
    text.trim().toLowerCase().replace(URL_SCHEME_PREFIX, '').replace(WWW_PREFIX, ''),
  );
}

/**
 * A link may collapse into a citation chip only when its visible text carries
 * no words of its own: a `[n]` marker, or the domain repeated as the label. A
 * full address spelled out is the answer to "where is it" and stays on screen.
 * A price, a product name or a sentence is the answer's own text and cannot be
 * swallowed by the chip that annotates it.
 */
export function isCitationOnlyLinkText(text: string, href: string): boolean {
  const trimmed = text.trim();
  if (trimmed === '') return true;
  if (CITATION_MARKER_TEXT_PATTERN.test(trimmed)) return true;
  const shape = bareLinkTextShape(trimmed);
  if (shape === '') return false;
  if (shape === bareLinkTextShape(href)) return isBareDomainHref(href);
  const domain = registrableDomain(href);
  return domain !== null && shape === domain;
}

export function stripTrackingParams(url: string): string {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return url;
  }
  const trackingKeys = Array.from(new Set(parsed.searchParams.keys())).filter((key) =>
    TRACKING_PARAM_PATTERN.test(key),
  );
  if (trackingKeys.length === 0) return url;
  trackingKeys.forEach((key) => parsed.searchParams.delete(key));
  return parsed.toString();
}

const SAFE_EXTERNAL_PROTOCOLS: ReadonlySet<string> = new Set(['http:', 'https:']);

/**
 * An answer's link to the outside web: an absolute http or https address with
 * tracking parameters removed, or null when none is safe to open. Source URLs
 * arrive in turn metadata, not in the markdown, so they never pass the
 * renderer's own URL transform and must come through here.
 */
export function safeExternalHref(raw: string): string | null {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return null;
  }
  return SAFE_EXTERNAL_PROTOCOLS.has(parsed.protocol) ? stripTrackingParams(trimmed) : null;
}

function splitInlineCode(segment: string): string[] {
  return segment.split(/(`+[^`]*`+)/);
}

function markerMarkdown(indices: readonly number[]): string {
  if (indices.length === 1) {
    const n = indices[0] as number;
    return `[&#91;${n}&#93;](${citationHref(n)})`;
  }
  const label = indices.map((n) => `&#91;${n}&#93;`).join('');
  return `[${label}](${citationGroupHref(indices)})`;
}

/**
 * A marker naming a source that was not delivered stays plain text, as it does
 * in a research report: linking it to another source would show the claim as
 * supported by a page that never said it.
 */
function linkifyRun(run: string, isDelivered: (marker: number) => boolean): string {
  const tokens = (run.match(/\d{1,3}/g) ?? []).map(Number);
  const out: string[] = [];
  let group: number[] = [];
  const flushGroup = () => {
    if (group.length > 0) {
      out.push(markerMarkdown(group));
      group = [];
    }
  };
  for (const n of tokens) {
    if (n >= 1 && isDelivered(n)) {
      group.push(n);
    } else {
      flushGroup();
      out.push(`[${n}]`);
    }
  }
  flushGroup();
  return out.join('');
}

function linkifyPart(part: string, isDelivered: (marker: number) => boolean): string {
  return replaceMarkerRuns(part, (run) => linkifyRun(run, isDelivered));
}

/**
 * Fence- and inline-code-safe so `rows[1]` in a snippet is never mistaken for
 * a citation, and only run on markers that are already fully closed, so a
 * still-streaming `[4` is left as plain text until its `]` arrives.
 */
export function linkifyCitationMarkers(
  markdown: string,
  delivered: number | ((marker: number) => boolean),
): string {
  if (!markdown || delivered === 0) return markdown;
  const isDelivered =
    typeof delivered === 'number' ? (marker: number) => marker <= delivered : delivered;
  return replaceOutsideCode(markdown, (part) => linkifyPart(part, isDelivered));
}

/**
 * The answer as it is read aloud: a voice saying "one two" after a sentence is
 * noise, and the sources stay one tap away on the page.
 */
export function withoutCitationMarkers(markdown: string): string {
  if (!markdown) return markdown;
  return replaceOutsideCode(markdown, (part) => replaceMarkerRuns(part, () => ''));
}

function replaceOutsideCode(markdown: string, replacePart: (part: string) => string): string {
  const lines = markdown.split('\n');
  let insideFence = false;
  const out: string[] = [];

  for (const line of lines) {
    if (FENCE.test(line)) {
      insideFence = !insideFence;
      out.push(line);
      continue;
    }
    if (insideFence) {
      out.push(line);
      continue;
    }
    out.push(
      splitInlineCode(line)
        .map((part) => (part.startsWith('`') ? part : replacePart(part)))
        .join(''),
    );
  }

  return out.join('\n');
}

interface CitationLink {
  readonly start: number;
  readonly end: number;
  readonly label: string;
  readonly href: string;
  /** The `(` and spaces before the link, when it sits in brackets of its own. */
  readonly opening: string | undefined;
  /** The spaces and `)` after the link, when there is one. */
  readonly closing: string | undefined;
}

function isBlank(character: string | undefined): boolean {
  return character === ' ' || character === '\t';
}

/**
 * Every `[label](href)` link in `markdown`, with the bracket pair that may wrap it, in order. The
 * label ends at the first `]` or line break and the href at the first `)` or space; those ends are
 * found by remembered forward searches, so a page of unclosed `[` is read once.
 */
function* citationLinks(markdown: string): Generator<CitationLink> {
  const nextLabelEnd = forwardBoundary(markdown, /[\]\n]/g);
  const nextHrefEnd = forwardBoundary(markdown, /[)\s]/g);
  let consumed = 0;
  let at = markdown.indexOf('[');
  while (at !== -1) {
    const labelEnd = nextLabelEnd(at + 1);
    const hrefStart = labelEnd + 2;
    const hrefEnd =
      markdown[labelEnd] === ']' && markdown[labelEnd + 1] === '(' ? nextHrefEnd(hrefStart) : -1;
    if (hrefEnd <= hrefStart || markdown[hrefEnd] !== ')') {
      at = markdown.indexOf('[', labelEnd);
      continue;
    }
    let spaceBefore = at;
    while (spaceBefore > consumed && isBlank(markdown[spaceBefore - 1])) spaceBefore -= 1;
    let start = at;
    if (spaceBefore > consumed && markdown[spaceBefore - 1] === '(') {
      start = spaceBefore - 1;
      while (start > consumed && isBlank(markdown[start - 1])) start -= 1;
    }
    let closeAt = hrefEnd + 1;
    while (isBlank(markdown[closeAt])) closeAt += 1;
    const end = markdown[closeAt] === ')' ? closeAt + 1 : hrefEnd + 1;
    yield {
      start,
      end,
      label: markdown.slice(at + 1, labelEnd),
      href: markdown.slice(hrefStart, hrefEnd),
      opening: start === at ? undefined : markdown.slice(start, at),
      closing: end === hrefEnd + 1 ? undefined : markdown.slice(hrefEnd + 1, end),
    };
    consumed = end;
    at = markdown.indexOf('[', end);
  }
}

/**
 * An answer built on one source cites it once, at its end. The same chip after
 * every bullet adds no information and buries the answer under identical marks.
 * `sourceKey` names the source a link resolves to, or null when the link is not
 * a citation; only an answer whose every citation resolves to the same source is
 * collapsed.
 */
export function collapseRepeatedSoleSource(
  markdown: string,
  sourceKey: (href: string, text: string) => string | null,
): string {
  if (!markdown) return markdown;
  const fenced = fencedRegions(markdown);
  const insideFence = (at: number) => fenced.some(([start, end]) => at >= start && at <= end);
  const hits: Array<{ start: number; end: number; keep: string; key: string }> = [];
  for (const link of citationLinks(markdown)) {
    if (insideFence(link.start)) continue;
    const key = sourceKey(link.href, link.label);
    if (key === null) continue;
    const wrapped = link.opening !== undefined && link.closing !== undefined;
    const lead = wrapped ? '' : (link.opening ?? '');
    const trail = wrapped ? '' : (link.closing ?? '');
    hits.push({ start: link.start, end: link.end, keep: `${lead}${trail}`, key });
  }
  if (hits.length < 2 || new Set(hits.map((hit) => hit.key)).size !== 1) return markdown;
  let out = '';
  let cursor = 0;
  for (const hit of hits.slice(0, -1)) {
    out += markdown.slice(cursor, hit.start) + hit.keep;
    cursor = hit.end;
  }
  return out + markdown.slice(cursor);
}
