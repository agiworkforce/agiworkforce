-- Reversal of 0456: runs stop remembering Allow for this task.
--
-- WHAT THIS COSTS: every grant made for a run still in progress is lost, so
-- the next call of that tool in the run asks again. Nothing else changes.
--
-- ROLLBACK ORDER matters. Deploy a build that does not read or write
-- task_tool_grants first: a build that does fails every approval that chose
-- Allow for this task once the column is gone.

begin;

alter table public.cloud_agent_runs
  drop constraint if exists cloud_agent_runs_task_tool_grants_check;

alter table public.cloud_agent_runs
  drop column if exists task_tool_grants;

delete from public.schema_migrations
 where filename = '0456_agent_run_task_grants.sql';

commit;
