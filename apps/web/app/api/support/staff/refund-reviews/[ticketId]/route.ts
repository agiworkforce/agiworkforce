import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { actorRoleOf } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { getRefundReviewForTicket } from '@/lib/support/actions/refund-review';
import { readDeskCase } from '@/lib/support/tickets/desk-store';

import {
  NO_STORE,
  requireDeskActor,
  ticketIdFrom,
  translateDeskError,
  type TicketRouteContext,
} from '../../desk-http';
import type { SupportRefundReviewEntry } from '@agiworkforce/cloud-contracts/support';
import { refundReviewEntry } from '../finance-view';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function handleRead(request: NextRequest, context: TicketRouteContext) {
  const auth = await requireDeskActor(request, { write: false, capability: 'billing.refund_read' });
  if (auth instanceof Response) return auth;
  const ticketId = await ticketIdFrom(context);

  try {
    const db = getNeonDb();
    const [deskCase, review] = await Promise.all([
      readDeskCase(db, ticketId, false),
      getRefundReviewForTicket(db, ticketId),
    ]);
    if (!deskCase || !review) throw createError.notFound('No refund review on this case');
    const { handover: _handover, diagnostics: _diagnostics, ...row } = deskCase;
    const body: SupportRefundReviewEntry = refundReviewEntry(row, review);
    await recordAuditEvent({
      userId: auth.userId,
      eventType: 'data_accessed',
      required: true,
      request,
      detail: {
        resourceType: 'billing_refund_request',
        resourceId: review.requestId,
        targetUserId: row.customer.userId ?? undefined,
        status: 'read',
        actorRole: actorRoleOf(auth),
      },
    });
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    translateDeskError(error);
  }
}

export const GET = withErrorHandler(handleRead);
