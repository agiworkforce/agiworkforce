import { notFound } from 'next/navigation';
import { DocsSitePage } from '@/features/docs/components/DocsSitePage';
import { docsAbsoluteUrl, docsMarkdownPath } from '@/features/docs/site/docs-paths';
import { docsPages, findDocsPage } from '@/features/docs/site/docs-site';
import { buildMetadata } from '@/lib/seo/metadata';

type DocsPageProps = { params: Promise<{ slug: string[] }> };

export const dynamicParams = false;

export function generateStaticParams() {
  return docsPages().map((page) => ({ slug: [...page.slug] }));
}

export async function generateMetadata({ params }: DocsPageProps) {
  const page = findDocsPage((await params).slug);
  if (!page) notFound();
  return buildMetadata({
    title: `${page.title} | Docs`,
    description: page.description,
    path: page.path,
    ogType: 'article',
    updated: page.updated,
    feeds: { 'text/markdown': docsAbsoluteUrl(docsMarkdownPath(page.path)) },
  });
}

export default async function DocsSiteRoute({ params }: DocsPageProps) {
  const page = findDocsPage((await params).slug);
  if (!page) notFound();
  return <DocsSitePage page={page} />;
}
