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

describe('a turn a provider refused for one attached image', () => {
  it('tells the reader to remove the image, not that the provider is down', () => {
    const row = {
      id: 'a2',
      role: 'assistant',
      content: '',
      isStreaming: false,
      metadata: { errorCode: 'provider_refused_image' },
    };

    expect(incompleteTurnNoticeMessage(row)).toMatch(
      /^The model could not read an attached image\. Remove it and send again/u,
    );
  });
});
