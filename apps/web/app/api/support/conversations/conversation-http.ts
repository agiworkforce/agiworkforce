import 'server-only';

import { after, NextResponse, type NextRequest } from 'next/server';
import { z } from 'zod';
import type {
  SupportCustomerMessageView,
  SupportEventMessageView,
  SupportSendMessageResponse,
} from '@agiworkforce/cloud-contracts/support';

import { withRateLimit, type RateLimitKey } from '@/lib/rate-limit';
import { clientNetworkRateLimitIdentifier } from '@/lib/rate-limit-network';
import { runAssistantTurns, resolveTurnViewer } from '@/lib/support/conversation/assistant-turn';
import { SupportConversationError } from '@/lib/support/conversation/errors';
import type { ConversationRequester } from '@/lib/support/conversation/identity';
import type { SendResult } from '@/lib/support/conversation/service';
import { dispatchSupportNotificationsAfterResponse } from '@/lib/support/notifications/after-response';
import type { TurnLease } from '@/lib/support/conversation/store';
import { toConversationView, type ConversationRow } from '@/lib/support/conversation/views';

export const NO_STORE = { 'cache-control': 'no-store' } as const;

export type ConversationRouteContext = { params: Promise<{ conversationId: string }> };

const ConversationIdSchema = z.string().uuid();

/** A malformed id is a not-found, like any other id this caller does not own. */
export async function conversationIdFrom(context: ConversationRouteContext): Promise<string> {
  const { conversationId } = await context.params;
  const parsed = ConversationIdSchema.safeParse(conversationId);
  if (!parsed.success) {
    throw new SupportConversationError('conversation_not_found', 'Support conversation not found');
  }
  return parsed.data;
}

/** Signed in: per account. Signed out: per network (IPv6 by /64), since an anonymous id is free to mint. */
export function limitConversation(
  request: NextRequest,
  bucket: RateLimitKey,
  requester: Pick<ConversationRequester, 'userId'>,
): Promise<NextResponse | null> {
  return withRateLimit(
    request,
    bucket,
    requester.userId ? `user:${requester.userId}` : clientNetworkRateLimitIdentifier(request),
  );
}

export function respond<T>(
  body: T,
  requester: Pick<ConversationRequester, 'setCookies'>,
  status = 200,
): NextResponse {
  const response = NextResponse.json(body, { status, headers: NO_STORE });
  for (const cookie of requester.setCookies) response.headers.append('set-cookie', cookie);
  return response;
}

/** Runs a claimed assistant turn once the response has gone out. */
export async function answerAfterResponse(
  request: NextRequest,
  requester: ConversationRequester,
  conversation: ConversationRow,
  lease: TurnLease,
): Promise<void> {
  const viewer = await resolveTurnViewer(
    request,
    requester.viaAccessLink ? null : requester.userId,
  );
  after(() =>
    runAssistantTurns({
      request,
      conversation,
      ownerSessionKey: conversation.owner_session_key,
      userId: viewer.userId,
      viewer,
      lease,
    }),
  );
}

/**
 * The response to a stored customer message. When the assistant holds the
 * conversation and this request claimed its turn, the turn runs after the
 * response, so "delivered" never waits on the model.
 */
export async function sendResponseFor(
  request: NextRequest,
  requester: ConversationRequester,
  result: SendResult,
): Promise<SupportSendMessageResponse> {
  const { lease, conversation } = result;
  if (lease) await answerAfterResponse(request, requester, conversation, lease);
  // A message to a person queues a staff alert whether or not it also moved the case.
  if (!result.stored.replayed && conversation.handler !== 'ai') {
    dispatchSupportNotificationsAfterResponse();
  }
  const view = toConversationView(conversation);
  const replies: SupportEventMessageView[] = result.events;
  const message: SupportCustomerMessageView = result.stored.message;
  return {
    conversation: lease ? { ...view, assistantPending: true } : view,
    message,
    replies,
    nextAfter: Math.max(message.seq, ...replies.map((reply) => reply.seq)),
    assistantPending: lease !== null || view.assistantPending,
    replayed: result.stored.replayed,
  };
}
