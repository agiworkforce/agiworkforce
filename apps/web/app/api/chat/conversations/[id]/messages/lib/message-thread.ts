import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  ANSWER_DELETED_METADATA_KEY,
  MANAGED_CLOUD_MESSAGE_SUBTREE_PARAM,
  MANAGED_CLOUD_MESSAGE_SUBTREE_VALUE,
} from '@agiworkforce/cloud-contracts';
import { createError } from '@/lib/errors';
import { mergeJsonbObjectSql } from '@/lib/server/jsonb-object-merge';
import { withServerOwnedMetadataKeptSql } from '@/lib/server/server-owned-message-metadata';
import { legalHoldExclusion, refuseHeldDeletion } from '@/lib/services/legal-hold-gate';
import { ASSISTANT_CONTENT_EDIT_METADATA_KEY } from '@agiworkforce/cloud-contracts';
import {
  ASSISTANT_CONTENT_PRESERVED_METADATA_SQL,
  CLIENT_ASSISTANT_CONTENT_WRITE_ALLOWED_SQL,
} from '@/lib/server/assistant-content-edits';

export type ThreadScope = {
  conversationId: string;
  userId: string;
  organizationId: string | null;
};

// Idempotent on the client-supplied id so a retry of an already-committed
// message does not throw a unique violation or duplicate the row. The
// on-conflict update is scoped to the SAME conversation: a cross-conversation
// id collision (an attacker POSTing a victim's message id into their own
// conversation) matches the WHERE on neither side and returns nothing, so it
// cannot overwrite or read another user's message.
//
// It re-asserts the payload of the retry but never parent_id: a retry carries
// the client's idea of the tree, while the row it collides with may already
// have been re-parented by a splice. Lineage is decided once, by the insert
// that created the row.
export const INSERT_MESSAGE_SQL = `
  insert into web_messages (id, conversation_id, role, content, model, metadata, parent_id)
  values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5,
          $6::jsonb - '${ASSISTANT_CONTENT_EDIT_METADATA_KEY}', $7::uuid)
  on conflict (id) do update
    set content = excluded.content,
        metadata = ${withServerOwnedMetadataKeptSql('web_messages', ASSISTANT_CONTENT_PRESERVED_METADATA_SQL)},
        model = excluded.model
    where web_messages.conversation_id = excluded.conversation_id
      and ${CLIENT_ASSISTANT_CONTENT_WRITE_ALLOWED_SQL}
  returning id, parent_id, role, content, model, provider, input_tokens, output_tokens, created_at, metadata
`;

/**
 * Takes the conversation row lock for the rest of the transaction and reports
 * whether the conversation has been converted to a tree yet.
 *
 * The lock is what makes conversion idempotent under concurrency: two devices
 * creating a first variant at the same moment serialize here, and the second
 * one reads the leaf the first one committed instead of stamping parents a
 * second time.
 */
export async function lockConversationThread(
  tx: DatabaseAdapter,
  scope: ThreadScope,
): Promise<string | null> {
  const [row] = await tx.query<{ active_leaf_message_id: string | null }>(
    `select active_leaf_message_id
       from web_conversations
      where id = $1
        and user_id = $2
        and organization_id is not distinct from $3
        and deleted_at is null
      limit 1
      for update`,
    [scope.conversationId, scope.userId, scope.organizationId],
  );

  if (!row) {
    throw createError.notFound('Conversation not found');
  }
  return row.active_leaf_message_id;
}

/**
 * Which row a write hangs off, from the three things a caller can mean.
 *
 * A uuid names the branch point. An explicit null means the root sibling
 * group, the edits of the opening turn, and must not be confused with the
 * third case, an absent parent, which is a caller that does not know about the
 * tree and continues from wherever the reader is.
 */
export function resolveParentId(
  requested: string | null | undefined,
  activeLeafMessageId: string | null,
): string | null {
  return requested === undefined ? activeLeafMessageId : requested;
}

