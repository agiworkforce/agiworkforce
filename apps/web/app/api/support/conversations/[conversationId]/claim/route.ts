import 'server-only';

import type { NextRequest } from 'next/server';
import type { SupportClaimConversationResponse } from '@agiworkforce/cloud-contracts/support';

import { requireCsrfToken } from '@/lib/csrf';
import { withErrorHandler } from '@/lib/error-handler';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { SupportConversationError, rethrowSupportError } from '@/lib/support/conversation/errors';
import {
  existingAnonymousSession,
  resolveConversationRequester,
  retireAnonymousCookie,
} from '@/lib/support/conversation/identity';
import { requireOwnedConversation } from '@/lib/support/conversation/service';
import {
  claimAnonymousConversation,
  listClaimableConversations,
} from '@/lib/support/conversation/store';
import { toConversationView } from '@/lib/support/conversation/views';

import {
  conversationIdFrom,
  limitConversation,
  respond,
  type ConversationRouteContext,
} from '../../conversation-http';

export const runtime = 'nodejs';

/**
 * The signed-in customer adds a conversation this browser started while signed
 * out to their account. Nothing is claimed without this request (security
 * audit F3). Once nothing claimable is left, the anonymous cookie is retired.
 */
async function handleClaim(request: NextRequest, context: ConversationRouteContext) {
  const csrf = await requireCsrfToken(request);
  if (csrf) return csrf;
  try {
    const conversationId = await conversationIdFrom(context);
    const requester = await resolveConversationRequester(request);
    const limited = await limitConversation(request, 'support-conversation-claim', requester);
    if (limited) return limited;
    if (!requester.userId) {
      throw new SupportConversationError(
        'conversation_not_found',
        'Support conversation not found',
      );
    }

    const anonymous = existingAnonymousSession(request);
    const db = getNeonDb();
    const outcome = await claimAnonymousConversation(db, {
      conversationId,
      anonymousSessionKey: anonymous,
      userId: requester.userId,
    });
    if (!outcome) {
      throw new SupportConversationError(
        'conversation_not_found',
        'Support conversation not found',
      );
    }
    if (outcome === 'claimed') logger.info({ conversationId }, '[support-conversation] claimed');

    const remaining = anonymous ? await listClaimableConversations(db, anonymous) : [];
    const conversation = await requireOwnedConversation(requester.userId, conversationId);
    const body: SupportClaimConversationResponse = {
      conversation: toConversationView(conversation),
    };
    return respond(body, {
      setCookies: anonymous && remaining.length === 0 ? [retireAnonymousCookie()] : [],
    });
  } catch (error) {
    rethrowSupportError(error);
  }
}

export const POST = withErrorHandler(handleClaim);
