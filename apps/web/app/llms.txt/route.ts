import { docsTextResponse } from '@/features/docs/site/docs-responses';
import { siteLlmsText } from '@/lib/seo/llms-text';

export const dynamic = 'force-static';

export function GET(): Response {
  return docsTextResponse(siteLlmsText(), 'text/plain');
}
