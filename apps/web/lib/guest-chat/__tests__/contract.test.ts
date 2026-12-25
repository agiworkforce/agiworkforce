import { describe, expect, it } from 'vitest';

import { readGuestChatConfig } from '../config';
import { guestChatRequestSchema } from '../contract';

const limits = readGuestChatConfig({});
const schema = guestChatRequestSchema(limits);

function parse(messages: Array<{ role: 'user' | 'assistant'; content: string }>) {
  return schema.safeParse({ messages, ageCheckedAgainst: 18 });
}

const user = (length: number) => ({ role: 'user' as const, content: 'u'.repeat(length) });
const reply = (length: number) => ({ role: 'assistant' as const, content: 'a'.repeat(length) });

describe('guest chat text limits', () => {
  it('holds what a visitor types to the message limit', () => {
    expect(parse([user(limits.maxMessageChars)]).success).toBe(true);
    expect(parse([user(limits.maxMessageChars + 1)]).success).toBe(false);
  });

  it('accepts a follow-up after a reply longer than the message limit', () => {
    const parsed = parse([user(10), reply(limits.maxMessageChars * 2), user(10)]);

    expect(parsed.success).toBe(true);
    expect(parsed.data?.messages).toHaveLength(3);
  });

  it('sends the model only the newest turns that fit the history bound', () => {
    const turns = Array.from({ length: 19 }, () => [user(8_000), reply(8_000)]).flat();

    const sent = parse([...turns, user(8_000)]).data?.messages ?? [];

    const total = sent.reduce((sum, message) => sum + message.content.length, 0);
    expect(total).toBeLessThanOrEqual(limits.maxHistoryChars);
    expect(sent[0]?.role).toBe('user');
    expect(sent.at(-1)?.role).toBe('user');
  });

  it('refuses a body larger than the route ever accepted', () => {
    const replies = Array.from({ length: 6 }, () => reply(limits.maxHistoryChars));

    expect(parse([...replies, user(10)]).success).toBe(false);
    expect(parse([reply(limits.maxHistoryChars + 1), user(10)]).success).toBe(false);
  });
});
