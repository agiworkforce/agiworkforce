import type { AccountDenialReason } from '@agiworkforce/cloud-contracts';

export const ACCOUNT_STATUSES = [
  'active',
  'locked',
  'recovery_pending',
  'suspended',
  'banned',
  'deletion_scheduled',
  'deleted',
] as const;

export type AccountStatus = (typeof ACCOUNT_STATUSES)[number];

export type { AccountDenialReason };

export interface AccountAccessAllowed {
  allowed: true;
}

export interface AccountAccessDenied {
  allowed: false;
  reason: AccountDenialReason;
  recoveryPath: string | null;
  message: string;
}

/** The page each denial is actually resolved on; an erasure has none by design. */
export const LOCKOUT_RECOVERY_PATH = '/auth/reset-password';
export const SUSPENSION_APPEAL_PATH = '/appeal';

export {
  ACCOUNT_DENIAL_NOTICE,
  UNRECOGNISED_DENIAL_NOTICE,
  type AccountDenialNotice,
} from '@agiworkforce/cloud-contracts';

export type AccountAccessDecision = AccountAccessAllowed | AccountAccessDenied;

const ALLOWED: AccountAccessAllowed = { allowed: true };

export function isAccountStatus(value: string | null): value is AccountStatus {
  return value !== null && (ACCOUNT_STATUSES as readonly string[]).includes(value);
}

export interface AccountLifecycleFacts {
  status: string | null;
  deletionScheduled: boolean;
  erased: boolean;
}

/**
 * Two states no column holds: 0071 records a scheduled deletion as a date and
 * erasure leaves only a tombstone (0103). An erasure outranks every other state.
 */
export function effectiveAccountStatus(facts: AccountLifecycleFacts): AccountStatus | null {
  if (facts.erased) return 'deleted';
  if (isAccountStatus(facts.status) && facts.status !== 'active') return facts.status;
  if (facts.deletionScheduled) return 'deletion_scheduled';
  return isAccountStatus(facts.status) ? facts.status : null;
}

/**
 * A lockout is self-service, a suspension is not, and they must not share a
 * message. `deletion_scheduled` is allowed: cancelling one is done signed in.
 */
export function accountAccessDecision(status: string | null): AccountAccessDecision {
  switch (status) {
    case 'locked':
      return {
        allowed: false,
        reason: 'locked',
        recoveryPath: LOCKOUT_RECOVERY_PATH,
        message: `Your account is locked. Reset your password at ${LOCKOUT_RECOVERY_PATH} to unlock it.`,
      };
    case 'recovery_pending':
      return {
        allowed: false,
        reason: 'recovery',
        recoveryPath: LOCKOUT_RECOVERY_PATH,
        message: `Account recovery is not finished. Complete it at ${LOCKOUT_RECOVERY_PATH} before signing in.`,
      };
    case 'suspended':
    case 'banned':
      return {
        allowed: false,
        reason: 'suspended',
        recoveryPath: SUSPENSION_APPEAL_PATH,
        message:
          'Your account has been suspended under section 11 of our Terms of Service. You can appeal, and a person reviews every appeal and tells you what triggered it.',
      };
    case 'deleted':
      return {
        allowed: false,
        reason: 'deleted',
        recoveryPath: null,
        message: 'This account has been deleted.',
      };
    default:
      return ALLOWED;
  }
}
