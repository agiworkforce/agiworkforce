-- =============================================================================
-- Migration 0493: the event log of a finished run is stored as whole passages
--
-- destructive: the only drop is an index that repeats the unique constraint on the same two
-- columns, which the running release reads through just as well; no row is removed.
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : cloud_agent_events keeps one row for every piece of text a model
--          streams, so a finished answer that is a paragraph long stays as
--          hundreds of rows for as long as its chat exists.
--
-- What   : cloud_agent_runs.events_compacted_at says when the hourly run sweep
--          joined a finished run's streamed pieces into whole passages, and is
--          null until it has. Nothing a run said or did is removed.
--
--          cloud_agent_events_run_sequence_idx is dropped: the unique
--          constraint on (run_id, sequence) already keeps the same index, so
--          every event paid for two.
--
-- Rows   : a nullable column with no default does not rewrite the table, and
--          every existing finished run is due.
--
-- Locks  : the runner wraps each migration in a transaction, so an index cannot
--          be built concurrently. The one built here is on cloud_agent_runs,
--          one row per turn, and holds its writes for a single scan;
--          cloud_agent_events, the large table, only loses an index, which
--          reads nothing.
--
-- Access : the tables' own grants, row policies and account deletion cover it.
--
-- Depends: 0061 (cloud_agent_runs, cloud_agent_events)
-- =============================================================================

begin;
set local lock_timeout = '5s';

alter table public.cloud_agent_runs
  add column events_compacted_at timestamptz;

comment on column public.cloud_agent_runs.events_compacted_at is
  'When the hourly run sweep joined this finished run''s streamed text pieces into whole passages. Null while the run is live, recent, or still waiting for the sweep.';

create index cloud_agent_runs_events_to_compact_idx
  on public.cloud_agent_runs (updated_at)
  where events_compacted_at is null and completed_at is not null;

drop index if exists public.cloud_agent_events_run_sequence_idx;

commit;
