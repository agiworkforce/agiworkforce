import 'server-only';

import type { SupportAssistantPayload } from '@agiworkforce/cloud-contracts/support';
import { logger } from '@/lib/logger';
import type { SupportToolResult } from '@/lib/support/tools/types';
import type { SupportAssistantTurnContext, SupportTurnIntent } from '../turn-types';
import { COPY } from './copy';
import { lastAssistantMessage } from './human-request';
import { firstNamed, knownInterval, namedInterval, namedPaidPlan } from './plan-choice';
import { MAX_READS_PER_TURN, PROPOSAL_FOR_INTENT } from './plan';
import { asksForPlanCard } from './plan-request';
import {
  chooseRefundPayment,
  listedPayments,
  refundReason,
  whichPaymentQuestion,
} from './refund-choice';

/**
 * What a turn does on the customer's account, planned here and never by the model: the reads,
 * the one resync that needs no confirmation, and the card for an action they asked for.
 */

/** The longest one account read may take. */
export const READ_TIMEOUT_MS = 8_000;

export async function runReads(
  context: SupportAssistantTurnContext,
  reads: readonly string[],
  seq: number,
): Promise<SupportToolResult[]> {
  const tools = context.tools;
  if (!tools) return [];
  const offered = new Set(tools.definitions().map((definition) => definition.name));
  const planned = reads.filter((name) => offered.has(name)).slice(0, MAX_READS_PER_TURN);
  const results = await Promise.all(
    planned.map((name) => invokeBounded(context, name, {}, idempotencyKey(seq, name))),
  );
  return results.filter((result): result is SupportToolResult => result !== null);
}

