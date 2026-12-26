import { describe, expect, it } from 'vitest';

import { diffLineBlocks, diffLines, diffStat, type DiffBlock } from '../lineDiff';

function apply(before: string, blocks: readonly DiffBlock[]): string {
  const lines = before === '' ? [] : before.split('\n');
  for (const block of [...blocks].reverse()) {
    expect(lines.slice(block.oldStart, block.oldStart + block.oldLines.length)).toEqual(
      block.oldLines,
    );
    lines.splice(block.oldStart, block.oldLines.length, ...block.newLines);
  }
  return lines.join('\n');
}

function longestCommon(left: readonly string[], right: readonly string[]): number {
  let row = new Array<number>(right.length + 1).fill(0);
  for (const line of left) {
    const next = [0];
    right.forEach((other, index) => {
      next.push(line === other ? row[index]! + 1 : Math.max(row[index + 1]!, next[index]!));
    });
    row = next;
  }
  return row[right.length]!;
}

/** A repeatable stream of small numbers, so a failure can be run again. */
function numbers(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_103_515_245 + 12_345) % 2_147_483_648;
    return state;
  };
}

describe('diffLineBlocks', () => {
  it('finds nothing between equal texts', () => {
    expect(diffLineBlocks('a\nb', 'a\nb')).toEqual([]);
    expect(diffLineBlocks('', '')).toEqual([]);
  });

  it('counts one added line as one, wherever it stands', () => {
    const blocks = diffLineBlocks('a\nb\nc\nd', 'a\nnew\nb\nc\nd');
    expect(blocks).toEqual([{ oldStart: 1, oldLines: [], newStart: 1, newLines: ['new'] }]);
    expect(diffStat(blocks)).toEqual({ added: 1, removed: 0 });
  });

  it('keeps changes apart that have unchanged lines between them', () => {
    const blocks = diffLineBlocks('a\nb\nc\nd\ne', 'A\nb\nc\nd\nE');
    expect(blocks.map((block) => [block.oldStart, block.newStart])).toEqual([
      [0, 0],
      [4, 4],
    ]);
  });

  it('handles a new and an emptied file', () => {
    expect(diffStat(diffLineBlocks('', 'a\nb'))).toEqual({ added: 2, removed: 0 });
    expect(diffStat(diffLineBlocks('a\nb', ''))).toEqual({ added: 0, removed: 2 });
  });

  it('turns the old text into the new one with the fewest changed lines', () => {
    const next = numbers(20_261_226);
    for (let round = 0; round < 400; round += 1) {
      const text = (): string[] =>
        Array.from({ length: next() % 14 }, () => 'abcd'.charAt(next() % 4));
      const left = text();
      const right = text();
      const blocks = diffLineBlocks(left.join('\n'), right.join('\n'));
      expect(apply(left.join('\n'), blocks)).toBe(right.join('\n'));
      const common = longestCommon(left, right);
      expect(diffStat(blocks)).toEqual({
        added: right.length - common,
        removed: left.length - common,
      });
    }
  });

  it('stays exact in a long file, and shows two unlike files as one replacement', () => {
    const long = Array.from({ length: 30_000 }, (_, index) => `line ${index}`);
    const edited = [...long];
    edited.splice(12_000, 1, 'changed', 'and one more');
    edited.push('last');
    const blocks = diffLineBlocks(long.join('\n'), edited.join('\n'));
    expect(blocks).toHaveLength(2);
    expect(diffStat(blocks)).toEqual({ added: 3, removed: 1 });

    const other = Array.from({ length: 4_000 }, (_, index) => `other ${index}`);
    const unlike = diffLineBlocks(long.slice(0, 4_000).join('\n'), other.join('\n'));
    expect(unlike).toHaveLength(1);
    expect(apply(long.slice(0, 4_000).join('\n'), unlike)).toBe(other.join('\n'));
  });
});

describe('a rewrite too large to search in one go', () => {
  it('stays exact when a third of a long file changed', () => {
    const before = Array.from({ length: 3_000 }, (_, index) => `line ${index}`);
    const after = before.map((line, index) => (index % 3 === 0 ? `${line} changed` : line));
    const blocks = diffLineBlocks(before.join('\n'), after.join('\n'));
    expect(diffStat(blocks)).toEqual({ added: 1_000, removed: 1_000 });
    expect(apply(before.join('\n'), blocks)).toBe(after.join('\n'));
  });

  it('gives a correct result for lines that repeat', () => {
    const before = Array.from({ length: 4_000 }, (_, index) => `${index % 7}`);
    const after = Array.from({ length: 4_000 }, (_, index) => `${(index * 3) % 11}`);
    const blocks = diffLineBlocks(before.join('\n'), after.join('\n'));
    expect(apply(before.join('\n'), blocks)).toBe(after.join('\n'));
  });
});

describe('diffLines', () => {
  it('lists both texts in reading order', () => {
    expect(diffLines('a\nb\nc', 'a\nc\nd')).toEqual([
      { kind: 'same', text: 'a' },
      { kind: 'removed', text: 'b' },
      { kind: 'same', text: 'c' },
      { kind: 'added', text: 'd' },
    ]);
  });
});
