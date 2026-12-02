import { CHOOSING_A_MODEL } from './posts/choosing-a-model';
import { ONE_CONVERSATION } from './posts/one-conversation';
import { TRUST_BOUNDARIES } from './posts/trust-boundaries';

/**
 * Article bodies, drafts included. Import this module only from server
 * components, route handlers and tests: a client bundle that reaches it would
 * ship unapproved text to every visitor.
 */

export type BlogArticleStatus = 'draft' | 'published';

export type BlogArticleCategory = 'engineering';

export const BLOG_ARTICLE_CATEGORY_LABELS: Record<BlogArticleCategory, string> = {
  engineering: 'Engineering',
};

export interface BlogArticle {
  slug: string;
  category: BlogArticleCategory;
  status: BlogArticleStatus;
  /** Set to the publication date in the change that approves the article. */
  published: string | null;
  updated: string;
  title: string;
  description: string;
  summary: string;
  /** Markdown with `##` section headings; the page renders the title. */
  body: string;
}

export const BLOG_ARTICLES: readonly BlogArticle[] = [
  CHOOSING_A_MODEL,
  TRUST_BOUNDARIES,
  ONE_CONVERSATION,
];

export function blogArticlePath(article: Pick<BlogArticle, 'slug'>): string {
  return `/blog/${article.slug}`;
}

/** `next dev` only. Production builds inline NODE_ENV, so this is constant false there. */
export function blogDraftPreviewEnabled(): boolean {
  return process.env.NODE_ENV === 'development';
}

export function publishedBlogArticles(
  articles: readonly BlogArticle[] = BLOG_ARTICLES,
): readonly BlogArticle[] {
  return articles
    .filter((article) => article.status === 'published' && article.published !== null)
    .sort((a, b) => (b.published ?? '').localeCompare(a.published ?? ''));
}

/** What the article route may render: published articles, plus drafts under `next dev`. */
export function servableBlogArticles(
  articles: readonly BlogArticle[] = BLOG_ARTICLES,
): readonly BlogArticle[] {
  if (!blogDraftPreviewEnabled()) return publishedBlogArticles(articles);
  return articles;
}

export function servableBlogArticle(
  slug: string,
  articles: readonly BlogArticle[] = BLOG_ARTICLES,
): BlogArticle | null {
  return servableBlogArticles(articles).find((article) => article.slug === slug) ?? null;
}
