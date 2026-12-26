import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type {
  SupportActionFact,
  SupportCaseHandover,
  SupportRefundUpdateState,
} from '@agiworkforce/cloud-contracts/support';
import { z } from 'zod';

import {
  REFUND_REQUEST_REASONS,
  REFUND_REQUEST_REASON_LABELS,
  formatPaymentAmount,
  type RefundRequestView,
} from '@/lib/billing/refund-requests';
import { logger } from '@/lib/logger';
import {
  RefundRequestRefusal,
  fileRefundRequest,
  findRefundRequestForCharge,
  previewRefundAssessment,
  refreshRefundRequestFromProvider,
  type FiledRefundRequest,
  type ProviderRefundReconciliation,
  type RefundedPlan,
  type RefundSettlement,
} from '@/lib/services/billing-refund-service';
import { appendConversationEvent } from '@/lib/support/conversation';
import { queueSupportNotification } from '@/lib/support/notifications/outbox';
import { openOrReopenCase } from '@/lib/support/tickets/case-service';
import { readSubjectBilling } from '@/lib/support/tools/read/billing';
import { recordCustomerActionRun } from '@/lib/support/tools/recorder';
import type {
  ConversationActionContext,
  ConversationActionResult,
  ConversationActionSpec,
  PreparedConversationAction,
} from './conversation-actions';
import { SupportActionRefusal } from './types';

export const RefundRequestParamsSchema = z
  .object({
    chargeId: z.string().regex(/^(ch|py)_[A-Za-z0-9]{8,}$/),
    reason: z.enum(REFUND_REQUEST_REASONS),
    details: z.string().trim().max(2_000).nullable(),
  })
  .strict();
export type RefundRequestParams = z.infer<typeof RefundRequestParamsSchema>;

const BANK_TIMING = 'Your bank usually shows a refund within 5 to 10 business days.';

export function formatChargeDate(date: Date | string): string {
  return new Date(date).toLocaleDateString('en-US', {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
}

function kindLabel(kind: 'plan' | 'top_up'): string {
  return kind === 'plan' ? 'Plan payment' : 'Credit purchase';
}

/** Turns the engine's refusal (not yours, disputed, already refunded) into the action's. */
function refusalOf(error: unknown): never {
  if (error instanceof RefundRequestRefusal) {
    throw new SupportActionRefusal(
      error.status === 404 ? 'SUPPORT_ACTION_TARGET_NOT_FOUND' : 'SUPPORT_ACTION_UNAVAILABLE',
      error.status === 404 ? 404 : 409,
      error.message,
    );
  }
  throw error;
}

async function customerOf(db: DatabaseAdapter, userId: string): Promise<string> {
  const billing = await readSubjectBilling(db, userId);
  if (!billing.customerId) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_TARGET_NOT_FOUND',
      404,
      'There are no web payments on this account to refund.',
    );
  }
  return billing.customerId;
}

export function existingRequestMessage(request: RefundRequestView): string {
  const amount = formatPaymentAmount(request.chargeAmountCents, request.chargeCurrency);
  switch (request.status) {
    case 'refunded':
      return `The ${amount} payment of ${formatChargeDate(request.chargeCreatedAt)} was already refunded${
        request.refundAmountCents !== null
          ? ` (${formatPaymentAmount(request.refundAmountCents, request.chargeCurrency)})`
          : ''
      }.`;
    case 'declined':
      return `A refund request for the ${amount} payment of ${formatChargeDate(request.chargeCreatedAt)} was declined${
        request.decisionNote ? `: ${request.decisionNote}` : '.'
      }`;
    default:
      return `A refund request for the ${amount} payment of ${formatChargeDate(request.chargeCreatedAt)} is already open, so it was not filed twice.`;
  }
}

