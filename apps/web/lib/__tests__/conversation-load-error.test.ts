import { describe, expect, it } from 'vitest';
import { conversationUnavailableToastOptions } from '@/lib/conversation-load-error';

describe('conversationUnavailableToastOptions', () => {
  it('offers no Retry for a conversation that does not exist and keeps the notice up long enough to read', () => {
    expect(conversationUnavailableToastOptions('missing-chat')).toEqual({
      id: 'conversation-unavailable-missing-chat',
      duration: 8_000,
    });
  });
});
