/**
 * A provider's safety layer stopping a turn is a declined request, not a
 * failure: the product worked and the answer is no. Every surface shows it the
 * way the leaders do, in the assistant's own voice, with no Retry (a resend
 * gets the same answer) and no advice to rephrase around it or move to another
 * model (`content_blocked` and `safety` never rotate, see
 * `NEVER_ROTATE_CATEGORIES` in the web chat route's `managed-failover.ts`).
 */

/** The whole reply to a turn the provider blocked before any content. */
export const SAFETY_DECLINED_ANSWER = "I can't help with that request.";

/** The line under an answer the provider's safety layer stopped part way. */
export const SAFETY_STOPPED_NOTE = 'This answer was stopped here.';

/**
 * The stream-error code a block is saved under when the server read it from a
 * structured signal: a blocked finish or stop reason, or a typed policy
 * refusal. Rows saved before turns ended as declined still carry it, so every
 * reader of stored history (the transcript and the history a later turn sends)
 * treats an empty reply with it as declined. `content_filter` is not one: the
 * server also sends it for a safety error it only inferred from a message's
 * words, which stays a failure with Retry and is never replayed as a refusal.
 */
const SAFETY_STOP_ERROR_CODES: ReadonlySet<string> = new Set(['content_blocked']);

/** Whether an empty stored reply with this error code was a declined request, not a failure. */
export function isSafetyStopErrorCode(code: unknown): boolean {
  return typeof code === 'string' && SAFETY_STOP_ERROR_CODES.has(code);
}