export async function messageExists(
  tx: DatabaseAdapter,
  conversationId: string,
  messageId: string,
): Promise<boolean> {
  const [row] = await tx.query<{ id: string }>(
    'select id from web_messages where id = $1 and conversation_id = $2 and deleted_at is null limit 1',
    [messageId, conversationId],
  );
  return Boolean(row);
}

export async function assertParentInConversation(
  tx: DatabaseAdapter,
  conversationId: string,
  parentId: string,
): Promise<void> {
  if (!(await messageExists(tx, conversationId, parentId))) {
    throw createError.notFound('Parent message not found');
  }
}

/**
 * Which row a generated answer hangs off, for a writer that carries no parent
 * of its own, the server-side persistence net, which knows only the
 * conversation and the id it was told to write.
 *
 * Every flow that saves its question first leaves that question as the leaf, so
 * the leaf is the parent. Regeneration is the one that does not: it posts
 * nothing before the stream, so the leaf is still the answer being replaced,
 * and hanging the new answer off it would append a turn where the reader asked
 * for a sibling. The question that answer already answers is its own parent.
 *
 * This is also what makes a replay idempotent: a second persist of the same
 * turn reads its own row as the leaf and resolves to the same parent instead of
 * to itself.
 */
export async function resolveAnsweredParentId(
  tx: DatabaseAdapter,
  conversationId: string,
  activeLeafMessageId: string,
): Promise<string | null> {
  const [leaf] = await tx.query<{ role: string; parent_id: string | null }>(
    'select role, parent_id from web_messages where id = $1 and conversation_id = $2 and deleted_at is null limit 1',
    [activeLeafMessageId, conversationId],
  );

  if (!leaf) return null;
  return leaf.role === 'assistant' ? leaf.parent_id : activeLeafMessageId;
}

/**
 * Whether this conversation has never been given a tree, which is the question
 * {@link stampLinearParents} and {@link resolveLinearTail} both need answered
 * before they are allowed to run.
 *
 * A null leaf is not that answer. The leaf goes back to null whenever the row
 * it pointed at is deleted and that row was a thread root, so a conversation
 * full of branches can sit at a null leaf and still be nothing like linear.
 * Only the absence of a single parent pointer proves it.
 */
export async function conversationIsUnbranched(
  tx: DatabaseAdapter,
  conversationId: string,
): Promise<boolean> {
  const [row] = await tx.query<{ unbranched: boolean }>(
    `select not exists (
       select 1
         from web_messages
        where conversation_id = $1
          and parent_id is not null
     ) as unbranched`,
    [conversationId],
  );
  return row?.unbranched ?? false;
}

/**
 * Gives a conversation that has only ever been linear the parent pointers its
 * history implies, so the row about to be inserted has something to branch
 * from. Must run before that insert: the new row would otherwise fall inside
 * the same window and be chained onto the transcript instead of branching off
 * it.
 *
 * `parent_id is null` makes it safe to run twice, a conversion that already
 * happened matches no rows. It is NOT safe to run on a conversation that has
 * branched: every root of a sibling group is deliberately null-parented, and
 * the window below would chain each one onto whichever row happens to precede
 * it in time, folding separate branches into a single line. Callers gate on
 * {@link conversationIsUnbranched}, never on the leaf being null.
 *
 * A deleted row is left out of the chain: no reader is sent it, so a turn hung
 * off one would end the walk up from the leaf and hide every turn before it.
 */
export async function stampLinearParents(
  tx: DatabaseAdapter,
  conversationId: string,
): Promise<void> {
  await tx.execute(
    `update web_messages as message
        set parent_id = ordered.previous_id
       from (
         select id, lag(id) over (order by created_at, id) as previous_id
           from web_messages
          where conversation_id = $1
            and deleted_at is null
       ) as ordered
      where message.id = ordered.id
        and message.conversation_id = $1
        and message.parent_id is null
        and ordered.previous_id is not null`,
    [conversationId],
  );
}

