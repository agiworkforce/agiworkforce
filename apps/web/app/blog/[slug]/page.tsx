import { notFound } from 'next/navigation';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Header } from '@shared/components/layout/Header';
import { JsonLd } from '@shared/components/seo/JsonLd';
import { MarketingFooter } from '@/features/marketing/components/MarketingFooter';
import { Breadcrumb, Eyebrow, Prose, Section, Stack } from '@/features/marketing/components/system';
import {
  BLOG_ARTICLE_CATEGORY_LABELS,
  blogArticlePath,
  servableBlogArticle,
  servableBlogArticles,
} from '@/lib/blog/articles';
import { LEGAL_ENTITY } from '@/lib/legal-constants';
import { buildMetadata } from '@/lib/seo/metadata';
import { articleSchema, breadcrumbSchema } from '@/lib/seo/structured-data';
import '@/features/marketing/components/pages/company/company.css';

type ArticleProps = { params: Promise<{ slug: string }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return servableBlogArticles().map((article) => ({ slug: article.slug }));
}

export async function generateMetadata({ params }: ArticleProps) {
  const { slug } = await params;
  const article = servableBlogArticle(slug);
  if (!article) notFound();
  return buildMetadata({
    title: article.title,
    description: article.description,
    path: blogArticlePath(article),
    ogType: 'article',
    updated: article.updated,
    ...(article.status === 'draft' ? { robots: { index: false, follow: false } } : {}),
  });
}

const MARKDOWN_COMPONENTS: Components = {
  h2: ({ children }) => <h2 className="agi-ds-h2">{children}</h2>,
  h3: ({ children }) => <h3 className="agi-ds-h3">{children}</h3>,
  p: ({ children }) => <Prose>{children}</Prose>,
  ul: ({ children }) => <ul className="list-disc ps-[var(--space-5)]">{children}</ul>,
  ol: ({ children }) => <ol className="list-decimal ps-[var(--space-5)]">{children}</ol>,
  li: ({ children }) => <li className="agi-ds-prose">{children}</li>,
};

const dateLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

export default async function BlogArticlePage({ params }: ArticleProps) {
  const { slug } = await params;
  const article = servableBlogArticle(slug);
  if (!article) notFound();

  const path = blogArticlePath(article);
  const category = BLOG_ARTICLE_CATEGORY_LABELS[article.category];
  const date = article.published ?? article.updated;
  const titleId = `blog-article-${article.slug}`;

  return (
    <div data-design="agi" data-public-reference="article" className="agi-ds-page agi-co">
      {article.status === 'published' ? (
        <JsonLd
          data={[
            articleSchema({ ...article, path }),
            breadcrumbSchema([
              { name: 'Home', path: '/' },
              { name: 'Blog', path: '/blog' },
              { name: article.title, path },
            ]),
          ]}
        />
      ) : null}
      <Header />
      <main id="main-content" tabIndex={-1}>
        <article aria-labelledby={titleId}>
          <Section>
            <Stack>
              <Breadcrumb
                items={[
                  { label: 'Home', href: '/' },
                  { label: 'Blog', href: '/blog' },
                  { label: article.title },
                ]}
              />
              <Eyebrow>{article.status === 'draft' ? `${category} draft` : category}</Eyebrow>
              <h1 className="agi-ds-h1" id={titleId}>
                {article.title}
              </h1>
              <Prose>{article.summary}</Prose>
              <Prose size="sm">
                Published by the team behind this workspace, operated by {LEGAL_ENTITY}.{' '}
                <time dateTime={date}>{dateLabel.format(new Date(date))}</time>.
              </Prose>
              <ReactMarkdown
                skipHtml
                disallowedElements={['img']}
                remarkPlugins={[remarkGfm]}
                components={MARKDOWN_COMPONENTS}
              >
                {article.body}
              </ReactMarkdown>
            </Stack>
          </Section>
        </article>
      </main>
      <MarketingFooter />
    </div>
  );
}
