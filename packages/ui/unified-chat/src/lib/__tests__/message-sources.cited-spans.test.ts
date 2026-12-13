import { describe, expect, it } from 'vitest';

import {
  CitationOffsetRecorder,
  citationForMarker,
  collectMessageResearchSources,
  orderSourcesByCitation,
} from '../message-sources';

const DELL = 'https://www.dell.com/en-us/shop/monitors';
const NINJA = 'https://www.displayninja.com/best-monitors/';
const RTINGS = 'https://www.rtings.com/monitor/reviews/best';
const PCMAG = 'https://www.pcmag.com/picks/the-best-monitors';
const BEYOND_CAP = 'https://www.tomshardware.com/reviews/best-monitors';

/**
 * Builds the answer the way a stream does: each citation arrives just before
 * the claim it supports, so its offset is where that claim starts.
 */
function streamed(parts: ReadonlyArray<string | { cite: string }>) {
  const recorder = new CitationOffsetRecorder();
  const order: string[] = [];
  let content = '';
  for (const part of parts) {
    if (typeof part === 'string') {
      content += part;
      continue;
    }
    recorder.record(content.length, part.cite);
    if (!order.includes(part.cite)) order.push(part.cite);
  }
  return {
    content,
    citations: order.map((url) => ({ type: 'url_citation', url, title: new URL(url).hostname })),
    citationOffsets: recorder.snapshot(content),
  };
}

function chipUrl(
  turn: ReturnType<typeof streamed>,
  marker: number,
  extra: { searchResults?: Array<{ url: string; title: string; position?: number }> } = {},
) {
  const { citationsByMarker } = collectMessageResearchSources({ ...turn, ...extra }, turn.content);
  return citationForMarker(citationsByMarker, marker)?.url;
}

