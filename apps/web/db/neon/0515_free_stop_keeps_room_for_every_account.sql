-- =============================================================================
-- Migration 0515: a few Free accounts can no longer close Free for everyone,
-- and a Free admission holds the shared counter for one statement only
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : (1) BILLING-FREE-SHARED-STOP-MULTI-ACCOUNT-01. Every Free turn draws
--          on one daily stop (D-2026-12-02-08) and each account may use far
--          more in a day than it adds to the stop, so two or three heavy
--          accounts could spend the whole day and every other account was
--          refused until midnight UTC. (2) BILLING-FREE-DAY-COUNTER-SERIALISES-01.
--          Admission locked the day's counter row first and then made three
--          more round trips before it committed, so every Free request in the
--          world queued on that row, the refused ones too.
--
-- Share  : free_usage_budget_lines.shared_reserve_pct keeps that part of a
--          scaled line for accounts that have used less than their own share of
--          the period (per_active_account_microusd). An account draws on the
--          open part as before; once the open part is gone it draws only up to
--          its share. No allowance, price or limit changes: the line still
--          holds the same total, and its ceiling is untouched. Null keeps no
--          reserve, which is how the early-access lines stay.
--          public_free_all_day is seeded at 50, so a few heavy accounts can
--          take half of a day at most, and closing the rest takes at least
--          (limit / 2) / share accounts, each spending a full share.
--          What an account used is counted as free_usage_account_shares (0463)
--          counts it: open holds, settled spend, what AGI absorbed for a failed
--          turn, and voice.
--
-- Trip   : an account refused at its share has not tripped the stop, so
--          free_usage_record_stop records a trip only when the line itself has
--          too little room.
--
-- Busy   : a hold is an upper bound and settles seconds later at a small part
--          of itself, so a line filled by the holds of turns in flight is busy,
--          not spent. free_usage_room_after_holds says what the account could
--          still take were every open hold released; the code answers "try
--          again in a moment" when that covers the turn. Only spending, or a
--          refusal that room after holds would not lift, records a trip. Holds
--          still count in full at admission, so holds and spending together
--          never pass the line's limit.
--
-- Network: open question 20 (B). free_usage_controls.provisional_ip_daily_microusd
--          is set for the first time, to a quarter of the shared day's ceiling.
--          One person with a hundred accounts meets it; a household, a school
--          or an office behind one address does not, since it is thousands of
--          ordinary turns. It is a quarter of the day only once the day is open
--          to its ceiling, at 100 active accounts. The day starts at its floor
--          of 10,000,000 and stays there until 40 accounts are active, so until
--          then one network may take 6,250,000 of it, over half. A share of the
--          day as it stands would refuse a class at the floor after some twenty
--          turns in flight, and would move while people are told when it
--          resets. It is one value on one row: null turns the cap off, and a new
--          value counts from the next turn, without a release. An owner's value
--          already on the row is kept.
--
-- Lock   : free_usage_admission_decide is free_usage_admit's body with the lock
--          as an argument, and a refusal for a spent line is decided without the
--          lock either way. free_usage_reserve decides again under the lock and
--          inserts the hold in the same statement, so the lock lasts for that
--          statement and the commit. Exactness is unchanged: the amount is
--          chosen after the lock is taken, from the locked counters.
--
-- Older code : keeps working. free_usage_admit, free_usage_class_room,
--          free_usage_record_stop and free_usage_admission_preview keep their
--          signatures; free_usage_admit still locks for its caller, and the
--          older code gets the account share and the unlocked refusal at once.
--          It is told of no network cap: it counts whole holds against one and
--          never gives them back, which an ordinary shared network would meet.
-- Order  : before the code. Code that calls free_usage_admission_decide and
--          free_usage_reserve on a database without this file refuses every
--          metered Free turn, because an unreadable admission fails closed.
--
-- Access : app_rls may execute the two new entry points, which refuse any
--          account but the session's, and free_usage_room_after_holds, which
--          answers for the session's account. free_usage_account_committed and
--          free_usage_class_room_now are closed to app_rls.
--
-- Depends: 0440, 0462, 0463
-- Reverse: down/0515_free_stop_keeps_room_for_every_account.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

alter table public.free_usage_budget_lines
  add column shared_reserve_pct integer;

