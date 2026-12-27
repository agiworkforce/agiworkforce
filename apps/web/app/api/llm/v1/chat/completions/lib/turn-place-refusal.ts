import 'server-only';

import type { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import type { ManagedTurnSlotResult } from '@/lib/rate-limit';
import { getVerifiedBearerUserScopedDb } from '@/lib/server/rls-db';
import type { AuthGateSuccess } from './auth-gate';
import { conversationRunConflict, readChatBeforeQuestion } from './conversation-run-conflict';
import { findRunningChat } from './conversation-turn-admission';
import { managedTurnSlotExhaustedResponse } from './turn-slot';

const AddressedChatSchema = z.object({
  conversation_id: z.uuid(),
  user_message: z.object({ id: z.uuid() }).optional().catch(undefined),
});

/**
 * What a turn over the plan's ceiling is told. An answer that runs in its own chat comes first: that
 * is no matter of the plan, and the page follows that answer. Any other running chat is named. The
 * body is read here because a refused turn never reaches the code that reads it.
 */
export async function refusalNamingRunningAnswer(
  request: NextRequest,
  authResult: AuthGateSuccess,
  slot: ManagedTurnSlotResult,
): Promise<NextResponse> {
  const { userId, token } = authResult;
  const { db } = await getVerifiedBearerUserScopedDb(request, { userId, token });
  const chat = AddressedChatSchema.safeParse(await request.json().catch(() => null));
  if (chat.success) {
    const { conversation_id: conversationId, user_message: question } = chat.data;
    const answered = await readChatBeforeQuestion(db, {
      userId,
      conversationId,
      requestId: request.headers.get('idempotency-key')?.trim() ?? '',
      questionId: question?.id,
    });
    if (answered) return conversationRunConflict(answered.activeRun, answered.question);
  }
  // An app built on a key may answer other people, who may not read the names of its owner's chats.
  const running = authResult.apiKeyId ? null : await findRunningChat(db, userId);
  return managedTurnSlotExhaustedResponse(slot, running);
}
