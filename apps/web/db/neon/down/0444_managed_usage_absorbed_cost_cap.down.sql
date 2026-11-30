-- Reversal of 0444: absorbed provider spend is no longer booked against a cap.
--
-- WHAT THIS COSTS: absorbed attempt rows are no longer bounded per turn, and
-- the booked totals are lost. Deploy the build that does not call
-- book_managed_usage_absorbed_cost_microusd first. No cost row is deleted.

begin;

drop function if exists public.book_managed_usage_absorbed_cost_microusd(
  text, text, text, text, bigint
);

alter table public.managed_usage_requests
  drop constraint if exists managed_usage_requests_absorbed_attempt_refs_bounded,
  drop constraint if exists managed_usage_requests_absorbed_cost_non_negative,
  drop column if exists absorbed_attempt_refs,
  drop column if exists absorbed_cost_microusd;

delete from public.schema_migrations where filename = '0444_managed_usage_absorbed_cost_cap.sql';

commit;