alter table public.free_usage_budget_lines
  add constraint free_usage_budget_lines_shared_reserve_pct_range
    check (shared_reserve_pct is null
      or (shared_reserve_pct between 1 and 100 and per_active_account_microusd is not null));

comment on column public.free_usage_budget_lines.shared_reserve_pct is
  'The part of this line''s limit, in percent, that only accounts below their own share of the period (per_active_account_microusd) may draw on. Null keeps no reserve.';

update public.free_usage_budget_lines
   set shared_reserve_pct = 50,
       updated_at = now()
 where id = 'public_free_all_day';

-- Free voice sessions only, a small table: the build holds writes for a moment.
create index free_usage_external_spend_user_created
  on public.free_usage_external_spend (user_id, created_at);

update public.free_usage_controls
   set provisional_ip_daily_microusd = 6250000
 where id and provisional_ip_daily_microusd is null;

comment on column public.free_usage_controls.provisional_ip_daily_microusd is
  'What the Free accounts of one network (an IPv4 address or an IPv6 /64) may use together in a UTC day, in micro-USD. Null: no cap. Raise it with the ceiling of public_free_all_day.';

-- What one account has committed to a line in the period starting
-- p_period_start, attributed as free_usage_account_shares attributes it.
-- Without p_with_holds its open holds are left out.
create function public.free_usage_account_committed(
  p_line public.free_usage_budget_lines,
  p_period_start date,
  p_user_id text,
  p_with_holds boolean
)
returns bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select (
    coalesce((
      select sum(
               case
                 when reservation.settled_at is null then
                   case when p_with_holds
                         and public.free_usage_line_covers(p_line, coalesce(reservation.provider, 'unknown'))
                        then reservation.reserved_microusd else 0 end
                 else
                   (case when public.free_usage_line_covers(p_line, coalesce(reservation.provider, 'unknown'))
                         then coalesce(reservation.actual_cost_microusd, 0)
                              - coalesce(reservation.tool_cost_microusd, 0)
                              + coalesce(reservation.absorbed_cost_microusd, 0)
                         else 0 end)
                   + (case when public.free_usage_line_covers(p_line, 'web_tools')
                           then coalesce(reservation.tool_cost_microusd, 0) else 0 end)
               end)
        from public.free_daily_usage_reservations reservation
       where reservation.user_id = p_user_id
         and reservation.funding_class = p_line.funding_class
         and reservation.created_at >= (p_period_start::timestamp at time zone 'UTC')
         and reservation.created_at < public.free_usage_period_end(p_line.period, p_period_start)
    ), 0)
    + coalesce((
      select sum(spend.spent_microusd)
        from public.free_usage_external_spend spend
       where spend.user_id = p_user_id
         and spend.funding_class = p_line.funding_class
         and spend.created_at >= (p_period_start::timestamp at time zone 'UTC')
         and spend.created_at < public.free_usage_period_end(p_line.period, p_period_start)
         and public.free_usage_line_covers(p_line, spend.provider)
    ), 0)
  )::bigint;
$$;

revoke all on function public.free_usage_account_committed(public.free_usage_budget_lines, date, text, boolean) from public;

comment on function public.free_usage_account_committed(public.free_usage_budget_lines, date, text, boolean) is
  'What one account has committed to a Free budget line in one period: open holds when asked for, settled and absorbed spend, and spend with no reservation.';

