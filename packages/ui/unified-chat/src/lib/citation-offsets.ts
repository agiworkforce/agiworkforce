import { normalizeSourceUrlKey } from '@agiworkforce/utils/source-url';

import { isFootnoteDefinitionMarker } from '../components/markdown/citationMarkers';

/**
 * Where each provider citation arrived in an answer, so a `[n]` the model wrote
 * itself can be resolved to the page cited in the text it closes rather than to
 * whatever sits n-th in a list. A provider sends a citation just before the text
 * it supports, so `offset` is where that text starts in the stored answer.
 *
 * `textLength` and `textHash` name the answer prefix the offsets were measured
 * against. A reader uses the offsets only while the stored answer still begins
 * with that exact text: an edited answer, a server copy written over a client's,
 * or markers the client inserted itself all move the text under the offsets,
 * and then the offsets name nothing.
 */
export interface CitationOffsets {
  textLength: number;
  textHash: string;
  offsets: Array<[offset: number, url: string]>;
}

export const CITATION_OFFSETS_METADATA_KEY = 'citationOffsets' as const;
/** Bounds the stored list; an answer cites far fewer spans than this. */
export const MAX_CITATION_OFFSETS = 60;
const MAX_CITATION_OFFSET_URL_CHARS = 2_048;

const FNV_OFFSET_BASIS = 0x811c9dc5;
const FNV_PRIME = 0x01000193;

function textHash(text: string): string {
  let hash = FNV_OFFSET_BASIS;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, FNV_PRIME) >>> 0;
  }
  return `${text.length.toString(36)}-${hash.toString(36)}`;
}

function urlKey(url: string): string | null {
  const trimmed = url.trim();
  return trimmed ? normalizeSourceUrlKey(trimmed) : null;
}

/**
 * Collects a turn's citation offsets as its stream arrives. A citation repeated
 * at the same place adds nothing; the list stops growing at its bound.
 */
export class CitationOffsetRecorder {
  private readonly offsets: Array<[number, string]> = [];

  /**
   * A Continue resumes the saved answer, so it keeps the offsets stored with
   * that answer, and only while they still describe it.
   */
  constructor(resumed?: { text: string; stored: unknown }) {
    for (const { offset, url } of resumed
      ? (verifiedCitationOffsets(resumed.text, resumed.stored) ?? [])
      : []) {
      this.offsets.push([offset, url]);
    }
  }

  record(offset: number, url: string): void {
    if (!Number.isInteger(offset) || offset < 0 || !url) return;
    if (this.offsets.length >= MAX_CITATION_OFFSETS) return;
    const key = urlKey(url);
    if (this.offsets.some(([seen, seenUrl]) => seen === offset && urlKey(seenUrl) === key)) {
      return;
    }
    this.offsets.push([offset, url.slice(0, MAX_CITATION_OFFSET_URL_CHARS)]);
  }

  get size(): number {
    return this.offsets.length;
  }

  /** The offsets bound to `text`, the answer they were measured against, or undefined when none. */
  snapshot(text: string): CitationOffsets | undefined {
    const inText = this.offsets.filter(([offset]) => offset <= text.length);
    if (inText.length === 0) return undefined;
    return { textLength: text.length, textHash: textHash(text), offsets: inText };
  }
}

/**
 * The offsets a stored turn carries, if they still describe `content`. Anything
 * malformed, or measured against text the answer no longer begins with, reads
 * as no offsets at all, so the reader falls back to what it did without them.
 */
export function verifiedCitationOffsets(
  content: string,
  value: unknown,
): Array<{ offset: number; url: string }> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  const length = record['textLength'];
  const hash = record['textHash'];
  const offsets = record['offsets'];
  if (typeof length !== 'number' || !Number.isInteger(length) || length < 0) return null;
  if (typeof hash !== 'string' || !Array.isArray(offsets)) return null;
  if (length > content.length || textHash(content.slice(0, length)) !== hash) return null;
  const verified: Array<{ offset: number; url: string }> = [];
  for (const entry of offsets.slice(0, MAX_CITATION_OFFSETS)) {
    if (!Array.isArray(entry)) continue;
    const [offset, url] = entry as unknown[];
    if (typeof offset !== 'number' || !Number.isInteger(offset)) continue;
    if (offset < 0 || offset > length || typeof url !== 'string' || !urlKey(url)) continue;
    verified.push({ offset, url });
  }
  return verified.length > 0 ? verified : null;
}

