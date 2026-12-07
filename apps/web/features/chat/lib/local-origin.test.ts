import { describe, expect, it } from 'vitest';
import type { Message } from '@shared/stores/web-chat-store';
import { conversationHoldsLocalOrOwnKeyTurns } from './local-origin';

function message(fields: Partial<Message>): Message {
  return { id: 'm', role: 'assistant', content: 'hi', ...fields } as Message;
}

describe('conversationHoldsLocalOrOwnKeyTurns', () => {
  it('reads the rows the continuation route refuses', () => {
    expect(
      conversationHoldsLocalOrOwnKeyTurns([message({ metadata: { privacyMode: 'byok' } })]),
    ).toBe(true);
    expect(
      conversationHoldsLocalOrOwnKeyTurns([message({ metadata: { privacyMode: 'local' } })]),
    ).toBe(true);
    expect(
      conversationHoldsLocalOrOwnKeyTurns([message({ metadata: { providerMode: 'DirectByok' } })]),
    ).toBe(true);
  });

  it('is false for a chat of managed turns only', () => {
    expect(
      conversationHoldsLocalOrOwnKeyTurns([
        message({ role: 'user' }),
        message({ metadata: { privacyMode: 'managed' } }),
      ]),
    ).toBe(false);
  });

  it.each([
    ['a local model id on the message', { model: 'local:ollama/fixture-local-model' }],
    ['a local runtime id on the message', { model: 'ollama/fixture-local-model' }],
    [
      'a local model id only in the message metadata',
      { metadata: { model: 'local:ollama/fixture-local-model' } },
    ],
    [
      'a local runtime id only in the message metadata',
      { metadata: { model: 'ollama/fixture-local-model' } },
    ],
    ['an own-key-only provider id on the message', { model: 'nvidia/fixture-model' }],
  ])('reads %s, as the continuation route does', (_label, fields) => {
    expect(
      conversationHoldsLocalOrOwnKeyTurns([
        message({ role: 'user' }),
        message({ metadata: { privacyMode: 'managed' } }),
        message(fields as Partial<Message>),
      ]),
    ).toBe(true);
  });

  it("counts the chat's own model, which the server reads too", () => {
    const managed = [message({ metadata: { privacyMode: 'managed' } })];
    expect(conversationHoldsLocalOrOwnKeyTurns(managed, 'local:ollama/fixture-local-model')).toBe(
      true,
    );
    expect(conversationHoldsLocalOrOwnKeyTurns(managed, null)).toBe(false);
    expect(conversationHoldsLocalOrOwnKeyTurns(managed)).toBe(false);
  });
});
