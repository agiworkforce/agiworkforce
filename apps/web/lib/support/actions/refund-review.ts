import 'server-only';

import type { SupportRefundReviewView } from '@agiworkforce/cloud-contracts/support';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import type { NextRequest } from 'next/server';

import { REFUND_REQUEST_REASON_LABELS, refundingStoreOf } from '@/lib/billing/refund-requests';
import type { StaffAuthResult } from '@/lib/auth-guards';
import { staffActorRole } from '@/features/admin/lib/staff-capabilities';
import { logger } from '@/lib/logger';
import { getClientIp, logSecurityEvent } from '@/lib/security-audit';
import { requireStepUp } from '@/lib/server/step-up-auth';
import { refundDecisionStepUpTarget } from '@/lib/support/tickets/step-up-targets';
import {
  RefundRequestRefusal,
  declineRefundRequest,
  issueOperatorRefund,
  operatorRefundWasMade,
  readRefundRequestForCase,
  recordStoreRefund,
  type RefundReviewRecord,
  type RefundedPlan,
} from '@/lib/services/billing-refund-service';
import { refundWithinLimit, resolveStaffRefundExposure } from '@/lib/services/billing-refund-staff';
import { recordCaseEvent } from '@/lib/support/tickets/case-service';
import { postRefundOutcomeIn } from './refund';

/**
 * Refund review for the support desk (D-2026-12-13-07): a refund the assistant
 * could not settle by policy opens a refund_review case, and Finance (within its
 * per-action limit and daily total) or the CEO approves or declines it here.
 * The same engine and the same staff guard as the console's refund route; every
 * decision needs a fresh step-up bound to the request, writes an audit record
 * before and after, posts the outcome into the customer's conversation and the
 * case history, and is idempotent: a repeated or concurrent submit returns the
 * decision already made.
 */

/** The refund request on a support case, as the refund review screens show it (shared contract). */
export type RefundReviewView = SupportRefundReviewView;

export interface RefundReviewDecisionResult {
  /** refunded: the provider confirmed it; processing: the provider holds it and has not finished; declined. */
  outcome: 'refunded' | 'processing' | 'declined';
  request: RefundReviewView;
  /** True when this submit found the decision already made and changed nothing. */
  replayed: boolean;
}

export type RefundReviewRefusalCode =
  'not_found' | 'already_decided' | 'not_refund_review' | 'amount_changed' | 'provider_refused';

export class RefundReviewRefusal extends Error {
  constructor(
    readonly code: RefundReviewRefusalCode,
    readonly status: 400 | 404 | 409,
    message: string,
  ) {
    super(message);
    this.name = 'RefundReviewRefusal';
  }
}

function toView(ticketId: string, record: RefundReviewRecord): RefundReviewView {
  const { request } = record;
  return {
    requestId: request.id,
    ticketId,
    conversationId: record.link.supportSessionId,
    status: request.status,
    reason: request.reason,
    reasonLabel: REFUND_REQUEST_REASON_LABELS[request.reason],
    details: request.details,
    chargeKind: request.chargeKind,
    chargeAmountCents: request.chargeAmountCents,
    chargeCurrency: request.chargeCurrency,
    chargeCreatedAt: request.chargeCreatedAt,
    assessment: request.assessment,
    assessedRefundCents: request.assessedRefundCents,
    store: refundingStoreOf(record.chargeId),
    billingCountry: request.billingCountry,
    statutory: request.statutory
      ? {
          floorCents: request.statutory.floorCents,
          dueAt: request.statutory.repayment.dueAt,
          daysRemaining: request.statutory.repayment.daysRemaining,
          overdue: request.statutory.repayment.overdue,
        }
      : null,
    provider: {
      refundStatus: record.link.providerRefundStatus,
      failureReason: record.providerFailureReason,
      checkedAt: record.providerRefundCheckedAt,
    },
    requestedVia: record.requestedVia,
    refundAmountCents: request.refundAmountCents,
    decisionNote: request.decisionNote,
    decidedAt: request.decidedAt,
    createdAt: request.createdAt,
  };
}

