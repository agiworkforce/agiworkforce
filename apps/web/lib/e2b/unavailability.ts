/**
 * Why code execution was not available for a turn, in the terms a user can act
 * on. "Code execution was not available" told a user nothing and told the model
 * nothing either, so it retried the same call on every step of the turn.
 *
 * Pure logic (no `server-only`).
 */

export const E2B_UNAVAILABLE_CAUSES = [
  'not-configured',
  'no-capacity',
  'policy',
  'over-quota',
  'provider-error',
  'sandbox-ended',
] as const;

export type E2BUnavailableCause = (typeof E2B_UNAVAILABLE_CAUSES)[number];

const CAUSE_SENTENCE: Record<E2BUnavailableCause, string> = {
  'not-configured': 'code execution is not configured on this deployment',
  'no-capacity':
    'this account already has as many sandboxes running as its plan allows; one frees up when an earlier run ends or a Code session is closed',
  policy: 'the network policy for this request does not allow a sandbox',
  // Upgrades can be behind an access code or the waitlist, so no sentence sends
  // the reader to buy one; Usage is where the reset is shown.
  'over-quota':
    'there is not enough usage left in this window to start a code sandbox; Usage in Settings shows when it resets',
  // An outage read as the account's own limit the last time these were one
  // cause, so the sentence says whose problem it is before anything else.
  'provider-error':
    'the sandbox service could not start a sandbox; this is not a limit on this account',
  // Only a Code session meets this: its sandbox held the clone, so an empty one
  // in its place would only look like the session still worked.
  'sandbox-ended':
    'the sandbox this session ran in has ended and its files are gone; a new session starts a fresh one',
};

export const GENERIC_CODE_EXECUTION_UNAVAILABLE = 'Code execution is unavailable for this request.';

const MILLISECONDS_PER_MINUTE = 60_000;

export function fundedSandboxLifetimeNotice(lifetimeMs: number): string {
  const minutes = Math.max(1, Math.floor(lifetimeMs / MILLISECONDS_PER_MINUTE));
  return `This run can last about ${minutes} ${minutes === 1 ? 'minute' : 'minutes'} on Free.`;
}

export function codeExecutionUnavailableMessage(cause: E2BUnavailableCause | null): string {
  if (!cause) return GENERIC_CODE_EXECUTION_UNAVAILABLE;
  return (
    `Code execution is unavailable for this request: ${CAUSE_SENTENCE[cause]}. ` +
    'Do not call an execution tool again on this turn; answer without running code ' +
    'and tell the user why.'
  );
}
