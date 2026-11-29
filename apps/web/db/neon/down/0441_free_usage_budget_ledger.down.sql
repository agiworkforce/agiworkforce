-- Reversal of 0441: the Free budget lines, counters, alerts and external spend
-- are removed, and the reservation columns they read are dropped.
--
-- WHAT THIS COSTS: there is no global Free budget or cutoff any more, only the
-- per-account windows; the funding class, feature and tool cost of every Free
-- reservation are lost, and so is the voice spend recorded against the
-- budgets. Code that calls free_usage_admit or free_usage_record_external_spend
-- must be rolled back first. Reverse 0442 before this one.

begin;

drop trigger trg_free_usage_reservation_counters on public.free_daily_usage_reservations;
drop trigger trg_free_usage_external_spend_counters on public.free_usage_external_spend;

drop function public.free_usage_take_alerts(integer);
drop function public.free_usage_cost_outliers(timestamptz, numeric, bigint);
drop function public.free_usage_record_external_spend(text, text, text, bigint, text);
drop function public.free_usage_admit(text, text, text, text, text);
drop function public.free_usage_class_room(text, text);
drop function public.free_usage_external_spend_counters();
drop function public.free_usage_reservation_counters();
drop function public.free_usage_apply_reservation(public.free_daily_usage_reservations, integer);
drop function public.free_usage_apply_to_lines(text, text, timestamptz, bigint, bigint);
drop function public.free_usage_lock_counters(text, timestamptz);
drop function public.free_usage_line_covers(public.free_usage_budget_lines, text);
drop function public.free_usage_period_end(text, date);
drop function public.free_usage_period_start(text, timestamptz);

alter table public.free_usage_external_spend disable row level security;
drop table public.free_usage_external_spend;
alter table public.free_usage_budget_alerts disable row level security;
drop table public.free_usage_budget_alerts;
alter table public.free_usage_budget_counters disable row level security;
drop table public.free_usage_budget_counters;
alter table public.free_usage_budget_lines disable row level security;
drop table public.free_usage_budget_lines;

alter table public.free_daily_usage_reservations
  drop constraint free_daily_usage_reservations_tool_cost_bounded,
  drop constraint free_daily_usage_reservations_absorbed_cost_non_negative,
  drop constraint free_daily_usage_reservations_feature_known,
  drop constraint free_daily_usage_reservations_funding_class_known;
alter table public.free_daily_usage_reservations
  drop column absorbed_cost_microusd,
  drop column tool_cost_microusd,
  drop column feature,
  drop column funding_class;

delete from public.schema_migrations
where filename = '0441_free_usage_budget_ledger.sql';

commit;
