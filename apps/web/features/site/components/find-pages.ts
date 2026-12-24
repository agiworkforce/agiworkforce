import { PUBLIC_PAGES, PUBLIC_PAGE_SECTIONS } from '@/lib/seo/public-pages';

export interface FoundPage {
  path: string;
  label: string;
  summary: string;
  section: string;
}

const RESULT_LIMIT = 8;
const FIRST_PATHS = [
  '/features',
  '/pricing',
  '/ai-models',
  '/cli',
  '/enterprise',
  '/docs',
  '/help',
];

const PAGES: readonly FoundPage[] = PUBLIC_PAGES.map((page) => ({
  path: page.path,
  label: page.label,
  summary: page.summary,
  section: PUBLIC_PAGE_SECTIONS[page.section],
}));

/** How well a page answers a word: its name first, then its address, then what it says it is for. */
function rank(page: FoundPage, word: string): number {
  const label = page.label.toLowerCase();
  if (label.startsWith(word)) return 6;
  if (label.split(/[^a-z0-9]+/).some((part) => part.startsWith(word))) return 5;
  if (page.path.includes(word)) return 3;
  return page.summary.toLowerCase().includes(word) ? 1 : 0;
}

/** Every word has to match, so a longer question narrows the list instead of widening it. */
export function findPages(query: string): readonly FoundPage[] {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return FIRST_PATHS.flatMap((path) => PAGES.find((page) => page.path === path) ?? []);
  }
  return PAGES.map((page) => {
    const ranks = words.map((word) => rank(page, word));
    return { page, score: ranks.includes(0) ? 0 : ranks.reduce((sum, one) => sum + one, 0) };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, RESULT_LIMIT)
    .map((entry) => entry.page);
}
