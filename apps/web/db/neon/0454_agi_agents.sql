-- =============================================================================
-- Migration 0454: AGI Agents phase 1, the assistant, its thread and what binds to an agent
--
-- destructive: the delete trigger removes an agent's schedules, share links and publications of
-- its thread conversations, and sets those conversations to Recently deleted, only when the agent
-- itself is deleted, which names that loss; nothing existing is removed when the migration runs.
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : an agent was a reusable prompt a person opened in a chat. Phase 1
--          makes it a durable teammate: one personal assistant per person and
--          workspace, one home thread per agent per person, agent-bound runs,
--          agent memory and notifications that open the agent. The spec is
--          docs/specs/agi-agents/README.md, sections 5.2 and 5.3.
--
-- Shape  : user_agents gains its identity: kind (assistant or specialist),
--          template_id (the catalog entry it was made from), approval_policy
--          (the agent's own tool approval level, null meaning the person's
--          account level) and environment (cloud, or a cloud computer). A
--          partial unique index allows at most one assistant that is not
--          retired per person and workspace, the null workspace being one
--          workspace of its own; a check keeps every assistant private.
--          user_agent_threads is the person's home thread with one agent:
--          primary key (agent_id, user_id), a unique conversation, and the
--          three choices that belong to that person and never to the agent's
--          builder (notify_level, memory_enabled, uses_account_memory), under
--          row-level security for its user. cloud_agent_runs, user_memories and
--          notifications gain agent_id, set null when the agent is deleted.
--          A BEFORE DELETE trigger on user_agents, run as the definer and so
--          past row-level security, tombstones every person's memory for the
--          agent, deletes its schedules and moves every person's thread to
--          Recently deleted, so no way of deleting an agent (the owner, a
--          workspace going, account erasure) leaves its memory readable as
--          account memory, its schedules firing or its thread readable as a
--          plain chat. notifications_target_check keeps every kind it accepted and
--          adds agent.
--
-- Empty  : every existing agent becomes a specialist in the cloud with no
--          template and no approval level, so nothing a person built changes.
--          The new table starts empty, the new columns null.
--
-- Depends: 0001 (web_conversations), 0010 (user_memories), 0016
--          (notifications), 0037 (profiles, current_app_user_id), 0061
--          (cloud_agent_runs), 0076 (set_row_updated_at), 0199
--          (notifications_target_check), 0309 (code-session target), 0370
--          (user_agents)
-- =============================================================================

begin;

alter table public.user_agents
  add column if not exists kind text not null default 'specialist',
  add column if not exists template_id text,
  add column if not exists approval_policy text,
  add column if not exists environment text not null default 'cloud';

alter table public.user_agents
  add constraint user_agents_kind_check
    check (kind in ('assistant', 'specialist')),
  add constraint user_agents_template_id_check
    check (template_id is null or template_id ~ '^[a-z][a-z0-9-]{0,39}$'),
  add constraint user_agents_approval_policy_check
    check (
      approval_policy is null
      or approval_policy in ('ask_every_time', 'auto_approve_read_only', 'autonomous')
    ),
  add constraint user_agents_environment_check
    check (environment in ('cloud', 'computer')),
  add constraint user_agents_assistant_is_private
    check (kind <> 'assistant' or visibility = 'private');

create unique index if not exists user_agents_one_assistant_idx
  on public.user_agents (
    user_id,
    (coalesce(organization_id, '00000000-0000-0000-0000-000000000000'::uuid))
  )
  where kind = 'assistant' and status <> 'retired';

comment on column public.user_agents.kind is
  'assistant is the one personal assistant per person and workspace and is always private; specialist is every other agent.';
comment on column public.user_agents.template_id is
  'The catalog entry the agent was made from, or null for one built from scratch.';
comment on column public.user_agents.approval_policy is
  'The agent''s own tool approval level. Null means the person''s account level applies; the strictest of the agent, account and workspace levels wins.';
comment on column public.user_agents.environment is
  'cloud runs in the managed cloud; computer also gets a cloud computer and browser.';

create table if not exists public.user_agent_threads (
  agent_id uuid not null references public.user_agents(id) on delete cascade,
  user_id text not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null unique references public.web_conversations(id) on delete cascade,
  notify_level text not null default 'needs_me',
  memory_enabled boolean not null default true,
  uses_account_memory boolean not null default true,
  last_seen_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (agent_id, user_id),
  constraint user_agent_threads_notify_level_check
    check (notify_level in ('all', 'needs_me', 'off'))
);

create index if not exists user_agent_threads_user_idx
  on public.user_agent_threads (user_id);

drop trigger if exists set_user_agent_threads_updated_at on public.user_agent_threads;
create trigger set_user_agent_threads_updated_at
  before update on public.user_agent_threads
  for each row execute function public.set_row_updated_at();

revoke all on public.user_agent_threads from public, app_rls;
grant select, insert, update, delete on public.user_agent_threads to app_rls;
alter table public.user_agent_threads enable row level security;
alter table public.user_agent_threads force row level security;

drop policy if exists user_agent_threads_owner on public.user_agent_threads;
create policy user_agent_threads_owner
  on public.user_agent_threads for all to app_rls
  using (user_id = (select public.current_app_user_id()))
  with check (
    user_id = (select public.current_app_user_id())
    and exists (
      select 1
        from public.user_agents agent
       where agent.id = user_agent_threads.agent_id
    )
    and exists (
      select 1
        from public.web_conversations conversation
       where conversation.id = user_agent_threads.conversation_id
         and conversation.user_id = (select public.current_app_user_id())
    )
  );

