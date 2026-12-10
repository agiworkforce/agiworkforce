import { describe, expect, it } from 'vitest';

import { isSafetyStopErrorCode } from '../chat-safety-stop';

describe('which stored error code reads as a declined request', () => {
  it('counts the code the server writes from a structured block', () => {
    expect(isSafetyStopErrorCode('content_blocked')).toBe(true);
  });

  it('never counts a safety error the server only inferred from message words', () => {
    expect(isSafetyStopErrorCode('content_filter')).toBe(false);
  });

  it.each([undefined, null, '', 'provider_error', 42])('ignores %s', (code) => {
    expect(isSafetyStopErrorCode(code)).toBe(false);
  });
});
