import 'server-only';

import type { DatabaseAdapter } from '@agiworkforce/data-layer';
import {
  COUNCIL_MESSAGE_METADATA_KEY,
  COUNCIL_NOTICES,
  CouncilMessageReferenceSchema,
  isOpenCouncil,
  copyTitle,
  copyTitlePrefix,
  type ConversationCopyKind,
  type ManagedCloudConversationBranchGroup,
  type ManagedCloudConversationWire,
} from '@agiworkforce/cloud-contracts';
import { createError } from '@/lib/errors';
import { jsonbObjectSql } from '@/lib/server/jsonb-object-merge';
import { scheduleArtifactIndexing } from '@/app/api/chat/conversations/[id]/messages/lib/index-artifacts';
import { EXPLICIT_ARTIFACT_DERIVATION_POLICY } from '@agiworkforce/artifacts';
import {
  FreeDailyLimitError,
  assertFreeDailyAllowance,
} from '@/lib/services/tier-unit-quota-service';

const COUNCIL_LEFT_BEHIND =
  'A council was still working on this in the original chat when this branch was made.';

/** Whether a message is the answer of a council that has not ended. */
function waitsForCouncil(message: { metadata: Record<string, unknown> | null }): boolean {
  const council = CouncilMessageReferenceSchema.safeParse(
    message.metadata?.[COUNCIL_MESSAGE_METADATA_KEY],
  );
  return council.success && isOpenCouncil(council.data);
}

type CopiedAssistantMessage = {
  id: string;
  content: string;
  metadata: Record<string, unknown> | null;
};

type CopiedMessage = CopiedAssistantMessage & {
  source_message_id: string;
  role: string;
};

type BranchGroupRow = {
  local_message_id: string | null;
  source_conversation_id: string;
  branch_point_message_id: string;
  source_title: string | null;
  target_conversation_id: string;
  target_title: string | null;
  branch_created_at: string;
};

type BranchCapacityRow = {
  sibling_count: number | string;
  group_count: number | string;
};

type ForkConversationInput = {
  sourceConversationId: string;
  messageId: string;
  requestId: string;
  kind?: ConversationCopyKind | undefined;
};

const MAX_BRANCHES_PER_FORK = 50;
const MAX_FORK_POINTS_PER_CONVERSATION = 100;

// The name is stored with the chat, read on devices in other languages and counted by its
// word, so the word is English like the stored "Untitled" and "New Chat".
async function newChatTitle(
  tx: DatabaseAdapter,
  userId: string,
  title: string | null,
  kind: ConversationCopyKind,
): Promise<string> {
  const taken = await tx.query<{ title: string }>(
    `select conversation.title
       from public.web_conversations as conversation
      where conversation.user_id = $1
        and conversation.organization_id is not distinct from public.current_app_org_id()
        and conversation.deleted_at is null
        and starts_with(conversation.title, $2)`,
    [userId, copyTitlePrefix(title, kind)],
  );
  return copyTitle(
    title,
    kind,
    taken.map((row) => row.title),
  );
}

async function findIdempotentBranch(
  db: DatabaseAdapter,
  userId: string,
  requestId: string,
): Promise<ManagedCloudConversationWire | null> {
  const [conversation] = await db.query<ManagedCloudConversationWire>(
    `select target.id,
            target.organization_id,
            target.title,
            target.model,
            target.selected_route_id,
            target.project_id,
            target.pinned,
            target.starred,
            target.archived,
            target.is_temporary,
            target.created_at,
            target.updated_at
       from public.conversation_branches as branch
       join public.web_conversations as target
         on target.id = branch.target_conversation_id
        and target.user_id = $1
        and target.organization_id is not distinct from public.current_app_org_id()
        and target.deleted_at is null
      where branch.user_id = $1
        and branch.request_id = $2
      limit 1`,
    [userId, requestId],
  );
  return conversation ?? null;
}

