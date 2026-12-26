import 'server-only';

import { after, NextResponse, type NextRequest } from 'next/server';

import { auditStaffChange, field } from '@/app/api/admin/staff-actor';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { readJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';
import { answerReturnedConversation } from '@/lib/support/conversation/assistant-turn';
import { returnCaseToAssistant } from '@/lib/support/tickets/case-service';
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
/** Matches SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS: the assistant answers after the response. */
export const maxDuration = 60;

/** Gives the conversation back to the assistant, which answers what the customer still waits on. */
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
      const changed = await returnCaseToAssistant(tx, {
        ticketId,
        staffUserId: auth.userId,
        expectedVersion: parsed.data.expectedVersion,
      });
      if (!changed.replayed) {
        await auditStaffChange(
          auth,
          request,
          {
            action: 'support_case_returned_to_assistant',
            resourceType: 'support_ticket',
            resourceId: ticketId,
            before: [],
            after: [field('handler', 'ai')],
            severity: 'medium',
          },
          { db: tx },
        );
      }
      return changed;
    });
    const body = await mutationResponse(ticketId, auth, result);
    after(() => answerReturnedConversation({ request, conversationId: body.conversation.id }));
    return NextResponse.json(body, { headers: NO_STORE });
  } catch (error) {
    translateDeskError(error);
  }
}

export const POST = withErrorHandler(handleChange);
