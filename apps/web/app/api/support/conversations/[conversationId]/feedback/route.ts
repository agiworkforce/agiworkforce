import 'server-only';

import type { NextRequest } from 'next/server';
import {
  SupportFeedbackRequestSchema,
  type SupportFeedbackResponse,
} from '@agiworkforce/cloud-contracts/support';

import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { readJsonBody } from '@/lib/read-json-body';
import { getNeonDb } from '@/lib/server/neon-db';
import { rethrowSupportError } from '@/lib/support/conversation/errors';
import { resolveConversationRequester } from '@/lib/support/conversation/identity';
import { requireOwnedConversation } from '@/lib/support/conversation/service';
import { recordFeedback } from '@/lib/support/conversation/store';

import {
  conversationIdFrom,
  limitConversation,
  respond,
  type ConversationRouteContext,
} from '../../conversation-http';

export const runtime = 'nodejs';

async function handleFeedback(request: NextRequest, context: ConversationRouteContext) {
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  try {
    const conversationId = await conversationIdFrom(context);
    const requester = await resolveConversationRequester(request, { conversationId });
    const limited = await limitConversation(request, 'support-conversation-feedback', requester);
    if (limited) return limited;

    const parsed = SupportFeedbackRequestSchema.safeParse(await readJsonBody(request));
    if (!parsed.success) throw createError.validation('Invalid feedback', parsed.error);

    await requireOwnedConversation(requester.ownerSessionKey, conversationId);
    const feedback = parsed.data;
    await getNeonDb().transaction((tx) =>
      recordFeedback(tx, {
        conversationId,
        feedback: { ...feedback, comment: feedback.comment ?? null },
      }),
    );
    const body: SupportFeedbackResponse = { kind: feedback.kind, recorded: true };
    return respond(body, requester);
  } catch (error) {
    rethrowSupportError(error);
  }
}

export const POST = withErrorHandler(handleFeedback);
