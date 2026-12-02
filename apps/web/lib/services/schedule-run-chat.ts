import 'server-only';

import type { ManagedCloudSchedulePausedReason } from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import { LOCAL_MODEL_ID_PREFIX } from '@agiworkforce/local-runtime-contract';
import { createPublicTextDeltaProjector } from '@/app/api/llm/v1/chat/completions/lib/agent-event-stream';
import {
  conversationIsUnbranched,
  resolveLinearTail,
  setActiveLeaf,
  stampLinearParents,
  type ThreadScope,
} from '@/app/api/chat/conversations/[id]/messages/lib/message-thread';
import { logger } from '@/lib/logger';

export interface ScheduleRunChatTarget {
  userId: string;
  organizationId: string | null;
  taskId: string;
  runId: string;
}

interface RunChatRow {
  status: string;
  answer_conversation_id: string | null;
  result: Record<string, unknown> | null;
}

interface TaskChatRow {
  name: string;
  prompt: string | null;
  answer_conversation_id: string | null;
  paused_reason: string | null;
  model: string | null;
  agent_id: string | null;
}

const SCHEDULED_RUN_METADATA_KEY = 'scheduledRun';
const CHAT_REMOVED: ManagedCloudSchedulePausedReason = 'chat_removed';

const INSERT_RUN_MESSAGE_SQL = `
  insert into web_messages (conversation_id, role, content, model, metadata, parent_id, created_at)
  values ($1, $2, $3, $4, $5::jsonb, $6::uuid, clock_timestamp())
  returning id`;

function projectedAnswer(result: Record<string, unknown> | null): string {
  const text = result?.['text'];
  if (typeof text !== 'string') return '';
  const projector = createPublicTextDeltaProjector();
  return (projector.push(text) + projector.flush()).trim();
}

async function reusableConversation(
  tx: DatabaseAdapter,
  scope: Omit<ThreadScope, 'conversationId'>,
  conversationId: string,
): Promise<{ id: string; activeLeafMessageId: string | null } | null> {
  const [row] = await tx.query<{ id: string; active_leaf_message_id: string | null }>(
    `select conversation.id, conversation.active_leaf_message_id
       from web_conversations conversation
      where conversation.id = $1
        and conversation.user_id = $2
        and conversation.organization_id is not distinct from $3
        and conversation.deleted_at is null
        and conversation.archived = false
        and coalesce(conversation.is_temporary, false) = false
        and not exists (
          select 1
            from web_messages message
           where message.conversation_id = conversation.id
             and message.deleted_at is null
             and (message.metadata->>'privacyMode' = 'local'
                  or starts_with(coalesce(message.model, ''), $4))
        )
      limit 1
      for update of conversation`,
    [conversationId, scope.userId, scope.organizationId, LOCAL_MODEL_ID_PREFIX],
  );
  return row ? { id: row.id, activeLeafMessageId: row.active_leaf_message_id } : null;
}

async function startTaskConversation(
  tx: DatabaseAdapter,
  target: ScheduleRunChatTarget,
  task: TaskChatRow,
): Promise<string> {
  const [row] = await tx.query<{ id: string }>(
    `insert into web_conversations (user_id, organization_id, title, model, agent_id, activated_at)
     values ($1, $2::uuid, $3, $4, $5::uuid, now())
     returning id`,
    [target.userId, target.organizationId, task.name, task.model, task.agent_id],
  );
  if (!row) throw new Error('The scheduled task chat insert returned no row');
  await tx.execute(
    `update scheduled_tasks
        set answer_conversation_id = $1
      where id = $2 and user_id = $3 and organization_id is not distinct from $4::uuid`,
    [row.id, target.taskId, target.userId, target.organizationId],
  );
  return row.id;
}

async function continuationParent(
  tx: DatabaseAdapter,
  conversationId: string,
  activeLeafMessageId: string | null,
): Promise<string | null> {
  if (activeLeafMessageId !== null) return activeLeafMessageId;
  if (!(await conversationIsUnbranched(tx, conversationId))) return null;
  await stampLinearParents(tx, conversationId);
  return resolveLinearTail(tx, conversationId);
}

