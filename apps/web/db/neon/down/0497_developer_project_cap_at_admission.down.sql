-- Reversal of 0497: the daily breaker is the platform admission hook again.
--
-- WHAT THIS COSTS: a developer project's monthly limit is read only before a
-- request reserves its cost, so requests sent together can pass it together.
-- Searches and sandboxes a key's request starts are no longer tied to the key.
-- No row is changed: requests already tied to a key stay tied.

begin;
set local lock_timeout = '5s';

drop trigger if exists managed_usage_requests_developer_key on public.managed_usage_requests;
drop function if exists public.attribute_managed_usage_to_developer_key();

drop function if exists public.managed_usage_platform_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
);
alter function public.managed_usage_plan_breaker_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) rename to managed_usage_platform_admission_microusd;

delete from public.schema_migrations
 where filename = '0497_developer_project_cap_at_admission.sql';

commit;