-- 0462's body, with the account's own room on each line: all the line has left,
-- or, on a line with a reserve, the open part of it, or what is left of the
-- account's share when that is more. The account's use is read only once the
-- open part no longer covers a full share. Without p_with_holds every open hold
-- is left out, the account's own too: the room there is once they are released.
create function public.free_usage_class_room_now(p_class text, p_provider text, p_with_holds boolean)
returns table(room_microusd bigint, binding_line text, binding_reset_at timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with lines as (
    select line,
           public.free_usage_period_start(line.period, now()) as start_day
      from public.free_usage_budget_lines line
     where line.funding_class = p_class
       and line.active
       and public.free_usage_line_covers(line, p_provider)
  ),
  measured as (
    select lines.line,
           lines.start_day,
           limits.line_limit,
           case when p_with_holds then coalesce(counter.held_microusd, 0) else 0 end
             + coalesce(counter.spent_microusd, 0) as committed
      from lines
      cross join lateral (
        select public.free_usage_line_limit(
                 lines.line, lines.start_day, public.current_app_user_id()) as line_limit
      ) limits
      left join public.free_usage_budget_counters counter
        on counter.line_id = (lines.line).id
       and counter.period_start = lines.start_day
  ),
  opened as (
    select measured.*,
           floor(measured.line_limit::numeric
                 * (100 - (measured.line).shared_reserve_pct) / 100)::bigint
             - measured.committed as open_room
      from measured
  )
  select greatest(0, least(
           opened.line_limit - opened.committed,
           case
             when opened.open_room is null then opened.line_limit - opened.committed
             when opened.open_room >= (opened.line).per_active_account_microusd then opened.open_room
             else greatest(
               opened.open_room,
               (opened.line).per_active_account_microusd
                 - public.free_usage_account_committed(
                     opened.line, opened.start_day, public.current_app_user_id(), p_with_holds))
           end))::bigint,
         (opened.line).id,
         public.free_usage_period_end((opened.line).period, opened.start_day)
    from opened
   order by 1 asc, 3 desc
   limit 1;
$$;

revoke all on function public.free_usage_class_room_now(text, text, boolean) from public;

create or replace function public.free_usage_class_room(p_class text, p_provider text)
returns table(room_microusd bigint, binding_line text, binding_reset_at timestamptz)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select * from public.free_usage_class_room_now(p_class, p_provider, true);
$$;

revoke all on function public.free_usage_class_room(text, text) from public;

create function public.free_usage_room_after_holds(p_class text, p_provider text)
returns bigint
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select room_microusd from public.free_usage_class_room_now(p_class, p_provider, false);
$$;

revoke all on function public.free_usage_room_after_holds(text, text) from public;
grant execute on function public.free_usage_room_after_holds(text, text) to app_rls;

comment on function public.free_usage_room_after_holds(text, text) is
  'What the session''s account could still take from this class now were every open hold released. A refused turn that fits it met a busy line, not a spent one. Null when no line covers the provider.';

-- free_usage_admit's body (0462), with the counter lock as an argument. A line
-- that has no room for the account refuses before any lock is taken. With
-- p_lock the class's counters stay locked until the caller's transaction ends;
-- without it the answer is what the next locked decision would say now, and
-- holds nothing.
create function public.free_usage_admission_decide(
  p_user_id text,
  p_provider text,
  p_feature text,
  p_route_class text,
  p_outside_default text,
  p_lock boolean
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
      select * into v_room from public.free_usage_class_room('early_access', p_provider);
      if p_lock and v_room.room_microusd > 0 then
        perform public.free_usage_lock_counters('early_access', now());
        select * into v_room from public.free_usage_class_room('early_access', p_provider);
      end if;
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

  select * into v_room from public.free_usage_class_room('public_free', p_provider);
  if p_lock and v_room.room_microusd > 0 then
    perform public.free_usage_lock_counters('public_free', now());
    select * into v_room from public.free_usage_class_room('public_free', p_provider);
  end if;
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

revoke all on function public.free_usage_admission_decide(text, text, text, text, text, boolean) from public;
grant execute on function public.free_usage_admission_decide(text, text, text, text, text, boolean) to app_rls;

comment on function public.free_usage_admission_decide(text, text, text, text, text, boolean) is
  'Admission for one Free request: kill switches, cohort, budget lines, outside-cohort mode. With p_lock it keeps the charged class''s counters locked for the caller''s hold.';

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
language sql
security definer
set search_path = public, pg_temp
as $$
  select decision, reason, funding_class, ceiling_microusd, five_hour_microusd,
         weekly_microusd, monthly_microusd, reset_at, disabled_features, null::bigint
    from public.free_usage_admission_decide(
      p_user_id, p_provider, p_feature, p_route_class, p_outside_default, true);
$$;

revoke all on function public.free_usage_admit(text, text, text, text, text) from public;

-- Decides a metered Free turn under the counter lock, chooses its hold and
-- inserts it, in one statement. p_account_room is what the account's own
-- windows leave, read by the caller under the account's row lock.
-- p_requested null asks for all the room; p_least is the least worth holding
-- when the request does not fit. reserved_microusd is null when nothing was
-- held; the other columns say why.
create function public.free_usage_reserve(
  p_user_id text,
  p_request_id text,
  p_provider text,
  p_model text,
  p_feature text,
  p_outside_default text,
  p_conversation_id uuid,
  p_lease_seconds double precision,
  p_account_room bigint,
  p_requested bigint,
  p_least bigint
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
  network_daily_microusd bigint,
  hold_cap_microusd bigint,
  reserved_microusd bigint
)
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_admission record;
  v_cap bigint;
  v_room bigint;
  v_amount bigint;
begin
  select * into v_admission
    from public.free_usage_admission_decide(
      p_user_id, p_provider, p_feature, 'metered', p_outside_default, true);
  if v_admission.decision = 'admit' then
    v_cap := public.free_usage_hold_cap(v_admission.funding_class, p_provider);
    v_room := greatest(0, least(p_account_room, v_admission.ceiling_microusd, v_cap));
    v_amount := coalesce(p_requested, v_room);
    if v_amount > v_room and v_room >= p_least then
      v_amount := v_room;
    end if;
    if v_room = 0 or v_amount > v_room then
      v_amount := null;
    else
      insert into public.free_daily_usage_reservations
        (user_id, request_id, window_started_at, reserved_microusd,
         lease_expires_at, provider, model, conversation_id, funding_class, feature)
      values (p_user_id, p_request_id, now(), v_amount,
              now() + make_interval(secs => p_lease_seconds), p_provider, p_model,
              p_conversation_id, v_admission.funding_class, p_feature);
    end if;
  end if;
  return query select v_admission.decision, v_admission.reason, v_admission.funding_class,
    v_admission.ceiling_microusd, v_admission.five_hour_microusd, v_admission.weekly_microusd,
    v_admission.monthly_microusd, v_admission.reset_at, v_admission.disabled_features,
    v_admission.network_daily_microusd, v_cap, v_amount;
end;
$$;

revoke all on function public.free_usage_reserve(text, text, text, text, text, text, uuid, double precision, bigint, bigint, bigint) from public;
grant execute on function public.free_usage_reserve(text, text, text, text, text, text, uuid, double precision, bigint, bigint, bigint) to app_rls;

comment on function public.free_usage_reserve(text, text, text, text, text, text, uuid, double precision, bigint, bigint, bigint) is
  'Admits one metered Free turn and inserts its hold in one statement, so the shared counters are locked only for that statement and the commit.';

-- 0462's body, except that a refusal at the account's own share is not a trip
-- of the line, nor is one while the line has a full hold's room once its open
-- holds are released, and that it takes the counter lock itself: its caller may
-- now have decided without it. A state already recorded returns before the lock, so
-- refusals repeated while the line is closed never queue.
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
  v_limit bigint;
  v_locked boolean := false;
begin
  loop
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
    v_limit := public.free_usage_line_limit(
      v_line, v_counter.period_start, public.current_app_user_id());
    if v_room.room_microusd < v_limit - v_counter.held_microusd - v_counter.spent_microusd then
      return;
    end if;
    if v_counter.held_microusd > 0
      and v_limit - v_counter.spent_microusd >= public.free_usage_hold_cap(p_class, p_provider) then
      return;
    end if;
    if exists (
      select 1 from public.free_usage_budget_alerts alert
       where alert.line_id = v_line.id
         and alert.period_start = v_counter.period_start
         and alert.threshold_pct = 100
         and alert.at_ceiling = (v_limit >= v_line.limit_microusd)
    ) then
      return;
    end if;
    exit when v_locked;
    perform public.free_usage_lock_counters(p_class, now());
    v_locked := true;
  end loop;
  perform public.free_usage_record_trip(v_line, v_counter, v_limit);
end;
$$;

revoke all on function public.free_usage_record_stop(text, text) from public;

comment on function public.free_usage_record_stop(text, text) is
  'Records the 100% alert of the line that refused a Free request for want of room, so a stop that trips below 100% is still paged. A refusal at the account''s own share, or while open holds fill the line, records nothing.';

-- 0462's body, except that the line trips on what is spent, not on open holds.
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
    if v_counter.spent_microusd >= v_limit then
      perform public.free_usage_record_trip(v_line, v_counter, v_limit);
    end if;
  end loop;
end;
$$;

revoke all on function public.free_usage_apply_to_lines(text, text, timestamptz, bigint, bigint) from public;

commit;
