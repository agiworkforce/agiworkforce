-- =============================================================================
-- Migration 0462: Free cloud usage is open to every account, limited per user,
-- under a shared daily stop that scales with active Free accounts
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : the owner decided on 2026-12-01 that Free matches ChatGPT Free: every
--          account gets the Free plan's allowance with no invitation and no end
--          date, and each account is limited on its own, not by a pool shared
--          by all Free users. Until now an account outside the early-access
--          cohort was refused ('waitlist') and the cohort ended on 2027-01-01.
--          On 2026-12-02 the owner decided that Free's shared daily stop scales
--          with the number of active Free accounts under a fixed ceiling, and
--          that its tripping alerts the owner (D-2026-12-02-08).
--
-- Shape  : free_usage_controls switches the outside-cohort mode to
--          provisional_free and turns the cohort off, so every Free account
--          takes the same path. The provisional windows are the Free plan's
--          windows from packages/contracts/types/src/managed-usage-limits.ts
--          (1,500 / 1,800 / 2,000 credits per short window / week / month at
--          5,000 micro-USD a credit; Free's short window is 24 hours); change
--          them there and here together.
--          provisional_ip_daily_microusd stays null: no per-network cap.
--
-- Stop   : a budget line may scale. With per_active_account_microusd set, the
--          line holds that amount for every account that used its funding
--          class in the line's period, never less than floor_microusd and
--          never more than limit_microusd, which becomes its ceiling and wins
--          over the floor (a limit of 0 still stops the line). The
--          account asking is counted when this is its first use in the period,
--          so a new account brings its share with its first request and a stop
--          tripped early in the day can still admit newcomers up to their
--          share. free_usage_line_limit is the one reader: admission (through
--          free_usage_class_room), the alert thresholds and the recorded alert
--          limit all call it. A line without a per-account amount keeps its
--          fixed limit (the early-access lines).
--
--          public_free_all_day, the stop every public Free request charges, is
--          seeded with a per-account amount, a floor and a ceiling (values
--          below). The floor is above one account's 24-hour Free window, so a
--          single account can never trip the stop alone, and the ceiling is the
--          owner's limit. A CHECK keeps every public_free day line at or under
--          that limit, so no operator edit can raise it.
--
-- Active : free_usage_budget_counters.active_accounts counts, per line and
--          period, the accounts whose first reservation of the class in that
--          period was inserted. The reservation trigger increments it under
--          the class's counter locks, which every Free insert takes, so two
--          accounts can never be counted from the same stale read. Deleting a
--          reservation never decrements it: the account was active.
--
-- Alert  : a crossed threshold is claimed for 15 minutes while it is raised
--          (free_usage_take_alerts) and marked reported only once it reached
--          someone (free_usage_settle_alert); one that reached nobody, failed,
--          or was cut off with its run is raised again on the next sweep, for
--          a day after it crossed. The application pages a crossing at 100%
--          through PAGER_WEBHOOK_URL.
--
--          A request refused because a line lacks room for it trips the stop
--          even below 100%, so free_usage_record_stop records the binding
--          line's 100% alert at the refusal.
--
-- Access : app_rls may execute free_usage_record_stop, which only records the
--          alert of the line that refused it. free_usage_settle_alert, like
--          free_usage_take_alerts, is closed to app_rls: the sweep runs on the
--          unscoped handle.
--
-- Depends: 0439 (early-access cohort), 0440 (free usage controls and lines),
--          0448 (free_usage_reservation_counters)
-- Reverse: down/0462_free_plan_open_to_every_account.down.sql
-- =============================================================================

begin;

update public.free_usage_controls
   set outside_cohort_mode = 'provisional_free',
       cohort_enabled = false,
       provisional_five_hour_microusd = 7500000,
       provisional_weekly_microusd = 9000000,
       provisional_monthly_microusd = 10000000,
       updated_at = now()
 where id;

alter table public.free_usage_budget_lines
  add column per_active_account_microusd bigint,
  add column floor_microusd bigint;

comment on column public.free_usage_budget_lines.per_active_account_microusd is
  'When set, the line scales: it holds this amount for every account that used its funding class in the period, between floor_microusd and limit_microusd (the ceiling). Null keeps limit_microusd fixed.';
comment on column public.free_usage_budget_lines.floor_microusd is
  'The least a scaled line holds in a period, however few accounts are active. Set exactly when per_active_account_microusd is.';

update public.free_usage_budget_lines
   set limit_microusd = 25000000,
       per_active_account_microusd = 250000,
       floor_microusd = 10000000,
       active = true,
       updated_at = now()
 where id = 'public_free_all_day';

alter table public.free_usage_budget_lines
  add constraint free_usage_budget_lines_scaling_shape
    check ((per_active_account_microusd is null and floor_microusd is null)
      or (per_active_account_microusd > 0 and floor_microusd >= 0)),
  add constraint free_usage_budget_lines_public_free_day_ceiling
    check (funding_class <> 'public_free' or period <> 'day' or limit_microusd <= 25000000);

alter table public.free_usage_budget_counters
  add column active_accounts integer not null default 0 check (active_accounts >= 0);

comment on column public.free_usage_budget_counters.active_accounts is
  'Accounts that used the line''s funding class in this period, counted on each account''s first reservation of the period. Never decremented.';

alter table public.free_usage_budget_alerts
  add column claimed_until timestamptz;

comment on column public.free_usage_budget_alerts.claimed_until is
  'While set and in the future, a sweep is raising this alert; a sweep that did not reach anyone clears it so the next one raises the alert again.';

-- Whether the account has a reservation of the class in the period starting
-- p_period_start, other than p_except. Reads the (user_id, created_at) index.
create function public.free_usage_account_active(
  p_user_id text,
  p_class text,
  p_period text,
  p_period_start date,
  p_except uuid
)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.free_daily_usage_reservations reservation
     where reservation.user_id = p_user_id
       and reservation.funding_class = p_class
       and reservation.created_at >= (p_period_start::timestamp at time zone 'UTC')
       and reservation.created_at < public.free_usage_period_end(p_period, p_period_start)
       and (p_except is null or reservation.id <> p_except)
  );
