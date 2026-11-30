-- Reversal of 0446: a queued settlement that goes terminal no longer marks its shortfall.
--
-- WHAT THIS COSTS: such shortfalls are again reported as charged. Rows already
-- marked keep their uncollectedMicrousd. No row is deleted.

begin;

drop trigger if exists trg_managed_usage_record_queued_shortfall on public.credit_settlement_jobs;
drop function if exists public.managed_usage_record_queued_shortfall();

delete from public.schema_migrations where filename = '0446_managed_usage_queued_shortfall.sql';

commit;
