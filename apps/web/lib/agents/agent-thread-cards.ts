import 'server-only';

import { createHash } from 'node:crypto';

import {
  AGENT_THREAD_CARD_METADATA_KEY,
  AgentThreadCardSchema,
  type AgentThreadCard,
} from '@agiworkforce/cloud-contracts';
import type { DatabaseAdapter } from '@agiworkforce/data-layer';

import {
  RECORDED_LEAF_SQL,
  resolveShownEnd,
  resolveThreadEnd,
  setActiveLeaf,
} from '@/app/api/chat/conversations/[id]/messages/lib/message-thread';
import { isAppError } from '@/lib/errors';
import { getOrCreateAgentThread } from '@/lib/services/custom-agent-service';

export interface PostAgentThreadCardInput {
  agentId: string;
  /** The person whose thread gets the card: the owner of the run or the schedule. */
  userId: string;
  card: AgentThreadCard;
}

export type PostedAgentThreadCard =
  | { status: 'posted'; conversationId: string; messageId: string }
  /** An earlier call already posted this run's card of this kind. Nothing was written. */
  | { status: 'duplicate'; conversationId: string; messageId: string }
  /** The agent cannot be read, is retired with no thread, or the thread went away. */
  | { status: 'no_thread' };

/**
 * The message id of a card: the same for the same agent, person, source and
 * kind, so the primary key of `web_messages` is the uniqueness. Two writers
 * racing, or a retry after a timeout, collide on it in the database rather than
 * passing a read-then-write check together. The thread is not part of it: a
 * thread the person deleted and had opened again must not get the card twice.
 */
