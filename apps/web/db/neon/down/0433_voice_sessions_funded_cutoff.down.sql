-- Reversal of 0433: voice sessions lose their funded time, provider end and
-- settlement marks.
--
-- WHAT THIS COSTS: the server no longer ends a live voice session at the
-- provider when its funded time runs out, or when its tab closes it, so a tab
-- that keeps its connection open bills the company until the provider's own
-- limit. A closed session whose settlement failed is no longer retried. Deploy
-- the build that does not read or write these columns first.

begin;

drop index if exists public.idx_voice_sessions_closed_unfinished;
drop index if exists public.idx_voice_sessions_active_started;

alter table public.voice_sessions
  drop constraint if exists voice_sessions_settled_only_when_closed,
  drop constraint if exists voice_sessions_billed_seconds_non_negative,
  drop constraint if exists voice_sessions_provider_end_attempts_non_negative,
  drop constraint if exists voice_sessions_provider_usage_non_negative,
  drop constraint if exists voice_sessions_provider_end_has_a_result,
  drop constraint if exists voice_sessions_provider_end_result_known,
  drop constraint if exists voice_sessions_funded_seconds_positive;

alter table public.voice_sessions
  drop column if exists settled_at,
  drop column if exists billed_seconds,
  drop column if exists provider_end_attempts,
  drop column if exists provider_usage_seconds,
  drop column if exists provider_end_result,
  drop column if exists provider_ended_at,
  drop column if exists funded_seconds;

delete from public.schema_migrations
 where filename = '0433_voice_sessions_funded_cutoff.sql';

commit;
