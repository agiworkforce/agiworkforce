import { buildMetadata } from '@/lib/seo/metadata';
import { PUBLIC_PAGES, PUBLIC_PAGE_SECTIONS, type PublicPageSection } from '@/lib/seo/public-pages';
import { SitePage } from '@/features/site/components/SitePage';
import { PageIndex } from '@/features/site/reading/PageIndex';
import {
  USE_CASE_CONTENT,
  USE_CASE_SLUGS,
} from '@/features/marketing/components/pages/business/use-cases-content';
import { BLOG_POSTS } from '@/lib/blog-posts';
import { blogArticlePath, publishedBlogArticles } from '@/lib/blog/articles';
import { COMPARISONS, comparisonPath } from '@/lib/comparisons/comparisons';

const SITEMAP_PATH = '/sitemap-page';

export const metadata = buildMetadata({
  title: 'Sitemap',
  description:
    'The main public pages of this site, grouped by section: apps, features, models, integrations, plans, help, company and legal pages.',
  path: SITEMAP_PATH,
});

interface SitemapLink {
  readonly href: string;
  readonly label: string;
}

const EXTRA_LINKS: Partial<Record<PublicPageSection, readonly SitemapLink[]>> = {
  product: COMPARISONS.map((comparison) => ({
    href: comparisonPath(comparison),
    label: `Compared with ${comparison.product.name}`,
  })),
  teams: USE_CASE_SLUGS.flatMap((slug) => {
    const useCase = USE_CASE_CONTENT[slug];
    return useCase ? [{ href: `/use-cases/${slug}`, label: useCase.title }] : [];
  }),
  resources: [
    ...BLOG_POSTS.map((post) => ({ href: post.path, label: post.title })),
    ...publishedBlogArticles().map((article) => ({
      href: blogArticlePath(article),
      label: article.title,
    })),
  ],
};

const SECTIONS = (Object.keys(PUBLIC_PAGE_SECTIONS) as PublicPageSection[]).map((section) => ({
  title: PUBLIC_PAGE_SECTIONS[section],
  links: [
    ...PUBLIC_PAGES.filter((page) => page.section === section && page.path !== SITEMAP_PATH).map(
      (page) => ({ href: page.path, label: page.label }),
    ),
    ...(EXTRA_LINKS[section] ?? []),
  ],
}));

export default function SitemapPage() {
  return (
    <SitePage>
      <PageIndex sections={SECTIONS}>
        <h1 className="s-hero" id="agi-sitemap-title">
          Sitemap
        </h1>
        <p className="s-lead">Public pages of this site, grouped by section.</p>
      </PageIndex>
    </SitePage>
  );
}
