-- Reversal of 0450: voice sessions no longer keep the provider's active and standby split.
--
-- WHAT THIS COSTS: the reported split of every session is lost. Charges and
-- cost rows are unchanged; cost rows keep the split in their metadata.

begin;

alter table public.voice_sessions
  drop constraint if exists voice_sessions_provider_split_non_negative,
  drop column if exists provider_active_seconds,
  drop column if exists provider_standby_seconds;

delete from public.schema_migrations where filename = '0450_voice_sessions_provider_usage_split.sql';

commit;
