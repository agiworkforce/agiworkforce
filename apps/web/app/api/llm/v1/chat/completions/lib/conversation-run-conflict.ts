import 'server-only';

import type { CloudAgentRun } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { NextResponse } from 'next/server';
import { readStoredQuestion } from '@/app/api/chat/conversations/[id]/messages/lib/message-thread';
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

/** Where the message of a refused request stands. */
export interface RefusedQuestion {
  /** The chat holds it all the same. */
  saved: boolean;
  /** The running answer is its own: an earlier request asked it, and only the reply was lost. */
  beingAnswered: boolean;
}

export const QUESTION_NOT_SAVED: RefusedQuestion = { saved: false, beingAnswered: false };

export async function readRefusedQuestion(
  db: DatabaseAdapter,
  input: { conversationId: string; questionId: string; activeRunId: string | undefined },
): Promise<RefusedQuestion> {
  const stored = await readStoredQuestion(db, input.conversationId, input.questionId);
  if (!stored) return QUESTION_NOT_SAVED;
  return {
    saved: true,
    beingAnswered: stored.answeringRunId !== null && stored.answeringRunId === input.activeRunId,
  };
}

/**
 * A chat takes one turn at a time. `question_saved` says that the message sent is in the chat,
 * and `question_being_answered` that the running answer is its own, so the sender follows that
 * answer. A message that is saved and not being answered has to be asked again.
 */
export function conversationRunConflict(
  activeRun: Pick<CloudAgentRun, 'id'>,
  question: RefusedQuestion,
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
        question_saved: question.saved,
        question_being_answered: question.beingAnswered,
      },
    },
    { status: CONVERSATION_RUN_CONFLICT_STATUS, headers },
  );
}

/**
 * What a question finds in its chat before it is saved: the answer still being written, which
 * refuses it, and where the question stands when it is sent again. A question saved first would
 * stay between that answer and its own question. Two that pass here at the same moment are
 * told apart when the turn is admitted, under the lock of the chat.
 */
export async function readChatBeforeQuestion(
  db: DatabaseAdapter,
  input: {
    userId: string;
    conversationId: string;
    requestId: string;
    questionId?: string | undefined;
  },
): Promise<{ activeRun: CloudAgentRun; question: RefusedQuestion } | null> {
  try {
    const activeRun = await findActiveCloudAgentRunForConversation(db, {
      userId: input.userId,
      conversationId: input.conversationId,
      excludeRequestId: input.requestId,
    });
    if (!activeRun) return null;
    const question = input.questionId
      ? await readRefusedQuestion(db, {
          conversationId: input.conversationId,
          questionId: input.questionId,
          activeRunId: activeRun.id,
        })
      : QUESTION_NOT_SAVED;
    return { activeRun, question };
  } catch (error) {
    logger.warn(
      { error, userId: input.userId, conversationId: input.conversationId },
      'Whether the chat is being answered could not be read before the question was saved',
    );
    return null;
  }
}
