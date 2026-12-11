import { ErrorCode } from '@agiworkforce/types';

export const ACCOUNT_DENIAL_REASONS = ['locked', 'recovery', 'suspended', 'deleted'] as const;

export type AccountDenialReason = (typeof ACCOUNT_DENIAL_REASONS)[number];

/** A refusal needs a heading and a control, not only the sentence a 403 carries. */
export interface AccountDenialNotice {
  title: string;
  action: string;
}

/** The words every surface shows for each reason, so a suspension reads the same everywhere. */
export const ACCOUNT_DENIAL_NOTICE: Readonly<Record<AccountDenialReason, AccountDenialNotice>> = {
  locked: { title: 'This account is locked', action: 'Reset your password' },
  recovery: { title: 'Finish recovering this account', action: 'Continue recovery' },
  suspended: { title: 'This account is suspended', action: 'Appeal this suspension' },
  deleted: { title: 'This account has been deleted', action: 'Back to sign-in' },
};

/** A reason this build does not know yet still gets a heading and a way to help. */
export const UNRECOGNISED_DENIAL_NOTICE: AccountDenialNotice = {
  title: 'This account can’t be used right now',
  action: 'Get help',
};

/** Where an unrecognised refusal with no recovery path sends the person. */
export const ACCOUNT_DENIAL_HELP_PATH = '/help';

export function accountDenialNotice(reason: AccountDenialReason | null): AccountDenialNotice {
  return reason ? ACCOUNT_DENIAL_NOTICE[reason] : UNRECOGNISED_DENIAL_NOTICE;
}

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

/** Only a path on our own origin: a protocol-relative `//host` is another site. */
function sameOriginPath(value: unknown): string | null {
  if (typeof value !== 'string' || !value.startsWith('/')) return null;
  if (value.startsWith('//') || value.startsWith('/\\')) return null;
  return value;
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
