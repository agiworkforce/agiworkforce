import 'server-only';

import type { NextRequest } from 'next/server';
import type { SupportClaimableConversationsResponse } from '@agiworkforce/cloud-contracts/support';

import { withErrorHandler } from '@/lib/error-handler';
import { getNeonDb } from '@/lib/server/neon-db';
import {
  existingAnonymousSession,
  resolveConversationRequester,
} from '@/lib/support/conversation/identity';
import { listClaimableConversations } from '@/lib/support/conversation/store';
import { toConversationSummary } from '@/lib/support/conversation/views';

import { limitConversation, respond } from '../conversation-http';

export const runtime = 'nodejs';

/**
 * The conversations this browser started while signed out, which the signed-in
 * customer may add to their account. Empty when signed out, so an anonymous
 * caller learns nothing it could not already list.
 */
async function handleClaimable(request: NextRequest) {
  const requester = await resolveConversationRequester(request);
  const limited = await limitConversation(request, 'support-conversation-read', requester);
  if (limited) return limited;

  const anonymous = requester.userId ? existingAnonymousSession(request) : null;
  const rows = anonymous ? await listClaimableConversations(getNeonDb(), anonymous) : [];
  const body: SupportClaimableConversationsResponse = {
    conversations: rows.map(toConversationSummary),
  };
  return respond(body, requester);
}

export const GET = withErrorHandler(handleClaimable);
