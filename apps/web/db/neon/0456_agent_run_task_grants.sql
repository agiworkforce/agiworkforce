-- =============================================================================
-- Migration 0456: "Allow for this task", a tool approval that lasts for one run
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : AGI Agents phase 1 (docs/specs/agi-agents/README.md, section 4.11)
--          offers four answers to an approval card: Allow once, Allow for this
--          task, Allow for this agent and Deny. Allow for this task lets later
--          calls of the same tool in the same run go ahead without asking, and
--          ends with the run.
--
-- Shape  : cloud_agent_runs gains task_tool_grants, the qualified tool names
--          the run's owner allowed for the rest of the run. The column belongs
--          to the run row, so it is scoped by the run's own row-level security
--          and is deleted with the run. The service reads it only while the run
--          has not ended and no cancellation was requested, so a grant never
--          outlives its run. At most 64 names, none empty.
--
-- Empty  : every existing run starts with no grants.
--
-- Depends: 0061 (cloud_agent_runs)
-- =============================================================================

begin;

alter table public.cloud_agent_runs
  add column if not exists task_tool_grants text[] not null default '{}'::text[];

alter table public.cloud_agent_runs
  add constraint cloud_agent_runs_task_tool_grants_check
    check (
      cardinality(task_tool_grants) <= 64
      and array_position(task_tool_grants, null) is null
      and array_position(task_tool_grants, '') is null
    );

comment on column public.cloud_agent_runs.task_tool_grants is
  'Qualified tool names the run owner allowed for the rest of this run (Allow for this task). Read only while the run is active; never widens past the agent-capped approval level.';

commit;