const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const INLINE_CODE = /`+[^`]*`+/g;
const MARKER_RUN = /(?<!\])(?:\[\d{1,3}\])+(?![([])/g;
const LIST_ENTRY_LEAD = /^\s*(?:[-*+]\s+|\d{1,3}[.)]\s+)?$/;
const BLANK_LINE = /\n[ \t]*\n/g;

interface MarkerRun {
  start: number;
  end: number;
  numbers: number[];
  /** The run opens its line, as an entry of a source list does, so it closes no claim. */
  opensLine: boolean;
}

/** Every `[n]` run outside code, with where it sits in `content`. */
function markerRuns(content: string): MarkerRun[] {
  const runs: MarkerRun[] = [];
  let insideFence = false;
  let lineStart = 0;
  for (const line of content.split('\n')) {
    const offset = lineStart;
    lineStart += line.length + 1;
    if (FENCE.test(line)) {
      insideFence = !insideFence;
      continue;
    }
    if (insideFence) continue;
    const code = [...line.matchAll(INLINE_CODE)].map(
      (match) => [match.index, match.index + match[0].length] as const,
    );
    for (const match of line.matchAll(MARKER_RUN)) {
      const at = match.index;
      if (code.some(([start, end]) => at >= start && at < end)) continue;
      if (isFootnoteDefinitionMarker(line, at, match[0].length)) continue;
      const numbers = (match[0].match(/\d{1,3}/g) ?? []).map(Number).filter((n) => n >= 1);
      if (numbers.length === 0) continue;
      runs.push({
        start: offset + at,
        end: offset + at + match[0].length,
        numbers: [...new Set(numbers)],
        opensLine: LIST_ENTRY_LEAD.test(line.slice(0, at)),
      });
    }
  }
  return runs;
}

function paragraphStarts(content: string): number[] {
  return [...content.matchAll(BLANK_LINE)].map((match) => match.index + match[0].length);
}

/** What the answer's own `[n]` markers say about which page each number means. */
export interface CitedMarkerEvidence {
  /** Numbers a closed span names one page for, keyed to that page's URL. */
  resolved: Map<number, string>;
  /** Numbers two closed spans name different pages for; no page can be shown for them. */
  conflicted: Set<number>;
  /** Runs that close spans but cannot be paired one to one: these numbers mean these pages. */
  groups: Array<{ numbers: number[]; urls: string[] }>;
}

/**
 * Reads each `[n]` run against the citations that arrived in the text it
 * closes: those after the previous run and inside the same paragraph. A run of
 * one number that closes citations of one page names that page; a run that
 * closes several, or names several numbers, says only that its numbers mean
 * those pages. A run that opens its line is a source list entry, not a claim.
 */
export function citedMarkerEvidence(
  content: string,
  offsets: readonly { offset: number; url: string }[],
): CitedMarkerEvidence {
  const sorted = [...offsets].sort((left, right) => left.offset - right.offset);
  const paragraphs = paragraphStarts(content);
  const votes = new Map<number, Map<string, string>>();
  const groups: CitedMarkerEvidence['groups'] = [];
  let previousEnd = 0;
  for (const run of markerRuns(content)) {
    const lowerBound = previousEnd;
    previousEnd = run.end;
    if (run.opensLine) continue;
    const paragraphStart = paragraphs.reduce(
      (latest, start) => (start <= run.start ? start : latest),
      0,
    );
    const from = Math.max(lowerBound, paragraphStart);
    const urls = new Map<string, string>();
    for (const { offset, url } of sorted) {
      if (offset < from || offset >= run.start) continue;
      const key = urlKey(url);
      if (key && !urls.has(key)) urls.set(key, url);
    }
    if (urls.size === 0) continue;
    if (urls.size === 1 && run.numbers.length === 1) {
      const [key, url] = [...urls.entries()][0]!;
      const n = run.numbers[0]!;
      const seen = votes.get(n) ?? new Map<string, string>();
      if (!seen.has(key)) seen.set(key, url);
      votes.set(n, seen);
      continue;
    }
    groups.push({ numbers: run.numbers, urls: [...urls.values()] });
  }
  const resolved = new Map<number, string>();
  const conflicted = new Set<number>();
  for (const [n, pages] of votes) {
    if (pages.size === 1) resolved.set(n, [...pages.values()][0]!);
    else conflicted.add(n);
  }
  return { resolved, conflicted, groups };
}

/**
 * Whether a numbering of the turn's sources agrees with everything the cited
 * spans showed: each resolved number lands on its page, and no number in a
 * group lands outside that group's pages. A numbering that contradicts one span
 * is not how the model numbered, so it resolves nothing.
 */
export function numberingAgreesWithSpans(
  evidence: CitedMarkerEvidence,
  pageFor: (marker: number) => string | undefined,
): boolean {
  const keyOf = (marker: number) => {
    const url = pageFor(marker);
    return url ? urlKey(url) : null;
  };
  for (const [n, url] of evidence.resolved) {
    const key = keyOf(n);
    if (key !== null && key !== urlKey(url)) return false;
  }
  for (const group of evidence.groups) {
    const allowed = new Set(group.urls.map(urlKey));
    for (const n of group.numbers) {
      const key = keyOf(n);
      if (key !== null && !allowed.has(key)) return false;
    }
  }
  return true;
}

/** Every `[n]` number the answer cites outside code, in first-use order. */
export function markerNumbers(content: string): number[] {
  const numbers: number[] = [];
  for (const run of markerRuns(content)) {
    for (const n of run.numbers) if (!numbers.includes(n)) numbers.push(n);
  }
  return numbers;
}

export function citationUrlKey(url: string | undefined): string | null {
  return url ? urlKey(url) : null;
}
