import 'server-only';

import type { NextRequest } from 'next/server';
import {
  SupportEscalateRequestSchema,
  type SupportEscalateResponse,
} from '@agiworkforce/cloud-contracts/support';

import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { readJsonBody } from '@/lib/read-json-body';
import { deployEnvironment, releaseSha } from '@/lib/server/hosting';
import { normalizeDiagnostics } from '@/lib/support/diagnostics/schema';
import { requireHumanCaller } from '@/lib/security/bot-challenge';
import { BOT_CHALLENGED_ENDPOINTS } from '@/lib/security/bot-challenge-routes';
import { rethrowSupportError } from '@/lib/support/conversation/errors';
import { dispatchSupportNotificationsAfterResponse } from '@/lib/support/notifications/after-response';
import { resolveConversationRequester } from '@/lib/support/conversation/identity';
import { escalateConversation } from '@/lib/support/conversation/service';
import { toCaseView, toConversationView } from '@/lib/support/conversation/views';

import {
  conversationIdFrom,
  limitConversation,
  respond,
  type ConversationRouteContext,
} from '../../conversation-http';

export const runtime = 'nodejs';

async function handleEscalate(request: NextRequest, context: ConversationRouteContext) {
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  try {
    const conversationId = await conversationIdFrom(context);
    const requester = await resolveConversationRequester(request, { conversationId });
    const limited = await limitConversation(request, 'support-conversation-escalate', requester);
    if (limited) return limited;
    await requireHumanCaller(BOT_CHALLENGED_ENDPOINTS.supportConversationEscalate);

    const parsed = SupportEscalateRequestSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) throw createError.validation('Invalid request for a person', parsed.error);

    const result = await escalateConversation({
      conversationId,
      ownerSessionKey: requester.ownerSessionKey,
      userId: requester.userId,
      reason: parsed.data.reason,
      details: parsed.data.details ?? null,
      clientMessageId: parsed.data.clientMessageId ?? null,
      contactEmail: parsed.data.contactEmail ?? null,
      category: parsed.data.category ?? null,
      // Validated and re-redacted rather than trusted; a bundle that fails
      // validation is dropped, because losing the machine context must not
      // lose the request for a person.
      diagnostics: normalizeDiagnostics(parsed.data.diagnostics, {
        releaseSha: releaseSha() ?? null,
        deployEnv: deployEnvironment() ?? null,
      }),
    });
    const caseView = toCaseView(result.conversation);
    if (!caseView) throw new Error('The case was not opened');
    const body: SupportEscalateResponse = {
      conversation: toConversationView(result.conversation),
      case: caseView,
      commitment: result.commitment,
      message: result.message,
      events: result.events,
      nextAfter: Math.max(0, result.message?.seq ?? 0, ...result.events.map((event) => event.seq)),
      alreadyOpen: result.alreadyOpen,
    };
    // The case service queued staff and customer notifications in the transaction.
    dispatchSupportNotificationsAfterResponse();
    return respond(body, requester);
  } catch (error) {
    rethrowSupportError(error);
  }
}

export const POST = withErrorHandler(handleEscalate);
