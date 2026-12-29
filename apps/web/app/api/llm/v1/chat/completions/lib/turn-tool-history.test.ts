import { describe, expect, it } from 'vitest';

import { trimToolResultHistory } from './tool-loop';
import {
  currentTurnMessages,
  currentTurnStart,
  earlierTurnMessages,
  readTurnToolHistory,
  type TurnMessage,
} from './turn-tool-history';

type Msg = { role: 'system' | 'user' | 'assistant' | 'tool'; content: string };

const earlierCall: Msg = { role: 'assistant', content: '' };
const earlierResult: Msg = { role: 'tool', content: 'earlier result' };
const earlierReply: Msg = { role: 'assistant', content: 'Done.' };

describe('the current turn boundary', () => {
  it('starts after the person message that follows assistant text', () => {
    const person: Msg = { role: 'user', content: 'Next question' };
    const messages: Msg[] = [
      { role: 'system', content: 'sys' },
      { role: 'user', content: 'First' },
      earlierCall,
      earlierResult,
      earlierReply,
      person,
    ];

    expect(currentTurnStart(messages)).toBe(6);
  });

  it('keeps a screen capture after a tool result inside the turn it belongs to', () => {
    const person: Msg = { role: 'user', content: 'Open the site' };
    const call: Msg = { role: 'assistant', content: '' };
    const result: Msg = { role: 'tool', content: 'clicked' };
    const capture: Msg = { role: 'user', content: 'Screen capture. The screen now.' };
    const messages: Msg[] = [person, call, result, capture];

    expect(currentTurnStart(messages)).toBe(1);
  });

  it('does not move earlier turns into the current one when the opening message is replaced', () => {
    const person: Msg = { role: 'user', content: 'Plan the work' };
    const messages: Msg[] = [
      { role: 'user', content: 'First' },
      earlierCall,
      earlierResult,
      earlierReply,
      person,
    ];
    const earlier = earlierTurnMessages(messages);

    messages[messages.length - 1] = { ...person, content: `${person.content}\n\nA directive.` };
    messages.push({ role: 'tool', content: 'this turn result' });

    expect(currentTurnMessages(messages, earlier).map((message) => message.content)).toEqual([
      'Plan the work\n\nA directive.',
      'this turn result',
    ]);
  });
});

describe('the numbers a turn already gave its sources', () => {
  const call = (id: string, name: string): TurnMessage => ({
    role: 'assistant',
    content: '',
    tool_calls: [{ id, type: 'function', function: { name, arguments: '{}' } }],
  });

  it('are still read after the results that printed them were cut from the thread', () => {
    const messages: TurnMessage[] = [
      { role: 'user', content: 'Compare the two phones.' },
      call('call_search', 'web_search'),
      {
        role: 'tool',
        tool_call_id: 'call_search',
        content: `2. Specs\n   https://a.example/specs\n   ${'s'.repeat(4_000)}\n\n1. Review\n   https://b.example/review`,
      },
      call('call_page', 'url_fetch'),
      {
        role: 'tool',
        tool_call_id: 'call_page',
        content: `Source [3]\n<untrusted_web_content>\nFetched https://c.example/page\n${'p'.repeat(4_000)}`,
      },
    ];
    const read = () =>
      readTurnToolHistory(
        messages,
        (name) => name === 'web_search',
        (name) => name === 'url_fetch',
      ).deliveredSources;
    const before = read();

    expect(trimToolResultHistory(messages, 100, 0)).toBe(2);

    expect(messages.every((message) => message.content.length < 500)).toBe(true);
    expect(before.map((source) => source.position)).toEqual([2, 1, 3]);
    expect(read()).toEqual(before);
  });
});
