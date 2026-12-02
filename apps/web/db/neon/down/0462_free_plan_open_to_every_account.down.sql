-- Reversal of 0462: Free cloud usage goes back to the early-access cohort only,
-- and the shared daily stop goes back to a fixed line.
--
-- WHAT THIS COSTS: every Free account outside the cohort is refused cloud usage
-- again ("open by invitation"), and the public Free emergency line returns to 0.
-- The stop no longer scales with active accounts, the active-account counts and
-- the alert claims are dropped, and an alert claimed when this runs is not
-- raised again. Usage already recorded is unchanged.

begin;

-- 0448's trigger body.
create or replace function public.free_usage_reservation_counters()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op in ('UPDATE', 'DELETE') and old.funding_class = any (array['early_access', 'public_free']) then
    perform public.free_usage_lock_counters(old.funding_class, old.created_at);
  end if;
  if tg_op in ('INSERT', 'UPDATE') and new.funding_class = any (array['early_access', 'public_free']) then
    perform public.free_usage_lock_counters(new.funding_class, new.created_at);
  end if;
  -- A deleted settled row's spend was paid; only a deleted open hold returns.
  if tg_op = 'UPDATE' or (tg_op = 'DELETE' and old.settled_at is null) then
    perform public.free_usage_apply_reservation(old, -1);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.free_usage_apply_reservation(new, 1);
  end if;
  return null;
end;
$$;

revoke all on function public.free_usage_reservation_counters() from public;

comment on function public.free_usage_reservation_counters() is
  'Keeps the Free budget counters equal to open holds plus settled spend. A deleted row releases only an open hold; settled spend stays counted when the row is erased or swept.';

-- 0440's bodies.
create or replace function public.free_usage_apply_to_lines(
  p_class text,
  p_provider text,
  p_at timestamptz,
  p_held_delta bigint,
  p_spent_delta bigint
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.free_usage_budget_lines%rowtype;
  v_counter public.free_usage_budget_counters%rowtype;
  v_threshold integer;
  v_thresholds integer[];
begin
  if p_held_delta = 0 and p_spent_delta = 0 then
    return;
  end if;
  select alert_thresholds_pct into v_thresholds from public.free_usage_controls where id;
  for v_line in
    select * from public.free_usage_budget_lines line
     where line.funding_class = p_class and line.active
     order by line.id
  loop
    if not public.free_usage_line_covers(v_line, p_provider) then
      continue;
    end if;
    update public.free_usage_budget_counters counter
       set held_microusd = greatest(0, counter.held_microusd + p_held_delta),
           spent_microusd = greatest(0, counter.spent_microusd + p_spent_delta),
           updated_at = now()
     where counter.line_id = v_line.id
       and counter.period_start = public.free_usage_period_start(v_line.period, p_at)
    returning * into v_counter;
    if not found or v_line.limit_microusd <= 0 then
      continue;
    end if;
    for v_threshold in
      select t from unnest(coalesce(v_thresholds, '{}'::integer[])) t
       where t > v_counter.alerted_pct
         and (v_counter.held_microusd + v_counter.spent_microusd) * 100
             >= v_line.limit_microusd::numeric * t
       order by t
    loop
      insert into public.free_usage_budget_alerts
        (line_id, period_start, threshold_pct, committed_microusd, limit_microusd)
      values (v_line.id, v_counter.period_start, v_threshold,
              v_counter.held_microusd + v_counter.spent_microusd, v_line.limit_microusd)
      on conflict do nothing;
      update public.free_usage_budget_counters
         set alerted_pct = v_threshold
       where line_id = v_counter.line_id and period_start = v_counter.period_start;
    end loop;
  end loop;
end;
$$;

revoke all on function public.free_usage_apply_to_lines(text, text, timestamptz, bigint, bigint) from public;

create or replace function public.free_usage_class_room(p_class text, p_provider text)
returns table(room_microusd bigint, binding_line text, binding_reset_at timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select greatest(0, line.limit_microusd
                   - coalesce(counter.held_microusd, 0)
                   - coalesce(counter.spent_microusd, 0))::bigint,
         line.id,
         public.free_usage_period_end(line.period, public.free_usage_period_start(line.period, now()))
    from public.free_usage_budget_lines line
    left join public.free_usage_budget_counters counter
      on counter.line_id = line.id
     and counter.period_start = public.free_usage_period_start(line.period, now())
   where line.funding_class = p_class
     and line.active
     and public.free_usage_line_covers(line, p_provider)
   order by 1 asc,
            public.free_usage_period_end(line.period, public.free_usage_period_start(line.period, now())) desc
   limit 1;
$$;

revoke all on function public.free_usage_class_room(text, text) from public;

create or replace function public.free_usage_take_alerts(p_limit integer)
returns table(
  line_id text,
  period_start date,
  threshold_pct integer,
  committed_microusd bigint,
  limit_microusd bigint,
  crossed_at timestamptz
)
language sql
security definer
set search_path = public, pg_temp
as $$
  with taken as (
    select alert.line_id, alert.period_start, alert.threshold_pct
      from public.free_usage_budget_alerts alert
     where alert.reported_at is null
     order by alert.crossed_at
     limit greatest(1, p_limit)
     for update skip locked
  )
  update public.free_usage_budget_alerts alert
     set reported_at = now()
    from taken
   where alert.line_id = taken.line_id
     and alert.period_start = taken.period_start
     and alert.threshold_pct = taken.threshold_pct
  returning alert.line_id, alert.period_start, alert.threshold_pct,
            alert.committed_microusd, alert.limit_microusd, alert.crossed_at;
$$;

revoke all on function public.free_usage_take_alerts(integer) from public;

drop function public.free_usage_record_stop(text, text);
drop function public.free_usage_settle_alert(text, date, integer, boolean);
drop function public.free_usage_count_active_account(public.free_daily_usage_reservations);
drop function public.free_usage_line_limit(public.free_usage_budget_lines, date, text);
drop function public.free_usage_account_active(text, text, text, date, uuid);

alter table public.free_usage_budget_alerts drop column claimed_until;
alter table public.free_usage_budget_counters drop column active_accounts;
alter table public.free_usage_budget_lines
  drop constraint free_usage_budget_lines_public_free_day_ceiling,
  drop constraint free_usage_budget_lines_scaling_shape,
  drop column per_active_account_microusd,
  drop column floor_microusd;

update public.free_usage_controls
   set outside_cohort_mode = null,
       cohort_enabled = true,
       provisional_five_hour_microusd = null,
       provisional_weekly_microusd = null,
       provisional_monthly_microusd = null,
       updated_at = now()
 where id;

update public.free_usage_budget_lines
   set limit_microusd = 0,
       updated_at = now()
 where id = 'public_free_all_day';

delete from public.schema_migrations where filename = '0462_free_plan_open_to_every_account.sql';

commit;
