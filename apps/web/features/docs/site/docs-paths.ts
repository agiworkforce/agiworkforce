import { absoluteUrl } from '@/lib/seo/site';

export const DOCS_BASE_PATH = '/docs';

export const DOCS_MARKDOWN_EXTENSION = '.md';

export function docsPagePath(slug: readonly string[]): string {
  return slug.length === 0 ? DOCS_BASE_PATH : `${DOCS_BASE_PATH}/${slug.join('/')}`;
}

export function docsMarkdownPath(path: string): string {
  return `${path}${DOCS_MARKDOWN_EXTENSION}`;
}

export function docsAbsoluteUrl(path: string): string {
  return absoluteUrl(path);
}

export const DOCS_LLMS_PATH = `${DOCS_BASE_PATH}/llms.txt`;
export const DOCS_LLMS_FULL_PATH = `${DOCS_BASE_PATH}/llms-full.txt`;
export const DOCS_SEARCH_INDEX_PATH = `${DOCS_BASE_PATH}/search-index.json`;
