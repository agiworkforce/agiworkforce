import { notFound } from 'next/navigation';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Article, ArticleTable } from '@/features/site/company/Article';
import { articleParts, headingId } from '@/features/site/company/article-parts';
import {
  BLOG_ARTICLE_CATEGORY_LABELS,
  blogArticlePath,
  servableBlogArticle,
  servableBlogArticles,
} from '@/lib/blog/articles';
import { LEGAL_ENTITY } from '@/lib/legal-constants';
import { buildMetadata } from '@/lib/seo/metadata';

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
  h2: ({ children }) => <h2 id={headingId(String(children))}>{children}</h2>,
  table: ({ children }) => <ArticleTable>{children}</ArticleTable>,
};

const dateLabel = new Intl.DateTimeFormat('en-US', { dateStyle: 'long', timeZone: 'UTC' });

export default async function BlogArticlePage({ params }: ArticleProps) {
  const { slug } = await params;
  const article = servableBlogArticle(slug);
  if (!article) notFound();

  const category = BLOG_ARTICLE_CATEGORY_LABELS[article.category];
  const date = article.published ?? article.updated;
  const titleId = `blog-article-${article.slug}`;

  return (
    <Article
      titleId={titleId}
      title={article.title}
      category={article.status === 'draft' ? `${category} draft` : category}
      summary={article.summary}
      about={
        <>
          Published by the team behind this workspace, operated by {LEGAL_ENTITY}.{' '}
          <time dateTime={date}>{dateLabel.format(new Date(date))}</time>.
        </>
      }
      parts={articleParts(article.body)}
    >
      <ReactMarkdown
        skipHtml
        disallowedElements={['img']}
        remarkPlugins={[remarkGfm]}
        components={MARKDOWN_COMPONENTS}
      >
        {article.body}
      </ReactMarkdown>
    </Article>
  );
}