async function prepareRefund(
  context: ConversationActionContext,
  params: RefundRequestParams,
): Promise<PreparedConversationAction> {
  const customerId = await customerOf(context.db, context.userId);
  const existing = await findRefundRequestForCharge(context.db, context.userId, params.chargeId);
  if (existing) {
    throw new SupportActionRefusal(
      'SUPPORT_ACTION_UNAVAILABLE',
      409,
      existingRequestMessage(existing),
    );
  }
  const assessed = await previewRefundAssessment({
    db: context.db,
    userId: context.userId,
    customerId,
    chargeId: params.chargeId,
    reason: params.reason,
    now: context.now,
  }).catch(refusalOf);

  const { charge, decision } = assessed;
  const kind = charge.kind === 'top_up' ? 'top_up' : 'plan';
  const currency = charge.amount.currency.toLowerCase();
  const paid = formatPaymentAmount(charge.amount.minorUnits, currency);
  const automatic = decision.assessment !== 'needs_review' && (decision.refundCents ?? 0) > 0;
  const amount = decision.refundCents;
  // How much of the payment this refund is, said exactly: the whole payment, what is
  // left of it after an earlier refund, or a part of it.
  const share =
    amount === null
      ? ''
      : amount >= charge.amount.minorUnits
        ? ' (the whole payment)'
        : amount >= charge.amount.minorUnits - charge.refundedMinorUnits
          ? ` (what is left of the payment; ${formatPaymentAmount(charge.refundedMinorUnits, currency)} was already refunded)`
          : ' (part of the payment)';

  const facts: SupportActionFact[] = [
    {
      label: 'Payment',
      value: `${kindLabel(kind)} of ${paid} on ${formatChargeDate(charge.createdAt)}`,
    },
    { label: 'Reason', value: REFUND_REQUEST_REASON_LABELS[params.reason] },
    automatic && amount !== null
      ? {
          label: 'Refund',
          value: `${formatPaymentAmount(amount, currency)}${share} to the card you paid with`,
        }
      : {
          label: 'Refund',
          value:
            amount !== null && amount > 0
              ? `At least ${formatPaymentAmount(amount, currency)}, decided by our billing team`
              : 'Decided by our billing team',
        },
    {
      label: 'What happens next',
      value: automatic
        ? `Refunded as soon as you confirm. ${BANK_TIMING}`
        : 'Our billing team reviews it and the decision is posted in this conversation.',
    },
  ];
  const effects = [
    automatic
      ? 'The refund is sent to the payment provider right away and cannot be undone.'
      : 'Your request is filed for our billing team; nothing is refunded until they decide.',
    kind === 'plan'
      ? automatic
        ? 'When this plan payment is refunded, the plan it paid for ends at once and the account returns to Free.'
        : 'If our billing team refunds this plan payment, they also decide whether the plan it paid for ends, and tell you here.'
      : 'When this purchase is refunded, its unspent credits leave your balance.',
    'This is a refund. To stop future renewals without a refund, cancel at the period end instead.',
  ];
  return {
    summary: automatic
      ? `Refund ${formatPaymentAmount(amount ?? 0, currency)} of your ${paid} ${kind === 'plan' ? 'plan payment' : 'credit purchase'}.`
      : `File a refund request for your ${paid} ${kind === 'plan' ? 'plan payment' : 'credit purchase'} for review.`,
    effects,
    facts,
    reversible: false,
    expectation: {
      chargeId: charge.reference,
      outcome: automatic ? 'automatic' : 'review',
      amountCents: amount,
      currency,
      kind,
    },
  };
}

function updateStateOf(
  settlement: RefundSettlement,
  request: RefundRequestView,
): SupportRefundUpdateState {
  if (settlement === 'refunded' || request.status === 'refunded') return 'refunded';
  if (request.status === 'declined') return 'declined';
  if (settlement === 'provider_pending') return 'pending';
  return 'in_review';
}

/** A plan is said to have ended only when the provider ended it: a kept one goes on being charged. */
const PLAN_AFTER_REFUND: Readonly<Record<RefundedPlan, string>> = {
  ended: ' The plan this paid for has ended.',
  kept: ' The refund did not end your plan. You can see in Settings, Billing whether it renews.',
  unknown: ' You can see in Settings, Billing whether your plan has ended.',
};

