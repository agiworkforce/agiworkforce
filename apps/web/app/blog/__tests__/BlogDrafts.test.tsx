import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { BlogArticle } from '@/lib/blog/articles';

vi.mock('@shared/components/layout/Header', () => ({ Header: () => null }));
vi.mock('@/features/marketing/components/MarketingFooter', () => ({ MarketingFooter: () => null }));
vi.mock('@shared/components/seo/JsonLd', () => ({
  JsonLd: ({ data }: { data: Record<string, unknown>[] }) =>
    data.map((block, index) => (
      <script key={index} type="application/ld+json">
        {JSON.stringify(block)}
      </script>
    )),
}));

const fixture = vi.hoisted(() => {
  const base = {
    category: 'engineering' as const,
    updated: '2026-12-01',
    description: 'Fixture description.',
    summary: 'Fixture summary.',
  };
  return {
    draft: {
      ...base,
      slug: 'fixture-unapproved-draft',
      status: 'draft' as const,
      published: null,
      title: 'Fixture unapproved draft title',
      body: 'Fixture unapproved draft body.\n\n## A section\n\nMore draft text.',
    },
    published: {
      ...base,
      slug: 'fixture-approved-article',
      status: 'published' as const,
      published: '2026-12-01',
      title: 'Fixture approved article title',
      body: 'Fixture approved article body.\n\n## A section\n\nMore published text.',
    },
  };
});

type ArticlesModule = typeof import('@/lib/blog/articles');

vi.mock('@/lib/blog/articles', async (importActual) => {
  const actual = await importActual<ArticlesModule>();
  const articles = [fixture.draft, fixture.published] as readonly BlogArticle[];
  return {
    ...actual,
    BLOG_ARTICLES: articles,
    publishedBlogArticles: (list = articles) => actual.publishedBlogArticles(list),
    servableBlogArticles: (list = articles) => actual.servableBlogArticles(list),
    servableBlogArticle: (slug: string, list = articles) => actual.servableBlogArticle(slug, list),
  };
});

import { changelogFeed } from '@/app/release-notes/changelog-feed';
import SitemapPage from '@/app/sitemap-page/page';
import sitemap from '@/app/sitemap';
import { blogArticlePath, publishedBlogArticles } from '@/lib/blog/articles';
import BlogArticleLayout from '../[slug]/layout';
import BlogArticlePage, {
  dynamicParams,
  generateMetadata,
  generateStaticParams,
} from '../[slug]/page';
import BlogPage from '../page';

const draftPath = blogArticlePath(fixture.draft);
const publishedPath = blogArticlePath(fixture.published);
const params = (slug: string) => ({ params: Promise.resolve({ slug }) });
const NOT_FOUND_DIGEST = /NEXT_HTTP_ERROR_FALLBACK;404/;

async function renderArticle(slug: string): Promise<string> {
  const page = await BlogArticlePage(params(slug));
  return renderToStaticMarkup(await BlogArticleLayout({ children: page, ...params(slug) }));
}

async function digestOf(work: Promise<unknown>): Promise<string> {
  try {
    await work;
  } catch (error) {
    return String((error as { digest?: unknown }).digest ?? error);
  }
  return 'resolved';
}

afterEach(() => {
  vi.unstubAllEnvs();
});

describe('blog drafts in a production build', () => {
  it('builds no page for a draft and refuses any slug it did not build', () => {
    expect(dynamicParams).toBe(false);
    expect(generateStaticParams()).toEqual([{ slug: fixture.published.slug }]);
  });

  it('answers a draft address with not found, for the page and its metadata', async () => {
    expect(await digestOf(BlogArticlePage(params(fixture.draft.slug)))).toMatch(NOT_FOUND_DIGEST);
    expect(await digestOf(generateMetadata(params(fixture.draft.slug)))).toMatch(NOT_FOUND_DIGEST);
  });

  it('serves an approved article with default indexing with its structured data', async () => {
    const metadata = await generateMetadata(params(fixture.published.slug));
    expect(metadata.robots).toBeUndefined();
    const html = await renderArticle(fixture.published.slug);
    expect(html).toContain(fixture.published.title);
    expect(html).toContain('Fixture approved article body.');
    expect(html).toContain('"@type":"BlogPosting"');
  });

  it('keeps a draft out of the XML sitemap', () => {
    const urls = sitemap().map((entry) => entry.url);
    expect(urls.some((url) => url.endsWith(draftPath))).toBe(false);
    expect(urls.some((url) => url.endsWith(publishedPath))).toBe(true);
  });

  it('keeps a draft out of the HTML sitemap', () => {
    const html = renderToStaticMarkup(<SitemapPage />);
    expect(html).not.toContain(draftPath);
    expect(html).not.toContain(fixture.draft.title);
    expect(html).toContain(publishedPath);
  });

  it('keeps a draft off the blog index', () => {
    const html = renderToStaticMarkup(<BlogPage />);
    expect(html).not.toContain(draftPath);
    expect(html).not.toContain(fixture.draft.title);
    expect(html).toContain(publishedPath);
  });

  it('keeps a draft out of the Atom feed', () => {
    const feed = changelogFeed();
    expect(feed).not.toContain(draftPath);
    expect(feed).not.toContain(fixture.draft.title);
  });

  it('counts an article as published only with a publication date', () => {
    const undated = { ...fixture.published, slug: 'undated', published: null };
    expect(publishedBlogArticles([fixture.draft, undated]).map((a) => a.slug)).toEqual([]);
  });
});

describe('blog drafts under next dev', () => {
  it('renders a draft for review, marked as a draft and asking not to be indexed', async () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(generateStaticParams()).toContainEqual({ slug: fixture.draft.slug });
    const metadata = await generateMetadata(params(fixture.draft.slug));
    expect(metadata.robots).toMatchObject({ index: false, follow: false });
    const html = await renderArticle(fixture.draft.slug);
    expect(html).toContain('Engineering draft');
    expect(html).not.toContain('application/ld+json');
  });

  it('still leaves a draft out of every listing', () => {
    vi.stubEnv('NODE_ENV', 'development');
    expect(sitemap().some((entry) => entry.url.endsWith(draftPath))).toBe(false);
    expect(renderToStaticMarkup(<BlogPage />)).not.toContain(draftPath);
    expect(renderToStaticMarkup(<SitemapPage />)).not.toContain(draftPath);
  });
});
