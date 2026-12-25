import 'server-only';

import { NextRequest, NextResponse } from 'next/server';

import {
  OperatorRefundActionSchema,
  type OperatorRefundAction,
} from '@agiworkforce/cloud-contracts';
import { IDEMPOTENCY_KEY_HEADER, assertInboundContract } from '@/lib/api-gateway-policy';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { requireStaffCapability, type StaffAuthResult } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { getClientIp, logSecurityEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { releaseUsageCredits } from '@/lib/services/prepaid-credit-service';
import { isStripeConfigured } from '@/lib/server/payments/stripe-provider';
import {
  refundWithinLimit,
  resolveStaffRefundExposure,
  rethrowRefundRefusal,
} from '@/lib/services/billing-refund-staff';
import {
  type OperatorRefundExposure,
  declineRefundRequest,
  issueOperatorRefund,
  operatorRefundWasMade,
  recordStoreRefund,
  refundedCentsOf,
  listPendingRefundRequests,
  lookupAccountBilling,
} from '@/lib/services/billing-refund-service';

import { actorRoleOf, requireAdminStepUp } from '../staff-actor';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
function requireStripe(): void {
  if (!isStripeConfigured()) {
    throw createError
      .serviceUnavailable('Stripe is not configured in this deployment.')
      .asUserSafe();
  }
}

/** The console's refund action as the shared staff-limit guard reads it; a decline moves no money. */
async function exposureOf(
  auth: StaffAuthResult,
  db: DatabaseAdapter,
  action: OperatorRefundAction,
): Promise<OperatorRefundExposure | null> {
  if (action.action === 'decline' || action.action === 'release_credit_hold') return null;
  if (action.action === 'refund') {
    if (auth.staff.kind !== 'platform_admin') requireStripe();
    return resolveStaffRefundExposure(auth, db, {
      kind: 'charge',
      chargeId: action.chargeId,
      amountCents: action.amountCents,
    });
  }
  return resolveStaffRefundExposure(auth, db, {
    kind: 'request',
    requestId: action.requestId,
    amountCents: action.amountCents,
  });
}

function refundStepUpTarget(action: OperatorRefundAction): string {
  return 'chargeId' in action ? action.chargeId : action.requestId;
}

async function handleGet(request: NextRequest): Promise<NextResponse> {
  const rateLimitResponse = await withRateLimit(request, 'admin-operator');
  if (rateLimitResponse) return rateLimitResponse;
  await requireStaffCapability(request, 'billing.refund_read');

  const query = request.nextUrl.searchParams.get('q')?.trim() ?? '';
  const db = getNeonDb();
  if (!query) {
    return NextResponse.json(
      { pending: await listPendingRefundRequests(db) },
      { headers: NO_STORE },
    );
  }
  if (query.length > 320) throw createError.validation('The lookup is too long.');

  requireStripe();
  try {
    const account = await lookupAccountBilling(db, query);
    if (!account) throw createError.notFound('No account matches that lookup.').asUserSafe();
    return NextResponse.json({ account }, { headers: NO_STORE });
  } catch (error) {
    rethrowRefundRefusal(error);
  }
}

async function handlePost(request: NextRequest): Promise<NextResponse> {
  const csrfResponse = await requireCsrfToken(request);
  if (csrfResponse) return csrfResponse as NextResponse;

  const rateLimitResponse = await withRateLimit(request, 'admin-security');
  if (rateLimitResponse) return rateLimitResponse;

  const auth = await requireStaffCapability(request, 'billing.refund');
  const operatorUserId = auth.userId;
  const actorRole = actorRoleOf(auth);

  const parsed = OperatorRefundActionSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    throw createError.badRequest('Invalid refund action', parsed.error.flatten());
  }
  const action = parsed.data;
  const db = getNeonDb();
  const exposure = await exposureOf(auth, db, action);
  await requireAdminStepUp(auth, request, 'admin.refund', refundStepUpTarget(action));
  const auditContext = {
    userId: operatorUserId,
    eventType: 'admin_action' as const,
    severity: 'high' as const,
    ipAddress: getClientIp(request),
    userAgent: request.headers.get('user-agent') ?? undefined,
    endpoint: '/api/admin/billing-refunds',
  };

  if (action.action === 'release_credit_hold') {
    if (action.userId === operatorUserId) {
      throw createError
        .forbidden('Another member of staff has to clear a hold on your own account.')
        .asUserSafe();
    }
    const details = {
      actorRole,
      targetUserId: action.userId,
      chargeId: action.chargeId,
      reason: action.note,
    };
    await logSecurityEvent(
      { ...auditContext, details: { ...details, action: 'credit_hold_release_requested' } },
      { required: true },
    );
    const creditsPayAgain = await releaseUsageCredits(db, action.userId, action.chargeId);
    await logSecurityEvent({
      ...auditContext,
      details: { ...details, action: 'credit_hold_released', creditsPayAgain },
    });
    return NextResponse.json({ creditsPayAgain }, { headers: NO_STORE });
  }

  if (action.action === 'decline') {
    // What was asked is on record before the decision is written, so a decision
    // that lands cannot be missing its trail.
    await logSecurityEvent(
      {
        ...auditContext,
        details: {
          actorRole,
          action: 'refund_request_decline_requested',
          requestId: action.requestId,
          reason: action.note,
          statutoryOverride: action.statutoryOverride,
        },
      },
      { required: true },
    );
    try {
      const { request: declined, customerNotified } = await declineRefundRequest(db, {
        operatorUserId,
        requestId: action.requestId,
        note: action.note,
        statutoryOverrideReason: action.statutoryOverride,
      });
      await logSecurityEvent({
        ...auditContext,
        details: {
          actorRole,
          action: 'refund_request_declined',
          statusBefore: 'pending',
          statusAfter: declined.status,
          requestId: declined.id,
          targetUserId: declined.userId,
          chargeId: declined.chargeId,
          reason: action.note,
          statutoryOverride: action.statutoryOverride,
          customerNotified,
        },
      });
      return NextResponse.json({ request: declined, customerNotified }, { headers: NO_STORE });
    } catch (error) {
      rethrowRefundRefusal(error);
    }
  }

  if (action.action === 'store_refund') {
    await logSecurityEvent(
      {
        ...auditContext,
        details: {
          actorRole,
          action: 'store_refund_requested',
          requestId: action.requestId,
          amountCents: action.amountCents,
          reason: action.note,
        },
      },
      { required: true },
    );
    try {
      const { request: recorded, customerNotified } = await refundWithinLimit(auth, exposure, () =>
        recordStoreRefund(db, {
          operatorUserId,
          requestId: action.requestId,
          amountCents: action.amountCents,
          note: action.note,
        }),
      );
      await logSecurityEvent({
        ...auditContext,
        details: {
          actorRole,
          action: 'store_refund_recorded',
          statusBefore: 'pending',
          statusAfter: recorded.status,
          requestId: recorded.id,
          targetUserId: recorded.userId,
          chargeId: recorded.chargeId,
          amountCents: recorded.refundAmountCents,
          reason: action.note,
          customerNotified,
        },
      });
      return NextResponse.json({ request: recorded, customerNotified }, { headers: NO_STORE });
    } catch (error) {
      rethrowRefundRefusal(error);
    }
  }

  assertInboundContract(
    { method: request.method, header: (name) => request.headers.get(name) },
    { idempotencyKey: 'required' },
  );
  requireStripe();
  await logSecurityEvent(
    {
      ...auditContext,
      details: {
        actorRole,
        action: 'charge_refund_requested',
        chargeId: action.chargeId,
        amountCents: action.amountCents,
        requestId: action.requestId,
        planEnded: action.endPlan,
        stripeReason: action.stripeReason,
        reason: action.note,
        statutoryOverride: action.statutoryOverride,
      },
    },
    { required: true },
  );
  try {
    // Only a limited actor's reservation depends on knowing whether Stripe made the refund.
    const refundedBeforeCents =
      exposure && !action.requestId ? await refundedCentsOf(action.chargeId) : null;
    const result = await refundWithinLimit(
      auth,
      exposure,
      () =>
        issueOperatorRefund(db, {
          operatorUserId,
          chargeId: action.chargeId,
          amountCents: action.amountCents,
          note: action.note,
          stripeReason: action.stripeReason,
          requestId: action.requestId,
          endPlan: action.endPlan,
          idempotencyKey: request.headers.get(IDEMPOTENCY_KEY_HEADER)?.trim() ?? '',
          statutoryOverrideReason: action.statutoryOverride,
        }),
      {
        refundExists: () =>
          operatorRefundWasMade({
            chargeId: action.chargeId,
            requestId: action.requestId,
            refundedBeforeCents,
          }),
      },
    );
    await logSecurityEvent({
      ...auditContext,
      details: {
        actorRole,
        action: 'charge_refunded',
        statusBefore: action.requestId ? 'pending' : null,
        statusAfter: result.request?.status ?? 'refunded',
        chargeId: action.chargeId,
        refundId: result.refundId,
        amountCents: result.amountCents,
        currency: result.currency,
        targetUserId: result.userId,
        requestId: action.requestId,
        planEnded: result.planEnded,
        stripeReason: action.stripeReason,
        reason: action.note,
        statutoryOverride: action.statutoryOverride,
      },
    });
    return NextResponse.json(result, { headers: NO_STORE });
  } catch (error) {
    rethrowRefundRefusal(error);
  }
}

export const GET = withErrorHandler(handleGet);
export const POST = withErrorHandler(handlePost);