async function appendRunTurn(
  tx: DatabaseAdapter,
  scope: ThreadScope,
  parentId: string | null,
  turn: {
    prompt: string;
    answer: string;
    model: string | null;
    taskModel: string | null;
    taskAgentId: string | null;
    metadata: string;
  },
): Promise<void> {
  const [question] = await tx.query<{ id: string }>(INSERT_RUN_MESSAGE_SQL, [
    scope.conversationId,
    'user',
    turn.prompt,
    null,
    turn.metadata,
    parentId,
  ]);
  if (!question) throw new Error('The scheduled run question insert returned no row');
  const [answer] = await tx.query<{ id: string }>(INSERT_RUN_MESSAGE_SQL, [
    scope.conversationId,
    'assistant',
    turn.answer,
    turn.model,
    turn.metadata,
    question.id,
  ]);
  if (!answer) throw new Error('The scheduled run answer insert returned no row');
  await setActiveLeaf(tx, scope, answer.id);
  await tx.execute(
    `update web_conversations
        set updated_at = now(),
            model = coalesce(model, $4),
            agent_id = $5::uuid
      where id = $1 and user_id = $2 and organization_id is not distinct from $3`,
    [scope.conversationId, scope.userId, scope.organizationId, turn.taskModel, turn.taskAgentId],
  );
}

// Trust boundary: only a chat this module created for the task is written, so
// the cloud never writes a temporary chat or one holding device-model answers.
export async function writeScheduleRunIntoChat(
  db: DatabaseAdapter,
  target: ScheduleRunChatTarget,
): Promise<string | null> {
  try {
    return await db.transaction(async (tx) => {
      const [run] = await tx.query<RunChatRow>(
        `select status, answer_conversation_id, result
           from scheduled_task_runs
          where id = $1 and task_id = $2
          for update`,
        [target.runId, target.taskId],
      );
      if (!run || run.status !== 'success') return null;
      if (run.answer_conversation_id) return run.answer_conversation_id;
      const answer = projectedAnswer(run.result);
      if (!answer) return null;

      const [task] = await tx.query<TaskChatRow>(
        `select name, prompt, model, answer_conversation_id, paused_reason, agent_id
           from scheduled_tasks
          where id = $1 and user_id = $2 and organization_id is not distinct from $3::uuid
          for update`,
        [target.taskId, target.userId, target.organizationId],
      );
      if (!task) return null;

      const scope = { userId: target.userId, organizationId: target.organizationId };
      const existing = task.answer_conversation_id
        ? await reusableConversation(tx, scope, task.answer_conversation_id)
        : null;
      if (!existing && task.paused_reason === CHAT_REMOVED) return null;
      const conversationId = existing?.id ?? (await startTaskConversation(tx, target, task));
      const parentId = existing
        ? await continuationParent(tx, existing.id, existing.activeLeafMessageId)
        : null;
      const model = typeof run.result?.['model'] === 'string' ? run.result['model'] : null;

      await appendRunTurn(tx, { ...scope, conversationId }, parentId, {
        prompt: task.prompt?.trim() || task.name,
        answer,
        model,
        taskModel: task.model,
        taskAgentId: task.agent_id,
        metadata: JSON.stringify({
          [SCHEDULED_RUN_METADATA_KEY]: { taskId: target.taskId, runId: target.runId },
        }),
      });
      await tx.execute(
        `update scheduled_task_runs
            set answer_conversation_id = $1
          where id = $2 and task_id = $3`,
        [conversationId, target.runId, target.taskId],
      );
      return conversationId;
    });
  } catch (error) {
    logger.warn(
      {
        error: error instanceof Error ? error.message : String(error),
        taskId: target.taskId,
        runId: target.runId,
      },
      'Scheduled run answer was not written into its chat',
    );
    return null;
  }
}