/**
 * The last row of a conversation in the ordering {@link stampLinearParents}
 * chains by, which is the leaf a just-converted conversation has but has never
 * had to record. A write that names no parent of its own continues from here
 * rather than starting a second root.
 *
 * Carries the same precondition as the conversion it follows: on a conversation
 * that has already branched this returns the newest row across every branch,
 * which is the end of no particular thread. {@link resolveThreadEnd} answers for
 * both kinds.
 */
export async function resolveLinearTail(
  tx: DatabaseAdapter,
  conversationId: string,
): Promise<string | null> {
  const [tail] = await tx.query<{ id: string }>(
    `select id
       from web_messages
      where conversation_id = $1
        and deleted_at is null
      order by created_at desc, id desc
      limit 1`,
    [conversationId],
  );
  return tail?.id ?? null;
}

/**
 * Where a tree that records no leaf ends: its newest first message, then the
 * newest child at each step. That is where the pager lands by default and where a
 * delete leaves the reader, so for a leaf lost by an older delete it is the answer
 * that delete would give today. A conversation with no parent pointer is absent
 * from the result: it is linear, or its versions cannot be told from turns.
 */
export async function resolveUnrecordedLeaves(
  db: DatabaseAdapter,
  conversationIds: readonly string[],
): Promise<Map<string, string>> {
  if (conversationIds.length === 0) return new Map();
  const rows = await db.query<{ conversation_id: string; id: string }>(
    `with recursive newest_row as (
       select distinct on (message.conversation_id, message.parent_id)
              message.conversation_id, message.parent_id, message.id
         from web_messages as message
        where message.conversation_id = any($1::uuid[])
          and message.deleted_at is null
          and exists (
            select 1
              from web_messages as child
             where child.conversation_id = message.conversation_id
               and child.parent_id is not null
               and child.deleted_at is null
          )
        order by message.conversation_id, message.parent_id, message.created_at desc, message.id desc
     ),
     line as (
       select conversation_id, id, 0 as depth
         from newest_row
        where parent_id is null
       union all
       select newest_row.conversation_id, newest_row.id, line.depth + 1
         from line
         join newest_row
           on newest_row.conversation_id = line.conversation_id
          and newest_row.parent_id = line.id
        where line.depth < $2
     )
     select distinct on (conversation_id) conversation_id::text as conversation_id, id::text as id
       from line
      order by conversation_id, depth desc`,
    [conversationIds, MAX_THREAD_WALK_DEPTH],
  );
  return new Map(rows.map((row) => [row.conversation_id, row.id]));
}

/**
 * The row a write that names no parent continues from: the recorded leaf, the
 * last row of a conversation that has never branched, which is given its parents
 * first, or the end of a tree nobody recorded. Null only when there is no row.
 */
export async function resolveThreadEnd(
  tx: DatabaseAdapter,
  conversationId: string,
  activeLeafMessageId: string | null,
): Promise<string | null> {
  if (activeLeafMessageId !== null) return activeLeafMessageId;
  if (await conversationIsUnbranched(tx, conversationId)) {
    await stampLinearParents(tx, conversationId);
  } else {
    const leaves = await resolveUnrecordedLeaves(tx, [conversationId]);
    const leaf = leaves.get(conversationId);
    if (leaf) return leaf;
  }
  return resolveLinearTail(tx, conversationId);
}

/** Selects, for a row of `web_conversations`, whether any of its messages names a parent. */
export const HAS_THREAD_PARENTS_SQL = `exists (
         select 1
           from web_messages
          where web_messages.conversation_id = web_conversations.id
            and web_messages.parent_id is not null
       ) as has_thread_parents`;

/**
 * Moves the visible path onto a row in the same transaction that created it.
 * Doing it here rather than in a follow-up request closes the window where a
 * crash leaves a sibling nobody can navigate to. Null puts the conversation
 * back to linear, which is the only honest answer once the path is gone.
 *
 * `updated_at` is deliberately untouched: an insert does not bump it today, and
 * the sync cursor rides on the `server_version` trigger, which fires anyway.
 */
