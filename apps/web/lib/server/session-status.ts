export const SESSION_STATUS_ACTIVE = 'active' as const;

/** The provider's statuses for a session that can no longer sign anybody in. */
export const ENDED_SESSION_STATUSES: ReadonlySet<string> = new Set([
  'abandoned',
  'ended',
  'expired',
  'removed',
  'replaced',
  'revoked',
]);
