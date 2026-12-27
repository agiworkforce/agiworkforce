import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { SupportReviewListQuerySchema } from '@agiworkforce/cloud-contracts/support';

import { actorRoleOf } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { recordAuditEvent } from '@/lib/security-audit';
import { getNeonDb } from '@/lib/server/neon-db';
import { rethrowSupportError } from '@/lib/support/conversation/errors';
import { listReviewItems } from '@/lib/support/conversation/review';
import { recordListRead } from '@/lib/support/tickets/read-audit';

import { NO_STORE, requireDeskActor } from '../desk-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The queue of unsuccessful conversations for staff review (Support reads, the CEO too). */
async function handleList(request: NextRequest) {
  const auth = await requireDeskActor(request, { write: false, capability: 'tickets.manage' });
  if (auth instanceof Response) return auth;

  const parsed = SupportReviewListQuerySchema.safeParse(
    Object.fromEntries(request.nextUrl.searchParams.entries()),
  );
  if (!parsed.success) throw createError.validation('Invalid review filters', parsed.error);
  try {
    const page = await listReviewItems(getNeonDb(), parsed.data);
    // Items quote what the customer asked, so the list is a read of customer text,
    // recorded like the desk lists.
    const list = `review:${parsed.data.status}`;
    await recordListRead({ userId: auth.userId, list, query: parsed.data }, () =>
      recordAuditEvent({
        userId: auth.userId,
        eventType: 'data_accessed',
        required: true,
        request,
        detail: {
          resourceType: 'support_conversation',
          resourceId: list,
          count: page.items.length,
          status: 'listed',
          actorRole: actorRoleOf(auth),
        },
      }),
    );
    return NextResponse.json(page, { headers: NO_STORE });
  } catch (error) {
    rethrowSupportError(error);
  }
}

export const GET = withErrorHandler(handleList);
