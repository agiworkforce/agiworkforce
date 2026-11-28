import { describe, expect, it } from 'vitest';
import {
  citationForMarker,
  collectMessageResearchSources,
  dedupeResearchSources,
  mergeNumberedSearchResults,
  orderSourcesByCitation,
} from '../message-sources';

const APPLE = 'https://www.apple.com/newsroom/iphone-17-pro/';
const GOOGLE = 'https://store.google.com/product/pixel_10_pro_specs';
const BEST_BUY = 'https://www.bestbuy.com/product/iphone-17-pro';

type FrameSource = { url: string; title: string; position?: number };

/** Stored in arrival order, which is not the order the server numbered them in. */
const numberedRow = [
  { url: BEST_BUY, title: 'Best Buy', position: 4 },
  { url: APPLE, title: 'Apple newsroom', position: 7 },
  { url: GOOGLE, title: 'Pixel 10 Pro specs', position: 3 },
];

describe('a stored source keeps the number the model saw it under', () => {
  it('maps [n] by the stored number, not by array position', () => {
    const { citationsByMarker, searchSources } = collectMessageResearchSources({
      searchResults: numberedRow,
    });
    expect(citationForMarker(citationsByMarker, 7)?.url).toBe(APPLE);
    expect(citationForMarker(citationsByMarker, 3)?.url).toBe(GOOGLE);
    expect(searchSources.map((source) => [source.citationIndex, source.url])).toEqual([
      [3, GOOGLE],
      [4, BEST_BUY],
      [7, APPLE],
    ]);

    const { cited } = orderSourcesByCitation(
      'Apple A19 Pro [7]. Google Tensor G5 [3].',
      citationsByMarker,
      searchSources,
    );
    expect(cited.map((source) => source.url)).toEqual([APPLE, GOOGLE]);
  });

  it('resolves a number that matches no stored source to nothing', () => {
    const { citationsByMarker, searchSources } = collectMessageResearchSources({
      searchResults: numberedRow,
    });
    expect(citationForMarker(citationsByMarker, 1)).toBeUndefined();
    expect(citationForMarker(citationsByMarker, 2)).toBeUndefined();
    expect(citationForMarker(citationsByMarker, 22)).toBeUndefined();
    expect(
      orderSourcesByCitation('Battery [22]. Price [1].', citationsByMarker, searchSources).cited,
    ).toEqual([]);
  });

  it('gives an unnumbered source in a numbered row no marker', () => {
    const { citationsByMarker } = collectMessageResearchSources({
      searchResults: [...numberedRow, { url: 'https://example.com/extra', title: 'Extra' }],
    });
    expect(citationsByMarker.map((source) => source.url)).not.toContain(
      'https://example.com/extra',
    );
    expect(citationForMarker(citationsByMarker, 1)).toBeUndefined();
  });

  it('never lends a number to an unnumbered source sitting at that position', () => {
    const mixed = [
      { url: GOOGLE, citationIndex: 3 },
      { url: 'https://example.com/activity-only' },
      { url: APPLE, citationIndex: 7 },
    ];
    expect(citationForMarker(mixed, 2)).toBeUndefined();
    expect(citationForMarker(mixed, 7)?.url).toBe(APPLE);
  });

  it('keeps reading an old row without numbers by position', () => {
    const { citationsByMarker } = collectMessageResearchSources({
      searchResults: [
        { url: APPLE, title: 'Apple' },
        { url: GOOGLE, title: 'Google' },
      ],
    });
    expect(citationForMarker(citationsByMarker, 1)?.url).toBe(APPLE);
    expect(citationForMarker(citationsByMarker, 2)?.url).toBe(GOOGLE);
    expect(citationForMarker(citationsByMarker, 3)).toBeUndefined();
  });

  it('reads a plain list with no numbers at all by position', () => {
    const plain = [{ url: APPLE }, { url: GOOGLE }];
    expect(citationForMarker(plain, 2)?.url).toBe(GOOGLE);
    expect(citationForMarker(plain, 3)).toBeUndefined();
  });
});

describe('deduplication keeps the first number', () => {
  it('keeps the stored number on a repeated page instead of renumbering', () => {
    const deduped = dedupeResearchSources([
      { url: APPLE, title: 'Apple', citationIndex: 7, position: 7 },
      { url: `${APPLE}?utm_source=x`, title: 'Apple again', citationIndex: 7, position: 7 },
      { url: GOOGLE, title: 'Google', citationIndex: 3, position: 3 },
    ]);
    expect(deduped.map((source) => [source.citationIndex, source.url])).toEqual([
      [3, GOOGLE],
      [7, APPLE],
    ]);
  });

  it('gives a source first seen without a number the number a later frame carries', () => {
    const fromSourceList = mergeNumberedSearchResults<FrameSource>(
      [],
      [
        { url: APPLE, title: 'Apple' },
        { url: GOOGLE, title: 'Google' },
      ],
    );
    const merged = mergeNumberedSearchResults(fromSourceList, [
      { url: GOOGLE, title: 'Google', position: 1 },
      { url: APPLE, title: 'Apple', position: 2 },
    ]);
    expect(merged.map((source) => [source.position, source.url])).toEqual([
      [1, GOOGLE],
      [2, APPLE],
    ]);
  });

  it('never moves a number once a source has one', () => {
    const first = mergeNumberedSearchResults<FrameSource>(
      [],
      [{ url: APPLE, title: 'Apple', position: 2 }],
    );
    const again = mergeNumberedSearchResults(first, [
      { url: `${APPLE}?utm_source=feed`, title: 'Apple', position: 5 },
    ]);
    expect(again).toEqual([{ url: APPLE, title: 'Apple', position: 2 }]);
  });
});
