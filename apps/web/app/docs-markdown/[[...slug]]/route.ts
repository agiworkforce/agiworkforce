import { DOCS_BASE_PATH } from '@/features/docs/site/docs-paths';
import { docsNotFoundResponse, docsTextResponse } from '@/features/docs/site/docs-responses';
import {
  docsHomeMarkdown,
  docsPageMarkdown,
  docsPages,
  findDocsPage,
} from '@/features/docs/site/docs-site';

export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return [{ slug: [] }, ...docsPages().map((page) => ({ slug: [...page.slug] }))];
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ slug?: string[] }> },
): Promise<Response> {
  const slug = (await params).slug ?? [];
  if (slug.length === 0)
    return docsTextResponse(docsHomeMarkdown(), 'text/markdown', DOCS_BASE_PATH);
  const page = findDocsPage(slug);
  if (!page) return docsNotFoundResponse();
  return docsTextResponse(docsPageMarkdown(page), 'text/markdown', page.path);
}
