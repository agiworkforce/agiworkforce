/**
 * Which account reads a turn makes, decided in code from the intent.
 *
 * The plan names tools by the registry's names; a tool the invoker does not
 * offer this viewer is skipped, never improvised. Propose tools are never in a
 * plan: a confirmable card is prepared only by `proposalFor`, after the reads,
 * when the customer's own words asked for that action.
 */

import type { SupportTurnIntent } from '../turn-types';

export interface SupportTurnPlan {
  reads: readonly string[];
  /**
   * Answers about the customer's own charges, plan state or refunds rest on
   * this turn's tool findings; without them the turn abstains and offers a
   * person rather than answer from articles alone.
   */
  needsAccountFindings: boolean;
}

const NO_READS: SupportTurnPlan = Object.freeze({
  reads: [],
  needsAccountFindings: false,
});

const PLANS: Readonly<Partial<Record<SupportTurnIntent, SupportTurnPlan>>> = Object.freeze({
  account_access: {
    reads: ['account.overview'],
    needsAccountFindings: false,
  },
  billing_charge: {
    reads: ['billing.transactions', 'billing.subscription'],
    needsAccountFindings: true,
  },
  billing_plan_state: {
    reads: ['billing.subscription', 'billing.transactions', 'billing.payment_failures'],
    needsAccountFindings: true,
  },
  refund: {
    reads: ['refund.eligibility', 'refund.status', 'billing.subscription'],
    needsAccountFindings: true,
  },
  cancel: { reads: ['billing.subscription'], needsAccountFindings: false },
  plan_change: {
    reads: ['billing.subscription'],
    needsAccountFindings: false,
  },
  usage_limits: { reads: ['usage.limits', 'account.overview'], needsAccountFindings: false },
  model_availability: {
    reads: ['service.status', 'account.overview'],
    needsAccountFindings: false,
  },
  stuck_response: {
    reads: ['service.status', 'diagnostics.recent_errors'],
    needsAccountFindings: false,
  },
  tools: {
    reads: ['diagnostics.recent_errors', 'integrations.status'],
    needsAccountFindings: false,
  },
  integrations: {
    reads: ['integrations.status', 'diagnostics.recent_errors'],
    needsAccountFindings: false,
  },
  extension: { reads: ['service.status'], needsAccountFindings: false },
  files: {
    reads: ['diagnostics.recent_errors'],
    needsAccountFindings: false,
  },
  account_status: {
    reads: ['billing.subscription', 'account.overview'],
    needsAccountFindings: true,
  },
  case_status: { reads: ['support.prior_conversations'], needsAccountFindings: false },
  account_deletion: {
    reads: ['billing.subscription'],
    needsAccountFindings: false,
  },
});

export const MAX_READS_PER_TURN = 4;

export function planSupportTurn(intent: SupportTurnIntent): SupportTurnPlan {
  return PLANS[intent] ?? NO_READS;
}

/**
 * The confirmable action a customer's request names, if any. A plan change is
 * not here: it completes in checkout, so the turn reads its preview instead.
 */
export const PROPOSAL_FOR_INTENT: Readonly<Partial<Record<SupportTurnIntent, string>>> =
  Object.freeze({
    cancel: 'subscription.cancel_at_period_end',
  });
