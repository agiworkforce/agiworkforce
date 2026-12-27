import {
  PAGE_FIND_HIGHLIGHT,
  highlightRegistry,
} from '@/features/chat/hooks/use-text-match-highlight';

/**
 * Find on the page the public desktop window is showing.
 *
 * The count and the highlight walk the same text nodes, so "2 of 4" is the
 * second range the mark lands on. The find bar itself is skipped: its
 * buttons would otherwise match the words Next and Previous.
 */

export interface PageFindMatch {
  node: Text;
  start: number;
  length: number;
}

export function stepPageFind(count: number, index: number, direction: 1 | -1): number {
  if (count <= 0) return -1;
  if (index < 0) return direction > 0 ? 0 : count - 1;
  return (index + direction + count) % count;
}

export function pageFindOccurrences(
  root: ParentNode,
  skip: Node | null,
  query: string,
): PageFindMatch[] {
  const needle = query.trim().toLowerCase();
  if (!needle || typeof document === 'undefined') return [];
  const matches: PageFindMatch[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (skip && (node === skip || skip.contains(node))) return NodeFilter.FILTER_REJECT;
      return NodeFilter.FILTER_ACCEPT;
    },
  });
  let current = walker.nextNode();
  while (current) {
    const text = current.textContent ?? '';
    const lower = text.toLowerCase();
    let from = 0;
    while (from < lower.length) {
      const at = lower.indexOf(needle, from);
      if (at < 0) break;
      matches.push({ node: current as Text, start: at, length: needle.length });
      from = at + needle.length;
    }
    current = walker.nextNode();
  }
  return matches;
}

/**
 * Marks one match and brings it into view. The document selection is left
 * alone: moved out of the find field, it takes the next letters typed with it.
 */
export function markPageFindMatch(match: PageFindMatch | undefined): void {
  const registry = highlightRegistry();
  if (!match) {
    registry?.delete(PAGE_FIND_HIGHLIGHT);
    return;
  }
  const range = document.createRange();
  range.setStart(match.node, match.start);
  range.setEnd(match.node, match.start + match.length);
  registry?.set(PAGE_FIND_HIGHLIGHT, new Highlight(range));
  match.node.parentElement?.scrollIntoView?.({ block: 'nearest' });
}