export async function setActiveLeaf(
  tx: DatabaseAdapter,
  scope: ThreadScope,
  messageId: string | null,
): Promise<void> {
  await tx.execute(
    `update web_conversations
        set active_leaf_message_id = $1
      where id = $2
        and user_id = $3
        and organization_id is not distinct from $4`,
    [messageId, scope.conversationId, scope.userId, scope.organizationId],
  );
}

// The descent below tracks depth to find the end of a path, so it cannot dedupe
// its way out of a cycle the way the subtree walk can. A parent pointer only
// ever names a row that already existed, so no cycle should exist to find; the
// bound is here so that a row corrupted by something outside these routes costs
// one wrong answer rather than a connection that never returns.
const MAX_THREAD_WALK_DEPTH = 10_000;

export function wantsSubtreeDelete(url: URL): boolean {
  return (
    url.searchParams.get(MANAGED_CLOUD_MESSAGE_SUBTREE_PARAM) ===
    MANAGED_CLOUD_MESSAGE_SUBTREE_VALUE
  );
}

/**
 * Hands a message's children to its own parent, which is what keeps a plain
 * delete looking exactly as it always has: the turn disappears and the ones
 * around it close up. It also has to happen before the delete, because
 * `parent_id` is NO ACTION and Postgres would otherwise refuse the row.
 */
export async function spliceMessageChildren(
  tx: DatabaseAdapter,
  conversationId: string,
  messageId: string,
  parentId: string | null,
): Promise<void> {
  await tx.execute(
    `update web_messages
        set parent_id = $1::uuid
      where conversation_id = $2
        and parent_id = $3`,
    [parentId, conversationId, messageId],
  );
}

export async function collectSubtree(
  tx: DatabaseAdapter,
  conversationId: string,
  messageId: string,
): Promise<string[]> {
  // UNION rather than UNION ALL: it dedupes on the id itself, so the working
  // set cannot exceed the conversation and the walk terminates even if a row
  // somehow points back into its own ancestry.
  const rows = await tx.query<{ id: string }>(
    `with recursive doomed as (
       select id
         from web_messages
        where id = $1
          and conversation_id = $2
       union
       select child.id
         from web_messages child
         join doomed on child.parent_id = doomed.id
        where child.conversation_id = $2
     )
     select id from doomed`,
    [messageId, conversationId],
  );
  return rows.map((row) => row.id);
}

/**
 * Where the reader should land once a variant and everything under it is gone:
 * the end of the newest sibling that survives, or the branch point itself when
 * the deleted variant was the only one left.
 *
 * Descending by newest child at each step matches the pager, which shows the
 * newest variant of a group by default, so the path restored here is the one
 * the reader would have got by paging to that sibling by hand.
 */
export async function resolveSurvivingLeaf(
  tx: DatabaseAdapter,
  conversationId: string,
  messageId: string,
  parentId: string | null,
): Promise<string | null> {
  const [sibling] = await tx.query<{ id: string }>(
    `select id
       from web_messages
      where conversation_id = $1
        and deleted_at is null
        and parent_id is not distinct from $2::uuid
        and id <> $3
      order by created_at desc, id desc
      limit 1`,
    [conversationId, parentId, messageId],
  );

  if (!sibling) return parentId;

  const [deepest] = await tx.query<{ id: string }>(
    `with recursive newest_child as (
       select distinct on (parent_id) parent_id, id
         from web_messages
        where conversation_id = $2
          and deleted_at is null
          and parent_id is not null
        order by parent_id, created_at desc, id desc
     ),
     chain as (
       select $1::uuid as id, 0 as depth
       union all
       select newest_child.id, chain.depth + 1
         from chain
         join newest_child on newest_child.parent_id = chain.id
        where chain.depth < $3
     )
     select id from chain order by depth desc limit 1`,
    [sibling.id, conversationId, MAX_THREAD_WALK_DEPTH],
  );

  return deepest?.id ?? sibling.id;
}