$$;

revoke all on function public.free_usage_account_active(text, text, text, date, uuid) from public;

-- The limit a line holds for one period: its fixed limit, or for a scaled line
-- the per-account amount times the active accounts, between its floor and its
-- ceiling. p_user_id is the account asking, counted once when it has not used
-- the class in the period yet; null counts no one extra.
create function public.free_usage_line_limit(
  p_line public.free_usage_budget_lines,
  p_period_start date,
  p_user_id text
)
returns bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select case
    when p_line.per_active_account_microusd is null then p_line.limit_microusd
    else least(
      p_line.limit_microusd,
      greatest(
        p_line.floor_microusd,
        p_line.per_active_account_microusd * (
          coalesce((
            select counter.active_accounts
              from public.free_usage_budget_counters counter
             where counter.line_id = p_line.id
               and counter.period_start = p_period_start
          ), 0)
          + case
              when p_user_id is not null
               and not public.free_usage_account_active(
                     p_user_id, p_line.funding_class, p_line.period, p_period_start, null)
              then 1
              else 0
            end
        )::bigint
      )
    )
  end;
$$;

revoke all on function public.free_usage_line_limit(public.free_usage_budget_lines, date, text) from public;

comment on function public.free_usage_line_limit(public.free_usage_budget_lines, date, text) is
  'The one reader of a budget line''s limit for a period: fixed, or scaled by active accounts between the floor and the ceiling. Admission, alert thresholds and recorded alert limits all use it.';

