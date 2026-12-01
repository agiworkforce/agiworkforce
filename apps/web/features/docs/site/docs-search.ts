export interface DocsSearchEntry {
  href: string;
  title: string;
  section: string;
  heading: string | null;
  text: string;
}

export interface DocsSearchResult extends DocsSearchEntry {
  snippet: string;
}

export const DOCS_SEARCH_RESULT_LIMIT = 8;
const SNIPPET_RADIUS = 90;
const TITLE_WEIGHT = 6;
const HEADING_WEIGHT = 4;
const TEXT_WEIGHT = 1;
const PHRASE_BONUS = 5;

function terms(query: string): string[] {
  return query
    .toLowerCase()
    .split(/[^a-z0-9_.:/-]+/)
    .filter((term) => term.length > 1);
}

function snippet(text: string, query: string, words: readonly string[]): string {
  const lower = text.toLowerCase();
  const phrase = lower.indexOf(query.toLowerCase());
  const first =
    phrase !== -1 ? phrase : Math.min(...words.map((w) => lower.indexOf(w)).filter((i) => i >= 0));
  const at = Number.isFinite(first) ? first : 0;
  const start = Math.max(0, at - SNIPPET_RADIUS);
  const end = Math.min(text.length, at + SNIPPET_RADIUS * 2);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}

export function rankDocsSearch(
  entries: readonly DocsSearchEntry[],
  query: string,
  limit = DOCS_SEARCH_RESULT_LIMIT,
): DocsSearchResult[] {
  const words = terms(query);
  if (words.length === 0) return [];
  const phrase = query.trim().toLowerCase();
  const scored: { entry: DocsSearchEntry; score: number }[] = [];
  for (const entry of entries) {
    const title = entry.title.toLowerCase();
    const heading = (entry.heading ?? '').toLowerCase();
    const text = entry.text.toLowerCase();
    let score = 0;
    let matched = 0;
    for (const word of words) {
      const inTitle = title.includes(word);
      const inHeading = heading.includes(word);
      const inText = text.includes(word);
      if (inTitle || inHeading || inText) matched += 1;
      score +=
        (inTitle ? TITLE_WEIGHT : 0) +
        (inHeading ? HEADING_WEIGHT : 0) +
        (inText ? TEXT_WEIGHT : 0);
    }
    if (matched < words.length) continue;
    if (`${title} ${heading} ${text}`.includes(phrase)) score += PHRASE_BONUS;
    scored.push({ entry, score });
  }
  return scored
    .sort((a, b) => b.score - a.score || a.entry.href.localeCompare(b.entry.href))
    .slice(0, limit)
    .map(({ entry }) => ({ ...entry, snippet: snippet(entry.text, phrase, words) }));
}
