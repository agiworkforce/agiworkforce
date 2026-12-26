import 'server-only';

import {
  COUNCIL_MESSAGE_METADATA_KEY,
  type CouncilMessageReference,
  type CouncilOutcome,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { scheduleArtifactIndexing } from '@/app/api/chat/conversations/[id]/messages/lib/index-artifacts';
import { mergeJsonbObjectSql } from '@/lib/server/jsonb-object-merge';

import { agentsWith, type CouncilState } from './state';
import type { CouncilKey } from './store';

/** What other apps show of a council’s message until it has its answer. */
export const COUNCIL_WORKING_TEXT = 'The council is working on this.';

const ENDED_TEXT: Readonly<Record<Exclude<CouncilOutcome, 'completed' | 'partial'>, string>> = {
  failed: 'The council could not give an answer.',
  cancelled: 'You stopped the council before it had an answer.',
};

export function councilReference(
  state: Pick<CouncilState, 'runId' | 'agents' | 'createdAt' | 'outcome' | 'activeMs'>,
  status: CouncilMessageReference['status'],
): CouncilMessageReference {
  return {
    runId: state.runId,
    status,
    agents: state.agents.length,
    startedAt: new Date(state.createdAt).toISOString(),
    ...(state.outcome
      ? {
          endedAt: new Date().toISOString(),
          activeSeconds: Math.round(state.activeMs / 1_000),
        }
      : {}),
  };
}

/** The answer as the person reads it, with a check that did not hold said in it. */
export function finalMessageText(state: CouncilState): string {
  const { answer, outcome } = state;
  if (outcome === 'failed' || outcome === 'cancelled') return answer ?? ENDED_TEXT[outcome];
  const failed = state.checks.filter((check) => check.result === 'failed');
  if (!answer || failed.length === 0) return answer ?? ENDED_TEXT.failed;
  return [
    answer,
    '---',
    `**Not confirmed.** ${failed.length === 1 ? 'One check' : `${failed.length} checks`} of this answer did not hold:`,
    failed.map((check) => `- ${check.claim}: ${check.detail}`).join('\n'),
  ].join('\n\n');
}

/**
 * Writes the council’s state into its message in the chat. The row is changed in
 * place, so whatever the person wrote after it stays where it is, and the merge
 * leaves alone what others keep on the message.
 */
export async function writeCouncilMessage(
  db: DatabaseAdapter,
  key: CouncilKey,
  state: CouncilState,
  status: CouncilMessageReference['status'],
): Promise<void> {
  if (!state.assistantMessageId || !state.conversationId) return;
  const settled = state.outcome !== null;
  const content = settled ? finalMessageText(state) : null;
  const [adjudicator] = agentsWith(state, 'adjudicator');
  const tokens = state.tasks.reduce(
    (total, task) => ({
      input: total.input + task.inputTokens,
      output: total.output + task.outputTokens,
    }),
    { input: 0, output: 0 },
  );
  const updated = await db.execute(
    `update public.web_messages message
        set metadata = ${mergeJsonbObjectSql('message.metadata', '$5::jsonb')},
            content = coalesce($6, message.content),
            model = coalesce($7, message.model),
            input_tokens = $8, output_tokens = $9
       from public.web_conversations conversation
      where message.id = $1 and message.conversation_id = $2
        and message.role = 'assistant' and message.deleted_at is null
        and conversation.id = message.conversation_id
        and conversation.user_id = $3
        and conversation.organization_id is not distinct from $4::uuid
        and conversation.deleted_at is null`,
    [
      state.assistantMessageId,
      state.conversationId,
      key.userId,
      key.organizationId,
      JSON.stringify({ [COUNCIL_MESSAGE_METADATA_KEY]: councilReference(state, status) }),
      content,
      adjudicator?.model ?? null,
      tokens.input,
      tokens.output,
    ],
  );
  if (updated > 0 && settled && content) {
    scheduleArtifactIndexing({
      db,
      userId: key.userId,
      conversationId: state.conversationId,
      messageId: state.assistantMessageId,
      content,
    });
  }
}
