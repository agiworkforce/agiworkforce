-- Reversal of 0454: agents stop being an assistant with a thread and bound work.
--
-- WHAT THIS COSTS: every person's home thread row goes, so the notify, memory
-- and account-memory choices are lost and the thread conversations stay as
-- ordinary chats nobody can open as the agent's thread. Each assistant becomes
-- an ordinary private agent, and the agents' approval levels and environments
-- are lost. Runs and notifications keep their rows but lose their agent, and a
-- notice that opened an agent keeps its title and message and loses its target.
-- Agent memories are tombstoned, not kept: dropping the column would turn them
-- into account memory, which is the leak the agent boundary exists to prevent.
--
-- ROLLBACK ORDER matters. Deploy a build that does not read agent_id, kind or
-- user_agent_threads first: a build that reads them fails on every agent list,
-- run list and memory read once the columns and the table are gone.

begin;

update public.notifications
   set target_kind = null,
       target_id = null
 where target_kind = 'agent';

alter table public.notifications
  drop constraint if exists notifications_target_check,
  add constraint notifications_target_check
    check (
      (target_kind is null and target_id is null)
      or (
        target_kind in (
          'chat', 'file', 'artifact', 'work', 'research', 'schedule', 'browser-task', 'settings',
          'code-session'
        )
        and target_id is not null
        and length(target_id) between 1 and 128
      )
    );

drop index if exists public.notifications_agent_idx;

alter table public.notifications
  drop column if exists agent_id;

drop trigger if exists user_agents_tombstone_memories on public.user_agents;
drop function if exists public.tombstone_deleted_agent_memories();

update public.user_memories
   set is_deleted = true,
       content = '',
       category = null,
       import_key = null,
       updated_at = now()
 where agent_id is not null
   and is_deleted = false;

drop index if exists public.idx_user_memories_agent;

alter table public.user_memories
  drop column if exists agent_id;

drop index if exists public.cloud_agent_runs_agent_recent_idx;

alter table public.cloud_agent_runs
  drop column if exists agent_id;

drop policy if exists user_agent_threads_owner on public.user_agent_threads;
drop trigger if exists set_user_agent_threads_updated_at on public.user_agent_threads;
drop index if exists public.user_agent_threads_user_idx;
alter table public.user_agent_threads disable row level security;
drop table if exists public.user_agent_threads;

drop index if exists public.user_agents_one_assistant_idx;

alter table public.user_agents
  drop constraint if exists user_agents_assistant_is_private,
  drop constraint if exists user_agents_environment_check,
  drop constraint if exists user_agents_approval_policy_check,
  drop constraint if exists user_agents_template_id_check,
  drop constraint if exists user_agents_kind_check;

alter table public.user_agents
  drop column if exists environment,
  drop column if exists approval_policy,
  drop column if exists template_id,
  drop column if exists kind;

delete from public.schema_migrations
 where filename = '0454_agi_agents.sql';

commit;