function cardMessageId(agentId: string, userId: string, card: AgentThreadCard): string {
  const sourceId = card.source.type === 'run' ? card.source.runId : card.source.scheduleRunId;
  const bytes = createHash('sha256')
    .update(`agent-thread-card:${agentId}:${userId}:${card.source.type}:${sourceId}:${card.kind}`)
    .digest()
    .subarray(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function cardText(card: AgentThreadCard): string {
  return card.summary ? `${card.title}\n\n${card.summary}` : card.title;
}

const INSERT_CARD_SQL = `
  insert into web_messages (id, conversation_id, role, content, metadata, parent_id, created_at)
  values ($1::uuid, $2, 'assistant', $3, $4::jsonb, $5::uuid, clock_timestamp())
  on conflict (id) do nothing
  returning id`;

/**
 * The question at the end of the visible path when a turn of this thread is
 * streaming its answer. The answer will hang off that question, so a card
 * appended after it would end up beside the answer, off the path the person
 * reads; the card goes before the question instead. Only when the question has
 * no siblings (an edited question's variants share its parent), and only while
 * a run of the conversation has not ended, which is how a streaming turn is
 * told from a question that was never answered.
 */
async function streamingQuestion(
  tx: DatabaseAdapter,
  scope: { conversationId: string; userId: string; organizationId: string | null },
  leafId: string,
): Promise<{ id: string; parentId: string | null } | null> {
  const [leaf] = await tx.query<{ id: string; role: string; parent_id: string | null }>(
    `select id, role, parent_id
       from web_messages
      where id = $1 and conversation_id = $2 and deleted_at is null
      limit 1`,
    [leafId, scope.conversationId],
  );
  if (!leaf || leaf.role !== 'user') return null;
  const [running] = await tx.query<{ id: string }>(
    `select id
       from cloud_agent_runs
      where conversation_id = $1
        and user_id = $2
        and organization_id is not distinct from $3::uuid
        and completed_at is null
      limit 1`,
    [scope.conversationId, scope.userId, scope.organizationId],
  );
  if (!running) return null;
  const [siblings] = await tx.query<{ total: string }>(
    `select count(*) as total
       from web_messages
      where conversation_id = $1 and deleted_at is null and parent_id is not distinct from $2::uuid`,
    [scope.conversationId, leaf.parent_id],
  );
  return Number(siblings?.total) === 1 ? { id: leaf.id, parentId: leaf.parent_id } : null;
}

async function threadOf(
  db: DatabaseAdapter,
  agentId: string,
  userId: string,
): Promise<string | null> {
  try {
    return (await getOrCreateAgentThread(db, agentId, userId)).conversationId;
  } catch (error) {
    // Not found: the person cannot read the agent. Conflict: it is retired and
    // they never opened its thread. Neither is the writer's to raise.
    if (isAppError(error) && (error.statusCode === 404 || error.statusCode === 409)) return null;
    throw error;
  }
}

/**
 * The one writer of thread cards: posts the card into the person's thread with
 * the agent, opening the thread when they have not yet. Results of runs and
 * schedules, updates, questions and delegated tasks all come through here.
 *
 * Idempotent per run (or schedule run) and kind, under concurrency too: a card
 * is a message whose id is derived from the agent, the person, the source and
 * the kind, so a second call of the same one writes nothing and reports
 * `duplicate` with the first call's message id. A card the person deleted stays
 * deleted, and a card posted into a thread they since deleted is not posted
 * again into its replacement.
 *
 * Takes a database handle, never a transaction, because opening the thread
 * opens its own. A caller that settles its own transaction (a schedule run)
 * calls this after the commit. A card goes after the thread's last message and
 * becomes the end of the visible path; one that lands while a turn of the same
 * thread is streaming goes before that turn's question instead.
 */
export async function postAgentThreadCard(
  db: DatabaseAdapter,
  input: PostAgentThreadCardInput,
): Promise<PostedAgentThreadCard> {
  const card = AgentThreadCardSchema.parse(input.card);
  const conversationId = await threadOf(db, input.agentId, input.userId);
  if (!conversationId) return { status: 'no_thread' };
  const messageId = cardMessageId(input.agentId, input.userId, card);

  return db.transaction(async (tx) => {
    const [conversation] = await tx.query<{
      organization_id: string | null;
      active_leaf_message_id: string | null;
    }>(
      `select organization_id, ${RECORDED_LEAF_SQL}
         from web_conversations
        where id = $1 and user_id = $2 and deleted_at is null
        limit 1
        for update`,
      [conversationId, input.userId],
    );
    if (!conversation) return { status: 'no_thread' as const };

    const [written] = await tx.query<{ id: string }>(
      `select message.id
         from web_messages message
         join web_conversations conversation on conversation.id = message.conversation_id
        where message.id = $1
          and conversation.user_id = $2
          and conversation.organization_id is not distinct from $3::uuid
        limit 1`,
      [messageId, input.userId, conversation.organization_id],
    );
    if (written) return { status: 'duplicate' as const, conversationId, messageId };

    const scope = {
      conversationId,
      userId: input.userId,
      organizationId: conversation.organization_id,
    };
    const leafId = await resolveThreadEnd(tx, conversationId, conversation.active_leaf_message_id);
    const streaming = leafId ? await streamingQuestion(tx, scope, leafId) : null;
    const parentId = streaming
      ? streaming.parentId
      : await resolveShownEnd(tx, conversationId, leafId);
    const [inserted] = await tx.query<{ id: string }>(INSERT_CARD_SQL, [
      messageId,
      conversationId,
      cardText(card),
      JSON.stringify({ [AGENT_THREAD_CARD_METADATA_KEY]: card }),
      parentId,
    ]);
    if (!inserted) return { status: 'duplicate' as const, conversationId, messageId };
    if (streaming) {
      // The question stays the end of the path, so its answer still hangs off it. The end
      // is recorded, because the chat may just have been given its parents.
      await tx.execute(
        `update web_messages set parent_id = $1 where id = $2 and conversation_id = $3`,
        [messageId, streaming.id, conversationId],
      );
      await setActiveLeaf(tx, scope, streaming.id);
    } else {
      await setActiveLeaf(tx, scope, messageId);
    }
    return { status: 'posted' as const, conversationId, messageId };
  });
}
