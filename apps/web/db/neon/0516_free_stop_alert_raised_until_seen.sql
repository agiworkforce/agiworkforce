-- =============================================================================
-- Migration 0516: a tripped Free stop is raised until someone is reached
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : BILLING-FREE-STOP-ALERT-RETRY-WINDOW-01. An alert that reached no
--          incident channel was raised again for one day only, so a trip during
--          a longer channel outage, or before any channel was configured, was
--          never seen by anyone.
--
-- Change : a trip (threshold 100) is raised for 30 days after it crossed: on
--          every sweep for the first day, as before, then at most once an hour.
--          The lower thresholds are only logged and keep their one day.
--
-- Order  : both functions keep their signatures and grants, so the release code
--          before and after this migration runs on either version. If the code
--          comes first, a trip is still dropped after one day, as today.
--
-- Locks  : none on a table; two functions are replaced.
-- =============================================================================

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
       and alert.crossed_at > now() - case
             when alert.threshold_pct >= 100 then interval '30 days'
             else interval '1 day'
           end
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
         claimed_until = case
           when not p_delivered and alert.crossed_at <= now() - interval '1 day'
             then now() + interval '1 hour'
         end
   where alert.line_id = p_line_id
     and alert.period_start = p_period_start
     and alert.threshold_pct = p_threshold_pct
     and alert.at_ceiling = p_at_ceiling
     and alert.reported_at is null;
$$;

commit;
