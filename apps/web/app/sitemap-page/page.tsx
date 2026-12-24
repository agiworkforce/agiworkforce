import Link from 'next/link';

import { buildMetadata } from '@/lib/seo/metadata';
import { PUBLIC_PAGES, PUBLIC_PAGE_SECTIONS, type PublicPageSection } from '@/lib/seo/public-pages';
import { Header } from '@shared/components/layout/Header';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { Section, Stack } from '@/features/marketing/components/system';
import { PageHero } from '@/features/marketing/components/pages/surfaces/Shared';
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
    'Every public page of this site in one list: apps, features, models, integrations, plans, help, company and legal pages.',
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
    <div data-design="agi" className="agi-ds-page">
      <Header />
      <main id="main-content">
        <PageHero
          id="agi-sitemap-title"
          title="Sitemap"
          lede="Public pages of this site, grouped by section."
          ctas={[]}
        />

        <Section id="index" rule>
          <div className="agi-ds-grid-2">
            {SECTIONS.map((section) => (
              <Stack key={section.title}>
                <h2 className="agi-ds-h3">{section.title}</h2>
                <Stack gap="tight">
                  {section.links.map((link) => (
                    <Link href={link.href} className="agi-ds-link" key={link.href}>
                      {link.label}
                    </Link>
                  ))}
                </Stack>
              </Stack>
            ))}
          </div>
        </Section>
      </main>
      <MarketingFooter />
    </div>
  );
}
