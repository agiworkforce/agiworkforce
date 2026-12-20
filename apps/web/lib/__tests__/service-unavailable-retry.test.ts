import { describe, expect, it } from 'vitest';

import { createError } from '@/lib/errors';
import { handleError } from '@/lib/error-handler';
import {
  SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS,
  serviceUnavailableRetryHeaders,
  withRetryAfter,
} from '@/lib/service-unavailable-retry';

// WEB-RETRY-AFTER-CONSTANT-01: every 503 said five seconds, even when its own
// message said minutes and its source had stated the wait.
describe('the retry-after a 503 carries', () => {
  it('is the wait the error states', () => {
    const error = withRetryAfter(createError.serviceUnavailable('GitHub is busy'), 180);

    expect(serviceUnavailableRetryHeaders(error)).toEqual({ 'retry-after': '180' });
    expect(handleError(error).headers.get('retry-after')).toBe('180');
  });

  it('rounds a fractional wait up to whole seconds', () => {
    const error = withRetryAfter(createError.serviceUnavailable('busy'), 12.2);

    expect(handleError(error).headers.get('retry-after')).toBe('13');
  });

  it('is never more than an hour', () => {
    const error = withRetryAfter(createError.serviceUnavailable('busy'), 999_999);

    expect(handleError(error).headers.get('retry-after')).toBe('3600');
  });

  it.each([null, undefined, 0, -5, Number.NaN, Number.POSITIVE_INFINITY])(
    'is the bounded default when the stated wait is %s',
    (seconds) => {
      const error = withRetryAfter(createError.serviceUnavailable('busy'), seconds);

      expect(handleError(error).headers.get('retry-after')).toBe(
        String(SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS),
      );
    },
  );

  it('is the bounded default for a 503 that states no wait, and for no error at all', () => {
    expect(handleError(createError.serviceUnavailable('busy')).headers.get('retry-after')).toBe(
      String(SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS),
    );
    expect(serviceUnavailableRetryHeaders()).toEqual({
      'retry-after': String(SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS),
    });
  });

  it('keeps the wait when the error is later marked user-safe', () => {
    const error = withRetryAfter(createError.serviceUnavailable('busy'), 90).asUserSafe();

    expect(handleError(error).headers.get('retry-after')).toBe('90');
  });

  it('adds no retry-after to an error that is not a 503', () => {
    const error = withRetryAfter(createError.conflict('Busy'), 90);

    expect(handleError(error).headers.get('retry-after')).toBeNull();
  });
});
