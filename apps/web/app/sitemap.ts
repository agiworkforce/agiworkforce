import { MetadataRoute } from 'next';

import { absoluteUrl } from '@/lib/seo/site';
import { PUBLIC_PAGES } from '@/lib/seo/public-pages';
import { BLOG_POSTS } from '@/lib/blog-posts';
import { blogArticlePath, publishedBlogArticles } from '@/lib/blog/articles';
import { RELEASES, releasePath } from '@/lib/changelog-entries';
import { COMPARISONS, COMPARISONS_REVIEWED, comparisonPath } from '@/lib/comparisons/comparisons';
import { PUBLIC_MODEL_PRICES_READ } from '@/lib/models/public-models';
import { docsPages } from '@/features/docs/site/docs-site';
import { documentationIndex } from './docs/doc-index';
import { supportCollectionIndex } from './help/collections';
import { USE_CASE_SLUGS } from '@/features/marketing/components/pages/business/use-cases-content';

/**
 * `lastModified` appears only where a date is owned by the content itself. A
 * date stamped at build time teaches a crawler to ignore every date in the file.
 * `priority` and `changeFrequency` are left out because neither Google nor Bing
 * reads them.
 */
const OWNED_DATES: Readonly<Record<string, string>> = {
  '/release-notes': RELEASES[0]?.date.slice(0, 10) ?? '',
  '/ai-models': PUBLIC_MODEL_PRICES_READ,
  '/ai-models/cost-calculator': PUBLIC_MODEL_PRICES_READ,
  '/compare': COMPARISONS_REVIEWED,
};

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/u;

function entry(path: string, updated?: string | null): MetadataRoute.Sitemap[number] {
  return {
    url: absoluteUrl(path),
    ...(updated && ISO_DATE.test(updated) ? { lastModified: updated } : {}),
  };
}

export default function sitemap(): MetadataRoute.Sitemap {
  return [
    ...PUBLIC_PAGES.map((page) => entry(page.path, OWNED_DATES[page.path])),
    ...COMPARISONS.map((comparison) => entry(comparisonPath(comparison), comparison.reviewed)),
    ...USE_CASE_SLUGS.map((slug) => entry(`/use-cases/${slug}`)),
    ...docsPages().map((page) => entry(page.path, page.updated)),
    ...documentationIndex().groups.flatMap((group) =>
      group.entries.map((article) => entry(article.href, article.updated)),
    ),
    ...supportCollectionIndex().collections.map((collection) =>
      entry(`/help/collections/${collection.id}`),
    ),
    ...BLOG_POSTS.map((post) => entry(post.path, post.updated)),
    ...publishedBlogArticles().map((article) => entry(blogArticlePath(article), article.updated)),
    ...RELEASES.map((release) => entry(releasePath(release), release.date)),
  ];
}
