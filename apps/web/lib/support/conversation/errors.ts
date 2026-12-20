import { AppError, ErrorCode } from '@/lib/errors';
import type {
  SupportErrorDetails,
  SupportErrorReason,
} from '@agiworkforce/cloud-contracts/support';

/**
 * A support conversation or case refused the request for a reason the client
 * can act on. Routes turn it into the canonical error with `details.reason`
 * (SUPPORT_ERROR_REASONS); only CONFLICT and VALIDATION_ERROR expose details, so
 * a not-found never says whether the conversation exists for someone else.
 */
export class SupportConversationError extends Error {
  constructor(
    readonly reason: SupportErrorReason,
    message: string,
    readonly extra: Omit<SupportErrorDetails, 'reason'> = {},
  ) {
    super(message);
    this.name = 'SupportConversationError';
  }
}

const NOT_FOUND: ReadonlySet<SupportErrorReason> = new Set([
  'conversation_not_found',
  'case_not_found',
  'access_link_invalid',
]);

const VALIDATION: ReadonlySet<SupportErrorReason> = new Set([
  'contact_email_required',
  'invalid_cursor',
  'assignee_not_eligible',
]);

export function supportConversationAppError(error: SupportConversationError): AppError {
  const details: SupportErrorDetails = { reason: error.reason, ...error.extra };
  if (NOT_FOUND.has(error.reason)) {
    // One message for every not-found reason: a stale link and another
    // customer's conversation look the same.
    return new AppError(ErrorCode.NOT_FOUND, 'Support conversation not found', 404).asUserSafe();
  }
  if (VALIDATION.has(error.reason)) {
    return new AppError(ErrorCode.VALIDATION_ERROR, error.message, 400, details).asUserSafe();
  }
  return new AppError(ErrorCode.CONFLICT, error.message, 409, details).asUserSafe();
}

/** Re-throws a SupportConversationError as the canonical error; anything else unchanged. */
export function rethrowSupportError(error: unknown): never {
  if (error instanceof SupportConversationError) throw supportConversationAppError(error);
  throw error;
}
