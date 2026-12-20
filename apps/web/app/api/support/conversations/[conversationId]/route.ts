import 'server-only';

import type { NextRequest } from 'next/server';
import {
  SupportConversationThreadQuerySchema,
  type SupportConversationThreadResponse,
} from '@agiworkforce/cloud-contracts/support';

import { withErrorHandler } from '@/lib/error-handler';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
import { getNeonDb } from '@/lib/server/neon-db';
import { getHandoffConfig } from '@/lib/support/handoff/config';
import { rethrowSupportError } from '@/lib/support/conversation/errors';
import { resolveConversationRequester } from '@/lib/support/conversation/identity';
import { requireOwnedConversation } from '@/lib/support/conversation/service';
import { expireStaleAssistantTurn, listMessageRows } from '@/lib/support/conversation/store';
import { toConversationView, toMessageView } from '@/lib/support/conversation/views';

import {
  conversationIdFrom,
  limitConversation,
  respond,
  type ConversationRouteContext,
} from '../conversation-http';

export const runtime = 'nodejs';

async function handleThread(request: NextRequest, context: ConversationRouteContext) {
  try {
    const conversationId = await conversationIdFrom(context);
    const requester = await resolveConversationRequester(request, {
      conversationId,
      // An emailed link may read the thread and send a message, nothing else.
      allowAccessLink: true,
    });
    const limited = await limitConversation(request, 'support-conversation-read', requester);
    if (limited) return limited;

    const query = SupportConversationThreadQuerySchema.safeParse(
      Object.fromEntries(request.nextUrl.searchParams),
    );
    if (!query.success) throw createError.validation('Invalid thread query', query.error);

    // Ownership first, so a stranger's poll cannot touch someone else's turn. A
    // poll is two reads; the expiry write runs only when a lease is past its bound.
    const db = getNeonDb();
    let conversation = await requireOwnedConversation(requester.ownerSessionKey, conversationId);
    if (conversation.assistant_turn_stale && (await expireStaleAssistantTurn(db, conversationId))) {
      logger.warn({ conversationId }, '[support-conversation] assistant turn passed its bound');
      conversation = await requireOwnedConversation(requester.ownerSessionKey, conversationId);
    }

    const rows = await listMessageRows(db, conversationId, {
      after: query.data.after,
      limit: query.data.limit + 1,
    });
    const messages = rows.slice(0, query.data.limit).map(toMessageView);
    const body: SupportConversationThreadResponse = {
      conversation: toConversationView(conversation),
      messages,
      nextAfter: messages.length > 0 ? messages[messages.length - 1]!.seq : query.data.after,
      hasMore: rows.length > query.data.limit,
      pollIntervalMs: getHandoffConfig().pollIntervalMs,
    };
    return respond(body, requester);
  } catch (error) {
    rethrowSupportError(error);
  }
}

export const GET = withErrorHandler(handleThread);
