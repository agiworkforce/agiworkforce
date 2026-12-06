-- Reversal of 0464: a desktop sign-in grant no longer records when the session
-- that made it began.
--
-- WHAT THIS COSTS: the recorded start times of grants are lost, and every grant
-- is read as starting its session at redemption. Grants last a minute, so
-- nothing durable is lost. Revert the build first: a build that writes or reads
-- origin_session_started_at fails against a schema without it, and one that
-- stays also restores the 30-day restart this migration closed (S-F26).

begin;

alter table public.desktop_sign_in_grants
  drop column if exists origin_session_started_at;

delete from public.schema_migrations where filename = '0464_desktop_sign_in_grant_origin_session_started_at.sql';

commit;
