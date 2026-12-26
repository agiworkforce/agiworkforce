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
  payment_failure: {
    reads: ['billing.payment_failures', 'billing.subscription'],
    needsAccountFindings: true,
  },
  // Where invoices are is in the articles, so nothing here has to be read first.
  invoice: {
    reads: ['billing.transactions', 'billing.subscription'],
    needsAccountFindings: false,
  },
  refund: {
    reads: ['refund.eligibility', 'refund.status', 'billing.subscription'],
    needsAccountFindings: true,
  },
  cancel: { reads: ['billing.subscription'], needsAccountFindings: false },
  resume: { reads: ['billing.subscription'], needsAccountFindings: false },
  plan_change: {
    reads: ['billing.subscription'],
    needsAccountFindings: false,
  },
  usage_limits: { reads: ['usage.limits', 'account.overview'], needsAccountFindings: false },
  model_availability: {
    reads: ['service.status', 'account.overview', 'problems.status'],
    needsAccountFindings: false,
  },
  stuck_response: {
    reads: ['service.status', 'diagnostics.recent_errors', 'problems.status'],
    needsAccountFindings: false,
  },
  tools: {
    reads: ['diagnostics.recent_errors', 'integrations.status', 'problems.status'],
    needsAccountFindings: false,
  },
  integrations: {
    reads: ['integrations.status', 'diagnostics.recent_errors', 'problems.status'],
    needsAccountFindings: false,
  },
  extension: { reads: ['service.status', 'problems.status'], needsAccountFindings: false },
  app_crash: { reads: ['problems.status'], needsAccountFindings: false },
  missing_conversation: { reads: ['problems.status'], needsAccountFindings: false },
  files: {
    reads: ['diagnostics.recent_errors', 'problems.status'],
    needsAccountFindings: false,
  },
  account_status: {
    reads: ['billing.subscription', 'account.overview'],
    needsAccountFindings: true,
  },
  service_status: {
    reads: ['service.status', 'diagnostics.recent_errors'],
    needsAccountFindings: false,
  },
  reported_problem: { reads: ['problems.status', 'service.status'], needsAccountFindings: false },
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
    resume: 'subscription.resume',
  });
