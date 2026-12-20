import 'server-only';

import type { NextRequest } from 'next/server';
import {
  SupportCloseRequestSchema,
  type SupportCloseResponse,
} from '@agiworkforce/cloud-contracts/support';

import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { readJsonBody } from '@/lib/read-json-body';
import { rethrowSupportError } from '@/lib/support/conversation/errors';
import { dispatchSupportNotificationsAfterResponse } from '@/lib/support/notifications/after-response';
import { resolveConversationRequester } from '@/lib/support/conversation/identity';
import { closeCustomerConversation } from '@/lib/support/conversation/service';
import { toConversationView } from '@/lib/support/conversation/views';

import {
  conversationIdFrom,
  limitConversation,
  respond,
  type ConversationRouteContext,
} from '../../conversation-http';

export const runtime = 'nodejs';

async function handleClose(request: NextRequest, context: ConversationRouteContext) {
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  try {
    const conversationId = await conversationIdFrom(context);
    const requester = await resolveConversationRequester(request, { conversationId });
    const limited = await limitConversation(request, 'support-conversation-close', requester);
    if (limited) return limited;

    const parsed = SupportCloseRequestSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) throw createError.validation('Invalid close request', parsed.error);

    const result = await closeCustomerConversation({
      conversationId,
      ownerSessionKey: requester.ownerSessionKey,
      outcome: parsed.data.outcome,
    });
    const body: SupportCloseResponse = {
      conversation: toConversationView(result.conversation),
      events: result.events,
      nextAfter: Math.max(0, ...result.events.map((event) => event.seq)),
    };
    // The case service queued staff and customer notifications in the transaction.
    dispatchSupportNotificationsAfterResponse();
    return respond(body, requester);
  } catch (error) {
    rethrowSupportError(error);
  }
}

export const POST = withErrorHandler(handleClose);