export async function listConversationBranchGroups(
  db: DatabaseAdapter,
  userId: string,
  conversationId: string,
): Promise<ManagedCloudConversationBranchGroup[]> {
  const [ownedConversation] = await db.query<{ id: string }>(
    `select id
       from public.web_conversations
      where id = $1
        and user_id = $2
        and organization_id is not distinct from public.current_app_org_id()
        and deleted_at is null
      limit 1`,
    [conversationId, userId],
  );
  if (!ownedConversation) throw createError.notFound('Conversation not found');

  const rows = await db.query<BranchGroupRow>(
    `with relevant_groups as (
       select distinct branch.source_conversation_id,
                       branch.branch_point_message_id
         from public.conversation_branches as branch
        where branch.user_id = $2
          and branch.branch_point_message_id is not null
          and (
            branch.source_conversation_id = $1
            or branch.target_conversation_id = $1
          )
     )
     select case
              when group_row.source_conversation_id = $1
                then group_row.branch_point_message_id
              else active_map.target_message_id
            end as local_message_id,
            group_row.source_conversation_id,
            group_row.branch_point_message_id,
            source.title as source_title,
            member.target_conversation_id,
            target.title as target_title,
            member.created_at as branch_created_at
       from relevant_groups as group_row
       join public.conversation_branches as member
         on member.source_conversation_id = group_row.source_conversation_id
        and member.branch_point_message_id = group_row.branch_point_message_id
        and member.user_id = $2
       join public.web_conversations as source
         on source.id = group_row.source_conversation_id
        and source.user_id = $2
        and source.organization_id is not distinct from public.current_app_org_id()
        and source.deleted_at is null
       join public.web_conversations as target
         on target.id = member.target_conversation_id
        and target.user_id = $2
        and target.organization_id is not distinct from public.current_app_org_id()
        and target.deleted_at is null
       left join public.conversation_branches as active_branch
         on active_branch.target_conversation_id = $1
        and active_branch.source_conversation_id = group_row.source_conversation_id
        and active_branch.branch_point_message_id = group_row.branch_point_message_id
        and active_branch.user_id = $2
       left join public.conversation_branch_messages as active_map
         on active_map.branch_id = active_branch.id
        and active_map.source_message_id = group_row.branch_point_message_id
      order by group_row.source_conversation_id,
               group_row.branch_point_message_id,
               member.created_at,
               member.id
      limit 5000`,
    [conversationId, userId],
  );

  const groups = new Map<
    string,
    {
      messageId: string;
      activeConversationId: string;
      branches: Map<string, { conversationId: string; title: string }>;
    }
  >();

  for (const row of rows) {
    if (!row.local_message_id) continue;
    const key = `${row.source_conversation_id}:${row.branch_point_message_id}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        messageId: row.local_message_id,
        activeConversationId: conversationId,
        branches: new Map(),
      };
      group.branches.set(row.source_conversation_id, {
        conversationId: row.source_conversation_id,
        title: row.source_title?.trim() || 'Untitled',
      });
      groups.set(key, group);
    }
    group.branches.set(row.target_conversation_id, {
      conversationId: row.target_conversation_id,
      title: row.target_title?.trim() || 'Untitled',
    });
  }

  return [...groups.values()].flatMap((group) => {
    const branches = [...group.branches.values()];
    if (branches.length < 2 || branches.length > MAX_BRANCHES_PER_FORK) return [];
    return [{ ...group, branches }];
  });
}

export async function forkConversation(
  db: DatabaseAdapter,
  userId: string,
  input: ForkConversationInput,
): Promise<ManagedCloudConversationWire> {
  // The transaction's `tx` adapter is bound to a pooled connection that is
  // released the moment the callback below returns (NeonDatabaseAdapter.
  // transaction() calls client.release() in its `finally`), so indexing must
  // be scheduled with the outer `db` AFTER commit, never with `tx` inside the
  // callback -- firing it there would run against a connection the pool may
  // have already handed to an unrelated request.
  let copiedAssistantMessages: CopiedAssistantMessage[] = [];

  try {
    await assertFreeDailyAllowance({
      db,
      userId,
      requested: { conversation_creates: 1, message_writes: 1 },
    });
  } catch (error) {
    const replay =
      error instanceof FreeDailyLimitError
        ? await findIdempotentBranch(db, userId, input.requestId)
        : null;
    if (!replay) throw error;
    return replay;
  }

  const target = await db.transaction(async (tx) => {
    const existing = await findIdempotentBranch(tx, userId, input.requestId);
    if (existing) return existing;

    const [source] = await tx.query<
      ManagedCloudConversationWire & { google_user_data_at: string | Date | null }
    >(
      `select id,
              organization_id,
              title,
              model,
              selected_route_id,
              project_id,
              pinned,
              starred,
              archived,
              is_temporary,
              google_user_data_at,
              created_at,
              updated_at
         from public.web_conversations
        where id = $1
          and user_id = $2
          and organization_id is not distinct from public.current_app_org_id()
          and deleted_at is null
        limit 1
        for update`,
      [input.sourceConversationId, userId],
    );
    if (!source) throw createError.notFound('Conversation not found');

    const [forkPoint] = await tx.query<{ id: string }>(
      `select message.id
         from public.web_messages as message
         join public.web_conversations as conversation
           on conversation.id = message.conversation_id
          and conversation.user_id = $3
          and conversation.organization_id is not distinct from public.current_app_org_id()
          and conversation.deleted_at is null
        where message.id = $1
          and message.conversation_id = $2
          and message.deleted_at is null
        limit 1`,
      [input.messageId, input.sourceConversationId, userId],
    );
    if (!forkPoint) throw createError.notFound('Fork-point message not found');

    const [capacity] = await tx.query<BranchCapacityRow>(
      `select count(*) filter (
                where branch.branch_point_message_id = $2
              )::int as sibling_count,
              count(distinct branch.branch_point_message_id)::int as group_count
         from public.conversation_branches as branch
        where branch.source_conversation_id = $1
          and branch.user_id = $3`,
      [input.sourceConversationId, input.messageId, userId],
    );
    const siblingCount = Number(capacity?.sibling_count ?? 0);
    const groupCount = Number(capacity?.group_count ?? 0);
    if (siblingCount >= MAX_BRANCHES_PER_FORK - 1) {
      throw createError.validation('This message already has the maximum number of branches');
    }
    if (siblingCount === 0 && groupCount >= MAX_FORK_POINTS_PER_CONVERSATION) {
      throw createError.validation('This conversation already has the maximum number of forks');
    }

    // A branch carries the source's messages, so it carries the source's Google
    // user data marker too: without it the copied Gmail or Drive text would
    // route like a chat that never held any.
    const [target] = await tx.query<ManagedCloudConversationWire>(
      `insert into public.web_conversations
         (id, user_id, organization_id, title, model, project_id, is_temporary, google_user_data_at, selected_route_id, activated_at)
       values ($1, $2, public.current_app_org_id(), $3, $4, $5, $6, $7::timestamptz, $8, now())
       on conflict (id) do nothing
       returning id,
                 organization_id,
                 title,
                 model,
                 selected_route_id,
                 project_id,
                 pinned,
                 starred,
                 archived,
                 is_temporary,
                 created_at,
                 updated_at`,
      [
        input.requestId,
        userId,
        await newChatTitle(tx, userId, source.title, input.kind ?? 'branch'),
        source.model,
        source.is_temporary ? null : source.project_id,
        source.is_temporary,
        source.google_user_data_at ?? null,
        source.selected_route_id ?? null,
      ],
    );

    if (!target) {
      const raced = await findIdempotentBranch(tx, userId, input.requestId);
      if (raced) return raced;
      throw createError.validation('Branch request id is already in use');
    }

    await tx.execute(
      `insert into public.conversation_branches
         (id,
          source_conversation_id,
          target_conversation_id,
          branch_point_message_id,
          user_id,
          request_id)
       values ($1, $2, $1, $3, $4, $1)`,
      [input.requestId, input.sourceConversationId, input.messageId, userId],
    );

    // The final SELECT returns the copied assistant rows (id + content) so
    // the caller can index their artifacts once this transaction commits --
    // a forked conversation reuses fresh ids for every copied message, so
    // each one needs its own web_artifact_index row; nothing upstream
    // derives it for free. `branch_map` is joined into that SELECT (rather
    // than left as a bare CTE) so Postgres cannot skip evaluating it: a
    // data-modifying CTE only runs if the primary query's FROM/JOIN chain
    // actually reaches it.
    const copied = await tx.query<CopiedMessage>(
      `with recursive lineage as (
         select message.id, message.parent_id
           from public.web_messages as message
          where message.conversation_id = $1
            and message.id = $2
            and message.deleted_at is null
         union
         select ancestor.id, ancestor.parent_id
           from public.web_messages as ancestor
           join lineage on ancestor.id = lineage.parent_id
          where ancestor.conversation_id = $1
            and ancestor.deleted_at is null
       ),
       thread_state as (
         select exists (
                  select 1
                    from public.web_messages as threaded
                   where threaded.conversation_id = $1
                     and threaded.deleted_at is null
                     and threaded.parent_id is not null
                ) or exists (
                  select 1
                    from public.web_conversations as source
                   where source.id = $1
                     and source.user_id = $4
                     and source.organization_id is not distinct from public.current_app_org_id()
                     and source.deleted_at is null
                     and source.active_leaf_message_id is not null
                ) as has_variants
       ),
       ordered_messages as (
         select message.*,
                row_number() over (
                  order by message.created_at, message.id
                ) as message_position
           from public.web_messages as message
          where message.conversation_id = $1
            and message.deleted_at is null
       ),
       fork_position as (
         select message_position
           from ordered_messages
          where id = $2
       ),
       messages_to_copy as materialized (
         select source_message.*,
                gen_random_uuid() as target_message_id
           from ordered_messages as source_message
           cross join fork_position
           cross join thread_state
          where source_message.message_position <= fork_position.message_position
            and (
              not thread_state.has_variants
              or source_message.id in (select id from lineage)
            )
       ),
       inserted_messages as (
         insert into public.web_messages
           (id,
            conversation_id,
            role,
            content,
            model,
            provider,
            input_tokens,
            output_tokens,
            cost_cents,
            metadata,
            created_at)
         select target_message_id,
                $3,
                role,
                content,
                model,
                provider,
                input_tokens,
                output_tokens,
                cost_cents,
                ${jsonbObjectSql('metadata')},
                created_at
           from messages_to_copy
          order by message_position
         returning id, role, content, metadata
       )
       select source.id as source_message_id,
              inserted.id,
              inserted.role,
              inserted.content,
              inserted.metadata
         from messages_to_copy as source
         join inserted_messages as inserted
           on inserted.id = source.target_message_id`,
      [input.sourceConversationId, input.messageId, target.id, userId],
    );

    await tx.execute(
      `insert into public.conversation_branch_messages
         (branch_id, source_message_id, target_message_id)
       select branch.id, map.source_message_id, map.target_message_id
         from unnest($2::uuid[], $3::uuid[]) as map(source_message_id, target_message_id)
         join public.conversation_branches as branch
           on branch.id = $1
          and branch.user_id = $4`,
      [
        input.requestId,
        copied.map((message) => message.source_message_id),
        copied.map((message) => message.id),
        userId,
      ],
    );

    // An open council goes on in the chat it was asked in, and the branch can neither follow nor stop it.
    const waiting = copied.filter(waitsForCouncil).map((message) => message.id);
    if (waiting.length > 0) {
      await tx.execute(
        `update public.web_messages
            set metadata = metadata - $2::text,
                content = case when content = $3 then $4 else content end
          where id = any($1::uuid[]) and conversation_id = $5`,
        [
          waiting,
          COUNCIL_MESSAGE_METADATA_KEY,
          COUNCIL_NOTICES.working,
          COUNCIL_LEFT_BEHIND,
          target.id,
        ],
      );
    }

    copiedAssistantMessages = copied
      .filter((message) => message.role === 'assistant')
      .map((message) => ({
        id: message.id,
        content: message.content,
        metadata: message.metadata,
      }));

    return target;
  });

  for (const message of copiedAssistantMessages) {
    scheduleArtifactIndexing({
      db,
      userId,
      conversationId: target.id,
      messageId: message.id,
      content: message.content,
      ...(message.metadata?.['artifactDerivation'] === EXPLICIT_ARTIFACT_DERIVATION_POLICY
        ? { artifactDerivation: EXPLICIT_ARTIFACT_DERIVATION_POLICY }
        : {}),
    });
  }

  return target;
}
