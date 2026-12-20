import { ErrorCode, isInAppPath } from '@agiworkforce/types';

export const ACCOUNT_DENIAL_REASONS = ['locked', 'recovery', 'suspended', 'deleted'] as const;

export type AccountDenialReason = (typeof ACCOUNT_DENIAL_REASONS)[number];

/**
 * The 403 every authenticated route answers for an account that may not be used.
 * The chat gateway sends the code in lower case, the API routes in upper case.
 */
export interface AccountUnavailableRefusal {
  reason: AccountDenialReason | null;
  message: string;
  recoveryPath: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isDenialReason(value: unknown): value is AccountDenialReason {
  return (ACCOUNT_DENIAL_REASONS as readonly unknown[]).includes(value);
}

function sameOriginPath(value: unknown): string | null {
  return typeof value === 'string' && isInAppPath(value) ? value : null;
}

export function parseAccountUnavailableRefusal(body: unknown): AccountUnavailableRefusal | null {
  const error = isRecord(body) ? body['error'] : undefined;
  if (!isRecord(error)) return null;
  const code = typeof error['code'] === 'string' ? error['code'].toUpperCase() : null;
  if (code !== ErrorCode.ACCOUNT_UNAVAILABLE) return null;
  const message = typeof error['message'] === 'string' ? error['message'].trim() : '';
  if (!message) return null;
  const details = isRecord(error['details']) ? error['details'] : {};
  return {
    reason: isDenialReason(details['reason']) ? details['reason'] : null,
    message,
    recoveryPath: sameOriginPath(details['recoveryPath']),
  };
}
