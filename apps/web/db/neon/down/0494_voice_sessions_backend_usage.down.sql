-- Reversal of 0494: a voice session no longer keeps what the server metered.
--
-- WHAT THIS COSTS: the metered backend use of every session is lost. A closed
-- session still waiting to be settled is then charged from the tab's report or
-- the allowance. The build that reads the column has to be replaced first: every
-- read of a voice session names it.

begin;

alter table public.voice_sessions
  drop constraint if exists voice_sessions_backend_usage_is_an_object;

alter table public.voice_sessions
  drop column if exists backend_usage;

delete from public.schema_migrations where filename = '0494_voice_sessions_backend_usage.sql';

commit;
