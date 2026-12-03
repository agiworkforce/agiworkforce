-- Reversal of 0432: the base reservations are executable by app_rls again.
--
-- WHAT THIS COSTS: any application query can again open a funded reservation
-- through reserve_managed_usage_request_microusd or reserve_managed_usage_request
-- without the rolling windows, the billing-period edge or the organization and
-- platform admission hooks. The two hooked reservations return to SECURITY
-- INVOKER with the caller's search_path.

begin;

grant execute on function public.reserve_managed_usage_request_microusd(
  text, text, text, text, text, bigint, text, integer
) to app_rls;

grant execute on function public.reserve_managed_usage_request(
  text, text, text, text, text, integer, text, integer
) to app_rls;

alter function public.reserve_managed_usage_request_on_extra_usage_microusd(
  text, text, text, text, text, bigint, text, integer, boolean
) security invoker reset search_path;

alter function public.reserve_managed_usage_request_with_limits_microusd(
  text, text, text, text, text, bigint, text, integer, bigint, bigint, bigint, boolean, bigint, text
) security invoker reset search_path;

delete from public.schema_migrations
where filename = '0432_managed_usage_reservations_only_through_admission.sql';

commit;
