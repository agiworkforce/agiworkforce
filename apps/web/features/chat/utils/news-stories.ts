/**
 * A news question ("top tech news today") answered from web search shows the
 * dated results as a row of story cards above the answer, as ChatGPT does.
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
  publishedAt: Date;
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

function parseDate(value: string | undefined): Date | null {
  if (!value) return null;
  const date = new Date(/^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T12:00:00Z` : value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function selectNewsStories(
  sources: readonly NewsStorySource[],
  now: Date = new Date(),
): NewsStory[] {
  const dated: NewsStory[] = [];
  for (const source of sources) {
    const publishedAt = parseDate(source.publishedDate);
    const title = source.title.trim();
    const outlet = outletOf(source.url);
    if (!publishedAt || !title || !outlet) continue;
    const age = now.getTime() - publishedAt.getTime();
    if (age < -86_400_000 || age > MAX_AGE_MS) continue;
    dated.push({
      url: source.url,
      title,
      outlet,
      publishedAt,
      ...(source.favicon ? { favicon: source.favicon } : {}),
    });
  }
  dated.sort((a, b) => b.publishedAt.getTime() - a.publishedAt.getTime());
  // One story per outlet first, then fill with the rest.
  const seen = new Set<string>();
  const firstPass = dated.filter((story) =>
    seen.has(story.outlet) ? false : (seen.add(story.outlet), true),
  );
  const rest = dated.filter((story) => !firstPass.includes(story));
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
