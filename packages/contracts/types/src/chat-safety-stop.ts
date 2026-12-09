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
 * The stream-error codes a block was reported under before turns ended as
 * declined. Rows saved then still carry them, so a reader of stored history
 * presents them as declined rather than as a failure with Retry.
 */
const SAFETY_STOP_ERROR_CODES: ReadonlySet<string> = new Set(['content_blocked', 'content_filter']);

export function isSafetyStopErrorCode(code: unknown): boolean {
  return typeof code === 'string' && SAFETY_STOP_ERROR_CODES.has(code);
}