/** The refund request a case reviews, or null. The caller has checked billing.refund_read. */
export async function getRefundReviewForTicket(
  db: DatabaseAdapter,
  ticketId: string,
): Promise<RefundReviewView | null> {
  const record = await readRefundRequestForCase(db, { ticketId });
  return record ? toView(ticketId, record) : null;
}

function outcomeOf(view: RefundReviewView): RefundReviewDecisionResult['outcome'] | null {
  if (view.status === 'refunded') return 'refunded';
  if (view.status === 'declined') return 'declined';
  if (
    view.provider.refundStatus === 'pending' ||
    view.provider.refundStatus === 'requires_action'
  ) {
    return 'processing';
  }
  return null;
}

export interface DecideRefundReviewInput {
  ticketId: string;
  requestId: string;
  decision: 'approve' | 'decline';
  /** Approve only: null refunds the assessed amount, else the whole refundable balance. */
  amountCents: number | null;
  /** Shown to the customer with the decision. */
  note: string;
  /** Paying less than a 14-day withdrawal's floor, or declining one, needs a reason. */
  statutoryOverride: string | null;
  /**
   * Approve of a plan payment only: also end the plan it paid for at once. The
   * reviewer chooses, as in the console: a duplicate or a past period's charge
   * is refunded without ending a plan that is still paid for.
   */
  endPlan: boolean;
  /** One per open dialog; a retry of the same dialog sends the same key. */
  idempotencyKey: string;
  /** From requireStaffCapability(request, 'billing.refund'). */
  auth: StaffAuthResult;
  request: NextRequest;
}

async function readOrRefuse(db: DatabaseAdapter, ticketId: string, requestId: string) {
  const record = await readRefundRequestForCase(db, { ticketId, requestId });
  if (!record) {
    throw new RefundReviewRefusal('not_found', 404, 'That refund request is not on this case.');
  }
  return record;
}

/**
 * Approve (refund) or decline a refund request on a support case. Throws the
 * step-up and staff-limit refusals unchanged (the error handler maps them) and
 * RefundReviewRefusal for the rest.
 */
