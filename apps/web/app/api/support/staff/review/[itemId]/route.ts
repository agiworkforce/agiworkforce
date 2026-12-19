import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import {
  SupportReviewDecisionSchema,
  type SupportReviewDecisionResponse,
} from '@agiworkforce/cloud-contracts/support';

import { auditStaffChange, field } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { readJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';
import { rethrowSupportError } from '@/lib/support/conversation/errors';
import { markReviewItemReviewed } from '@/lib/support/conversation/review';

import { NO_STORE, requireDeskActor } from '../../desk-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ItemRouteContext = { params: Promise<{ itemId: string }> };

const ItemIdSchema = z.string().uuid();

/**
 * Marks a review item reviewed, with an optional note. Audited; not
 * consequential for a customer (nothing they see changes), so no step-up.
 */
async function handleDecision(request: NextRequest, context: ItemRouteContext) {
  const auth = await requireDeskActor(request, { write: true, capability: 'tickets.manage' });
  if (auth instanceof Response) return auth;

  const itemId = ItemIdSchema.safeParse((await context.params).itemId);
  if (!itemId.success) throw createError.notFound('No such review item');
  const parsed = SupportReviewDecisionSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) throw createError.validation('Invalid review decision', parsed.error);

  try {
    const db = getNeonDb();
    const item = await db.transaction(async (tx) => {
      const reviewed = await markReviewItemReviewed(tx, {
        itemId: itemId.data,
        staffUserId: auth.userId,
        note: parsed.data.note ?? null,
      });
      await auditStaffChange(
        auth,
        request,
        {
          action: 'support_review_item_reviewed',
          resourceType: 'support_review_item',
          resourceId: itemId.data,
          before: [field('status', 'open')],
          after: [field('status', 'reviewed'), field('noted', parsed.data.note !== undefined)],
          severity: 'low',
        },
        { db: tx },
      );
      return reviewed;
    });
    const body: SupportReviewDecisionResponse = { item };
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    rethrowSupportError(error);
  }
}

export const POST = withErrorHandler(handleDecision);