/**
 * Says on a question that its last answer was deleted, so no reader takes it for
 * one the model never answered. The server twin of `questionLeftUnanswered`: a
 * question is its answer's parent, or in a chat that has never branched the live
 * row right before it. Runs while the answer is still a row, after its children
 * were handed on.
 */
const MARK_ANSWER_DELETED_SQL = `
  with answer as (
    select id, parent_id, created_at
      from web_messages
     where id = $2 and conversation_id = $1 and role = 'assistant'
  ), question as (
    select before.id, before.role, before.created_at, answer.parent_id is null as linear
      from answer
      join web_messages as before
        on before.conversation_id = $1
       and before.deleted_at is null
       and case when answer.parent_id is not null then before.id = answer.parent_id
             else (before.created_at, before.id) < (answer.created_at, answer.id)
              and not exists (
                select 1 from web_messages where conversation_id = $1 and parent_id is not null
              ) end
     order by before.created_at desc, before.id desc
     limit 1
  )
  update web_messages as message
     set metadata = ${mergeJsonbObjectSql(
       'message.metadata',
       `'{"${ANSWER_DELETED_METADATA_KEY}": true}'::jsonb`,
     )}
    from question
   where message.id = question.id
     and question.role = 'user'
     and not exists (
       select 1
         from web_messages as other
        where other.conversation_id = $1
          and other.deleted_at is null
          and other.role = 'assistant'
          and other.id <> $2
          and case when question.linear then other.id = (
                select following.id
                  from web_messages as following
                 where following.conversation_id = $1
                   and following.deleted_at is null
                   and following.id <> $2
                   and (following.created_at, following.id) > (question.created_at, question.id)
                 order by following.created_at, following.id
                 limit 1
              ) else other.parent_id = question.id end
     )`;

export async function markAnswerDeleted(
  tx: DatabaseAdapter,
  conversationId: string,
  answerId: string,
): Promise<void> {
  await tx.execute(MARK_ANSWER_DELETED_SQL, [conversationId, answerId]);
}

/**
 * Takes one message out of its thread: its children close up around it, a reader
 * standing on it moves to the newest version left beside it, and a question left
 * without an answer says so. The row itself is still there for the caller to
 * delete. Returns where the reader went, or undefined when they did not move.
 */
export async function detachMessage(
  tx: DatabaseAdapter,
  scope: ThreadScope,
  target: { id: string; parent_id: string | null },
  readerLeafId: string | null,
): Promise<string | null | undefined> {
  await spliceMessageChildren(tx, scope.conversationId, target.id, target.parent_id);
  await markAnswerDeleted(tx, scope.conversationId, target.id);
  if (readerLeafId !== target.id) return undefined;
  const survivingLeafId = await resolveSurvivingLeaf(
    tx,
    scope.conversationId,
    target.id,
    target.parent_id,
  );
  await setActiveLeaf(tx, scope, survivingLeafId);
  return survivingLeafId;
}

// A short count means the statement declined a row, which can only be a hold,
// so the whole transaction is refused rather than left spliced around it.
export async function deleteMessages(
  tx: DatabaseAdapter,
  conversationId: string,
  messageIds: string[],
  scope?: ThreadScope,
): Promise<void> {
  const exclusion = legalHoldExclusion('message', { alias: 'm', nextParamIndex: 3 });
  const deleted = await tx.query<{ id: string }>(
    `delete from web_messages m
      where m.conversation_id = $1 and m.id = any($2::uuid[])
        and ${exclusion.sql}
      returning m.id`,
    [conversationId, messageIds, ...exclusion.params],
  );
  if (deleted.length === messageIds.length) return;

  const kept = new Set(deleted.map((row) => row.id));
  await refuseHeldDeletion({
    resourceType: 'message',
    resourceId: messageIds.find((id) => !kept.has(id)) ?? conversationId,
    userId: scope?.userId ?? '',
    organizationId: scope?.organizationId ?? null,
  });
}

export function isHttpError(error: unknown): boolean {
  return (
    typeof error === 'object' && error !== null && ('status' in error || 'statusCode' in error)
  );
}
