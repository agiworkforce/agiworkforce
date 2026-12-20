-- Reversal of 0486. WHAT THIS COSTS: every tracked background task and any
-- result not yet handed to a model turn is lost; the remote tasks keep running
-- at their servers until their own TTL. Deploy the build from before 0486 first.
begin;

drop policy if exists mcp_background_tasks_update on public.mcp_background_tasks;
drop policy if exists mcp_background_tasks_insert on public.mcp_background_tasks;
drop policy if exists mcp_background_tasks_read on public.mcp_background_tasks;
alter table if exists public.mcp_background_tasks no force row level security;
alter table if exists public.mcp_background_tasks disable row level security;
drop index if exists public.mcp_background_tasks_created;
drop index if exists public.mcp_background_tasks_run;
drop index if exists public.mcp_background_tasks_undelivered;
drop index if exists public.mcp_background_tasks_due;
alter table if exists public.mcp_background_tasks
  drop constraint if exists mcp_background_tasks_task_key;
drop table if exists public.mcp_background_tasks;
delete from public.schema_migrations
 where filename = '0486_mcp_background_tasks.sql';

commit;