comment on table public.user_agent_threads is
  'One person''s home thread with one agent, and that person''s notification and memory choices for it. Keyed by agent and person because a shared agent has many people.';
comment on column public.user_agent_threads.notify_level is
  'all, needs_me (only when the agent needs the person) or off.';
comment on column public.user_agent_threads.uses_account_memory is
  'Whether this agent may read the person''s account memory in its turns. The builder cannot set it.';

alter table public.cloud_agent_runs
  add column if not exists agent_id uuid references public.user_agents(id) on delete set null;

create index if not exists cloud_agent_runs_agent_recent_idx
  on public.cloud_agent_runs (agent_id, user_id, updated_at desc)
  where agent_id is not null;

comment on column public.cloud_agent_runs.agent_id is
  'The agent the run belongs to, set when the run is created. Null for a run no agent owns, and after the agent is deleted.';

alter table public.user_memories
  add column if not exists agent_id uuid references public.user_agents(id) on delete set null;

-- Not limited to active rows: deleting an agent sets agent_id null on every row
-- it names, tombstones included, and that lookup must not scan the table.
create index if not exists idx_user_memories_agent
  on public.user_memories (agent_id, user_id, updated_at desc)
  where agent_id is not null;

-- Deleting an agent is the one moment its data must leave with it, for every
-- person who used it, and a member's rows are invisible to the owner's
-- row-level security, so this runs as the definer in a BEFORE DELETE trigger:
-- no way of deleting an agent (the owner, a workspace going, account erasure)
-- skips it. In order:
--   0. Runs. cloud_agent_runs.agent_id is set null by the foreign key, which
--      would leave a run in flight with no agent and no one to hold it to the
--      agent's approval level, so every run that has not ended is asked to
--      stop first: its executor polls the request, and deleteAgent ends the
--      ones parked on a person (stopActiveAgentRuns).
--   1. Memory. user_memories.agent_id is set null by the foreign key, which
--      would turn each person's agent memory into account memory, so the rows
--      are tombstoned first with exactly DELETED_MEMORY_ASSIGNMENTS in
--      managed-memory-context-service.ts (a test fails if they differ), and
--      the tombstone keeps syncing to other devices.
--   2. Routines. scheduled_tasks.agent_id is set null by the foreign key, which
--      would leave the agent's schedules firing as plain account schedules, so
--      they are deleted the way deleteSchedule does: shares revoked, then the
--      row (its runs and triggers cascade).
--   3. Threads. web_conversations.agent_id is set null, which would turn every
--      person's thread into an ordinary chat that past-chat recall can read,
--      so each thread conversation moves to Recently deleted the way
--      DELETE /api/chat/conversations/[id] does it (deleted_at, the cached
--      summary cleared, shares and publications of it revoked). Side chats
--      that merely carry the agent stay as kept chats.
create or replace function public.clean_up_deleted_agent()
returns trigger
language plpgsql
volatile
security definer
set search_path = public, pg_temp
as $$
begin
  update public.cloud_agent_runs
     set cancellation_requested_at = coalesce(cancellation_requested_at, now()), updated_at = now()
   where agent_id = old.id
     and state in (
       'queued', 'planning', 'running', 'resuming', 'awaiting_input', 'awaiting_approval', 'paused'
     );

  update public.user_memories
     set is_deleted = true, content = '', category = null, import_key = null, updated_at = now()
   where agent_id = old.id
     and is_deleted = false;

  update public.scheduled_task_shares
     set revoked_at = now()
   where revoked_at is null
     and task_id in (select task.id from public.scheduled_tasks task where task.agent_id = old.id);
  delete from public.scheduled_tasks
   where agent_id = old.id;

  delete from public.shared_sessions
   where conversation_id in (
     select thread.conversation_id from public.user_agent_threads thread
      where thread.agent_id = old.id
   );
  delete from public.published_artifacts
   where conversation_id in (
     select thread.conversation_id from public.user_agent_threads thread
      where thread.agent_id = old.id
   );
  update public.web_conversations
     set deleted_at = now(),
         updated_at = now(),
         compaction_summary = null,
         compaction_summary_through_message_id = null,
         compaction_summary_digest = null
   where id in (
     select thread.conversation_id from public.user_agent_threads thread
      where thread.agent_id = old.id
   )
     and deleted_at is null;
  return old;
end;
$$;

revoke all on function public.clean_up_deleted_agent() from public;

drop trigger if exists user_agents_clean_up on public.user_agents;
create trigger user_agents_clean_up
  before delete on public.user_agents
  for each row execute function public.clean_up_deleted_agent();

comment on column public.user_memories.agent_id is
  'Null is account memory. Non-null confines the memory to that agent and its person; deleting the agent tombstones these rows first (trigger user_agents_clean_up), so none becomes account memory.';

alter table public.notifications
  add column if not exists agent_id uuid references public.user_agents(id) on delete set null;

create index if not exists notifications_agent_idx
  on public.notifications (agent_id)
  where agent_id is not null;

alter table public.notifications
  drop constraint if exists notifications_target_check,
  add constraint notifications_target_check
    check (
      (target_kind is null and target_id is null)
      or (
        target_kind in (
          'chat', 'file', 'artifact', 'work', 'research', 'schedule', 'browser-task', 'settings',
          'code-session', 'agent'
        )
        and target_id is not null
        and length(target_id) between 1 and 128
      )
    );

comment on column public.notifications.agent_id is
  'The agent a notice is about, so the feed can group by agent. Null for a notice no agent raised.';

commit;
