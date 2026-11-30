-- Reversal of 0443: runs no longer record a replaced workflow.
--
-- WHAT THIS COSTS: a durable step replaced by its request-scoped twin runs the
-- whole turn again, as it did before 0443. Deploy the build that does not read
-- superseded_workflow_run_id first. No row is deleted.

begin;

alter table public.cloud_agent_runs
  drop constraint if exists cloud_agent_runs_superseded_workflow_run_id_length,
  drop column if exists superseded_workflow_run_id;

delete from public.schema_migrations where filename = '0443_cloud_agent_run_superseded_workflow.sql';

commit;