-- Counts the reservation's account as active in every line of its class whose
-- period it has not used yet. Runs inside the reservation trigger, after the
-- class's counter rows for the row's period are created and locked.
create function public.free_usage_count_active_account(
  p_row public.free_daily_usage_reservations
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_line public.free_usage_budget_lines%rowtype;
  v_start date;
begin
  for v_line in
    select * from public.free_usage_budget_lines line
     where line.funding_class = p_row.funding_class
     order by line.id
  loop
    v_start := public.free_usage_period_start(v_line.period, p_row.created_at);
    if not public.free_usage_account_active(
         p_row.user_id, p_row.funding_class, v_line.period, v_start, p_row.id) then
      update public.free_usage_budget_counters counter
         set active_accounts = counter.active_accounts + 1,
             updated_at = now()
       where counter.line_id = v_line.id
         and counter.period_start = v_start;
    end if;
  end loop;
end;
$$;

revoke all on function public.free_usage_count_active_account(public.free_daily_usage_reservations) from public;

-- 0448's trigger body, plus the active-account count on insert, taken before
-- the row's hold reaches the lines so their alert thresholds read the new
-- count.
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
  if tg_op = 'INSERT' and new.funding_class = any (array['early_access', 'public_free']) then
    perform public.free_usage_count_active_account(new);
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
  'Keeps the Free budget counters equal to open holds plus settled spend, and counts each account once per line and period on its first reservation. A deleted row releases only an open hold; settled spend stays counted when the row is erased or swept.';

-- 0440's body, with every threshold measured against the line's limit for the
-- counter's period.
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
  v_limit bigint;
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
    if not found then
      continue;
    end if;
    v_limit := public.free_usage_line_limit(v_line, v_counter.period_start, null);
    if v_limit <= 0 then
      continue;
    end if;
    for v_threshold in
      select t from unnest(coalesce(v_thresholds, '{}'::integer[])) t
       where t > v_counter.alerted_pct
         and (v_counter.held_microusd + v_counter.spent_microusd) * 100
             >= v_limit::numeric * t
       order by t
    loop
      insert into public.free_usage_budget_alerts
        (line_id, period_start, threshold_pct, committed_microusd, limit_microusd)
      values (v_line.id, v_counter.period_start, v_threshold,
              v_counter.held_microusd + v_counter.spent_microusd, v_limit)
      on conflict do nothing;
      update public.free_usage_budget_counters
         set alerted_pct = v_threshold
       where line_id = v_counter.line_id and period_start = v_counter.period_start;
    end loop;
  end loop;
end;
$$;

revoke all on function public.free_usage_apply_to_lines(text, text, timestamptz, bigint, bigint) from public;

-- 0440's body, with each line's room measured against its limit for the
-- current period, counting the account asking. free_usage_admit is its only
-- caller and has already checked that the account asking is the session's.
create or replace function public.free_usage_class_room(p_class text, p_provider text)
returns table(room_microusd bigint, binding_line text, binding_reset_at timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select greatest(0, public.free_usage_line_limit(
                       line,
                       public.free_usage_period_start(line.period, now()),
                       public.current_app_user_id())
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

-- Records that a request was refused because a line has too little room left
-- for it, which can happen before the line's holds reach 100%: the binding
-- line gets its 100% alert for the period, at most once, so the sweep pages
-- the stop it actually tripped. Run inside the admission transaction, which
-- already holds the class's counter locks.
create function public.free_usage_record_stop(p_class text, p_provider text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_room record;
  v_line public.free_usage_budget_lines%rowtype;
  v_counter public.free_usage_budget_counters%rowtype;
begin
  select * into v_room from public.free_usage_class_room(p_class, p_provider);
  if v_room.binding_line is null then
    return;
  end if;
  select * into v_line from public.free_usage_budget_lines line where line.id = v_room.binding_line;
  select * into v_counter
    from public.free_usage_budget_counters counter
   where counter.line_id = v_line.id
     and counter.period_start = public.free_usage_period_start(v_line.period, now());
  if not found then
    return;
  end if;
  insert into public.free_usage_budget_alerts
    (line_id, period_start, threshold_pct, committed_microusd, limit_microusd)
  values (v_line.id, v_counter.period_start, 100,
          v_counter.held_microusd + v_counter.spent_microusd,
          public.free_usage_line_limit(v_line, v_counter.period_start, public.current_app_user_id()))
  on conflict do nothing;
  update public.free_usage_budget_counters
     set alerted_pct = 100
   where line_id = v_counter.line_id
     and period_start = v_counter.period_start
     and alerted_pct < 100;
end;
$$;

revoke all on function public.free_usage_record_stop(text, text) from public;
grant execute on function public.free_usage_record_stop(text, text) to app_rls;

comment on function public.free_usage_record_stop(text, text) is
  'Records the 100% alert of the line that refused a Free request for want of room, so a stop that trips below 100% is still paged.';

-- Returns budget alerts not yet reported and claims each for 15 minutes. An
-- alert is raised again until free_usage_settle_alert marks it reported, for
-- a day after it crossed.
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
  returning alert.line_id, alert.period_start, alert.threshold_pct,
            alert.committed_microusd, alert.limit_microusd, alert.crossed_at;
$$;

revoke all on function public.free_usage_take_alerts(integer) from public;

-- Ends a claim: a delivered alert is reported for good; one that reached no
-- one is released for the next sweep.
create function public.free_usage_settle_alert(
  p_line_id text,
  p_period_start date,
  p_threshold_pct integer,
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
     and alert.reported_at is null;
$$;

revoke all on function public.free_usage_settle_alert(text, date, integer, boolean) from public;

commit;
