import 'server-only';

import {
  COUNCIL_MESSAGE_METADATA_KEY,
  COUNCIL_NOTICES,
  keepsEarlierAnswer,
  OUTSIDE_CONTENT_METADATA_KEY,
  type CouncilMessageReference,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import { scheduleArtifactIndexing } from '@/app/api/chat/conversations/[id]/messages/lib/index-artifacts';
import { mergeJsonbObjectSql } from '@/lib/server/jsonb-object-merge';

import { agentsWith, type CouncilState } from './state';
import type { CouncilKey } from './store';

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
  if (!answer) return COUNCIL_NOTICES[outcome === 'cancelled' ? 'cancelled' : 'failed'];
  const failed = state.checks.filter((check) => check.result === 'failed');
  if (failed.length === 0) return answer;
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
  // A second try that came to nothing leaves the answer the person already has, when there is one.
  const secondTry = keepsEarlierAnswer({
    ...state,
    tasks: state.tasks.map((task) => ({ ...task, reused: task.reusedFrom !== null })),
  });
  const content = settled ? finalMessageText(state) : secondTry ? COUNCIL_NOTICES.working : null;
  const [adjudicator] = agentsWith(state, 'adjudicator');
  const tokens = state.tasks.reduce(
    (total, task) => ({
      input: total.input + task.inputTokens,
      output: total.output + task.outputTokens,
    }),
    { input: 0, output: 0 },
  );
  const [message] = await db.query<{ content: string }>(
    `update public.web_messages message
        set metadata = ${mergeJsonbObjectSql('message.metadata', '$5::jsonb')},
            content = case when $10 and message.content <> all($11::text[]) then message.content
                           else coalesce($6, message.content) end,
            model = coalesce($7, message.model),
            input_tokens = $8, output_tokens = $9
       from public.web_conversations conversation
      where message.id = $1 and message.conversation_id = $2
        and message.role = 'assistant' and message.deleted_at is null
        and conversation.id = message.conversation_id
        and conversation.user_id = $3
        and conversation.organization_id is not distinct from $4::uuid
      returning message.content`,
    [
      state.assistantMessageId,
      state.conversationId,
      key.userId,
      key.organizationId,
      JSON.stringify({
        [COUNCIL_MESSAGE_METADATA_KEY]: councilReference(state, status),
        // The answer carries the words of pages and of other agents, and the next turn reads it so.
        ...(settled ? { [OUTSIDE_CONTENT_METADATA_KEY]: true } : {}),
      }),
      content,
      adjudicator?.model ?? null,
      tokens.input,
      tokens.output,
      secondTry,
      Object.values(COUNCIL_NOTICES),
    ],
  );
  if (message && settled) {
    scheduleArtifactIndexing({
      db,
      userId: key.userId,
      conversationId: state.conversationId,
      messageId: state.assistantMessageId,
      content: message.content,
    });
  }
}