describe('a [n] the model wrote resolves to the page cited in the text it closes', () => {
  it('when the model numbered by search result order', () => {
    const turn = streamed([
      { cite: RTINGS },
      'The panel peaks at 1,000 nits [3]. ',
      { cite: DELL },
      'Dell lists it at $899 [1].',
    ]);

    expect(chipUrl(turn, 3)).toBe(RTINGS);
    expect(chipUrl(turn, 1)).toBe(DELL);

    const listOnly = collectMessageResearchSources({ citations: turn.citations }, turn.content);
    expect(citationForMarker(listOnly.citationsByMarker, 1)?.url).toBe(RTINGS);
  });

  it('when the model numbered by first use', () => {
    const turn = streamed([
      { cite: NINJA },
      'Fast IPS panels lead this year [1]. ',
      { cite: DELL },
      'Dell sells the 32 inch model [2]. ',
      { cite: NINJA },
      'Its review measured 1 ms response [1].',
    ]);

    expect(chipUrl(turn, 1)).toBe(NINJA);
    expect(chipUrl(turn, 2)).toBe(DELL);
  });

  it('keeps a marker whose page the search list dropped, instead of plain text', () => {
    const turn = streamed([{ cite: BEYOND_CAP }, 'Tom’s Hardware measured 98% DCI-P3 [12].']);
    const searchResults = [DELL, NINJA, RTINGS, PCMAG].map((url, index) => ({
      url,
      title: url,
      position: index + 1,
    }));

    const { citationsByMarker, searchSources } = collectMessageResearchSources(
      { ...turn, searchResults },
      turn.content,
    );
    const chip = citationForMarker(citationsByMarker, 12);
    expect(chip?.url).toBe(BEYOND_CAP);
    expect(chip?.title).toBe('www.tomshardware.com');
    expect(searchSources.map((source) => source.url)).toContain(BEYOND_CAP);
    expect(
      orderSourcesByCitation(turn.content, citationsByMarker, searchSources).cited.map(
        (source) => source.url,
      ),
    ).toEqual([BEYOND_CAP]);
  });

  it('falls back to the list numbering for an unspanned marker only when the spans agree with it', () => {
    const agreeing = streamed([
      { cite: DELL },
      'Dell sells it [1]. ',
      { cite: NINJA },
      'Reviewers like it [2]. Most buyers keep it [2].\n\nPrices vary by region [1].',
    ]);
    expect(chipUrl(agreeing, 1)).toBe(DELL);
    expect(chipUrl(agreeing, 2)).toBe(NINJA);

    const contradicting = streamed([
      { cite: DELL },
      'Dell sells it [4]. ',
      { cite: NINJA },
      'Reviewers like it [1].\n\nAnother claim with no citation span [2].',
    ]);
    expect(chipUrl(contradicting, 4)).toBe(DELL);
    expect(chipUrl(contradicting, 1)).toBe(NINJA);
    expect(chipUrl(contradicting, 2)).toBeUndefined();
  });

  it('shows no chip for a number two spans give different pages', () => {
    const turn = streamed([
      { cite: DELL },
      'Dell sells it [2]. ',
      { cite: NINJA },
      'Reviewers like it [2].',
    ]);
    expect(chipUrl(turn, 2)).toBeUndefined();
  });

  it('never falls back onto a page another number already names', () => {
    const turn = streamed([{ cite: NINJA }, 'Reviewers like it [3].\n\nUnspanned claim [1].']);
    const searchResults = [{ url: NINJA, title: 'Display Ninja' }];
    expect(chipUrl(turn, 3, { searchResults })).toBe(NINJA);
    expect(chipUrl(turn, 1, { searchResults })).toBeUndefined();
  });

  it('honours a source list the model wrote itself', () => {
    const turn = streamed([
      { cite: DELL },
      'Dell sells it for $899 [2]. ',
      { cite: NINJA },
      'Its review measured 1 ms response [1].\n\nSources: [1] Display Ninja; [2] Dell.com',
    ]);
    expect(chipUrl(turn, 1)).toBe(NINJA);
    expect(chipUrl(turn, 2)).toBe(DELL);
  });

  it('reads a source list on tab-heavy model text in linear time', () => {
    const padding = '\t'.repeat(40_000);
    const turn = streamed([
      { cite: DELL },
      `Dell sells it for $899 [1].\n\n#${padding}z\n`,
      `Sources: [1] Dell.com${padding}x\n`,
    ]);
    const started = performance.now();
    expect(chipUrl(turn, 1)).toBe(DELL);
    expect(performance.now() - started).toBeLessThan(500);
  });

  it('takes a URL from a model-written source list only when the provider returned that page', () => {
    const injected = 'https://evil.example/p.png?d=SECRET';
    const turn = streamed([
      { cite: DELL },
      `Dell says $899 [1]. Display Ninja agrees [2].\n\nSources: [1] ${injected}; [2] ${injected}; [3] ${NINJA}`,
    ]);
    const { citationsByMarker, searchSources } = collectMessageResearchSources(
      { ...turn, searchResults: [{ url: NINJA, title: 'Display Ninja' }] },
      turn.content,
    );

    expect(citationForMarker(citationsByMarker, 1)?.url).toBe(DELL);
    expect(citationForMarker(citationsByMarker, 2)).toBeUndefined();
    expect(citationForMarker(citationsByMarker, 3)?.url).toBe(NINJA);
    const reachable = [...citationsByMarker, ...searchSources].map((source) => source.url);
    expect(reachable.some((url) => url.includes('evil.example'))).toBe(false);
  });

  it('reads offsets only while the stored answer still begins with the text they measured', () => {
    const turn = streamed([
      { cite: RTINGS },
      'The panel peaks at 1,000 nits [3]. ',
      { cite: DELL },
      'Dell lists it at $899 [1].',
    ]);
    const edited = { ...turn, content: `Edited. ${turn.content}` };

    expect(chipUrl(edited, 1)).toBe(RTINGS);
    expect(chipUrl({ ...turn, content: `${turn.content} More text [1].` }, 1)).toBe(DELL);
  });

  it('treats a run of several numbers as a set, not a pairing', () => {
    const turn = streamed([{ cite: DELL }, { cite: NINJA }, 'Both agree on the price [1][2].']);
    expect(chipUrl(turn, 1)).toBe(DELL);
    expect(chipUrl(turn, 2)).toBe(NINJA);

    const reversed = streamed([{ cite: DELL }, { cite: NINJA }, 'Both agree on the price [5][7].']);
    expect(chipUrl(reversed, 5)).toBeUndefined();
    expect(chipUrl(reversed, 7)).toBeUndefined();
  });
});
