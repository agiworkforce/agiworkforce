import { describe, expect, it } from 'vitest';

import { currentTurnMessages, currentTurnStart, earlierTurnMessages } from './turn-tool-history';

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
