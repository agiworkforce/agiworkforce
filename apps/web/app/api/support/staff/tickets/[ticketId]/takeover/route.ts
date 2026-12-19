import 'server-only';

import { NextResponse, type NextRequest } from 'next/server';

import { auditStaffChange, field } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { readJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';
import { takeOverCase } from '@/lib/support/tickets/case-service';
import { SupportDeskHandlerChangeSchema } from '@agiworkforce/cloud-contracts/support';

import {
  NO_STORE,
  requireDeskActor,
  ticketIdFrom,
  translateDeskError,
  type TicketRouteContext,
} from '../../../desk-http';
import { mutationResponse } from '../../../desk-response';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A specialist takes the conversation: the assistant stops answering at once. */
async function handleChange(request: NextRequest, context: TicketRouteContext) {
  const auth = await requireDeskActor(request, { write: true });
  if (auth instanceof Response) return auth;
  const ticketId = await ticketIdFrom(context);
  const parsed = SupportDeskHandlerChangeSchema.safeParse(await readJsonBody(request));
  if (!parsed.success) {
    throw createError.validation('Name the case version you read', parsed.error.flatten());
  }

  try {
    const result = await getNeonDb().transaction(async (tx) => {
      const changed = await takeOverCase(tx, {
        ticketId,
        staffUserId: auth.userId,
        expectedVersion: parsed.data.expectedVersion,
      });
      if (!changed.replayed) {
        await auditStaffChange(
          auth,
          request,
          {
            action: 'support_case_taken_over',
            resourceType: 'support_ticket',
            resourceId: ticketId,
            before: [],
            after: [field('handler', 'human')],
            severity: 'medium',
          },
          { db: tx },
        );
      }
      return changed;
    });
    return NextResponse.json(await mutationResponse(ticketId, auth, result), { headers: NO_STORE });
  } catch (error) {
    translateDeskError(error);
  }
}

export const POST = withErrorHandler(handleChange);
