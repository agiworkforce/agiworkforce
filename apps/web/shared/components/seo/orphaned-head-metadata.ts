/**
 * Next streams page metadata inside a Suspense boundary in <body>, and React hoists that
 * boundary's <title>, <meta> and <link> tags into <head>. React hydrates the boundary at
 * offscreen priority, a few hundred milliseconds after the rest of the page. A client
 * navigation that commits before then deletes the boundary while it is still dehydrated,
 * and React's clearHydrationBoundary removes only the boundary's own nodes in <body>: the
 * hoisted tags in <head> were never owned by React, so nothing removes them and the
 * previous page's title, description, canonical and the rest stay beside the new page's.
 *
 * This works around React (seen with the React that Next 16.4.5 bundles). Delete this file and
 * its mount in app/layout.tsx once clearHydrationBoundary releases hoisted head tags: then
 * e2e/seo-content.spec.ts "connects the index, guide, metadata and discovery feeds" passes
 * with the sweep removed.
 */

const NON_METADATA_LINK_RELS = new Set([
  'stylesheet',
  'preload',
  'modulepreload',
  'preconnect',
  'dns-prefetch',
  'prefetch',
]);

// React marks every <head> node it renders, adopts or hydrates with these expandos.
const REACT_OWNED_KEY_PREFIXES = ['__reactFiber$', '__reactMarker$'];

function isMetadataTag(element: Element): boolean {
  if (element.tagName !== 'LINK') return true;
  const rels = (element.getAttribute('rel') ?? '').toLowerCase().split(/\s+/);
  return !rels.some((rel) => NON_METADATA_LINK_RELS.has(rel));
}

function isOwnedByReact(element: Element): boolean {
  return Object.keys(element).some((key) =>
    REACT_OWNED_KEY_PREFIXES.some((prefix) => key.startsWith(prefix)),
  );
}

function headMetadataTags(head: HTMLHeadElement): Element[] {
  return Array.from(
    head.querySelectorAll(':scope > title, :scope > meta:not([charset]), :scope > link'),
  ).filter(isMetadataTag);
}

/** The metadata tags the server sent; only these can be left behind by a dehydrated boundary. */
export function collectServedHeadMetadata(head: HTMLHeadElement): Set<Element> {
  return new Set(headMetadataTags(head));
}

/**
 * Removes served metadata tags that React never took ownership of, once a navigation has
 * replaced the page they described. Tags React hydrated or adopted are left for React to
 * remove itself; removing one would make React's own removal throw later.
 *
 * Returns null, removing nothing, while no metadata tag in <head> carries React's ownership
 * marker: either the next page's head has not committed yet, or the marker check can no
 * longer be trusted. Either way the sweep fails closed.
 */
export function removeOrphanedHeadMetadata(
  head: HTMLHeadElement,
  served: Set<Element>,
): number | null {
  if (!headMetadataTags(head).some(isOwnedByReact)) return null;
  let removed = 0;
  for (const element of served) {
    if (element.isConnected && element.parentNode === head && !isOwnedByReact(element)) {
      element.remove();
      removed += 1;
    }
    served.delete(element);
  }
  return removed;
}
