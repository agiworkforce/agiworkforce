import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { AppError } from '@/lib/errors';
import {
  GITHUB_ACCESS_REVIEW_REQUIRED_REASON,
  GITHUB_RECONNECT_REQUIRED_REASON,
} from '@/lib/github-installation-access';
import { handleError } from '@/lib/error-handler';
import { SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS } from '@/lib/service-unavailable-retry';
import { rethrowCloudCodeError } from '../cloud-code-session-errors';
import {
  CloudCodeGithubAccessError,
  CloudCodeGithubUnavailableError,
  CloudCodeUnavailableError,
  CloudCodeValidationError,
} from '../cloud-code-session-service';

function thrownBy(error: unknown): AppError {
  try {
    return rethrowCloudCodeError(error);
  } catch (caught) {
    return caught as AppError;
  }
}

describe('rethrowCloudCodeError', () => {
  it('answers a GitHub access refusal with a typed 422, not a 503', () => {
    const answered = thrownBy(
      new CloudCodeGithubAccessError({
        message:
          "GitHub has not given AGI access to read HxF. Review the AGI app's access on GitHub.",
        reason: GITHUB_ACCESS_REVIEW_REQUIRED_REASON,
      }),
    );

    expect(answered.statusCode).toBe(422);
    expect(answered.userSafe).toBe(true);
    expect(answered.details).toEqual({ reason: GITHUB_ACCESS_REVIEW_REQUIRED_REASON });
  });

  it('keeps the reason a reconnect refusal carries', () => {
    const answered = thrownBy(
      new CloudCodeGithubAccessError({
        message: 'GitHub no longer accepts AGI. Reconnect GitHub to continue.',
        reason: GITHUB_RECONNECT_REQUIRED_REASON,
      }),
    );

    expect(answered.details).toEqual({ reason: GITHUB_RECONNECT_REQUIRED_REASON });
  });

  it('still answers an ordinary validation error with a 400', () => {
    expect(thrownBy(new CloudCodeValidationError('Nope')).statusCode).toBe(400);
  });

  it('delivers an unavailable message written for the reader, and hides one that was not', () => {
    const written = thrownBy(new CloudCodeUnavailableError('Repository setup failed.', true));
    const unwritten = thrownBy(new CloudCodeUnavailableError('sandbox said: disk full'));

    expect(written.statusCode).toBe(503);
    expect(written.userSafe).toBe(true);
    expect(unwritten.userSafe).toBe(false);
  });

  // WEB-RETRY-AFTER-CONSTANT-01: the wait GitHub stated never reached the header.
  it('answers a GitHub outage with the wait GitHub stated', () => {
    const answered = thrownBy(
      new CloudCodeGithubUnavailableError(
        'GitHub is not answering right now. Try again in about 3 minutes.',
        180,
      ),
    );

    expect(answered.statusCode).toBe(503);
    expect(answered.userSafe).toBe(true);
    expect(handleError(answered).headers.get('retry-after')).toBe('180');
  });

  it('keeps the bounded default for an outage that stated no wait', () => {
    const answered = thrownBy(
      new CloudCodeGithubUnavailableError('GitHub is not answering right now.', null),
    );

    expect(handleError(answered).headers.get('retry-after')).toBe(
      String(SERVICE_UNAVAILABLE_RETRY_AFTER_SECONDS),
    );
  });
});
