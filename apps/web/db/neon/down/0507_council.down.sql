-- Reversal of 0507. WHAT THIS COSTS: every council's plan, answers, reviews and
-- messages, and every saved configuration, is lost. The final answers stay in
-- their chats and the runs stay in cloud_agent_runs. Deploy the build from
-- before 0507 first: cost rows of a council are refused once the workload
-- constraint is back.
begin;

update public.provider_cost_events set workload = 'chat' where workload = 'council';
alter table public.provider_cost_events
  drop constraint provider_cost_events_workload_check;
alter table public.provider_cost_events
  add constraint provider_cost_events_workload_check check (
    workload is null or workload = any (array['chat', 'work', 'research', 'code', 'browser'])
  );

drop policy if exists council_presets_tenant_isolation on public.council_presets;
drop policy if exists council_artifacts_insert on public.council_artifacts;
drop policy if exists council_artifacts_read on public.council_artifacts;
drop policy if exists council_messages_update on public.council_messages;
drop policy if exists council_messages_insert on public.council_messages;
drop policy if exists council_messages_read on public.council_messages;
drop policy if exists council_tasks_update on public.council_tasks;
drop policy if exists council_tasks_insert on public.council_tasks;
drop policy if exists council_tasks_read on public.council_tasks;
drop policy if exists council_agents_update on public.council_agents;
drop policy if exists council_agents_insert on public.council_agents;
drop policy if exists council_agents_read on public.council_agents;
drop policy if exists councils_update on public.councils;
drop policy if exists councils_insert on public.councils;
drop policy if exists councils_read on public.councils;

alter table if exists public.council_presets no force row level security;
alter table if exists public.council_presets disable row level security;
alter table if exists public.council_artifacts no force row level security;
alter table if exists public.council_artifacts disable row level security;
alter table if exists public.council_messages no force row level security;
alter table if exists public.council_messages disable row level security;
alter table if exists public.council_tasks no force row level security;
alter table if exists public.council_tasks disable row level security;
alter table if exists public.council_agents no force row level security;
alter table if exists public.council_agents disable row level security;
alter table if exists public.councils no force row level security;
alter table if exists public.councils disable row level security;

drop trigger if exists council_presets_set_updated_at on public.council_presets;
drop trigger if exists council_artifacts_set_updated_at on public.council_artifacts;
drop trigger if exists council_messages_set_updated_at on public.council_messages;
drop trigger if exists council_tasks_set_updated_at on public.council_tasks;
drop trigger if exists council_agents_set_updated_at on public.council_agents;
drop trigger if exists councils_set_updated_at on public.councils;

drop index if exists public.council_presets_owner;
drop index if exists public.council_messages_run;
drop index if exists public.council_tasks_reuse;
drop index if exists public.council_tasks_agent;

alter table if exists public.council_artifacts
  drop constraint if exists council_artifacts_version;
alter table if exists public.council_messages
  drop constraint if exists council_messages_author;
alter table if exists public.council_tasks
  drop constraint if exists council_tasks_key;
alter table if exists public.council_agents
  drop constraint if exists council_agents_key;

drop table if exists public.council_presets;
drop table if exists public.council_artifacts;
drop table if exists public.council_messages;
alter table if exists public.council_tasks
  drop constraint if exists council_tasks_run_member;
drop table if exists public.council_tasks;
alter table if exists public.council_agents
  drop constraint if exists council_agents_parent;
alter table if exists public.council_agents
  drop constraint if exists council_agents_run_member;
drop table if exists public.council_agents;
alter table if exists public.councils
  drop constraint if exists councils_run_owner;
drop table if exists public.councils;

delete from public.schema_migrations
 where filename = '0507_council.sql';

commit;
