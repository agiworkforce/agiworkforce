import { isPolicyUnavailable } from './organization-policy-evaluator';

/** The refusal code when billing or collection state cannot be read; callers answer 503. */
export const BILLING_UNAVAILABLE_CODE = 'billing_unavailable';

/**
 * The HTTP status for a refused managed-compute decision: 503 when the policy or billing state
 * could not be read (fail closed, retry later), 403 for a real refusal.
 */
export function managedComputeAccessRefusalStatus(decision: { code: string }): 403 | 503 {
  return isPolicyUnavailable(decision) || decision.code === BILLING_UNAVAILABLE_CODE ? 503 : 403;
}
