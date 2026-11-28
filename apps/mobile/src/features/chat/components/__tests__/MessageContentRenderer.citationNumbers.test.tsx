import { render, screen } from '@testing-library/react-native';

jest.mock('../MathBlock', () => ({ MathBlock: () => null }));

import { colors } from '@/src/ui/theme';
import { renderMarkdownContent } from '../MessageContentRenderer';
import {
  accumulateToolCallDelta,
  createToolCallAccumulator,
  toolCallList,
} from '../../utils/toolCallAccumulator';
import { sourcesFromPersistedMetadata, turnSourceMetadata } from '../../utils/messageSources';

const APPLE = 'https://www.apple.com/newsroom/iphone-17-pro/';
const GOOGLE = 'https://store.google.com/product/pixel_10_pro_specs';
const BEST_BUY = 'https://www.bestbuy.com/product/iphone-17-pro';

/** A stored row in arrival order; each source keeps the number the model saw. */
const STORED = {
  searchResults: [
    { url: BEST_BUY, title: 'Best Buy iPhone', position: 4 },
    { url: APPLE, title: 'Apple newsroom', position: 7 },
    { url: GOOGLE, title: 'Pixel specs', position: 3 },
  ],
};

function citationLinks(content: string) {
  render(
    <>
      {renderMarkdownContent(content, colors, { citations: sourcesFromPersistedMetadata(STORED) })}
    </>,
  );
  return screen.queryAllByRole('link', { name: /^Citation / });
}

describe('a mobile citation opens the source the model numbered', () => {
  it('maps [7] to the source stored under 7, not the seventh entry', () => {
    const links = citationLinks('Apple A19 Pro [7].');
    expect(links).toHaveLength(1);
    expect(links[0]?.props.accessibilityLabel).toMatch(/^Citation 7: .*apple/i);
  });

  it('draws no citation for a number no stored source carries', () => {
    expect(citationLinks('Battery [2].')).toHaveLength(0);
    expect(citationLinks('Battery [22].')).toHaveLength(0);
  });

  it('keeps the number a streamed search frame carried through to what the turn stores', () => {
    const acc = createToolCallAccumulator();
    accumulateToolCallDelta(acc, { x_tool_status: { name: 'web_search', status: 'running' } });
    accumulateToolCallDelta(acc, {
      x_search_results: {
        content: [
          { type: 'web_search_result', url: APPLE, title: 'Apple newsroom', position: 7 },
          { type: 'web_search_result', url: GOOGLE, title: 'Pixel specs', position: 3 },
        ],
      },
    });
    const stored = turnSourceMetadata(toolCallList(acc), []).searchResults ?? [];
    expect(stored.map((source) => [source.position, source.url])).toEqual([
      [3, GOOGLE],
      [7, APPLE],
    ]);
  });
});
