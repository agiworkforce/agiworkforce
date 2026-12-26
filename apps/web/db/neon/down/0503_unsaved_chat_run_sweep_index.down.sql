-- Reverses 0503. Nothing is lost but speed: the hourly run sweep reads every run again.

begin;

drop index if exists public.cloud_agent_runs_unsaved_chat_idx;

delete from public.schema_migrations where filename = '0503_unsaved_chat_run_sweep_index.sql';

commit;
