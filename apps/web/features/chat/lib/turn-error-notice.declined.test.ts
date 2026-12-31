import { describe, expect, it } from 'vitest';

import {
  incompleteTurnNoticeMessage,
  isSafetyDeclinedTurn,
  presentSafetyDeclinedTurn,
} from './turn-error-notice';

function storedReply(code: string) {
  return {
    id: 'a1',
    role: 'assistant',
    content: '',
    isStreaming: false,
    metadata: { streamError: { code, message: 'x', retryable: false } },
  };
}

describe('a block saved as an empty reply with a stream error', () => {
  it('reads as declined when the server took it from a structured signal', () => {
    const row = storedReply('content_blocked');

    expect(isSafetyDeclinedTurn(row)).toBe(true);
    expect(presentSafetyDeclinedTurn(row).metadata).not.toHaveProperty('streamError');
  });

  it('stays an error card with Retry when the server only inferred it from the message words', () => {
    const row = storedReply('content_filter');

    expect(isSafetyDeclinedTurn(row)).toBe(false);
    expect(presentSafetyDeclinedTurn(row)).toBe(row);
  });
});

describe('a block saved under the reply error code', () => {
  it('reads as declined for a structured block and as an error for an inferred one', () => {
    const reply = (errorCode: string) => ({
      id: 'a1',
      role: 'assistant',
      content: '',
      isStreaming: false,
      metadata: { errorCode },
    });

    expect(isSafetyDeclinedTurn(reply('content_blocked'))).toBe(true);
    expect(isSafetyDeclinedTurn(reply('content_filter'))).toBe(false);
  });
});

describe('a turn a provider refused for an image', () => {
  it('points to a new message, which works wherever the image was attached', () => {
    const row = {
      id: 'a2',
      role: 'assistant',
      content: '',
      isStreaming: false,
      metadata: { errorCode: 'provider_refused_image' },
    };

    const notice = incompleteTurnNoticeMessage(row);
    expect(notice).toMatch(
      /^This model couldn['’]t read an image in this chat\. Send a new message to continue without it\./u,
    );
    expect(notice).not.toMatch(/remove/iu);
  });
});
