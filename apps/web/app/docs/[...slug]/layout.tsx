import type { ReactNode } from 'react';

import { DOCS_BASE_PATH } from '@/features/docs/site/docs-paths';
import { findDocsPage } from '@/features/docs/site/docs-site';
import { articleSchema, breadcrumbSchema } from '@/lib/seo/structured-data';
import { JsonLd } from '@shared/components/seo/JsonLd';

type DocsPageLayoutProps = {
  children: ReactNode;
  params: Promise<{ slug: string[] }>;
};

export default async function DocsPageLayout({ children, params }: DocsPageLayoutProps) {
  const page = findDocsPage((await params).slug);
  if (!page) return children;

  return (
    <>
      <JsonLd
        data={[
          articleSchema({ ...page, type: 'TechArticle' }),
          breadcrumbSchema([
            { name: 'Home', path: '/' },
            { name: 'Documentation', path: DOCS_BASE_PATH },
            { name: page.title, path: page.path },
          ]),
        ]}
      />
      {children}
    </>
  );
}
