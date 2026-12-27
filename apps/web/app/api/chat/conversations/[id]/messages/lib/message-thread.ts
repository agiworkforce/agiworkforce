import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  ANSWER_DELETED_METADATA_KEY,
  MANAGED_CLOUD_MESSAGE_SUBTREE_PARAM,
  MANAGED_CLOUD_MESSAGE_SUBTREE_VALUE,
  SIRI_MESSAGE_SOURCE,
  deepestDescendant,
  readsInLine,
  threadEnd,
} from '@agiworkforce/cloud-contracts';
import { createError } from '@/lib/errors';
import { logger } from '@/lib/logger';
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

/**
 * On a question, the run that was started to answer it. The server alone writes it, in the
 * transaction that admits the run, so a request refused because of that run can tell whether
 * the answer being written is its own.
 */
const ANSWERING_RUN_METADATA_KEY = 'answeringRunId';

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
const SAVED_AGAIN_SQL = `
  on conflict (id) do update
    set content = excluded.content,
        metadata = ${withServerOwnedMetadataKeptSql('web_messages', ASSISTANT_CONTENT_PRESERVED_METADATA_SQL)}
          || jsonb_strip_nulls(jsonb_build_object(
               '${ANSWERING_RUN_METADATA_KEY}', web_messages.metadata -> '${ANSWERING_RUN_METADATA_KEY}'
             )),
        model = excluded.model
    where web_messages.conversation_id = excluded.conversation_id
      and ${CLIENT_ASSISTANT_CONTENT_WRITE_ALLOWED_SQL}
  returning id, parent_id, role, content, model, provider, input_tokens, output_tokens, created_at, metadata,
            (web_messages.xmax = 0) as inserted
`;

export const INSERT_MESSAGE_SQL = `
  insert into web_messages (id, conversation_id, role, content, model, metadata, parent_id)
  values (coalesce($1::uuid, gen_random_uuid()), $2, $3, $4, $5,
          $6::jsonb - '${ASSISTANT_CONTENT_EDIT_METADATA_KEY}' - '${ANSWERING_RUN_METADATA_KEY}', $7::uuid)
  ${SAVED_AGAIN_SQL}`;

/**
 * Narrows a query on `web_conversations`, called `c`, to a chat that has never
 * branched, and holds that chat's row until the statement commits.
 *
 * A write that names no parents has to decide this in the statement that inserts. A
 * branch takes the same row lock and records the end it creates, so a write that
 * waited behind one finds the end on the row it waited for and matches nothing: left
 * to an earlier read, it would store a message outside the thread. The end is asked
 * for on the row alone, because a waiting statement still sees the old messages.
 */
export const HOLDS_UNBRANCHED_THREAD_SQL = `
          and c.active_leaf_message_id is null
          and not exists (
            select 1
              from public.web_messages as threaded
             where threaded.conversation_id = c.id
               and threaded.parent_id is not null
          )
          for update of c`;

/**
 * The time to store on a new message: now, and later than every message the conversation
 * already holds. Without parents the time alone orders them, readers tell it apart by the
 * millisecond, and one transaction has one `now()`, so the messages of one save are
 * stamped ahead of the clock and the next save can come before that time has passed.
 *
 * `conversationId` is an SQL expression.
 */
export function nextMessageTimeSql(conversationId: string): string {
  return `greatest(now(), (
           select max(held.created_at) + interval '1 millisecond'
             from public.web_messages as held
            where held.conversation_id = ${conversationId}
         ))`;
}

/**
 * {@link INSERT_MESSAGE_SQL} for a chat that has never branched, followed by its owner
 * and its workspace; no row when it has versions.
 */
export const INSERT_UNBRANCHED_MESSAGE_SQL = `
  insert into web_messages
    (id, conversation_id, role, content, model, metadata, parent_id, created_at)
  select coalesce($1::uuid, gen_random_uuid()), c.id, $3::text, $4::text, $5::text,
         $6::jsonb - '${ASSISTANT_CONTENT_EDIT_METADATA_KEY}' - '${ANSWERING_RUN_METADATA_KEY}', $7::uuid,
         ${nextMessageTimeSql('c.id')}
    from public.web_conversations c
   where c.id = $2::uuid
          and c.user_id = $8
          and c.organization_id is not distinct from $9::uuid
          and c.deleted_at is null
         ${HOLDS_UNBRANCHED_THREAD_SQL}
  ${SAVED_AGAIN_SQL}`;

