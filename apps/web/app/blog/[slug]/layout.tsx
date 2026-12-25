import type { ReactNode } from 'react';
import { blogArticlePath, servableBlogArticle } from '@/lib/blog/articles';
import { articleSchema, breadcrumbSchema } from '@/lib/seo/structured-data';
import { JsonLd } from '@shared/components/seo/JsonLd';

type BlogArticleLayoutProps = {
  children: ReactNode;
  params: Promise<{ slug: string }>;
};

export default async function BlogArticleLayout({ children, params }: BlogArticleLayoutProps) {
  const { slug } = await params;
  const article = servableBlogArticle(slug);
  if (!article || article.status !== 'published') return children;

  const path = blogArticlePath(article);

  return (
    <>
      <JsonLd
        data={[
          articleSchema({ ...article, path, type: 'BlogPosting' }),
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Blog', path: '/blog' },
            { name: article.title, path },
          ]),
        ]}
      />
      {children}
    </>
  );
}
