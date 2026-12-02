import { docsLlmsFullText } from '@/features/docs/site/docs-site';
import { docsTextResponse } from '@/features/docs/site/docs-responses';

export const dynamic = 'force-static';

export function GET(): Response {
  return docsTextResponse(docsLlmsFullText(), 'text/plain');
}
