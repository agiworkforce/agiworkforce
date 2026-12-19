import 'server-only';

import type { NextRequest } from 'next/server';
import { SupportSendMessageRequestSchema } from '@agiworkforce/cloud-contracts/support';

import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { readJsonBody } from '@/lib/read-json-body';
import { requireHumanCaller } from '@/lib/security/bot-challenge';
import { BOT_CHALLENGED_ENDPOINTS } from '@/lib/security/bot-challenge-routes';
import { rethrowSupportError } from '@/lib/support/conversation/errors';
import { resolveConversationRequester } from '@/lib/support/conversation/identity';
import { sendCustomerMessage } from '@/lib/support/conversation/service';

import {
  conversationIdFrom,
  limitConversation,
  respond,
  sendResponseFor,
  type ConversationRouteContext,
} from '../../conversation-http';

export const runtime = 'nodejs';
/** Matches SUPPORT_MESSAGE_ROUTE_MAX_DURATION_SECONDS: the assistant answers after the response. */
export const maxDuration = 60;

async function handleSend(request: NextRequest, context: ConversationRouteContext) {
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  try {
    const conversationId = await conversationIdFrom(context);
    const requester = await resolveConversationRequester(request, {
      conversationId,
      // An emailed link may read the thread and send a message, nothing else.
      allowAccessLink: true,
    });
    const limited = await limitConversation(request, 'support-conversation-message', requester);
    if (limited) return limited;
    await requireHumanCaller(BOT_CHALLENGED_ENDPOINTS.supportConversationMessage);

    const parsed = SupportSendMessageRequestSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) throw createError.validation('Invalid support message', parsed.error);

    const result = await sendCustomerMessage({
      conversationId,
      ownerSessionKey: requester.ownerSessionKey,
      clientMessageId: parsed.data.clientMessageId,
      body: parsed.data.body,
      viaAccessLink: requester.viaAccessLink,
    });
    const body = await sendResponseFor(request, requester, result);
    return respond(body, requester, body.replayed ? 200 : 201);
  } catch (error) {
    rethrowSupportError(error);
  }
}

export const POST = withErrorHandler(handleSend);
