/**
 * A news question ("top tech news today") answered from web search shows its
 * results as a row of story cards above the answer, as ChatGPT does.
 */

export interface NewsStorySource {
  url: string;
  title: string;
  publishedDate?: string;
  favicon?: string;
}

export interface NewsStory {
  url: string;
  title: string;
  outlet: string;
  /** Absent when the search provider gave no date; the card then shows no age. */
  publishedAt?: Date;
  favicon?: string;
}

const NEWS_INTENT_RE =
  /\b(?:news|headlines?|top\s+stories|breaking|what(?:'s|\s+is)\s+happening|latest\s+(?:on|in|from|about)|stories\s+today)\b/i;

export function hasNewsIntent(text: string): boolean {
  return NEWS_INTENT_RE.test(text);
}

const MAX_AGE_MS = 7 * 86_400_000;
const MAX_STORIES = 6;
const MIN_STORIES = 2;

function outletOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return '';
  }
}

// Roundup and index pages ("AI News Today: Top Stories", a digest, a site's river)
// are not stories; the card lists articles.
const INDEX_TITLE_RE =
  /\b(?:top\s+stories|top\s+headlines|headlines|digest|roundup|round-up|news\s+today|today'?s\s+news|latest\s+news|river|live\s+updates?|homepage|home\s+page)\b|\|\s*ranked\b/i;
const MIN_TITLE_CHARS = 24;

function isArticle(url: string, title: string): boolean {
  if (title.length < MIN_TITLE_CHARS || INDEX_TITLE_RE.test(title)) return false;
  try {
    const path = new URL(url).pathname.replace(/\/+$/, '');
    // A home page or a one-word section page ("/tech") is not an article.
    return path.split('/').filter(Boolean).join('/').length > 12;
  } catch {
    return false;
  }
}

function parseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Recent dated stories first, newest first; undated ones after, in the order the
 * search ranked them. A story dated more than a week ago is left out. One story
 * per outlet comes before a second from the same outlet.
 */
export function selectNewsStories(
  sources: readonly NewsStorySource[],
  now: Date = new Date(),
): NewsStory[] {
  const dated: NewsStory[] = [];
  const undated: NewsStory[] = [];
  for (const source of sources) {
    const title = source.title.trim();
    const outlet = outletOf(source.url);
    if (!title || !outlet || title === source.url || !isArticle(source.url, title)) continue;
    const base = {
      url: source.url,
      title,
      outlet,
      ...(source.favicon ? { favicon: source.favicon } : {}),
    };
    const publishedAt = parseDate(source.publishedDate);
    if (!publishedAt) {
      undated.push(base);
      continue;
    }
    const age = now.getTime() - publishedAt.getTime();
    if (age < -86_400_000 || age > MAX_AGE_MS) continue;
    dated.push({ ...base, publishedAt });
  }
  dated.sort((a, b) => b.publishedAt!.getTime() - a.publishedAt!.getTime());
  const ordered = [...dated, ...undated];
  const seen = new Set<string>();
  const firstPass = ordered.filter((story) =>
    seen.has(story.outlet) ? false : (seen.add(story.outlet), true),
  );
  const rest = ordered.filter((story) => !firstPass.includes(story));
  const stories = [...firstPass, ...rest].slice(0, MAX_STORIES);
  return stories.length >= MIN_STORIES ? stories : [];
}

export function storyAge(publishedAt: Date, now: Date = new Date()): string {
  const minutes = Math.max(0, Math.round((now.getTime() - publishedAt.getTime()) / 60_000));
  if (minutes < 60) return minutes <= 1 ? 'Just now' : `${minutes} min ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} h ago`;
  const days = Math.round(hours / 24);
  return days === 1 ? 'Yesterday' : `${days} days ago`;
}
