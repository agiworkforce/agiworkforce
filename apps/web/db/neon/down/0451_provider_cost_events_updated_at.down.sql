-- Reversal of 0451: provider cost rows no longer record when they were last rewritten.
--
-- WHAT THIS COSTS: the time of every in-place supersede is lost. The rewritten
-- values, the ':superseded' source references and the metadata are unchanged.
-- Deploy the build that does not set updated_at first, or its supersede
-- statement fails on the missing column.

begin;

alter table public.provider_cost_events
  drop column if exists updated_at;

delete from public.schema_migrations where filename = '0451_provider_cost_events_updated_at.sql';

commit;
