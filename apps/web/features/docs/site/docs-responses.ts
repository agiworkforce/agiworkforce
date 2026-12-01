import { docsAbsoluteUrl } from './docs-paths';

const CACHE_CONTROL = 'public, max-age=3600';

export function docsTextResponse(
  body: string,
  contentType: string,
  canonicalPath?: string,
): Response {
  const headers: Record<string, string> = {
    'Content-Type': `${contentType}; charset=utf-8`,
    'Cache-Control': CACHE_CONTROL,
    'X-Content-Type-Options': 'nosniff',
  };
  if (canonicalPath) {
    headers['Link'] = `<${docsAbsoluteUrl(canonicalPath)}>; rel="canonical"`;
    headers['X-Robots-Tag'] = 'noindex';
  }
  return new Response(body, { status: 200, headers });
}

export function docsNotFoundResponse(): Response {
  return new Response('Not found\n', {
    status: 404,
    headers: { 'Content-Type': 'text/plain; charset=utf-8', 'X-Content-Type-Options': 'nosniff' },
  });
}
