-- Reversal of 0463: one Free hold is no longer capped against the shared stop,
-- and accounts are no longer named by their share of a budget line.
--
-- WHAT THIS COSTS: a Free turn may again hold the whole remaining room of the
-- shared daily stop, so a few accounts with turns in flight can close Free for
-- every account, and a tripped stop's alert names no account. The release code
-- that ships with 0463 calls free_usage_hold_cap on every metered Free request,
-- so roll that code back first: under it, every metered Free request fails
-- once this runs. Usage already recorded is unchanged.

begin;

drop function public.free_usage_account_shares(text, date, integer);
drop function public.free_usage_hold_cap(text, text);

alter table public.free_usage_budget_lines
  drop constraint free_usage_budget_lines_account_alert_pct_range,
  drop constraint free_usage_budget_lines_max_hold_pct_range,
  drop column account_alert_pct,
  drop column max_hold_pct;

delete from public.schema_migrations where filename = '0463_free_usage_hold_cap_and_account_share.sql';

commit;