/**
 * The recorded leaf of a row of `web_conversations`, or null when it was deleted: a
 * message hung from a deleted one would be all the reader sees. It looks for a deleted
 * leaf and not for a live one, because a statement that waited for the row lock reads
 * the new leaf from the row but cannot see a message committed while it waited.
 */
export const RECORDED_LEAF_SQL = `case when exists (
         select 1
           from public.web_messages as gone
          where gone.id = active_leaf_message_id
            and gone.deleted_at is not null
       ) then null else active_leaf_message_id end as active_leaf_message_id`;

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
    `select ${RECORDED_LEAF_SQL}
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
 * Whether this conversation has never been given a tree, which is what lets a write
 * that names no parent stay a parentless insert.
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
 * Whether the turns of a conversation without a recorded leaf stand one after
 * another, although some of them may name a parent. A chat started through Siri, or
 * one whose tree lost its end, was continued by clients that named no parent, and
 * those turns were stored parentless: they are not versions of the first message.
 * An answer is never a version of a question, which tells them apart. A Siri
 * follow-up still waiting for its answer is told by where the chat came from.
 *
 * `conversationId` is an SQL expression. The client twin is `readsInLine`.
 */
function readsInLineSql(conversationId: string): string {
  return `(
    not exists (
      select 1
        from web_messages as child
       where child.conversation_id = ${conversationId}
         and child.parent_id is not null
         and child.deleted_at is null
    )
    or exists (
      select 1
        from web_messages as root
       where root.conversation_id = ${conversationId}
         and root.parent_id is null
         and root.deleted_at is null
      having count(*) > 1
         and (
           bool_or(root.role = 'assistant')
           or (
             bool_or(root.metadata ->> 'source' is not distinct from '${SIRI_MESSAGE_SOURCE}')
             and bool_and(
               root.metadata ->> 'source' is not distinct from '${SIRI_MESSAGE_SOURCE}'
               or not exists (
                 select 1
                   from web_messages as reply
                  where reply.conversation_id = ${conversationId}
                    and reply.parent_id = root.id
                    and reply.deleted_at is null
               )
             )
           )
         )
    )
  )`;
}

export async function conversationReadsInLine(
  tx: DatabaseAdapter,
  conversationId: string,
): Promise<boolean> {
  const [row] = await tx.query<{ in_line: boolean }>(
    `select ${readsInLineSql('$1::uuid')} as in_line`,
    [conversationId],
  );
  return row?.in_line ?? false;
}

/**
 * Whether the turns of a conversation stand in a line although some of them name a
 * parent. Asked before a message is taken out, because a parentless answer can be the
 * only sign of it: once that answer is gone the turns would read as versions of the
 * first message, all but the last behind its arrows, so {@link recordLine} has to
 * follow.
 */
export async function lineNeedsRecording(
  tx: DatabaseAdapter,
  conversationId: string,
  activeLeafMessageId: string | null,
): Promise<boolean> {
  return (
    activeLeafMessageId === null &&
    !(await conversationIsUnbranched(tx, conversationId)) &&
    (await conversationReadsInLine(tx, conversationId))
  );
}

/** Records the parents and the end of what is left of such a conversation. */
export async function recordLine(tx: DatabaseAdapter, scope: ThreadScope): Promise<void> {
  await setActiveLeaf(tx, scope, await stampLinearParents(tx, scope.conversationId));
}

/**
 * Hangs every live message whose parent was deleted from the nearest message above it
 * that is still there. A delete does this itself now; an older sync push did not, and
 * the walk up from the end stops at such a gap and hides every turn above it.
 */
export async function closeGapsLeftByDeletes(
  tx: DatabaseAdapter,
  conversationId: string,
): Promise<void> {
  await tx.execute(
    `with recursive climb as (
       select child.id, gone.parent_id as heir, 0 as depth
         from web_messages as child
         join web_messages as gone on gone.id = child.parent_id
        where child.conversation_id = $1
          and child.deleted_at is null
          and gone.deleted_at is not null
       union all
       select climb.id, gone.parent_id, climb.depth + 1
         from climb
         join web_messages as gone on gone.id = climb.heir
        where gone.deleted_at is not null
          and climb.depth < $2
     ),
     place as (
       select distinct on (id) id, heir
         from climb
        order by id, depth desc
     )
     update web_messages as message
        set parent_id = place.heir
       from place
      where message.id = place.id
        and message.conversation_id = $1`,
    [conversationId, MAX_THREAD_WALK_DEPTH],
  );
}

/** Whether a row of `web_conversations` ends on, or has a turn hung from, a deleted message. */
export const THREAD_HAS_GAPS_SQL = `(
         exists (
           select 1
             from public.web_messages as gone
            where gone.id = web_conversations.active_leaf_message_id
              and gone.deleted_at is not null
         )
         or exists (
           select 1
             from public.web_messages as child
             join public.web_messages as gone on gone.id = child.parent_id
            where child.conversation_id = web_conversations.id
              and child.deleted_at is null
              and gone.deleted_at is not null
         )
       ) as thread_has_gaps`;

/** The longest a read waits for a writer before it reads a broken thread unmended. */
const MEND_LOCK_TIMEOUT = '250ms';

/**
 * Mends a thread {@link THREAD_HAS_GAPS_SQL} found before it is read, so the page, the
 * sync pull and every other reader walk the same whole path. It writes once per chat:
 * a mended thread has no gaps to find.
 *
 * The read does not depend on it. A chat deleted meanwhile, one another writer holds,
 * or a database that takes no writes keeps its gaps, and {@link readAsMended} then says
 * what the reader is shown.
 */
export async function mendThread(db: DatabaseAdapter, scope: ThreadScope): Promise<void> {
  try {
    await db.transaction(async (tx) => {
      await tx.query(`select set_config('lock_timeout', $1, true)`, [MEND_LOCK_TIMEOUT]);
      const leafId = await lockConversationThread(tx, scope);
      await closeGapsLeftByDeletes(tx, scope.conversationId);
      if (leafId !== null) return;
      await setActiveLeaf(tx, scope, await resolveThreadEnd(tx, scope.conversationId, null));
    });
  } catch (error) {
    logger.warn(
      { error, conversationId: scope.conversationId },
      'A thread with a gap was read without being mended',
    );
  }
}

export interface MendedThread {
  /** The parent of every live message whose own parent was deleted. */
  parents: ReadonlyMap<string, string | null>;
  /** Where the chat ends for a reader; null when every message of it is on the path. */
  endId: string | null;
}

/**
 * What {@link mendThread} would have made of a thread that still has its gaps, for the
 * read that could not mend it. A phone never asks again for the rows it was sent, so
 * rows sent with a gap would keep it there after the chat itself was mended.
 */
export async function readAsMended(
  db: DatabaseAdapter,
  conversationId: string,
  activeLeafMessageId: string | null,
): Promise<MendedThread> {
  const rows = await db.query<{
    id: string;
    parent_id: string | null;
    role: string;
    source: unknown;
    deleted: boolean;
  }>(
    `select id::text as id, parent_id::text as parent_id, role, metadata -> 'source' as source,
            deleted_at is not null as deleted
       from web_messages
      where conversation_id = $1
      order by created_at, id`,
    [conversationId],
  );
  const stored = new Map(rows.map((row) => [row.id, row]));
  const nearestLive = (parentId: string | null): string | null => {
    let id = parentId;
    for (let depth = 0; id !== null && depth < MAX_THREAD_WALK_DEPTH; depth += 1) {
      const row = stored.get(id);
      if (!row?.deleted) return id;
      id = row.parent_id;
    }
    return null;
  };

  const parents = new Map<string, string | null>();
  const live = rows.flatMap((row, place) => {
    if (row.deleted) return [];
    const parentId = nearestLive(row.parent_id);
    if (parentId !== row.parent_id) parents.set(row.id, parentId);
    // The place keeps the order of the database, which is finer than a millisecond.
    const createdAt = String(place).padStart(10, '0');
    return [{ id: row.id, parentId, role: row.role, createdAt, metadata: { source: row.source } }];
  });
  const endId =
    activeLeafMessageId !== null && stored.get(activeLeafMessageId)?.deleted === false
      ? deepestDescendant(live, activeLeafMessageId)
      : readsInLine(live, null)
        ? null
        : threadEnd(live, null);
  return { parents, endId };
}

/** A row as a reader is sent it, hung from where {@link readAsMended} says. */
export function withMendedParent<Row extends { id: string; parent_id?: string | null }>(
  row: Row,
  thread: MendedThread | null | undefined,
): Row {
  const parentId = thread?.parents.get(row.id);
  return parentId === undefined ? row : { ...row, parent_id: parentId };
}

/**
 * Whether live turns hang below the recorded end of a row of `web_conversations`. A
 * question saved again to be answered again leaves the end on itself, and stays there
 * when no answer follows; {@link newestDescendants} is then where the chat ends for a
 * reader. The record is left alone, because the answer still to come hangs from it.
 */
export const END_HAS_TURNS_BELOW_SQL = `exists (
         select 1
           from public.web_messages as below
          where below.conversation_id = web_conversations.id
            and below.parent_id = web_conversations.active_leaf_message_id
            and below.deleted_at is null
       ) as end_has_turns_below`;

/** The newest live message hung from `parent`, for a walk that takes one step per row. */
function newestChildSql(conversationId: string, parent: string): string {
  return `(
    select message.id
      from web_messages as message
     where message.conversation_id = ${conversationId}
       and message.parent_id ${parent}
       and message.deleted_at is null
     order by message.created_at desc, message.id desc
     limit 1
  )`;
}

/**
 * Gives a conversation whose turns stand one after another the parent pointers its
 * history implies, so the row about to be inserted has something to branch
 * from. Must run before that insert: the new row would otherwise be chained onto
 * the transcript instead of branching off it.
 *
 * Every row without a live parent is hung from the end of the line the one before it
 * begins, and the end of the last line, the last turn, is returned. That end is followed through the parents and not read off the clock: Siri
 * wrote a question and its answer in one transaction, so both carry one timestamp.
 *
 * Running it twice changes nothing. It is NOT safe to run on a conversation that has
 * branched: every root of a sibling group is deliberately null-parented, and
 * chaining them would fold separate branches into a single line. Callers gate on
 * {@link conversationReadsInLine}, never on the leaf being null.
 *
 * A deleted row is left out of the chain: no reader is sent it, so a turn hung
 * off one would end the walk up from the leaf and hide every turn before it.
 */
export async function stampLinearParents(
  tx: DatabaseAdapter,
  conversationId: string,
): Promise<string | null> {
  const [last] = await tx.query<{ id: string }>(
    `with recursive root as (
       select message.id,
              row_number() over (order by message.created_at, message.id) as place
         from web_messages as message
        where message.conversation_id = $1
          and message.deleted_at is null
          and not exists (
            select 1
              from web_messages as parent
             where parent.id = message.parent_id
               and parent.conversation_id = $1
               and parent.deleted_at is null
          )
     ),
     line as (
       select place, id, 0 as depth
         from root
       union all
       select line.place, child.id, line.depth + 1
         from line
        cross join lateral ${newestChildSql('$1', '= line.id')} as child
        where line.depth < $2
     ),
     line_end as (
       select distinct on (place) place, id
         from line
        order by place, depth desc
     ),
     stamped as (
       update web_messages as message
          set parent_id = line_end.id
         from root
         join line_end on line_end.place = root.place - 1
        where message.id = root.id
          and message.conversation_id = $1
     )
     select id from line_end order by place desc limit 1`,
    [conversationId, MAX_THREAD_WALK_DEPTH],
  );
  return last?.id ?? null;
}

/**
 * Where a tree that records no leaf ends: its newest first message, then the
 * newest child at each step. That is where the pager lands by default and where a
 * delete leaves the reader, so for a leaf lost by an older delete it is the answer
 * that delete would give today. A conversation whose turns stand in a line is absent
 * from the result: every message of it is on the path.
 *
 * It runs on every read of a chat without a leaf, so a chat that never branched
 * costs one index probe, and a tree one probe for each message on its path.
 */
export async function resolveUnrecordedLeaves(
  db: DatabaseAdapter,
  conversationIds: readonly string[],
): Promise<Map<string, string>> {
  if (conversationIds.length === 0) return new Map();
  const rows = await db.query<{ conversation_id: string; id: string }>(
    `with recursive line as (
       select conversation.id as conversation_id, root.id, 0 as depth
         from unnest($1::uuid[]) as conversation(id)
        cross join lateral ${newestChildSql('conversation.id', 'is null')} as root
        where not ${readsInLineSql('conversation.id')}
       union all
       select line.conversation_id, child.id, line.depth + 1
         from line
        cross join lateral ${newestChildSql('line.conversation_id', '= line.id')} as child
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
 * The row a write that names no parent continues from: the recorded leaf, the last
 * turn of a conversation that reads in a line, which is given its parents first, or
 * the end of a tree nobody recorded. Null only when there is no row. The leaf is read
 * with {@link RECORDED_LEAF_SQL}, under the row lock.
 */
export async function resolveThreadEnd(
  tx: DatabaseAdapter,
  conversationId: string,
  activeLeafMessageId: string | null,
): Promise<string | null> {
  if (activeLeafMessageId !== null) return activeLeafMessageId;
  await closeGapsLeftByDeletes(tx, conversationId);
  if (await conversationReadsInLine(tx, conversationId)) {
    return stampLinearParents(tx, conversationId);
  }
  const leaves = await resolveUnrecordedLeaves(tx, [conversationId]);
  return leaves.get(conversationId) ?? resolveNewestMessage(tx, conversationId);
}

/**
 * {@link resolveThreadEnd} for a question, which follows the last turn a reader sees:
 * the newest one below the recorded end. An answer keeps the end itself, since the
 * phone saves a question again and then sends the new answer without naming a parent.
 */
export async function resolveShownEnd(
  tx: DatabaseAdapter,
  conversationId: string,
  activeLeafMessageId: string | null,
): Promise<string | null> {
  const endId = await resolveThreadEnd(tx, conversationId, activeLeafMessageId);
  return endId === null ? null : newestDescendant(tx, conversationId, endId);
}

/**
 * Where a question goes that continues from `parentId`, the last message its page shows. The
 * page can be behind: another tab may have added turns below that message, and the question
 * follows those, or it would be stored as a version beside them and hide them. Undefined when
 * the message is gone, or the chat stands in a line, so the question follows the shown end.
 */
export async function resolveContinuedParent(
  tx: DatabaseAdapter,
  conversationId: string,
  activeLeafMessageId: string | null,
  parentId: string,
): Promise<string | undefined> {
  if (activeLeafMessageId === null && (await conversationReadsInLine(tx, conversationId))) {
    return undefined;
  }
  if (!(await messageExists(tx, conversationId, parentId))) return undefined;
  return newestDescendant(tx, conversationId, parentId);
}

/**
 * Whether an answer to `questionId` may be stored without a parent in a chat that never
 * branched. Time alone orders such a chat, so the answer has to come right after its question:
 * with another message in between, it would be read as the answer to that one. A copy of an
 * answer that is already there changes no place. True as well for a question nobody stored.
 *
 * The arguments are SQL expressions; the question may be null.
 */
export function answerStaysInLineSql(
  conversationId: string,
  questionId: string,
  answerId: string,
): string {
  return `(
         exists (
           select 1
             from public.web_messages as answered
            where answered.id = ${answerId}
              and answered.conversation_id = ${conversationId}
              and answered.deleted_at is null
         )
         or not exists (
           select 1
             from public.web_messages as asked
             join public.web_messages as later
               on later.conversation_id = asked.conversation_id
              and later.deleted_at is null
              and (later.created_at, later.id) > (asked.created_at, asked.id)
            where asked.id = ${questionId}
              and asked.conversation_id = ${conversationId}
              and asked.deleted_at is null
         )
       )`;
}

export async function answerStaysInLine(
  tx: DatabaseAdapter,
  conversationId: string,
  questionId: string,
  answerId: string,
): Promise<boolean> {
  const [row] = await tx.query<{ stays: boolean }>(
    `select ${answerStaysInLineSql('$1::uuid', '$2::uuid', '$3::uuid')} as stays`,
    [conversationId, questionId, answerId],
  );
  return row?.stays ?? false;
}

/** The last resort for a tree whose every message hangs from one that is gone. */
async function resolveNewestMessage(
  tx: DatabaseAdapter,
  conversationId: string,
): Promise<string | null> {
  const [newest] = await tx.query<{ id: string }>(
    `select id
       from web_messages
      where conversation_id = $1
        and deleted_at is null
      order by created_at desc, id desc
      limit 1`,
    [conversationId],
  );
  return newest?.id ?? null;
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

/** What the table already holds under the id of a message about to be saved. */
export type StoredMessage = 'none' | 'live' | 'deleted';

export async function storedMessage(
  tx: DatabaseAdapter,
  conversationId: string,
  messageId: string | undefined,
): Promise<StoredMessage> {
  if (messageId === undefined) return 'none';
  const [row] = await tx.query<{ deleted: boolean }>(
    `select deleted_at is not null as deleted
       from web_messages
      where id = $1 and conversation_id = $2
      limit 1`,
    [messageId, conversationId],
  );
  if (!row) return 'none';
  return row.deleted ? 'deleted' : 'live';
}

const WITH_ANSWERING_RUN_SQL = mergeJsonbObjectSql(
  'question.metadata',
  `jsonb_build_object('${ANSWERING_RUN_METADATA_KEY}', $3::text)`,
);

/**
 * Records on a question which run answers it. A question the chat does not hold is left out. The
 * workspace is the one of the connection, as it is for the run itself.
 */
export async function recordAnsweringRun(
  tx: DatabaseAdapter,
  input: { userId: string; conversationId: string; questionId: string; runId: string },
): Promise<void> {
  await tx.execute(
    `update web_messages as question
        set metadata = ${WITH_ANSWERING_RUN_SQL}
       from web_conversations as conversation
      where question.id = $1
        and question.conversation_id = $2
        and question.role = 'user'
        and question.deleted_at is null
        and conversation.id = question.conversation_id
        and conversation.user_id = $4
        and conversation.deleted_at is null
        and conversation.organization_id is not distinct from public.current_app_org_id()`,
    [input.questionId, input.conversationId, input.runId, input.userId],
  );
}

/** A question the chat holds, with the run that was last started to answer it. */
export async function readStoredQuestion(
  db: DatabaseAdapter,
  conversationId: string,
  questionId: string,
): Promise<{ answeringRunId: string | null } | null> {
  const [question] = await db.query<{ answering_run_id: string | null }>(
    `select metadata ->> '${ANSWERING_RUN_METADATA_KEY}' as answering_run_id
       from web_messages
      where id = $1
        and conversation_id = $2
        and role = 'user'
        and deleted_at is null
      limit 1`,
    [questionId, conversationId],
  );
  return question ? { answeringRunId: question.answering_run_id ?? null } : null;
}

/**
 * A question no run was started for and nothing but later questions hangs from: the one case
 * in which the request that saved it may take it out again.
 */
export async function findQuestionNobodyAnswers(
  tx: DatabaseAdapter,
  conversationId: string,
  questionId: string,
): Promise<{ id: string; parent_id: string | null } | null> {
  const [question] = await tx.query<{ id: string; parent_id: string | null }>(
    `select id, parent_id
       from web_messages as question
      where id = $1
        and conversation_id = $2
        and role = 'user'
        and deleted_at is null
        and metadata ->> '${ANSWERING_RUN_METADATA_KEY}' is null
        and not exists (
          select 1
            from web_messages as reply
           where reply.parent_id = question.id
             and reply.role <> 'user'
             and reply.deleted_at is null
        )`,
    [questionId, conversationId],
  );
  return question ?? null;
}

/**
 * Hangs a question that was asked while `answerId` was being written, and its versions,
 * from that answer when the path to `endId` runs through it, and says whether it did.
 * Another device sent it below the same question, so left there it would be a version
 * beside the answer, and only one of the two would be on the path.
 */
async function placeLaterQuestion(
  tx: DatabaseAdapter,
  conversationId: string,
  endId: string | null,
  answerId: string,
): Promise<boolean> {
  if (endId === null || endId === answerId) return false;
  const moved = await tx.query<{ id: string }>(
    `with recursive question as (
       select asked.id
         from web_messages as answer
         join web_messages as asked on asked.id = answer.parent_id
        where answer.id = $3::uuid
          and answer.conversation_id = $2
          and answer.role = 'assistant'
          and asked.role = 'user'
     ),
     climb as (
       select message.id, message.parent_id, message.role, 0 as depth
         from question
         join web_messages as message on message.id = $1::uuid
        where message.conversation_id = $2
          and message.id <> question.id
       union all
       select message.id, message.parent_id, message.role, climb.depth + 1
         from climb
         join question on question.id <> climb.parent_id
         join web_messages as message
           on message.id = climb.parent_id and message.conversation_id = $2
        where climb.depth < $4
     )
     update web_messages as later
        set parent_id = $3::uuid
       from climb
       join question on question.id = climb.parent_id
      where climb.role = 'user'
        and later.conversation_id = $2
        and later.parent_id = question.id
        and later.role = 'user'
        and later.deleted_at is null
     returning later.id`,
    [endId, conversationId, answerId, MAX_THREAD_WALK_DEPTH],
  );
  return moved.length > 0;
}

/**
 * Where the visible path ends once `messageId` is saved: on a message the save
 * created, unless {@link placeLaterQuestion} put a later turn below it, and otherwise
 * where it was. A copy that arrives late, from another tab or after the server's own,
 * would else pull the end back above the turns that followed.
 *
 * The one move a repeated save makes is forward. When the path stops short of the
 * message, as it does once its question was saved again, it runs on through the
 * message to the newest turn below it.
 */
export async function endAfterSave(
  tx: DatabaseAdapter,
  conversationId: string,
  endId: string | null,
  messageId: string,
  stored: StoredMessage,
): Promise<string | null> {
  if (stored === 'none') {
    return (await placeLaterQuestion(tx, conversationId, endId, messageId)) ? endId : messageId;
  }
  if (stored === 'deleted' || endId === null || endId === messageId) return endId;
  const [above] = await tx.query<{ found: boolean }>(
    `with recursive climb as (
       select parent_id as id, 0 as depth
         from web_messages
        where id = $1 and conversation_id = $2
       union all
       select message.parent_id, climb.depth + 1
         from climb
         join web_messages as message
           on message.id = climb.id and message.conversation_id = $2
        where climb.depth < $4
     )
     select exists (select 1 from climb where id = $3::uuid) as found`,
    [messageId, conversationId, endId, MAX_THREAD_WALK_DEPTH],
  );
  return above?.found ? newestDescendant(tx, conversationId, messageId) : endId;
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

  return sibling ? newestDescendant(tx, conversationId, sibling.id) : parentId;
}

/** The end of the newest child at each step down from `messageId`, or the message itself. */
async function newestDescendant(
  tx: DatabaseAdapter,
  conversationId: string,
  messageId: string,
): Promise<string> {
  const [endId] = (await newestDescendants(tx, new Map([[conversationId, messageId]]))).values();
  return endId ?? messageId;
}

/**
 * Where a reader is shown the end of a chat, from the end it records: the newest turn
 * below it, or without one what {@link resolveUnrecordedLeaves} finds. Null when the
 * turns stand in a line, so that every message is on the path. The recorded end is read
 * with {@link RECORDED_LEAF_SQL}.
 */
export async function readShownEnd(
  db: DatabaseAdapter,
  conversationId: string,
  activeLeafMessageId: string | null,
): Promise<string | null> {
  if (activeLeafMessageId !== null) {
    return newestDescendant(db, conversationId, activeLeafMessageId);
  }
  const leaves = await resolveUnrecordedLeaves(db, [conversationId]);
  return leaves.get(conversationId) ?? null;
}

/** {@link newestDescendant} for one message in each of several conversations. */
export async function newestDescendants(
  db: DatabaseAdapter,
  messageIds: ReadonlyMap<string, string>,
): Promise<Map<string, string>> {
  if (messageIds.size === 0) return new Map();
  const rows = await db.query<{ conversation_id: string; id: string }>(
    `with recursive newest_child as (
       select start.conversation_id, start.id, 0 as depth
         from unnest($1::uuid[], $2::uuid[]) as start(conversation_id, id)
       union all
       select newest_child.conversation_id, child.id, newest_child.depth + 1
         from newest_child
        cross join lateral ${newestChildSql('newest_child.conversation_id', '= newest_child.id')} as child
        where newest_child.depth < $3
     )
     select distinct on (conversation_id) conversation_id::text as conversation_id, id::text as id
       from newest_child
      order by conversation_id, depth desc`,
    [[...messageIds.keys()], [...messageIds.values()], MAX_THREAD_WALK_DEPTH],
  );
  return new Map(rows.map((row) => [row.conversation_id, row.id]));
}

/**
 * Says on a question that its last answer was deleted, so no reader takes it for
 * one the model never answered. The server twin of `questionLeftUnanswered`: a
 * question is its answer's parent, or in a chat that reads in a line the live row
 * right before it. Runs while the answer is still a row, after its children
 * were handed on. `$3` says that the chat read in a line before the answer went.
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
              and ($3::boolean or ${readsInLineSql('$1')}) end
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
  wasInLine = false,
): Promise<void> {
  await tx.execute(MARK_ANSWER_DELETED_SQL, [conversationId, answerId, wasInLine]);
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
  wasInLine = false,
): Promise<string | null | undefined> {
  await spliceMessageChildren(tx, scope.conversationId, target.id, target.parent_id);
  await markAnswerDeleted(tx, scope.conversationId, target.id, wasInLine);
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
