import { existsSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { BLOG_ARTICLES } from '@/lib/blog/articles';
import { BLOG_POSTS } from '@/lib/blog-posts';

const BLOG_DIR = join(__dirname, '..');
const MIN_WORDS = 900;
const MAX_WORDS = 1500;

function words(text: string): number {
  return text.split(/\s+/).filter((token) => /[A-Za-z0-9]/.test(token)).length;
}

describe('blog articles', () => {
  it('give every article a unique slug that no static blog page shadows', () => {
    const slugs = BLOG_ARTICLES.map((article) => article.slug);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const slug of slugs) {
      expect(existsSync(join(BLOG_DIR, slug)), slug).toBe(false);
      expect(BLOG_POSTS.some((post) => post.slug === slug)).toBe(false);
    }
  });

  it.each(BLOG_ARTICLES.map((article) => [article.slug, article] as const))(
    '%s reads at a post length and carries its own title',
    (_slug, article) => {
      const count = words(article.body);
      expect(count).toBeGreaterThanOrEqual(MIN_WORDS);
      expect(count).toBeLessThanOrEqual(MAX_WORDS);
      expect(article.body).not.toMatch(/^# /m);
    },
  );

  it('publishes an article only with a publication date', () => {
    for (const article of BLOG_ARTICLES) {
      expect(article.status === 'published', article.slug).toBe(article.published !== null);
    }
  });
});
