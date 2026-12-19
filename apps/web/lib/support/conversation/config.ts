/**
 * Limits of the conversation service that follow from the code, not from a
 * deployment: they are tied to the message route's maxDuration, and changing
 * one means changing the other.
 */

/** The message route's maxDuration, which bounds the assistant turn that after() runs. */
export const SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS = 60;

/**
 * A turn lease older than this counts as failed: the platform has stopped the
 * function by then, so the next read posts assistant_unavailable.
 */
export const SUPPORT_ASSISTANT_TURN_BOUND_SECONDS = SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS + 30;

/** Turns one request may run back to back for customer messages that arrived meanwhile. */
export const SUPPORT_ASSISTANT_TURNS_PER_REQUEST = 3;

/** How long an email link to a signed-out customer's conversation keeps working. */
export const SUPPORT_ACCESS_LINK_DAYS = 30;

/** The most thread rows one read returns. */
export const SUPPORT_THREAD_PAGE_LIMIT = 200;
