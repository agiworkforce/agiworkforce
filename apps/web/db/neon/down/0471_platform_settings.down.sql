-- Reversal of 0471: the settings registry's store is removed.
--
-- WHAT THIS COSTS: every stored setting override is lost and each setting
-- resolves to its deployment variable or its declared default again at once.
-- The registry reads a missing table as no override, so a build that still
-- reads it keeps working. The audit events that recorded each change remain.

begin;

drop table if exists public.platform_settings;

delete from public.schema_migrations where filename = '0471_platform_settings.sql';

commit;
