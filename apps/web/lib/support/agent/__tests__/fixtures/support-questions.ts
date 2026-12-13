/**
 * The 22 support questions the founder named on 2026-12-13, each with the path
 * the assistant is expected to take and the help article that must ground it.
 *
 * `path` is the turn's planned route, not its wording:
 *   - answer: the help articles answer it; no account read is needed.
 *   - investigate: signed in, the turn reads the named tools before answering.
 *   - ask: signed in, the turn reads the named tools, then asks for the one
 *     detail an action needs (the target plan, the refund reason).
 *   - confirm: the turn ends with a confirmable action card.
 *
 * `tools` are the account reads a signed-in turn must make, and for a confirm
 * path the propose tool too. `docs` are the article ids retrieval must surface in its top results, so a
 * content edit that orphans one of these questions fails the retrieval test.
 */

import type { SupportTurnIntent } from '../../turn-types';

export type SupportQuestionPath = 'answer' | 'investigate' | 'ask' | 'confirm';

export interface SupportQuestionCase {
  id: string;
  intent: SupportTurnIntent;
  question: string;
  path: SupportQuestionPath;
  docs: readonly string[];
  tools: readonly string[];
}

export const SUPPORT_QUESTIONS: readonly SupportQuestionCase[] = Object.freeze([
  {
    id: 'cannot-log-in',
    intent: 'account_access',
    question: 'I cannot log in',
    path: 'answer',
    docs: ['account-security', 'accounts-and-sign-in'],
    tools: [],
  },
  {
    id: 'cannot-reset-password',
    intent: 'account_access',
    question: 'I cannot reset my password',
    path: 'answer',
    docs: ['account-security'],
    tools: [],
  },
  {
    id: 'verification-email-missing',
    intent: 'account_access',
    question: 'My verification email never arrived',
    path: 'answer',
    docs: ['accounts-and-sign-in', 'account-security', 'signing-up'],
    tools: [],
  },
  {
    id: 'paid-but-free',
    intent: 'billing_plan_state',
    question: 'My payment succeeded but my account still shows Free',
    path: 'investigate',
    docs: ['billing-and-plans'],
    tools: ['billing.subscription', 'billing.transactions'],
  },
  {
    id: 'charged-twice',
    intent: 'billing_charge',
    question: 'I was charged twice',
    path: 'investigate',
    docs: ['billing-and-plans'],
    tools: ['billing.transactions'],
  },
  {
    id: 'subscription-expired',
    intent: 'billing_plan_state',
    question: 'My subscription expired unexpectedly',
    path: 'investigate',
    docs: ['billing-and-plans'],
    tools: ['billing.subscription', 'billing.payment_failures'],
  },
  {
    id: 'usage-limit-wrong',
    intent: 'usage_limits',
    question: 'My usage limit is incorrect',
    path: 'investigate',
    docs: ['usage-and-credits'],
    tools: ['usage.limits'],
  },
  {
    id: 'model-unavailable',
    intent: 'model_availability',
    question: 'My model is unavailable',
    path: 'investigate',
    docs: ['troubleshooting', 'models-and-reasoning'],
    tools: ['service.status'],
  },
  {
    id: 'response-stuck',
    intent: 'stuck_response',
    question: 'My response is stuck',
    path: 'answer',
    docs: ['troubleshooting'],
    tools: [],
  },
  {
    id: 'agent-no-tools',
    intent: 'tools',
    question: 'The agent is not executing tools',
    path: 'investigate',
    docs: ['troubleshooting', 'tool-approvals', 'agi-work', 'mcp-connections'],
    tools: ['diagnostics.recent_errors', 'integrations.status'],
  },
  {
    id: 'chrome-extension',
    intent: 'extension',
    question: 'My Chrome extension is not working',
    path: 'answer',
    docs: ['troubleshooting', 'chrome-extension'],
    tools: [],
  },
  {
    id: 'vscode-extension',
    intent: 'extension',
    question: 'My VS Code extension is not connecting',
    path: 'answer',
    docs: ['troubleshooting', 'vscode-extension'],
    tools: [],
  },
  {
    id: 'mobile-crash',
    intent: 'app_crash',
    question: 'My mobile app crashes',
    path: 'answer',
    docs: ['troubleshooting'],
    tools: [],
  },
  {
    id: 'desktop-not-responding',
    intent: 'app_crash',
    question: 'My desktop app is not responding',
    path: 'answer',
    docs: ['troubleshooting'],
    tools: [],
  },
  {
    id: 'integration-stopped',
    intent: 'integrations',
    question: 'My integration stopped working',
    path: 'investigate',
    docs: ['troubleshooting', 'connectors-and-mcp', 'mcp-connections'],
    tools: ['integrations.status'],
  },
  {
    id: 'cannot-upload',
    intent: 'files',
    question: 'I cannot upload a file',
    path: 'answer',
    docs: ['files-and-attachments', 'troubleshooting'],
    tools: [],
  },
  {
    id: 'conversation-disappeared',
    intent: 'missing_conversation',
    question: 'My conversation disappeared',
    path: 'answer',
    docs: ['troubleshooting', 'chat-basics', 'sync-between-devices'],
    tools: [],
  },
  {
    id: 'charged-after-cancel',
    intent: 'billing_charge',
    question: 'I was charged after cancellation',
    path: 'investigate',
    docs: ['billing-and-plans'],
    tools: ['billing.subscription', 'billing.transactions'],
  },
  {
    id: 'upgrade-or-downgrade',
    intent: 'plan_change',
    question: 'I want to upgrade or downgrade',
    path: 'ask',
    docs: ['billing-and-plans'],
    tools: ['billing.subscription'],
  },
  {
    id: 'cancel',
    intent: 'cancel',
    question: 'I want to cancel',
    path: 'confirm',
    docs: ['billing-and-plans'],
    tools: ['billing.subscription', 'subscription.cancel_at_period_end'],
  },
  {
    id: 'refund',
    intent: 'refund',
    question: 'I want a refund',
    path: 'ask',
    docs: ['billing-and-plans'],
    tools: ['refund.eligibility'],
  },
  {
    id: 'delete-account',
    intent: 'account_deletion',
    question: 'I want to delete my account',
    path: 'answer',
    docs: ['delete-your-account'],
    tools: [],
  },
]);
