import 'server-only';

import type { CloudAgentRun } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { NextResponse } from 'next/server';
import { storedMessage } from '@/app/api/chat/conversations/[id]/messages/lib/message-thread';
import { getSecurityHeaders } from '@/lib/cors';
import { logger } from '@/lib/logger';
import { findActiveCloudAgentRunForConversation } from '@/lib/services/cloud-agent-run-service';

const CONVERSATION_RUN_CONFLICT_STATUS = 409;

export function addAgentRunHeaders(
  headers: Record<string, string>,
  run: Pick<CloudAgentRun, 'id'>,
): void {
  headers['X-AGI-Agent-Run-Id'] = run.id;
  headers['X-AGI-Agent-Run-URL'] =
    `/api/llm/v1/chat/completions/runs/${encodeURIComponent(run.id)}`;
}

/**
 * A chat takes one turn at a time. `question_saved` says that the message sent is already in
 * the chat, as it is when the running answer is its own and only the reply to an earlier
 * request was lost: the sender then follows that answer and does not ask again.
 */
export function conversationRunConflict(
  activeRun: Pick<CloudAgentRun, 'id'>,
  questionSaved: boolean,
): NextResponse {
  const headers: Record<string, string> = { ...getSecurityHeaders() };
  addAgentRunHeaders(headers, activeRun);
  return NextResponse.json(
    {
      error: {
        message:
          'This conversation already has a response in progress. Stop it before sending a new message.',
        type: 'invalid_request_error',
        code: 'conversation_run_in_progress',
        run_id: activeRun.id,
        question_saved: questionSaved,
      },
    },
    { status: CONVERSATION_RUN_CONFLICT_STATUS, headers },
  );
}

/**
 * What a question finds in its chat before it is saved: the answer still being written, which
 * refuses it, and whether the chat holds the question already. A question saved first would
 * stay between that answer and its own question. Two that pass here at the same moment are
 * told apart when the turn is admitted, under the lock of the chat.
 */
export async function readChatBeforeQuestion(
  db: DatabaseAdapter,
  input: { userId: string; conversationId: string; requestId: string; questionId: string },
): Promise<{ activeRun: CloudAgentRun | null; questionStored: boolean }> {
  try {
    const [activeRun, stored] = await Promise.all([
      findActiveCloudAgentRunForConversation(db, {
        userId: input.userId,
        conversationId: input.conversationId,
        excludeRequestId: input.requestId,
      }),
      storedMessage(db, input.conversationId, input.questionId),
    ]);
    return { activeRun, questionStored: stored !== 'none' };
  } catch (error) {
    logger.warn(
      { error, userId: input.userId, conversationId: input.conversationId },
      'Whether the chat is being answered could not be read before the question was saved',
    );
    return { activeRun: null, questionStored: false };
  }
}
