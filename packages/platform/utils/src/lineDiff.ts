export type DiffLine = { kind: 'same' | 'added' | 'removed'; text: string };

/** One run of changed lines. Line numbers count from zero in their own text. */
export interface DiffBlock {
  oldStart: number;
  oldLines: string[];
  newStart: number;
  newLines: string[];
}

export interface DiffStat {
  added: number;
  removed: number;
}

/**
 * The search keeps one snapshot per removed or added line, so its cost grows with the square of
 * their number. Texts further apart than this are first split at lines they share.
 */
const MAX_EDITS = 1_500;

function toLines(text: string): string[] {
  return text === '' ? [] : text.split('\n');
}

/** Myers' shortest edit script over the lines between `from` and the two ends, as matched pairs. */
function matchedPairs(
  left: readonly string[],
  right: readonly string[],
): Array<[number, number]> | null {
  const width = left.length + right.length;
  const reach = Math.min(width, MAX_EDITS);
  const furthest = new Int32Array(2 * reach + 3);
  const middle = reach + 1;
  const trace: Int32Array[] = [];
  for (let steps = 0; steps <= reach; steps += 1) {
    trace.push(furthest.slice(middle - steps - 1, middle + steps + 2));
    for (let diagonal = -steps; diagonal <= steps; diagonal += 2) {
      const down =
        diagonal === -steps ||
        (diagonal !== steps && furthest[middle + diagonal - 1]! < furthest[middle + diagonal + 1]!);
      let x = down ? furthest[middle + diagonal + 1]! : furthest[middle + diagonal - 1]! + 1;
      let y = x - diagonal;
      while (x < left.length && y < right.length && left[x] === right[y]) {
        x += 1;
        y += 1;
      }
      furthest[middle + diagonal] = x;
      if (x >= left.length && y >= right.length) return walkBack(left, right, trace);
    }
  }
  return null;
}

function walkBack(
  left: readonly string[],
  right: readonly string[],
  trace: readonly Int32Array[],
): Array<[number, number]> {
  const pairs: Array<[number, number]> = [];
  let x = left.length;
  let y = right.length;
  for (let steps = trace.length - 1; steps >= 0; steps -= 1) {
    const furthest = trace[steps]!;
    const middle = steps + 1;
    const diagonal = x - y;
    const down =
      diagonal === -steps ||
      (diagonal !== steps && furthest[middle + diagonal - 1]! < furthest[middle + diagonal + 1]!);
    const previousDiagonal = down ? diagonal + 1 : diagonal - 1;
    const previousX = steps === 0 ? 0 : furthest[middle + previousDiagonal]!;
    const previousY = steps === 0 ? 0 : previousX - previousDiagonal;
    while (x > previousX && y > previousY) {
      x -= 1;
      y -= 1;
      pairs.push([x, y]);
    }
    x = previousX;
    y = previousY;
  }
  return pairs.reverse();
}

/** Lines that occur exactly once in both texts and keep their order: safe places to split at. */
function sharedAnchors(left: readonly string[], right: readonly string[]): Array<[number, number]> {
  const places = (lines: readonly string[]): Map<string, number> => {
    const found = new Map<string, number>();
    lines.forEach((line, index) => found.set(line, found.has(line) ? -1 : index));
    return found;
  };
  const inRight = places(right);
  const candidates = [...places(left)]
    .map(([line, index]): [number, number] => [index, inRight.get(line) ?? -1])
    .filter(([x, y]) => x >= 0 && y >= 0)
    .sort((a, b) => a[0] - b[0]);
  // The longest run of candidates whose places also rise in the other text.
  const ends: number[] = [];
  const previous = new Array<number>(candidates.length).fill(-1);
  candidates.forEach(([, y], index) => {
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >> 1;
      if (candidates[ends[middle]!]![1] < y) low = middle + 1;
      else high = middle;
    }
    if (low > 0) previous[index] = ends[low - 1]!;
    ends[low] = index;
  });
  const chosen: Array<[number, number]> = [];
  for (let at = ends[ends.length - 1] ?? -1; at !== -1; at = previous[at]!)
    chosen.push(candidates[at]!);
  return chosen.reverse();
}

/** Matched lines of two texts, exact unless they are too far apart to search between two anchors. */
function pairsBetween(left: readonly string[], right: readonly string[]): Array<[number, number]> {
  const exact = matchedPairs(left, right);
  if (exact !== null) return exact;
  const pairs: Array<[number, number]> = [];
  let x = 0;
  let y = 0;
  const search = (nextX: number, nextY: number): void => {
    const found = matchedPairs(left.slice(x, nextX), right.slice(y, nextY)) ?? [];
    for (const [a, b] of found) pairs.push([x + a, y + b]);
  };
  for (const [anchorX, anchorY] of sharedAnchors(left, right)) {
    search(anchorX, anchorY);
    pairs.push([anchorX, anchorY]);
    x = anchorX + 1;
    y = anchorY + 1;
  }
  search(left.length, right.length);
  return pairs;
}

/** The runs of lines that differ, in order. Equal texts give none. */
export function diffLineBlocks(before: string, after: string): DiffBlock[] {
  const oldLines = toLines(before);
  const newLines = toLines(after);
  let head = 0;
  while (head < oldLines.length && head < newLines.length && oldLines[head] === newLines[head]) {
    head += 1;
  }
  let tail = 0;
  while (
    tail < oldLines.length - head &&
    tail < newLines.length - head &&
    oldLines[oldLines.length - 1 - tail] === newLines[newLines.length - 1 - tail]
  ) {
    tail += 1;
  }
  const oldEnd = oldLines.length - tail;
  const newEnd = newLines.length - tail;
  if (head === oldEnd && head === newEnd) return [];

  const pairs = pairsBetween(oldLines.slice(head, oldEnd), newLines.slice(head, newEnd));
  const blocks: DiffBlock[] = [];
  let oldAt = head;
  let newAt = head;
  const closeAt = (oldNext: number, newNext: number): void => {
    if (oldNext > oldAt || newNext > newAt) {
      blocks.push({
        oldStart: oldAt,
        oldLines: oldLines.slice(oldAt, oldNext),
        newStart: newAt,
        newLines: newLines.slice(newAt, newNext),
      });
    }
  };
  for (const [oldOffset, newOffset] of pairs) {
    closeAt(head + oldOffset, head + newOffset);
    oldAt = head + oldOffset + 1;
    newAt = head + newOffset + 1;
  }
  closeAt(oldEnd, newEnd);
  return blocks;
}

export function diffStat(blocks: readonly DiffBlock[]): DiffStat {
  return blocks.reduce(
    (total, block) => ({
      added: total.added + block.newLines.length,
      removed: total.removed + block.oldLines.length,
    }),
    { added: 0, removed: 0 },
  );
}

/** Both texts as one list, removed lines before the lines that take their place. */
export function diffLines(before: string, after: string): DiffLine[] {
  const oldLines = toLines(before);
  const lines: DiffLine[] = [];
  let oldAt = 0;
  for (const block of diffLineBlocks(before, after)) {
    for (; oldAt < block.oldStart; oldAt += 1) lines.push({ kind: 'same', text: oldLines[oldAt]! });
    for (const text of block.oldLines) lines.push({ kind: 'removed', text });
    for (const text of block.newLines) lines.push({ kind: 'added', text });
    oldAt = block.oldStart + block.oldLines.length;
  }
  for (; oldAt < oldLines.length; oldAt += 1) lines.push({ kind: 'same', text: oldLines[oldAt]! });
  return lines;
}
