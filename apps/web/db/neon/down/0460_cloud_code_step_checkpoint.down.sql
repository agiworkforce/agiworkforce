-- Reversal of 0460: steps stop keeping a file's earlier state.
--
-- WHAT THIS COSTS: every stored checkpoint is dropped, so Undo is no longer
-- possible for any turn already run in a session with no repository. Nothing
-- else about a step changes.

begin;

alter table public.cloud_code_agent_steps
  drop constraint if exists cloud_code_agent_steps_checkpoint_bounded;

alter table public.cloud_code_agent_steps
  drop column if exists checkpoint;

delete from public.schema_migrations where filename = '0460_cloud_code_step_checkpoint.sql';

commit;