export async function decideRefundReview(
  db: DatabaseAdapter,
  input: DecideRefundReviewInput,
): Promise<RefundReviewDecisionResult> {
  const before = await readOrRefuse(db, input.ticketId, input.requestId);
  const beforeView = toView(input.ticketId, before);
  const settled = outcomeOf(beforeView);
  if (beforeView.status !== 'pending' || settled === 'processing') {
    return { outcome: settled ?? 'declined', request: beforeView, replayed: true };
  }

  const auth = input.auth;
  const store = beforeView.store !== null;
  // One amount for the limit and the refund: the Finance limit is reserved on it,
  // so recording or issuing anything else (a store record's charge-amount default)
  // would refund more than was checked.
  const refundCents = input.amountCents ?? beforeView.assessedRefundCents;
  const exposure =
    input.decision === 'approve'
      ? await resolveStaffRefundExposure(auth, db, {
          kind: 'request',
          requestId: input.requestId,
          amountCents: refundCents,
        })
      : null;
  await requireStepUp({
    userId: auth.userId,
    action: 'admin.refund',
    resourceId: refundDecisionStepUpTarget({
      requestId: input.requestId,
      decision: input.decision,
      amountCents: input.amountCents,
    }),
    request: input.request,
    endpoint: input.request.nextUrl.pathname,
  });

  const audit = {
    userId: auth.userId,
    eventType: 'admin_action' as const,
    severity: 'high' as const,
    ipAddress: getClientIp(input.request),
    userAgent: input.request.headers.get('user-agent') ?? undefined,
    endpoint: input.request.nextUrl.pathname,
  };
  const actorRole = staffActorRole(auth.staff);
  await logSecurityEvent(
    {
      ...audit,
      details: {
        actorRole,
        action: 'refund_review_decision_requested',
        requestId: input.requestId,
        ticketId: input.ticketId,
        decision: input.decision,
        amountCents: input.decision === 'approve' ? refundCents : null,
        endPlan: input.endPlan,
        reason: input.note,
        statutoryOverride: input.statutoryOverride,
      },
    },
    { required: true },
  );

  let plan: RefundedPlan = 'unknown';
  try {
    if (input.decision === 'decline') {
      await declineRefundRequest(db, {
        operatorUserId: auth.userId,
        requestId: input.requestId,
        note: input.note,
        statutoryOverrideReason: input.statutoryOverride,
      });
    } else if (store) {
      await refundWithinLimit(auth, exposure, () =>
        recordStoreRefund(db, {
          operatorUserId: auth.userId,
          requestId: input.requestId,
          amountCents: refundCents,
          note: input.note,
        }),
      );
    } else {
      const endPlan = beforeView.chargeKind === 'plan' && input.endPlan;
      const receipt = await refundWithinLimit(
        auth,
        exposure,
        () =>
          issueOperatorRefund(db, {
            operatorUserId: auth.userId,
            chargeId: before.chargeId,
            amountCents: refundCents,
            note: input.note,
            stripeReason: 'requested_by_customer',
            requestId: input.requestId,
            endPlan,
            idempotencyKey: input.idempotencyKey,
            statutoryOverrideReason: input.statutoryOverride,
          }),
        {
          refundExists: () =>
            operatorRefundWasMade({
              chargeId: before.chargeId,
              requestId: input.requestId,
              refundedBeforeCents: null,
            }),
        },
      );
      plan = receipt.planEnded ? 'ended' : endPlan ? 'unknown' : 'kept';
    }
  } catch (error) {
    // Lost a race with another reviewer, or the engine refused: report what stands now.
    const now = toView(input.ticketId, await readOrRefuse(db, input.ticketId, input.requestId));
    const outcome = outcomeOf(now);
    if (outcome && now.status !== 'pending') {
      return { outcome, request: now, replayed: true };
    }
    if (error instanceof RefundRequestRefusal) {
      throw new RefundReviewRefusal(
        error.status === 404
          ? 'not_found'
          : error.status === 400
            ? 'amount_changed'
            : 'provider_refused',
        error.status,
        error.message,
      );
    }
    throw error;
  }

  const after = await readOrRefuse(db, input.ticketId, input.requestId);
  const view = toView(input.ticketId, after);
  const outcome = outcomeOf(view) ?? 'processing';
  await postDecision(db, input, auth.userId, after, view, outcome, plan);
  await logSecurityEvent({
    ...audit,
    details: {
      actorRole,
      action: 'refund_review_decided',
      requestId: input.requestId,
      ticketId: input.ticketId,
      statusBefore: 'pending',
      statusAfter: view.status,
      outcome,
      amountCents: view.refundAmountCents,
      currency: view.chargeCurrency,
      targetUserId: after.link.userId,
      reason: input.note,
      statutoryOverride: input.statutoryOverride,
    },
  });
  return { outcome, request: view, replayed: false };
}

async function postDecision(
  db: DatabaseAdapter,
  input: DecideRefundReviewInput,
  staffUserId: string,
  record: RefundReviewRecord,
  view: RefundReviewView,
  outcome: RefundReviewDecisionResult['outcome'],
  plan: RefundedPlan,
): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      if (record.link.supportSessionId) {
        await postRefundOutcomeIn(tx, {
          conversationId: record.link.supportSessionId,
          customerUserId: record.link.userId,
          request: record.request,
          settlement:
            outcome === 'refunded'
              ? 'refunded'
              : outcome === 'processing'
                ? 'provider_pending'
                : 'existing',
          plan,
          openReview: false,
          issue: '',
          actor: 'system',
          notify: true,
        });
      }
      await recordCaseEvent(
        tx,
        input.ticketId,
        { kind: 'staff', userId: staffUserId },
        'refund_decided',
        {
          requestId: input.requestId,
          decision: outcome,
          amountCents: view.refundAmountCents,
          currency: view.chargeCurrency,
        },
      );
    });
  } catch (error) {
    // The decision stands at the provider and in the request; only its conversation and case lines failed.
    logger.error(
      { error, requestId: input.requestId, ticketId: input.ticketId },
      'A refund review decision could not be posted to its conversation or case',
    );
  }
}
