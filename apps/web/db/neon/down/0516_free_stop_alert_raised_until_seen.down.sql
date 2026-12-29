-- Reversal of 0516: an alert that reached no one is raised for one day only.
--
-- WHAT THIS COSTS: a tripped Free stop whose alert nobody received within a day
-- is never raised again. No row changes, and the release code runs either way.

begin;
set local lock_timeout = '5s';

create or replace function public.free_usage_take_alerts(p_limit integer)
returns table (
  line_id text,
  period_start date,
  threshold_pct integer,
  at_ceiling boolean,
  committed_microusd bigint,
  limit_microusd bigint,
  crossed_at timestamptz
)
language sql
security definer
set search_path = public, pg_temp
as $$
  with taken as (
    select alert.line_id, alert.period_start, alert.threshold_pct, alert.at_ceiling
      from public.free_usage_budget_alerts alert
     where alert.reported_at is null
       and (alert.claimed_until is null or alert.claimed_until < now())
       and alert.crossed_at > now() - interval '1 day'
     order by alert.crossed_at
     limit greatest(1, p_limit)
     for update skip locked
  )
  update public.free_usage_budget_alerts alert
     set claimed_until = now() + interval '15 minutes'
    from taken
   where alert.line_id = taken.line_id
     and alert.period_start = taken.period_start
     and alert.threshold_pct = taken.threshold_pct
     and alert.at_ceiling = taken.at_ceiling
  returning alert.line_id, alert.period_start, alert.threshold_pct, alert.at_ceiling,
            alert.committed_microusd, alert.limit_microusd, alert.crossed_at;
$$;

create or replace function public.free_usage_settle_alert(
  p_line_id text,
  p_period_start date,
  p_threshold_pct integer,
  p_at_ceiling boolean,
  p_delivered boolean
)
returns void
language sql
security definer
set search_path = public, pg_temp
as $$
  update public.free_usage_budget_alerts alert
     set reported_at = case when p_delivered then now() else alert.reported_at end,
         claimed_until = null
   where alert.line_id = p_line_id
     and alert.period_start = p_period_start
     and alert.threshold_pct = p_threshold_pct
     and alert.at_ceiling = p_at_ceiling
     and alert.reported_at is null;
$$;

delete from public.schema_migrations where filename = '0516_free_stop_alert_raised_until_seen.sql';

commit;