function refundUpdateText(
  state: SupportRefundUpdateState,
  request: RefundRequestView,
  settlement: RefundSettlement,
  plan: RefundedPlan,
): string {
  const paid = formatPaymentAmount(request.chargeAmountCents, request.chargeCurrency);
  const refunded =
    request.refundAmountCents !== null
      ? formatPaymentAmount(request.refundAmountCents, request.chargeCurrency)
      : null;
  switch (state) {
    case 'refunded':
      return `Refunded ${refunded ?? paid} to the card you paid with. ${BANK_TIMING}${
        request.chargeKind === 'plan' ? PLAN_AFTER_REFUND[plan] : ''
      }`;
    case 'pending':
      return `The refund of your ${paid} payment was sent to the payment provider, which is still processing it. Its result will be posted here.`;
    case 'declined':
      return existingRequestMessage(request);
    default:
      return settlement === 'failed' || settlement === 'provider_rejected'
        ? `Your refund request for the ${paid} payment is filed. The payment provider did not complete it automatically, so our billing team will finish it; the result will be posted here.`
        : `Your refund request for the ${paid} payment of ${formatChargeDate(request.chargeCreatedAt)} is filed. Our billing team decides it, and the decision will be posted here.`;
  }
}

function refundUpdateFacts(request: RefundRequestView): SupportActionFact[] {
  return [
    {
      label: 'Payment',
      value: `${kindLabel(request.chargeKind)} of ${formatPaymentAmount(request.chargeAmountCents, request.chargeCurrency)} on ${formatChargeDate(request.chargeCreatedAt)}`,
    },
    { label: 'Reason', value: REFUND_REQUEST_REASON_LABELS[request.reason] },
    ...(request.refundAmountCents !== null
      ? [
          {
            label: 'Refunded',
            value: formatPaymentAmount(request.refundAmountCents, request.chargeCurrency),
          },
        ]
      : []),
  ];
}

async function currentTicketId(
  db: DatabaseAdapter,
  conversationId: string,
): Promise<string | null> {
  const [row] = await db.query<{ id: string }>(
    'select id from public.support_tickets where handoff_session_id = $1 limit 1',
    [conversationId],
  );
  return row?.id ?? null;
}

/**
 * Posts the refund's state in the conversation and, when a person must decide,
 * opens (or reopens) the conversation's case as a refund review and links the
 * request to it. One transaction, so the event and the case agree.
 */
export interface RefundOutcomeInput {
  conversationId: string;
  customerUserId: string | null;
  request: RefundRequestView;
  settlement: RefundSettlement;
  plan: RefundedPlan;
  openReview: boolean;
  issue: string;
  /** Overrides the state worked out from the settlement (a provider report). */
  state?: SupportRefundUpdateState;
  body?: string;
  actor?: 'customer' | 'system';
  /**
   * Also queue the customer's email that there is an update (a decision or a
   * provider report reached them away from the conversation). Not for an outcome
   * the customer is watching happen in the conversation.
   */
  notify?: boolean;
}

export async function postRefundOutcome(
  db: DatabaseAdapter,
  input: RefundOutcomeInput,
): Promise<{ state: SupportRefundUpdateState; ticketId: string | null }> {
  return db.transaction((tx) => postRefundOutcomeIn(tx, input));
}

