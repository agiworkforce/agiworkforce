import { describe, expect, it } from 'vitest';

import { toUserMessage } from './network-error';

describe('toUserMessage', () => {
  it.each([
    'HTTP 500: upstream exploded: trace 0xdeadbeef',
    'SELECT secret FROM customer_records',
    'TypeError: Cannot read properties of undefined',
  ])('keeps operator diagnostics out of presentation: %s', (raw) => {
    const error = Object.assign(new Error(raw), { status: 500 });
    expect(toUserMessage(error, 'Try again.')).toBe(
      'Something went wrong on our side. Try again shortly.',
    );
  });

  it.each([
    'Work list responded 503',
    'The skills list answered 503.',
    'Reindex failed (503)',
    'Knowledge files request failed: 503',
    'artifact sync pull failed with status 503',
  ])('reads the status out of a request sentence instead of showing it: %s', (raw) => {
    expect(toUserMessage(new Error(raw), 'Try again.')).toBe(
      'Something went wrong on our side. Try again shortly.',
    );
  });

  it.each(['Authentication required', 'User not authenticated'])(
    'asks a signed-out person to sign in instead of saying "%s"',
    (raw) => {
      const signedOut = 'Your session has expired. Sign in again to continue.';
      expect(toUserMessage(new Error(raw), 'Try again.')).toBe(signedOut);
      expect(toUserMessage(Object.assign(new Error(raw), { status: 401 }), 'Try again.')).toBe(
        signedOut,
      );
    },
  );

  it.each([
    'name: Too big: expected string to have <=200 characters',
    'HTTP 400: name: Too big: expected string to have <=200 characters',
    'Invalid input: expected string, received undefined',
    'Managed Cloud projects create request contract violation: [ { "code": "too_big" } ]',
  ])('never shows a schema library its reader did not ask about: %s', (raw) => {
    const error = Object.assign(new Error(raw), { status: 400 });
    expect(toUserMessage(error, 'Could not create the project.')).toBe(
      'Could not create the project.',
    );
  });

  it.each([
    'You can attach up to 500 rows.',
    'You have used 450 of 500',
    'This table holds at most 500.',
  ])('keeps a sentence that only happens to end in a number: %s', (raw) => {
    expect(toUserMessage(new Error(raw), 'Try again.')).toBe(raw);
  });

  it('preserves safe, actionable wording', () => {
    expect(toUserMessage(new Error('Reconnect your calendar and try again.'), 'Try again.')).toBe(
      'Reconnect your calendar and try again.',
    );
  });
});
