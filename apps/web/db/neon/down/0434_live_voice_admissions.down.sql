-- Reversal of 0434: live voice starts stop counting against the plan's
-- concurrency.
--
-- WHAT THIS COSTS: an account can again hold any number of live voice sessions
-- at once across conversations and devices, each billing the provider by the
-- minute, bounded only by its usage windows. Deploy the build that does not
-- read or write live_voice_admissions first.

begin;

drop policy if exists live_voice_admissions_owner on public.live_voice_admissions;
alter table if exists public.live_voice_admissions no force row level security;
alter table if exists public.live_voice_admissions disable row level security;
drop index if exists public.idx_live_voice_admissions_user_open;
drop table if exists public.live_voice_admissions;

delete from public.schema_migrations
 where filename = '0434_live_voice_admissions.sql';

commit;
