import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { auditStaffChange, field } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { readJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';
import { replyToCase } from '@/lib/support/tickets/case-service';
import { SupportDeskReplySchema } from '@agiworkforce/cloud-contracts/support';

import {
  NO_STORE,
  dispatchNotificationsAfterResponse,
  requireDeskActor,
  ticketIdFrom,
  translateDeskError,
  type TicketRouteContext,
} from '../../../desk-http';
import { mutationResponse } from '../../../desk-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * A public reply: stored in the case's conversation, where the customer's messenger
 * reads it. The same client message id returns the stored reply and changes nothing.
 */
async function handleReply(request: NextRequest, context: TicketRouteContext) {
  const auth = await requireDeskActor(request, { write: true });
  if (auth instanceof Response) return auth;
  const ticketId = await ticketIdFrom(context);
  const parsed = SupportDeskReplySchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('A reply needs a message', parsed.error.flatten());
  }

  try {
    const result = await getNeonDb().transaction(async (tx) => {
      const replied = await replyToCase(tx, {
        ticketId,
        staffUserId: auth.userId,
        clientMessageId: parsed.data.clientMessageId,
        body: parsed.data.body,
        then: parsed.data.then,
        ...(parsed.data.lastSeenSeq === undefined ? {} : { lastSeenSeq: parsed.data.lastSeenSeq }),
      });
      if (!replied.replayed) {
        await auditStaffChange(
          auth,
          request,
          {
            action: 'support_reply_sent',
            resourceType: 'support_ticket',
            resourceId: ticketId,
            before: [],
            after: [field('statusAfter', replied.status)],
            severity: 'low',
          },
          { db: tx },
        );
      }
      return replied;
    });
    dispatchNotificationsAfterResponse();
    return NextResponse.json(await mutationResponse(ticketId, auth, result), {
      status: result.replayed ? 200 : 201,
      headers: NO_STORE,
    });
  } catch (error) {
    translateDeskError(error);
  }
}

export const POST = withErrorHandler(handleReply);
