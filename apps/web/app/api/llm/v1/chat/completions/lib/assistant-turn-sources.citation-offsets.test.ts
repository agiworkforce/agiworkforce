import { describe, expect, it } from 'vitest';

import {
  citationForMarker,
  collectMessageResearchSources,
} from '@agiworkforce/unified-chat/message-sources';

import { AssistantTurnSourceCollector } from './assistant-turn-sources';

const RTINGS = 'https://www.rtings.com/monitor/reviews/best';
const DELL = 'https://www.dell.com/en-us/shop/monitors';
const NINJA = 'https://www.displayninja.com/best-monitors/';

function textEvent(content: string): Record<string, unknown> {
  return { choices: [{ delta: { content } }] };
}

function citationEvent(url: string, title: string): Record<string, unknown> {
  return { choices: [{ delta: { x_citation: { url, title } } }] };
}

function searchResultsEvent(urls: readonly string[]): Record<string, unknown> {
  return {
    choices: [
      {
        delta: {
          x_search_results: {
            content: urls.map((url) => ({ type: 'web_search_result', url, title: url })),
          },
        },
      },
    ],
  };
}

/** A native-search answer whose model counted by result order, not by first use. */
function collectResultOrderedTurn() {
  const collector = new AssistantTurnSourceCollector();
  const events = [
    searchResultsEvent([DELL, NINJA]),
    textEvent('Here is what I found. '),
    citationEvent(RTINGS, 'RTINGS'),
    textEvent('The panel peaks at 1,000 nits [3]. '),
    citationEvent(DELL, 'Dell'),
    textEvent('Dell lists it at $899 [1].'),
  ];
  for (const event of events) collector.ingestWireEvent(event);
  return {
    collector,
    text: 'Here is what I found. The panel peaks at 1,000 nits [3]. Dell lists it at $899 [1].',
  };
}

describe('the server copy of a cited turn keeps where each citation arrived', () => {
  it('resolves each [n] in the stored row to the page its claim cited', () => {
    const { collector, text } = collectResultOrderedTurn();
    const metadata = {
      searchResults: collector.snapshot(text),
      citations: collector.citationSnapshot(),
      citationOffsets: collector.citationOffsetSnapshot(text),
    };

    expect(metadata.citationOffsets?.offsets).toEqual([
      [22, RTINGS],
      [57, DELL],
    ]);
    const { citationsByMarker } = collectMessageResearchSources(
      JSON.parse(JSON.stringify(metadata)),
      text,
    );
    expect(citationForMarker(citationsByMarker, 3)?.url).toBe(RTINGS);
    expect(citationForMarker(citationsByMarker, 1)?.url).toBe(DELL);
  });

  it('stores no offsets for text the wire did not carry', () => {
    const { collector, text } = collectResultOrderedTurn();
    expect(collector.citationOffsetSnapshot(`Saved answer. ${text}`)).toBeUndefined();
  });

  it('stores no offsets for a turn that cited nothing', () => {
    const collector = new AssistantTurnSourceCollector();
    collector.ingestWireEvent(textEvent('No sources here.'));
    expect(collector.citationOffsetSnapshot('No sources here.')).toBeUndefined();
  });
});
