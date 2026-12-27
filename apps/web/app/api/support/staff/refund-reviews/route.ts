import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { actorRoleOf } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { recordListRead } from '@/lib/support/tickets/read-audit';
import { getRefundReviewForTicket } from '@/lib/support/actions/refund-review';
import { listDeskInbox } from '@/lib/support/tickets/desk-store';

import { NO_STORE, requireDeskActor, translateDeskError } from '../desk-http';
import { refundReviewEntry } from './finance-view';
import type { SupportRefundReviewListResponse } from '@agiworkforce/cloud-contracts/support';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Cases waiting on a refund decision. Finance reads these without `tickets.manage`, so
 * each entry carries the money and a header built from the refund request, never the
 * customer's words (D-2026-12-13-13).
 */
async function handleList(request: NextRequest) {
  const auth = await requireDeskActor(request, { write: false, capability: 'billing.refund_read' });
  if (auth instanceof Response) return auth;

  try {
    const db = getNeonDb();
    const page = await listDeskInbox(db, {
      viewerId: auth.userId,
      canSeeEmail: false,
      query: { view: 'refund_review' },
    });
    const reviews = await Promise.all(
      page.cases.map(async (row) => {
        const review = await getRefundReviewForTicket(db, row.ticketId);
        return refundReviewEntry(row, review);
      }),
    );
    const body: SupportRefundReviewListResponse = { reviews };
    await recordListRead({ userId: auth.userId, list: 'refund_reviews' }, () =>
      recordAuditEvent({
        userId: auth.userId,
        eventType: 'data_accessed',
        required: true,
        request,
        detail: {
          resourceType: 'billing_refund_request',
          resourceId: 'support_refund_reviews',
          count: reviews.length,
          status: 'listed',
          actorRole: actorRoleOf(auth),
        },
      }),
    );
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    translateDeskError(error);
  }
}

export const GET = withErrorHandler(handleList);
