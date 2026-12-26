-- Reverses 0493. Passages already joined stay joined: they hold the same text,
-- and the pieces they were streamed in are not kept anywhere.

begin;

create index if not exists cloud_agent_events_run_sequence_idx
  on public.cloud_agent_events (run_id, sequence);

drop index if exists public.cloud_agent_runs_events_to_compact_idx;

alter table public.cloud_agent_runs
  drop column if exists events_compacted_at;

delete from public.schema_migrations where filename = '0493_finished_run_events_compacted.sql';

commit;
