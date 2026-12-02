'use client';

import { usePathname } from 'next/navigation';
import { useEffect, useRef } from 'react';
import { collectServedHeadMetadata, removeOrphanedHeadMetadata } from './orphaned-head-metadata';

/**
 * Removes the first page's metadata when a client navigation leaves it orphaned in <head>.
 * See orphaned-head-metadata.ts for the mechanism. Mounted once, in the root layout, so its
 * first effect runs while the served tags are still the current page's.
 */
export function OrphanedHeadMetadata() {
  const pathname = usePathname();
  const served = useRef<{ pathname: string; tags: Set<Element> } | null>(null);

  useEffect(() => {
    if (served.current === null) {
      served.current = { pathname, tags: collectServedHeadMetadata(document.head) };
      return;
    }
    const { pathname: servedPathname, tags } = served.current;
    if (pathname === servedPathname || tags.size === 0) return;
    if (removeOrphanedHeadMetadata(document.head, tags) !== null) return;
    // React can commit the new page's head a frame after the route; sweep once it has.
    const observer = new MutationObserver(() => {
      if (removeOrphanedHeadMetadata(document.head, tags) !== null) observer.disconnect();
    });
    observer.observe(document.head, { childList: true });
    return () => observer.disconnect();
  }, [pathname]);

  return null;
}
