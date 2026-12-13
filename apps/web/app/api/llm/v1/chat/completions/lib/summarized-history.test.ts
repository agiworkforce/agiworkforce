import { describe, expect, it } from 'vitest';
import { replayAssistantReply } from '@agiworkforce/unified-chat/tool-history-replay';

import { droppedSpanIncludesUntrustedTool } from './summarized-history';

const SOURCES = [
  {
    url: 'https://www.example-tea.org/green-tea/steeping',
    title: 'How to steep green tea',
    snippet: 'Steep at 70 to 80 degrees for two minutes.',
    position: 1,
  },
];

describe('droppedSpanIncludesUntrustedTool', () => {
  it('counts a reply that carries the pages it drew on in its own text', () => {
    const [reply] = replayAssistantReply(
      {
        id: 'a1',
        content: 'Two minutes in the water [1].',
        storedText: 'Two minutes in the water [1].',
        tools: undefined,
        searchResults: SOURCES,
        textPart: (text) => ({ type: 'text', text }),
      },
      new Set(),
    );
    const messages = [{ role: 'user', content: 'A poem, please.' }, { ...reply }];

    expect(droppedSpanIncludesUntrustedTool(messages, [0, 1])).toBe(true);
    expect(droppedSpanIncludesUntrustedTool(messages, [0])).toBe(false);
  });
});