/** As `postRefundOutcome`, inside a transaction the caller holds. */
export async function postRefundOutcomeIn(
  tx: DatabaseAdapter,
  input: RefundOutcomeInput,
): Promise<{ state: SupportRefundUpdateState; ticketId: string | null }> {
  const state = input.state ?? updateStateOf(input.settlement, input.request);
  const [posted] = await tx.query<{ seq: string }>(
    `select seq from public.support_handoff_messages
        where session_id = $1 and event_type = 'refund_update'
          and payload->>'refundRequestId' = $2 and payload->>'state' = $3
        limit 1`,
    [input.conversationId, input.request.id, state],
  );
  if (!posted)
    await appendConversationEvent(tx, {
      conversationId: input.conversationId,
      eventType: 'refund_update',
      body: input.body ?? refundUpdateText(state, input.request, input.settlement, input.plan),
      payload: {
        refundRequestId: input.request.id,
        state,
        amountCents: input.request.refundAmountCents ?? input.request.assessedRefundCents,
        currency: input.request.chargeCurrency,
        facts: refundUpdateFacts(input.request),
      },
    });
  let ticketId = await currentTicketId(tx, input.conversationId);
  if (input.openReview) {
    const handover: SupportCaseHandover = {
      issue: input.issue.slice(0, 2_000),
      findings: refundUpdateFacts(input.request),
      stepsTried: [],
      actionsTaken: ['Refund request filed by the customer through the support assistant'],
      references: { refundRequestId: input.request.id },
    };
    const opened = await openOrReopenCase(tx, {
      conversationId: input.conversationId,
      escalationReason: 'refund_review',
      category: 'refund',
      handover,
      actor:
        input.actor === 'system'
          ? { kind: 'system' }
          : { kind: 'customer', userId: input.customerUserId },
    });
    ticketId = opened.ticketId;
    await tx.query(
      `update public.billing_refund_requests
            set support_ticket_id = $2, updated_at = now()
          where id = $1 and support_ticket_id is distinct from $2`,
      [input.request.id, ticketId],
    );
  }
  if (input.notify) {
    // One email per request per state; it says only that there is an update and links here.
    await queueSupportNotification(tx, {
      conversationId: input.conversationId,
      ticketId,
      eventType: 'refund_update',
      dedupeKey: `refund_update:${input.request.id}:${state}`,
    });
  }
  return { state, ticketId };
}

/**
 * A filing that could not finish its settlement (the provider call or the plan
 * cancellation failed after Stripe may already have refunded) is read back from
 * Stripe before the customer is told anything: a refund Stripe holds is recorded
 * (ending the plan as the refund says), so the customer hears what happened
 * rather than "in review". Anything else stands as filed.
 */
async function verifiedWithProvider(
  db: DatabaseAdapter,
  filed: FiledRefundRequest,
): Promise<FiledRefundRequest> {
  if (filed.settlement !== 'failed' || filed.request.status !== 'pending') return filed;
  try {
    const reconciled = await refreshRefundRequestFromProvider(db, filed.request.id);
    if (!reconciled) return filed;
    const status = reconciled.link.providerRefundStatus;
    return {
      request: reconciled.request,
      created: filed.created,
      settlement:
        reconciled.request.status === 'refunded'
          ? 'refunded'
          : status === 'pending' || status === 'requires_action'
            ? 'provider_pending'
            : filed.settlement,
      providerRefundStatus: status,
      plan: reconciled.plan,
    };
  } catch (error) {
    logger.warn(
      { error, requestId: filed.request.id },
      'A refund could not be read back from the provider',
    );
    return filed;
  }
}

