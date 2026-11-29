-- Reversal of 0441: the per-plan daily breaker is removed and the platform
-- admission hook admits everything again, as 0429 left it; the cost ledger's
-- funding class and its breakdown are dropped.
--
-- WHAT THIS COSTS: nothing bounds what one plan's accounts spend together in a
-- day on the paid path, and the cost of goods can no longer be split by who
-- funds it. Code that reads cogs_funding_class_breakdown or writes
-- provider_cost_events.funding_class must be rolled back first.

begin;

drop trigger trg_managed_usage_plan_breaker_settle on public.managed_usage_requests;
drop trigger trg_managed_usage_plan_breaker_cost on public.provider_cost_events;
drop function public.managed_usage_plan_breaker_cost();
drop function public.managed_usage_plan_breaker_settle();
drop function public.managed_usage_take_plan_breaker_alerts(integer);

create or replace function public.managed_usage_platform_admission_microusd(
  p_user_id text,
  p_idempotency_key text,
  p_parent_request_id uuid,
  p_operation text,
  p_estimated_cost_microusd bigint,
  p_is_overage boolean,
  p_is_flagship boolean
)
returns table(
  decision text,
  error_code text
)
language plpgsql
security invoker
as $$
begin
  return;
end;
$$;

comment on function public.managed_usage_platform_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) is
  'Cross-account admission (platform spend ceilings, circuit breakers) for a managed reservation or provider step, called under the per-user lock after the organization hook. Zero rows admit; a row with a non-null decision refuses with that decision and error code. Admits everything until its owner replaces the body.';

alter table public.managed_usage_plan_daily_accounts disable row level security;
drop table public.managed_usage_plan_daily_accounts;
alter table public.managed_usage_plan_breaker_alerts disable row level security;
drop table public.managed_usage_plan_breaker_alerts;
alter table public.managed_usage_plan_breaker_holds disable row level security;
drop table public.managed_usage_plan_breaker_holds;
alter table public.managed_usage_plan_daily_spend disable row level security;
drop table public.managed_usage_plan_daily_spend;
alter table public.managed_usage_plan_breakers disable row level security;
drop table public.managed_usage_plan_breakers;

drop function public.cogs_funding_class_breakdown(timestamptz, timestamptz);

alter table public.provider_cost_events
  drop constraint provider_cost_events_funding_class_known;
alter table public.provider_cost_events
  drop column funding_class;

delete from public.schema_migrations
where filename = '0441_funding_class_cogs_and_plan_breaker.sql';

commit;
