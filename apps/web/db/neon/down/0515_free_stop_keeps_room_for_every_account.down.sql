-- Reversal of 0515: no part of a Free budget line is kept for accounts below
-- their share, and admission locks the shared counters from its first read.
--
-- WHAT THIS COSTS: a few heavy accounts can again spend the whole shared daily
-- stop and refuse Free to every other account until midnight UTC, and Free
-- requests queue on one row for four round trips each. A line filled by the
-- holds of turns in flight is again recorded as spent. The per-network cap is
-- cleared, an owner's own value too, because older code counts whole holds against
-- it: one person with many accounts can again take the whole day. The release code that
-- ships with 0515 calls free_usage_admission_decide and free_usage_reserve on
-- every metered Free request, so roll that code back first: under it, every
-- metered Free request is refused once this runs. Usage already recorded is
-- unchanged.

begin;
set local lock_timeout = '5s';

update public.free_usage_controls set provisional_ip_daily_microusd = null where id;
comment on column public.free_usage_controls.provisional_ip_daily_microusd is null;

drop function public.free_usage_reserve(text, text, text, text, text, text, uuid, double precision, bigint, bigint, bigint);

create or replace function public.free_usage_admit(
  p_user_id text,
  p_provider text,
  p_feature text,
  p_route_class text,
  p_outside_default text
)
returns table(
  decision text,
  reason text,
  funding_class text,
  ceiling_microusd bigint,
  five_hour_microusd bigint,
  weekly_microusd bigint,
  monthly_microusd bigint,
  reset_at timestamptz,
  disabled_features text[],
  network_daily_microusd bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_controls public.free_usage_controls%rowtype;
  v_member public.early_access_cohort_members%rowtype;
  v_has_member boolean := false;
  v_profile_created timestamptz;
  v_exit_reason text;
  v_exit_at timestamptz;
  v_room record;
  v_mode text;
begin
  if p_user_id is null or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'free usage admission for another account';
  end if;

  select * into v_controls from public.free_usage_controls where id;
  if not found then
    return query select 'refuse'::text, 'controls_unavailable'::text, null::text,
      null::bigint, null::bigint, null::bigint, null::bigint, null::timestamptz,
      null::text[],
      null::bigint;
    return;
  end if;

  if p_provider = any (v_controls.disabled_providers) then
    return query select 'refuse'::text, 'provider_paused'::text, null::text,
      null::bigint, null::bigint, null::bigint, null::bigint, null::timestamptz,
      null::text[],
      null::bigint;
    return;
  end if;
  if p_feature = any (v_controls.disabled_features) then
    return query select 'refuse'::text, 'feature_paused'::text, null::text,
      null::bigint, null::bigint, null::bigint, null::bigint, null::timestamptz,
      null::text[],
      null::bigint;
    return;
  end if;

  select * into v_member from public.early_access_cohort_members m where m.user_id = p_user_id;
  v_has_member := found;
  -- Grandfathering enrols into an open cohort only. early_access_enroll locks
  -- the controls row, so calling it while the cohort is paused or ended (when
  -- it enrols no one) would queue every pre-cohort account's requests on that
  -- one row, on every request.
  if not v_has_member
    and v_controls.existing_accounts_before is not null
    and v_controls.cohort_enabled
    and now() < v_controls.cohort_ends_at then
    select created_at into v_profile_created from public.profiles where id = p_user_id;
    if v_profile_created is not null and v_profile_created < v_controls.existing_accounts_before then
      perform public.early_access_enroll(p_user_id, 'existing_account', null, true);
      select * into v_member from public.early_access_cohort_members m where m.user_id = p_user_id;
      v_has_member := found;
    end if;
  end if;

  if v_has_member then
    if v_member.revoked_at is not null then
      v_exit_reason := 'member_revoked';
      v_exit_at := v_member.revoked_at;
    elsif not v_controls.cohort_enabled then
      v_exit_reason := 'cohort_paused';
    elsif now() >= v_controls.cohort_ends_at then
      v_exit_reason := 'cohort_ended';
      v_exit_at := v_controls.cohort_ends_at;
    elsif now() >= v_member.expires_at then
      v_exit_reason := 'member_expired';
      v_exit_at := v_member.expires_at;
    elsif p_route_class = 'provider_pool' then
      return query select 'admit'::text, null::text, 'provider_promotion'::text,
        null::bigint, null::bigint, null::bigint, null::bigint, null::timestamptz,
      v_controls.disabled_features,
      null::bigint;
      return;
    elsif p_route_class = 'founder_promotion' then
      return query select 'admit'::text, null::text, 'founder_promotion'::text,
        null::bigint, null::bigint, null::bigint, null::bigint, null::timestamptz,
      v_controls.disabled_features,
      null::bigint;
      return;
    else
      perform public.free_usage_lock_counters('early_access', now());
      select * into v_room from public.free_usage_class_room('early_access', p_provider);
      if v_room.room_microusd is null then
        v_exit_reason := 'budget_unconfigured';
      elsif v_room.room_microusd <= 0 then
        v_exit_reason := 'budget_exhausted';
        v_exit_at := v_room.binding_reset_at;
      else
        return query select 'admit'::text, null::text, 'early_access'::text,
          v_room.room_microusd, null::bigint, null::bigint, null::bigint,
          v_room.binding_reset_at,
      v_controls.disabled_features,
      null::bigint;
        return;
      end if;
    end if;
  end if;

  v_mode := coalesce(v_controls.outside_cohort_mode, p_outside_default);
  if v_mode is distinct from 'provisional_free' then
    return query select 'refuse'::text, coalesce(v_exit_reason, 'waitlist'), null::text,
      null::bigint, null::bigint, null::bigint, null::bigint, v_exit_at,
      null::text[],
      null::bigint;
    return;
  end if;

  if p_route_class = 'provider_pool' then
    return query select 'admit'::text, v_exit_reason, 'provider_promotion'::text,
      null::bigint, null::bigint, null::bigint, null::bigint, v_exit_at,
      v_controls.disabled_features,
      null::bigint;
    return;
  elsif p_route_class = 'founder_promotion' then
    return query select 'admit'::text, v_exit_reason, 'founder_promotion'::text,
      null::bigint, null::bigint, null::bigint, null::bigint, v_exit_at,
      v_controls.disabled_features,
      null::bigint;
    return;
  end if;

  if v_controls.provisional_five_hour_microusd is null
    or v_controls.provisional_weekly_microusd is null
    or v_controls.provisional_monthly_microusd is null then
    return query select 'refuse'::text, 'provisional_unconfigured'::text, null::text,
      null::bigint, null::bigint, null::bigint, null::bigint, v_exit_at,
      null::text[],
      null::bigint;
    return;
  end if;

  perform public.free_usage_lock_counters('public_free', now());
  select * into v_room from public.free_usage_class_room('public_free', p_provider);
  if v_room.room_microusd is null or v_room.room_microusd <= 0 then
    return query select 'refuse'::text, 'public_budget_exhausted'::text, null::text,
      null::bigint, null::bigint, null::bigint, null::bigint,
      coalesce(v_room.binding_reset_at, v_exit_at),
      null::text[],
      null::bigint;
    return;
  end if;
  return query select 'admit'::text, v_exit_reason, 'public_free'::text,
    v_room.room_microusd,
    v_controls.provisional_five_hour_microusd,
    v_controls.provisional_weekly_microusd,
    v_controls.provisional_monthly_microusd,
    coalesce(v_exit_at, v_room.binding_reset_at),
      v_controls.disabled_features,
      v_controls.provisional_ip_daily_microusd;
end;
$$;

revoke all on function public.free_usage_admit(text, text, text, text, text) from public;

drop function public.free_usage_admission_decide(text, text, text, text, text, boolean);

create or replace function public.free_usage_record_stop(p_class text, p_provider text)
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
  perform public.free_usage_record_trip(
    v_line, v_counter,
    public.free_usage_line_limit(v_line, v_counter.period_start, public.current_app_user_id()));
end;
$$;

comment on function public.free_usage_record_stop(text, text) is
  'Records the 100% alert of the line that refused a Free request for want of room, so a stop that trips below 100% is still paged.';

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

drop function public.free_usage_room_after_holds(text, text);
drop function public.free_usage_class_room_now(text, text, boolean);
drop function public.free_usage_account_committed(public.free_usage_budget_lines, date, text, boolean);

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
         and t < 100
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
    if v_counter.held_microusd + v_counter.spent_microusd >= v_limit then
      perform public.free_usage_record_trip(v_line, v_counter, v_limit);
    end if;
  end loop;
end;
$$;

drop index public.free_usage_external_spend_user_created;

alter table public.free_usage_budget_lines
  drop constraint free_usage_budget_lines_shared_reserve_pct_range,
  drop column shared_reserve_pct;

delete from public.schema_migrations where filename = '0515_free_stop_keeps_room_for_every_account.sql';

commit;