async function executeRefund(
  context: ConversationActionContext & { proposalId: string },
  params: RefundRequestParams,
  prepared: PreparedConversationAction,
): Promise<ConversationActionResult> {
  const customerId = await customerOf(context.db, context.userId);
  const ticketId = await currentTicketId(context.db, context.conversationId);
  const filing = await fileRefundRequest({
    db: context.db,
    userId: context.userId,
    customerId,
    chargeId: params.chargeId,
    reason: params.reason,
    details: params.details,
    origin: {
      requestedVia: 'support_assistant',
      supportSessionId: context.conversationId,
      supportTicketId: ticketId,
    },
    expect: {
      outcome: prepared.expectation['outcome'] === 'automatic' ? 'automatic' : 'review',
      amountCents:
        typeof prepared.expectation['amountCents'] === 'number'
          ? prepared.expectation['amountCents']
          : null,
    },
    now: context.now,
  }).catch(refusalOf);
  const filed = await verifiedWithProvider(context.db, filing);

  const needsPerson =
    filed.request.status === 'pending' &&
    (filed.settlement === 'review' ||
      filed.settlement === 'provider_rejected' ||
      filed.settlement === 'failed' ||
      (filed.settlement === 'existing' && filed.request.assessment === 'needs_review'));
  let posted: { state: SupportRefundUpdateState; ticketId: string | null } | null = null;
  try {
    posted = await postRefundOutcome(context.db, {
      conversationId: context.conversationId,
      customerUserId: context.userId,
      request: filed.request,
      settlement: filed.settlement,
      plan: filed.plan,
      openReview: needsPerson,
      issue: `Refund requested for a ${kindLabel(filed.request.chargeKind).toLowerCase()} (${REFUND_REQUEST_REASON_LABELS[params.reason]}).${params.details ? ` Customer's words: ${params.details}` : ''}`,
    });
  } catch (error) {
    // The refund itself stands; only its conversation record failed. Logged for the desk to see.
    logger.error(
      { error, conversationId: context.conversationId, requestId: filed.request.id },
      'Refund outcome could not be posted to the support conversation',
    );
  }
  const state = posted?.state ?? updateStateOf(filed.settlement, filed.request);
  await recordCustomerActionRun(context.db, {
    conversationId: context.conversationId,
    ticketId: posted?.ticketId ?? ticketId,
    customerUserId: context.userId,
    tool: 'refund.request',
    status: 'succeeded',
    summary: `Refund request ${filed.created ? 'filed' : 'found'}: ${state}${
      filed.providerRefundStatus ? ` (provider status ${filed.providerRefundStatus})` : ''
    }.`,
    findings: {
      refund_request_id: filed.request.id,
      state,
      settlement: filed.settlement,
      assessment: filed.request.assessment,
      provider_refund_status: filed.providerRefundStatus,
      refunded: filed.request.refundAmountCents
        ? formatPaymentAmount(filed.request.refundAmountCents, filed.request.chargeCurrency)
        : null,
      card_outcome: String(prepared.expectation['outcome']),
    },
    errorCode: null,
    idempotencyKey: `confirm:${context.proposalId}`,
  });
  return {
    outcome: 'ok',
    message: refundUpdateText(state, filed.request, filed.settlement, filed.plan),
    facts: refundUpdateFacts(filed.request),
  };
}

export const requestRefundAction: ConversationActionSpec<RefundRequestParams> = {
  id: 'request_refund',
  title: 'Request a refund',
  params: RefundRequestParamsSchema,
  prepare: prepareRefund,
  execute: executeRefund,
};

/**
 * Tells the conversation a request came from what the payment provider now
 * reports (a webhook or a read-back): the refund completed, or it failed and a
 * person must finish it, which opens the refund review. A request filed outside
 * a conversation posts nothing. Each state is posted once per request.
 */
export async function postProviderRefundUpdateIn(
  tx: DatabaseAdapter,
  reconciliation: ProviderRefundReconciliation,
): Promise<void> {
  const { link, request, change } = reconciliation;
  if (!link.supportSessionId) return;
  const failed = change === 'reopened' || change === 'failed_while_pending';
  const state: SupportRefundUpdateState | null =
    change === 'refunded'
      ? 'refunded'
      : failed
        ? 'failed'
        : link.providerRefundStatus === 'pending' || link.providerRefundStatus === 'requires_action'
          ? 'pending'
          : null;
  if (!state) return;
  const paid = formatPaymentAmount(request.chargeAmountCents, request.chargeCurrency);
  await postRefundOutcomeIn(tx, {
    conversationId: link.supportSessionId,
    customerUserId: link.userId,
    request,
    settlement: change === 'refunded' ? 'refunded' : 'provider_pending',
    plan: reconciliation.plan,
    state,
    ...(failed
      ? {
          body: `The payment provider could not complete the refund of your ${paid} payment, so no money has moved. Our billing team will finish it, and the result will be posted here.`,
        }
      : {}),
    openReview: failed,
    notify: true,
    issue: `The provider reported the refund for a ${kindLabel(request.chargeKind).toLowerCase()} as failed; the request is pending again and needs a person.`,
    actor: 'system',
  });
}
