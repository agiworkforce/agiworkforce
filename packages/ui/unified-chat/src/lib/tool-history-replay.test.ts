import { PERSISTED_METADATA_MAX_TOOL_ARG_CHARS } from '@agiworkforce/cloud-contracts';
import { describe, expect, it } from 'vitest';

import {
  EMPTY_ASSISTANT_TURN_HISTORY_TEXT,
  replayAssistantReply,
  type ReplayableReply,
  type ReplayedAssistantTurn,
} from './tool-history-replay';

type Part = { type: 'text'; text: string } | { type: 'file'; file: { asset_id: string } };

const SOURCES = [
  {
    url: 'https://www.example-tea.org/green-tea/harvest',
    title: 'Green tea harvest calendar',
    snippet: 'The first flush is picked in early spring.',
    position: 1,
  },
  {
    url: 'https://www.example-tea.org/green-tea/steeping',
    title: 'How to steep green tea',
    snippet: 'Steep at 70 to 80 degrees for two minutes.',
    position: 2,
  },
];

const ANSWER = 'Spring leaves unfold in steam [1],\nsteeped two minutes, calm and green [2].';

/** A search result longer than a saved row keeps, as a real one always is. */
const LONG_SEARCH_RESULT = `<untrusted_web_results>\n${'Search results for green tea. '.repeat(40)}`;

function reply(overrides: Partial<ReplayableReply<Part>> = {}): ReplayableReply<Part> {
  return {
    id: 'a1',
    content: ANSWER,
    storedText: ANSWER,
    tools: undefined,
    searchResults: undefined,
    textPart: (text) => ({ type: 'text', text }),
    ...overrides,
  };
}

function text(turn: ReplayedAssistantTurn<Part> | undefined): string {
  if (!turn) throw new Error('missing turn');
  return typeof turn.content === 'string'
    ? turn.content
    : turn.content.map((part) => (part.type === 'text' ? part.text : '')).join('\n');
}

describe('replayAssistantReply', () => {
  it('replays a web search a Work turn ran with the pages its citations name', () => {
    const turns = replayAssistantReply(
      reply({
        tools: [
          {
            id: 'phone-tool:toolu_01Search',
            name: 'web_search',
            status: 'completed',
            toolCallId: 'toolu_01Search',
            args: '{"query":"green tea"}',
            result: LONG_SEARCH_RESULT,
          },
        ],
        searchResults: SOURCES,
      }),
      new Set(),
    );

    expect(turns.map((turn) => turn.role)).toEqual(['assistant', 'tool', 'assistant']);
    const [call, result, answer] = turns;
    expect(call).toMatchObject({
      role: 'assistant',
      tool_calls: [
        {
          id: 'toolu_01Search',
          type: 'function',
          function: { name: 'web_search', arguments: '{"query":"green tea"}' },
        },
      ],
    });
    const resultText = text(result);
    for (const source of SOURCES) expect(resultText).toContain(source.url);
    expect(resultText).toContain('<untrusted_web_results>');
    expect(resultText).toContain('</untrusted_web_results>');
    expect(resultText).toContain('that is not a sign it found less');
    // The answer is the reply's own words; its sources travel with the call.
    expect(text(answer)).toBe(ANSWER);
  });

  it('carries the sources of a reply saved with no tool entries after its text', () => {
    const [answer, ...rest] = replayAssistantReply(reply({ searchResults: SOURCES }), new Set());

    expect(rest).toEqual([]);
    const answerText = text(answer);
    expect(answerText.startsWith(`${ANSWER}\n\n`)).toBe(true);
    for (const source of SOURCES) {
      expect(answerText).toContain(`[${source.position}] ${source.title}`);
      expect(answerText).toContain(source.url);
    }
    expect(answerText).toContain('<untrusted_web_results>');
    expect(answerText).toContain('not a sign they found less');
  });

  it('adds the sources as a text part when the reply goes as parts', () => {
    const content: Part[] = [
      { type: 'text', text: ANSWER },
      { type: 'file', file: { asset_id: 'asset-1' } },
    ];
    const [answer] = replayAssistantReply(reply({ content, searchResults: SOURCES }), new Set());

    const parts = answer?.content as Part[];
    expect(parts.slice(0, 2)).toEqual(content);
    expect(parts[2]?.type).toBe('text');
    expect(text(answer)).toContain(SOURCES[0]!.url);
  });

  it('adds nothing when the content already lists its sources or has none', () => {
    expect(
      replayAssistantReply(reply({ searchResults: SOURCES, sourcesInContent: true }), new Set()),
    ).toEqual([{ role: 'assistant', content: ANSWER }]);
    expect(replayAssistantReply(reply(), new Set())).toEqual([
      { role: 'assistant', content: ANSWER },
    ]);
  });

  it('replays a non-web tool with its kept result and ends on assistant text', () => {
    const turns = replayAssistantReply(
      reply({
        content: '',
        storedText: '',
        tools: [
          {
            name: 'run code',
            status: 'completed',
            toolCallId: 'not a valid id',
            parameters: { b: 2, a: 1 },
            result: 'x'.repeat(PERSISTED_METADATA_MAX_TOOL_ARG_CHARS + 50),
          },
        ],
      }),
      new Set(),
    );

    expect(turns[0]).toMatchObject({
      tool_calls: [{ id: 'call_a1_0', function: { name: 'run_code', arguments: '{"a":1,"b":2}' } }],
    });
    expect(text(turns[1])).toContain('were kept in the conversation');
    expect(turns[2]).toEqual({ role: 'assistant', content: EMPTY_ASSISTANT_TURN_HISTORY_TEXT });
  });

  it('never reuses a call id another reply in the history already took', () => {
    const used = new Set<string>();
    const tools = [{ name: 'web_search', status: 'completed', toolCallId: 'toolu_same' }];
    const first = replayAssistantReply(reply({ id: 'a1', tools }), used);
    const second = replayAssistantReply(reply({ id: 'a2', tools }), used);

    const idOf = (turns: ReplayedAssistantTurn<Part>[]) =>
      turns[0]?.role === 'assistant' ? turns[0].tool_calls?.[0]?.id : undefined;
    expect(idOf(first)).toBe('toolu_same');
    expect(idOf(second)).toBe('call_a2_0');
  });
});
