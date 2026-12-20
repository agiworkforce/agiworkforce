import 'server-only';

import { createError } from '@/lib/errors';
import { githubAccessRefusalError } from '@/lib/github-installation-access';
import { withRetryAfter } from '@/lib/service-unavailable-retry';
import {
  CloudCodeConflictError,
  CloudCodeGithubAccessError,
  CloudCodeLimitError,
  CloudCodeNotFoundError,
  CloudCodeUnavailableError,
  CloudCodeValidationError,
} from '@/lib/services/cloud-code-session-service';

export function rethrowCloudCodeError(error: unknown): never {
  if (error instanceof CloudCodeGithubAccessError) {
    throw githubAccessRefusalError(error.refusal);
  }
  if (error instanceof CloudCodeValidationError) {
    if (error.reason) throw createError.validation(error.message, { reason: error.reason });
    throw createError.validation(error.message);
  }
  if (error instanceof CloudCodeNotFoundError) throw createError.notFound(error.message);
  if (error instanceof CloudCodeConflictError) throw createError.conflict(error.message);
  if (error instanceof CloudCodeLimitError) throw createError.forbidden(error.message);
  if (error instanceof CloudCodeUnavailableError) {
    const unavailable = withRetryAfter(
      createError.serviceUnavailable(error.message),
      error.retryAfterSeconds,
    );
    throw error.userSafe ? unavailable.asUserSafe() : unavailable;
  }
  throw error;
}