async function invokeBounded(
  context: SupportAssistantTurnContext,
  name: string,
  input: Record<string, unknown>,
  key: string,
): Promise<SupportToolResult | null> {
  const tools = context.tools;
  if (!tools) return null;
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      tools.invoke(name, input, { idempotencyKey: key }),
      new Promise<null>((resolve) => {
        timer = setTimeout(() => resolve(null), READ_TIMEOUT_MS);
      }),
    ]);
  } catch (error) {
    logger.warn(
      { tool: name, error: error instanceof Error ? error.message : String(error) },
      '[support-turn] tool call failed',
    );
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function idempotencyKey(seq: number, tool: string): string {
  return `turn-${seq}-${tool}`;
}

export interface PreparedAction {
  card: SupportToolResult | null;
  /** What the customer must say before a card can be prepared, asked in our own words. */
  question: string | null;
  /** The question was asked before and is still open, so it names a person who can help. */
  offersPerson: boolean;
}

const NOTHING_PREPARED: PreparedAction = { card: null, question: null, offersPerson: false };

/**
 * A confirmable card, prepared only when the customer's own messages asked for the action and
 * the account checks show it can be done here. The card is the server's; the model only
 * describes it. `said` is the customer's side of this subject, newest first.
 */
export async function prepareProposal(
  context: SupportAssistantTurnContext,
  intent: SupportTurnIntent,
  said: readonly string[],
  checks: readonly SupportToolResult[],
  seq: number,
): Promise<PreparedAction> {
  const tools = context.tools;
  if (!tools) return NOTHING_PREPARED;
  const offered = new Set(tools.definitions().map((definition) => definition.name));

  if (intent === 'cancel' || intent === 'resume') {
    const name = PROPOSAL_FOR_INTENT[intent];
    const subscription = checks.find(
      (check) => check.tool === 'billing.subscription' && check.status === 'succeeded',
    )?.findings;
    if (!name || !offered.has(name) || !subscription) return NOTHING_PREPARED;
    if (!asksForPlanCard(intent, said, context.thread)) return NOTHING_PREPARED;
    const ending = subscription['cancel_at_period_end'] === true;
    if (subscription['changeable_here'] !== true || ending !== (intent === 'resume')) {
      return NOTHING_PREPARED;
    }
    if (!['active', 'trialing'].includes(String(subscription['status']))) return NOTHING_PREPARED;
    const card = okProposal(await invokeBounded(context, name, {}, idempotencyKey(seq, name)));
    return { ...NOTHING_PREPARED, card };
  }

  if (intent === 'refund') {
    const name = 'refund.request';
    const eligibility = checks.find(
      (check) => check.tool === 'refund.eligibility' && check.status === 'succeeded',
    )?.findings;
    const reason = firstNamed(said, refundReason);
    if (!offered.has(name) || !eligibility || !reason) return NOTHING_PREPARED;
    const choice = chooseRefundPayment(eligibility, said, reason, paymentsJustListed(context));
    if (choice.kind === 'none') return NOTHING_PREPARED;
    if (choice.kind === 'ask') {
      const question = whichPaymentQuestion(choice);
      const asked = context.thread.some(
        (message) => message.author === 'ai' && message.body.trim() === question,
      );
      return asked
        ? { card: null, question: COPY.whichPaymentUnclear, offersPerson: true }
        : { ...NOTHING_PREPARED, question };
    }
    const card = okProposal(
      await invokeBounded(
        context,
        name,
        { chargeRef: choice.ref, reason },
        idempotencyKey(seq, `${name}.${choice.ref}`),
      ),
    );
    return { ...NOTHING_PREPARED, card };
  }

  return NOTHING_PREPARED;
}

/** The payments our question before this message named, for "the second one". */
function paymentsJustListed(context: SupportAssistantTurnContext): string[] {
  return listedPayments(lastAssistantMessage(context.thread)?.body ?? '');
}

const RESYNC_SUBSCRIPTION = 'billing.resync_subscription';

/**
 * A paid, unrefunded plan payment on an account that has no active plan is the
 * signature of a payment the webhook never applied. The resync tool fixes
 * exactly that and nothing else: it reads the provider, applies only a paid plan
 * that is the same or higher, never charges or lowers access, and reads the plan
 * back, so it runs without a card. The turn then reports the verified plan, or
 * the tool's refusal with a person offered, never generic advice.
 */
export async function resyncPaidPlan(
  context: SupportAssistantTurnContext,
  checks: readonly SupportToolResult[],
  seq: number,
): Promise<SupportToolResult | null> {
  const tools = context.tools;
  if (
    !tools ||
    !tools.definitions().some((definition) => definition.name === RESYNC_SUBSCRIPTION)
  ) {
    return null;
  }
  const subscription = checks.find(
    (check) => check.tool === 'billing.subscription' && check.status === 'succeeded',
  )?.findings;
  const transactions = checks.find(
    (check) => check.tool === 'billing.transactions' && check.status === 'succeeded',
  )?.findings;
  if (!subscription || !transactions) return null;
  const hasActivePlan =
    subscription['entitled'] === true &&
    ['active', 'trialing'].includes(String(subscription['status']));
  if (hasActivePlan) return null;
  const payments = Array.isArray(transactions['payments']) ? transactions['payments'] : [];
  const paidPlan = payments.some(
    (row) =>
      row['kind'] === 'plan' &&
      row['status'] === 'paid' &&
      (row['refunded'] === null || row['refunded'] === undefined),
  );
  if (!paidPlan) return null;
  return invokeBounded(context, RESYNC_SUBSCRIPTION, {}, idempotencyKey(seq, RESYNC_SUBSCRIPTION));
}

/**
 * An action this turn ran and verified counts as completion evidence, as its
 * stored event would; the event the tool posts is not yet in the thread the
 * turn read.
 */
export function completedActionEvents(
  checks: readonly SupportToolResult[],
): { eventType: string; body: string; payload: unknown; kind: 'event' }[] {
  return checks
    .filter((check) => check.tool === RESYNC_SUBSCRIPTION && check.status === 'succeeded')
    .map((check) => ({
      eventType: 'action_completed',
      body: check.summary,
      kind: 'event' as const,
      payload: { actionId: check.tool, outcome: 'ok', facts: [] },
    }));
}

const PLAN_CHANGE_PREVIEW = 'subscription.plan_change_preview';

/**
 * The price and effect of a plan change the customer named, as a read: an
 * upgrade completes in checkout, so the turn shows the preview and the
 * checkout page, never a card that changes the plan.
 */
export async function previewPlanChange(
  context: SupportAssistantTurnContext,
  said: readonly string[],
  checks: readonly SupportToolResult[],
  seq: number,
): Promise<SupportToolResult | null> {
  const tools = context.tools;
  if (
    !tools ||
    !tools.definitions().some((definition) => definition.name === PLAN_CHANGE_PREVIEW)
  ) {
    return null;
  }
  const subscription = checks.find(
    (check) => check.tool === 'billing.subscription' && check.status === 'succeeded',
  )?.findings;
  if (!subscription) return null;
  const plan = firstNamed(said, namedPaidPlan);
  const interval =
    firstNamed(said, namedInterval) ?? knownInterval(subscription['billing_interval']);
  if (!plan || !interval) return null;
  return invokeBounded(
    context,
    PLAN_CHANGE_PREVIEW,
    { plan, billingInterval: interval },
    idempotencyKey(seq, `${PLAN_CHANGE_PREVIEW}.${plan}.${interval}`),
  );
}

/** The checkout or billing page a successful preview names, as a citation the customer can open. */
export function checkoutCitations(
  checks: readonly SupportToolResult[],
): SupportAssistantPayload['citations'] {
  return checks.flatMap((check) => {
    const url = check.findings['checkout_url'];
    if (check.tool !== PLAN_CHANGE_PREVIEW || check.status !== 'succeeded') return [];
    if (typeof url !== 'string' || !url.startsWith('/') || url.startsWith('//')) return [];
    return [{ id: `checkout:${check.runId}`, title: 'Change your plan', url }];
  });
}

function okProposal(result: SupportToolResult | null): SupportToolResult | null {
  return result && result.status === 'succeeded' && result.proposal ? result : null;
}

/**
 * A cancel or plan change the customer cannot make here, and that no store
 * handles (an organization seat, or a plan support set up by hand), needs a
 * person; the reply offers one whatever the model decided.
 */
export function notChangeableHere(
  intent: SupportTurnIntent,
  checks: readonly SupportToolResult[],
): boolean {
  if (intent !== 'cancel' && intent !== 'plan_change') return false;
  const subscription = checks.find(
    (check) => check.tool === 'billing.subscription' && check.status === 'succeeded',
  )?.findings;
  if (!subscription || subscription['changeable_here'] !== false) return false;
  return ['manual', 'organization_seat'].includes(String(subscription['subscription_source']));
}

/**
 * A cancel or plan change for a subscription that was not bought through the
 * web checkout or an app store (an organization seat, or a plan the support
 * team set up) cannot be made by the customer here, and a model asked to
 * explain it tends to send them to Settings anyway. The turn answers from the
 * check itself and hands the change to a person.
 */
export function managedOutsideCheckout(
  intent: SupportTurnIntent,
  checks: readonly SupportToolResult[],
): string | null {
  if (!notChangeableHere(intent, checks)) return null;
  const subscription = checks.find(
    (check) => check.tool === 'billing.subscription' && check.status === 'succeeded',
  )?.findings;
  const label =
    typeof subscription?.['plan_label'] === 'string' ? subscription['plan_label'] : null;
  const plan = label ? `your ${label} plan` : 'your plan';
  const change = intent === 'cancel' ? 'cancelled' : 'changed';
  return subscription?.['subscription_source'] === 'organization_seat'
    ? `I checked your account: ${plan} comes from your organization, so it can't be ${change} from your own settings. An administrator of your organization can change it, or a person on the support team can help.`
    : `I checked your account: ${plan} was set up by our team rather than bought through checkout or an app store, so it can't be ${change} from Settings. A person on the support team can do it for you.`;
}
