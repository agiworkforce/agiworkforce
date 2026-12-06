/**
 * The text a compaction or continuation summary is written from, and the text
 * it may be stored as. Both are read back into later turns as context, so the
 * source must cover the span the summary claims, and a summary the provider
 * cut at its output cap must never be stored as if it were whole.
 */

/** Appended where a summary was cut back to its last complete sentence. */
export const SHORTENED_SUMMARY_MARK = '[Summary shortened to fit.]';

const OUTPUT_CAP_FINISH_REASONS: ReadonlySet<string> = new Set(['length', 'max_tokens']);

/** The provider stopped at the output cap rather than finishing its answer. */
export function stoppedAtOutputCap(finishReason: string | undefined): boolean {
  return finishReason !== undefined && OUTPUT_CAP_FINISH_REASONS.has(finishReason);
}

// Terminal punctuation, optionally closed by a quote or bracket, before
// whitespace or the end of the text; CJK full stops need no space after them.
const SENTENCE_END = /[.!?](?:["'’”)\]]*)(?=\s|$)|[。！？]/g;

function lastSentenceEnd(text: string, limit: number): number {
  let end = -1;
  for (const match of text.matchAll(SENTENCE_END)) {
    const at = (match.index ?? 0) + match[0].length;
    if (at > limit) break;
    end = at;
  }
  return end;
}

export interface CompletedSummary {
  summary: string;
  /** The text was cut back and ends with {@link SHORTENED_SUMMARY_MARK}. */
  shortened: boolean;
}

/**
 * The summary as it may be stored: whole when the provider finished and it
 * fits `maxChars`; otherwise cut back to its last complete sentence (its last
 * whole word when it holds none) and marked, the mark counted in `maxChars`.
 */
export function completeSummary(
  text: string,
  finishReason: string | undefined,
  maxChars: number,
): CompletedSummary {
  const trimmed = text.trim();
  if (!trimmed) return { summary: '', shortened: false };
  if (!stoppedAtOutputCap(finishReason) && trimmed.length <= maxChars) {
    return { summary: trimmed, shortened: false };
  }
  const room = Math.max(0, maxChars - SHORTENED_SUMMARY_MARK.length - 1);
  // One character past the room is read so a full stop at the edge is told
  // apart from a decimal point or an abbreviation cut there.
  const window = trimmed.slice(0, room + 1);
  let kept = window.slice(0, Math.max(0, lastSentenceEnd(window, room))).trimEnd();
  if (!kept) {
    const head = window.slice(0, room);
    const lastSpace = head.lastIndexOf(' ');
    kept = (lastSpace > 0 ? head.slice(0, lastSpace) : head).trimEnd();
  }
  if (!kept) return { summary: '', shortened: true };
  return { summary: `${kept} ${SHORTENED_SUMMARY_MARK}`, shortened: true };
}

/** Stands where the middle of a long message was left out of the summary source. */
export const EXCERPT_GAP = ' […] ';

/**
 * Every entry of `entries` within `maxChars` in all, with no entry starved by
 * the ones before it: each gets an equal share, a short entry's unused share
 * goes back to the rest, and an entry longer than its share keeps its start
 * and its end, where a message's request and its conclusion usually sit.
 * Joined with `separator`, whose length counts toward the bound.
 */
export function excerptEvenly(
  entries: readonly string[],
  maxChars: number,
  separator = '\n\n',
): string {
  const total =
    entries.reduce((sum, entry) => sum + entry.length, 0) +
    separator.length * Math.max(0, entries.length - 1);
  if (total <= maxChars) return entries.join(separator);

  let room = Math.max(0, maxChars - separator.length * Math.max(0, entries.length - 1));
  const shares = new Array<number>(entries.length).fill(0);
  let open = entries.map((_, index) => index);
  // Water-filling: settle every entry that fits an equal share, then split
  // what is left among the longer ones, until none of them fits.
  while (open.length > 0) {
    const share = Math.floor(room / open.length);
    const fitting = open.filter((index) => (entries[index]?.length ?? 0) <= share);
    if (fitting.length === 0) {
      for (const index of open) shares[index] = share;
      break;
    }
    for (const index of fitting) {
      const length = entries[index]?.length ?? 0;
      shares[index] = length;
      room -= length;
    }
    open = open.filter((index) => !fitting.includes(index));
  }

  return entries
    .map((entry, index) => {
      const share = shares[index] ?? 0;
      if (entry.length <= share) return entry;
      const body = Math.max(0, share - EXCERPT_GAP.length);
      if (body === 0) return entry.slice(0, share);
      const head = Math.ceil(body / 2);
      return `${entry.slice(0, head)}${EXCERPT_GAP}${entry.slice(entry.length - (body - head))}`;
    })
    .join(separator);
}
