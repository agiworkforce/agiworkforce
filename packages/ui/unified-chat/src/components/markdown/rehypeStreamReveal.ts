export interface StreamRevealChunk {
  readonly offset: number;
  readonly at: number;
}

export interface StreamRevealOptions {
  readonly chunks: readonly StreamRevealChunk[];
}

interface HastPoint {
  readonly offset?: number | undefined;
}

interface HastText {
  type: 'text';
  value: string;
  position?: { start: HastPoint; end: HastPoint } | undefined;
}

interface HastElement {
  type: 'element';
  tagName: string;
  properties?: Record<string, unknown>;
  children: HastChild[];
}

interface HastOther {
  type: 'comment' | 'doctype' | 'raw';
}

type HastChild = HastText | HastElement | HastOther;

interface HastRoot {
  type: 'root';
  children: HastChild[];
}

export const STREAM_REVEAL_PROPERTY = 'dataStreamReveal';
export const STREAM_REVEAL_ATTRIBUTE = 'data-stream-reveal';

const UNREVEALED_TAGS: ReadonlySet<string> = new Set([
  'pre',
  'code',
  'svg',
  'math',
  'script',
  'style',
  'textarea',
]);
const KATEX_CLASS_PREFIX = 'katex';

function classNames(element: HastElement): readonly unknown[] {
  const value = element.properties?.['className'];
  if (Array.isArray(value)) return value;
  return typeof value === 'string' ? value.split(' ') : [];
}

function holdsUnrevealedText(element: HastElement): boolean {
  if (UNREVEALED_TAGS.has(element.tagName)) return true;
  return classNames(element).some(
    (name) => typeof name === 'string' && name.startsWith(KATEX_CLASS_PREFIX),
  );
}

function chunkIndexAt(chunks: readonly StreamRevealChunk[], offset: number): number {
  let index = -1;
  while (index + 1 < chunks.length && (chunks[index + 1]?.offset ?? Infinity) <= offset) index += 1;
  return index;
}

function revealSpan(value: string, at: number): HastElement {
  return {
    type: 'element',
    tagName: 'span',
    properties: { [STREAM_REVEAL_PROPERTY]: at },
    children: [{ type: 'text', value }],
  };
}

function splitText(node: HastText, chunks: readonly StreamRevealChunk[]): HastChild[] | null {
  const start = node.position?.start.offset;
  const end = node.position?.end.offset;
  if (start === undefined || end === undefined || !node.value.trim()) return null;
  const firstOffset = chunks[0]?.offset;
  if (firstOffset === undefined || end <= firstOffset) return null;

  const pieces: HastChild[] = [];
  let chunk = chunkIndexAt(chunks, start);
  let cursor = 0;
  while (cursor < node.value.length) {
    const nextOffset = chunks[chunk + 1]?.offset;
    const sliceEnd =
      nextOffset === undefined
        ? node.value.length
        : Math.min(node.value.length, Math.max(cursor, nextOffset - start));
    const piece = node.value.slice(cursor, sliceEnd);
    if (piece) {
      const owner = chunks[chunk];
      pieces.push(owner ? revealSpan(piece, owner.at) : { type: 'text', value: piece });
    }
    cursor = sliceEnd;
    chunk += 1;
  }
  return pieces;
}

function revealChildren(parent: HastElement, chunks: readonly StreamRevealChunk[]): void {
  const next: HastChild[] = [];
  for (const child of parent.children) {
    if (child.type === 'text') {
      const pieces = splitText(child, chunks);
      if (pieces) next.push(...pieces);
      else next.push(child);
      continue;
    }
    if (child.type === 'element' && !holdsUnrevealedText(child)) revealChildren(child, chunks);
    next.push(child);
  }
  parent.children = next;
}

export function rehypeStreamReveal(options: StreamRevealOptions) {
  return (tree: unknown) => {
    if (options.chunks.length === 0) return;
    for (const child of (tree as HastRoot).children) {
      if (child.type === 'element' && !holdsUnrevealedText(child)) {
        revealChildren(child, options.chunks);
      }
    }
  };
}
