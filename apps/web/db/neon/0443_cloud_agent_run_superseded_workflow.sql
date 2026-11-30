-- =============================================================================
-- Migration 0443: a durable turn replaced by its request-scoped twin stops
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : when the durable transport misses the chat first-byte budget, the
--          route cancels the workflow run and serves the same turn
--          request-scoped. A workflow cancel only records a run_cancelled
--          event; the step already executing is not interrupted, and it stops
--          only on cloud_agent_runs.cancellation_requested_at, which the
--          request-scoped turn reads too. So both executions ran the whole
--          turn: two provider calls per step, duplicate journal events, and
--          their web-search charges collided on the turn's shared keys
--          (E2E-60, item 6.18).
--
-- Shape  : superseded_workflow_run_id names the workflow run the turn no
--          longer belongs to. The route writes it before the request-scoped
--          turn starts; that workflow's step polls it with its own run id and
--          stops without settling, journaling or charging anything more.
--          It is a separate column so a step that has not yet seen its own
--          attachment is never mistaken for a replaced one.
--
-- Empty  : null on every existing row: no run has been replaced.
--
-- Depends: 0061 (cloud_agent_runs), 0063 (workflow_run_id)
-- =============================================================================

begin;

alter table public.cloud_agent_runs
  add column superseded_workflow_run_id text,
  add constraint cloud_agent_runs_superseded_workflow_run_id_length
    check (
      superseded_workflow_run_id is null
      or length(superseded_workflow_run_id) between 1 and 255
    );

commit;
