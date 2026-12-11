/**
 * Provisioning outcomes the session record carries as text and the Code
 * surface reads back to say which step did not finish. Client-safe: no
 * server imports.
 */

/** No sandbox could be started for the session. */
export const CLOUD_CODE_ENVIRONMENT_NOT_PROVISIONED_MESSAGE =
  'Managed Code environment could not be provisioned';

/** Stored when a provisioning failure has no cause written for the reader. */
export const CLOUD_CODE_PROVISIONING_FAILED_MESSAGE =
  'The environment could not be prepared. Try again, and start a new session if it keeps failing.';
