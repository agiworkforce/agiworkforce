import 'server-only';

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';

import { OPERATOR_REFUND_STRIPE_REASONS } from '@/lib/billing/refund-requests';
import { IDEMPOTENCY_KEY_HEADER, assertInboundContract } from '@/lib/api-gateway-policy';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { MICROUSD_PER_USD } from '@agiworkforce/types';

import { requireStaffCapability, type StaffAuthResult } from '@/lib/auth-guards';
import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { withRateLimit } from '@/lib/rate-limit';
import { getClientIp, logSecurityEvent } from '@/lib/security-audit';
import { runReservedWrite } from '@/features/admin/services/operator-counted-write';
import { getNeonDb } from '@/lib/server/neon-db';
import { assertTargetIsNotStaff, assertWithinAmountLimit } from '@/lib/server/staff-limits';
import { isStripeConfigured } from '@/lib/server/payments/stripe-provider';
import {
  RefundRequestRefusal,
  resolveOperatorRefundExposure,
  type OperatorRefundExposure,
  declineRefundRequest,
  issueOperatorRefund,
  recordStoreRefund,
  listPendingRefundRequests,
  lookupAccountBilling,
} from '@/lib/services/billing-refund-service';

import { actorRoleOf, limitedActorOf, requireAdminStepUp } from '../staff-actor';

const NO_STORE = { 'Cache-Control': 'private, no-store' };
const MICROUSD_PER_CENT = MICROUSD_PER_USD / 100;
const REFUND_LIMIT_CURRENCY = 'usd';
const NEEDS_THE_CEO = 'This refund needs the CEO.';
const Note = z.string().trim().min(1).max(1_000);
const StatutoryOverride = Note.nullable().default(null);

const OperatorRefundActionSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('refund'),
      chargeId: z
        .string()
        .trim()
        .regex(/^(ch|py)_[A-Za-z0-9]{8,}$/),
      amountCents: z.number().int().positive().nullable(),
      note: Note,
      stripeReason: z.enum(OPERATOR_REFUND_STRIPE_REASONS),
      requestId: z.string().uuid().nullable(),
      endPlan: z.boolean(),
      statutoryOverride: StatutoryOverride,
    })
    .strict(),
  z
    .object({
      action: z.literal('store_refund'),
      requestId: z.string().uuid(),
      amountCents: z.number().int().positive().nullable(),
      note: Note,
    })
    .strict(),
  z
    .object({
      action: z.literal('decline'),
      requestId: z.string().uuid(),
      note: Note,
      statutoryOverride: StatutoryOverride,
    })
    .strict(),
]);

function requireStripe(): void {
  if (!isStripeConfigured()) {
    throw createError
      .serviceUnavailable('Stripe is not configured in this deployment.')
      .asUserSafe();
  }
}

function rethrowRefusal(error: unknown): never {
  if (error instanceof RefundRequestRefusal) {
    if (error.status === 404) throw createError.notFound(error.message).asUserSafe();
    if (error.status === 409) throw createError.conflict(error.message).asUserSafe();
    throw createError.validation(error.message);
  }
  throw error;
}

/**
 * What a staff role may refund is a dollar limit per action and a daily total.
 * The amount and the account a request would pay are read from the payment, never
 * taken from the client: an omitted amount is the whole refundable balance, and a
 * payment in another currency has no dollar value to compare, so both go to the
 * CEO, as does a payment no account owns, since no one can then be shown not to
 * be the actor or a colleague. Nothing is counted here; `refundWithinLimit`
 * reserves the amount once the proof has been given.
 */
async function resolveStaffRefundExposure(
  auth: StaffAuthResult,
  db: DatabaseAdapter,
  action: z.infer<typeof OperatorRefundActionSchema>,
): Promise<OperatorRefundExposure | null> {
  if (auth.staff.kind === 'platform_admin' || action.action === 'decline') return null;

  let exposure: OperatorRefundExposure;
  try {
    if (action.action === 'refund') {
      requireStripe();
      exposure = await resolveOperatorRefundExposure(db, {
        kind: 'charge',
        chargeId: action.chargeId,
        amountCents: action.amountCents,
      });
    } else {
      exposure = await resolveOperatorRefundExposure(db, {
        kind: 'request',
        requestId: action.requestId,
        amountCents: action.amountCents,
      });
    }
  } catch (error) {
    rethrowRefusal(error);
  }

  if (exposure.currency.toLowerCase() !== REFUND_LIMIT_CURRENCY || !exposure.targetUserId) {
    throw createError.forbidden(NEEDS_THE_CEO).asUserSafe();
  }
  await assertTargetIsNotStaff(limitedActorOf(auth), exposure.targetUserId, db);
  // Nothing left to refund is not an amount: the billing service refuses it with its own reason.
  if (Number.isSafeInteger(exposure.minorUnits) && exposure.minorUnits > 0) {
    await assertWithinAmountLimit(
      {
        actor: limitedActorOf(auth),
        action: 'refund',
        quantity: exposure.minorUnits * MICROUSD_PER_CENT,
      },
      db,
    );
  }
  return exposure;
}

/**
 * Runs the refund after reserving its amount against the role's limits. The
 * reservation is given back if the refund fails, and a refund the service
 * refuses (already refunded, no longer pending) is a failure, so a retry never
 * counts twice. Nothing left to refund is not counted; the service refuses it.
 */
async function refundWithinLimit<T>(
  auth: StaffAuthResult,
  exposure: OperatorRefundExposure | null,
  work: () => Promise<T>,
): Promise<T> {
  if (!exposure || !Number.isSafeInteger(exposure.minorUnits) || exposure.minorUnits <= 0) {
    return work();
  }
  const { value } = await runReservedWrite(
    {
      actor: limitedActorOf(auth),
      action: 'refund',
      quantity: exposure.minorUnits * MICROUSD_PER_CENT,
    },
    work,
  );
  return value;
}

function refundStepUpTarget(action: z.infer<typeof OperatorRefundActionSchema>): string {
  return action.action === 'refund' ? action.chargeId : action.requestId;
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
    rethrowRefusal(error);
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
  const exposure = await resolveStaffRefundExposure(auth, db, action);
  await requireAdminStepUp(auth, request, 'admin.refund', refundStepUpTarget(action));
  const auditContext = {
    userId: operatorUserId,
    eventType: 'admin_action' as const,
    severity: 'high' as const,
    ipAddress: getClientIp(request),
    userAgent: request.headers.get('user-agent') ?? undefined,
    endpoint: '/api/admin/billing-refunds',
  };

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
      rethrowRefusal(error);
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
      rethrowRefusal(error);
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
    const result = await refundWithinLimit(auth, exposure, () =>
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
    rethrowRefusal(error);
  }
}

export const GET = withErrorHandler(handleGet);
export const POST = withErrorHandler(handlePost);
