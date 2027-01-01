import 'server-only';

import { revalidateTag } from 'next/cache';

import { logger } from '@/lib/logger';

/**
 * Drops every cached public read under a tag, so the next visitor sees what was
 * just written. Call it once the write is committed. The write has happened
 * either way, so a cache that cannot be dropped is reported and not thrown.
 */
export function expireRenderCache(tag: string): void {
  try {
    revalidateTag(tag, { expire: 0 });
  } catch (error) {
    logger.error({ error, tag }, 'Public pages may show the earlier state until their cache ends');
  }
}
