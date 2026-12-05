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
});
