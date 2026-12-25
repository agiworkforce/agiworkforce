import 'server-only';

/**
 * A Stripe event whose account or Price this deployment cannot resolve. Retrying
 * does not change the answer once the records that could map it have had time to
 * arrive, so the route acknowledges it with an audit status instead of
 * returning 500 until Stripe gives up. Anything transient (a Stripe or database
 * error, an unconfirmed payment) stays a plain error and is retried.
 */
export class UnprocessableStripeEventError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'UnprocessableStripeEventError';
  }
}

/**
 * An event no later delivery can change, because a person has to settle it. They
 * have been told, so it is recorded with its reason and acknowledged at once.
 */
export class OperatorSettlesStripeEventError extends UnprocessableStripeEventError {
  constructor(message: string) {
    super(message);
    this.name = 'OperatorSettlesStripeEventError';
  }
}

/**
 * The checkout, customer and price records an event depends on are written by
 * other events that can land after it, and the price list is a refreshed
 * snapshot. The window is measured from when this deployment first saw the
 * event, never from `event.created`: after an outage Stripe redelivers events
 * that are already old, in any order, and their first attempt must still be
 * retried.
 */
export const UNPROCESSABLE_EVENT_GRACE_SECONDS = 60 * 60;

/** Deliveries that must have failed, across the whole window, before giving up. */
export const UNPROCESSABLE_EVENT_MIN_ATTEMPTS = 3;

export interface EventDeliveryHistory {
  /** Epoch seconds of this deployment's first attempt at the event. */
  firstSeenSeconds: number;
  /** Attempts so far, the current one included. */
  attempts: number;
}

export function isPermanentlyUnprocessable(
  error: unknown,
  history: EventDeliveryHistory | null,
  nowSeconds: number = Math.floor(Date.now() / 1000),
): error is UnprocessableStripeEventError {
  if (error instanceof OperatorSettlesStripeEventError) return true;
  return (
    error instanceof UnprocessableStripeEventError &&
    history !== null &&
    history.attempts >= UNPROCESSABLE_EVENT_MIN_ATTEMPTS &&
    nowSeconds - history.firstSeenSeconds >= UNPROCESSABLE_EVENT_GRACE_SECONDS
  );
}
