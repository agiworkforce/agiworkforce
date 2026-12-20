/**
 * How long a person can cancel a scheduled account deletion. The delete-account
 * route sets the deadline from it and the confirmation dialog states it, so the
 * promise on screen and the deadline the server records cannot drift apart.
 */
export const ACCOUNT_DELETION_CANCELLATION_WINDOW_HOURS = 24;

export const ACCOUNT_DELETION_CANCELLATION_WINDOW_MS =
  ACCOUNT_DELETION_CANCELLATION_WINDOW_HOURS * 60 * 60 * 1000;
