-- =============================================================================
-- Migration 0451: provider cost rows record when they were last rewritten
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a recovery estimate row is rewritten in place once the turn's own
--          finalization arrives late (the application zeroes it and renames it
--          ':superseded'), but the row carried no time for that change, so
--          nothing could tell a superseded estimate from one never touched, or
--          order the rewrite against the ledger around it
--          (check:resource-metadata).
--
-- Shape  : provider_cost_events gains updated_at. New rows take the time they
--          are written; the in-place supersede statement sets it to now().
--
-- Empty  : existing rows keep NULL, which reads as "never rewritten since they
--          were inserted" (read it as coalesce(updated_at, created_at)). The
--          ledger is not rewritten to backfill it.
--
-- Depends: 0449 (the estimate rows the statement supersedes)
-- =============================================================================

begin;

alter table public.provider_cost_events
  add column if not exists updated_at timestamptz;

alter table public.provider_cost_events
  alter column updated_at set default now();

comment on column public.provider_cost_events.updated_at is
  'When the row was last rewritten in place (a recovery estimate superseded by the turn''s own finalization). NULL on a row never rewritten since it was inserted; read coalesce(updated_at, created_at).';

commit;
