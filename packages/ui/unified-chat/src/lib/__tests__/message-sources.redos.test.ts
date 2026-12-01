import { describe, expect, it } from 'vitest';

import { displaySourceSnippet, orderSourcesByCitation } from '../message-sources';

const HOSTILE_BUDGET_MS = 2000;
const SIZE = 200_000;

function timed<T>(run: () => T): { value: T; ms: number } {
  const started = performance.now();
  const value = run();
  return { value, ms: performance.now() - started };
}

describe('displaySourceSnippet on hostile page text', () => {
  it.each([
    ['a run of spaces before a table rule', `x${' '.repeat(SIZE)}-- |`],
    ['a run of spaces before a pipe', `x${' '.repeat(SIZE)}x|`],
    ['a table row of spaced pipes', `${'| '.repeat(SIZE / 2)}x`],
    ['image openers that never close', '!['.repeat(SIZE / 2)],
    ['link openers that never close', '['.repeat(SIZE)],
    ['links whose address never closes', '[a](b'.repeat(SIZE / 5)],
    ['bold openers that never close', '**a '.repeat(SIZE / 4)],
    ['strike openers that never close', '~~a '.repeat(SIZE / 4)],
    ['emphasis openers that never close', '*a '.repeat(SIZE / 3)],
    ['mixed openers', '**a [b](c ![d '.repeat(SIZE / 14)],
  ])('reads %s in linear time', (_name, text) => {
    const { ms } = timed(() => displaySourceSnippet(text));
    expect(ms).toBeLessThan(HOSTILE_BUDGET_MS);
  });
});

describe('displaySourceSnippet on markdown it must still unwrap', () => {
  it.each([
    ['| --- | :--: |\n| a | b |', 'a · b'],
    ['  |a|  b  | c|  ', 'a · b · c'],
    ['a || b', 'a · · b'],
    ['![diagram](x.png) and [a link](u) and [](u)', 'diagram and a link and [](u)'],
    ['[open [nested](u) text', 'open [nested text'],
    ['![never closed and [a](b)', 'never closed and [a'],
    [
      '**bold** and __bold__ and ~~gone~~ but ** not** and **open',
      'bold and bold and gone but ** not** and **open',
    ],
    ['**a **b**', 'a **b'],
  ])('turns %j into %j', (markdown, plain) => {
    expect(displaySourceSnippet(markdown)).toBe(plain);
  });
});

describe('orderSourcesByCitation on hostile answers', () => {
  const sources = [
    { url: 'https://a.example/x', title: 'A', position: 1 },
    { url: 'https://b.example/y', title: 'B', position: 2 },
  ];

  it.each([
    ['links whose address never ends', '](https://'.repeat(SIZE / 10)],
    ['one very long address', `[x](https://a.example/${'a'.repeat(SIZE)}`],
    ['autolinks that never close', '<https://'.repeat(SIZE / 9)],
    ['an autolink with a very long address', `<https://a.example/${'a'.repeat(SIZE)}`],
    ['links closed only by a distant bracket', `${'](https://a.example/x '.repeat(SIZE / 23)}`],
  ])('reads %s in linear time', (_name, content) => {
    const { ms } = timed(() => orderSourcesByCitation(content, sources, sources));
    expect(ms).toBeLessThan(HOSTILE_BUDGET_MS);
  });

  it('still finds a link, an autolink and a marker among the noise', () => {
    const noise = '](https://'.repeat(50) + '<https://'.repeat(50);
    const content = `see [text](https://b.example/y) and <https://a.example/x>\n${noise}`;
    const { cited } = orderSourcesByCitation(content, sources, sources);
    expect(cited.map((source) => source.url)).toEqual([
      'https://b.example/y',
      'https://a.example/x',
    ]);
  });

  it('reads a link target that ends at a space and closes later', () => {
    const { cited } = orderSourcesByCitation(
      'See ](https://b.example/y "a title") now',
      sources,
      sources,
    );
    expect(cited.map((source) => source.url)).toEqual(['https://b.example/y']);
  });
});
