import 'server-only';

export { PAGE_PREVIEW_LIMITS } from '@/lib/e2b/page-preview-config';

export const PAGE_PREVIEW_METADATA_KEY = 'pagePreviews';

export function pagePreviewBytesSql(alias: string): string {
  const stored = `(${alias}.metadata #>> '{${PAGE_PREVIEW_METADATA_KEY},byteSize}')`;
  return `(case when ${stored} ~ '^[0-9]{1,9}$' then ${stored}::bigint else 0 end)`;
}
