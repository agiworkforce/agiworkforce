-- =============================================================================
-- Migration 0441: funding class on Free usage and the global Free budgets
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : Free usage was bounded only per account, so its total grew with the
--          number of accounts. The owner wants one global testing budget across
--          every cohort account, metered per provider group, with alerts and an
--          automatic cutoff (owner decisions 2026-11-28, item 7; economics
--          phase 3, item 5), and every Free reservation labelled with who
--          funds it.
--
-- What   : free_daily_usage_reservations gains funding_class, feature and
--          tool_cost_microusd. funding_class is stamped at reserve time,
--          because cohort membership changes later.
--
--          free_usage_budget_lines are the budgets: a funding class, a period
--          (UTC day or calendar month), the providers the line covers (null is
--          every provider), whether it also covers providers no other line of
--          its class names, and a limit. free_usage_budget_counters hold, per
--          line and period, the open holds and the settled spend. A trigger on
--          the reservations table keeps the counters equal to what the rows
--          say, so every path that inserts, settles, transfers or releases a
--          reservation moves the counters the same way. Settled tool spend
--          (search, grounding) is counted under the provider key 'web_tools',
--          which no seeded line names, so it lands on the cash line.
--
--          free_usage_admit decides one Free request: kill switches, cohort
--          membership (grandfathering existing accounts on first use), the
--          cohort's budget lines, and the outside-cohort mode. It locks every
--          counter row of the class it charges, in line order, after the
--          caller's per-user lock, and returns the largest hold the lines
--          still allow. The hold is inserted in the same transaction, so two
--          accounts can never both spend the same remainder.
--
--          free_usage_external_spend records Free spend that has no
--          reservation row (live voice), feeding the same counters.
--
-- Seed   : placeholder budgets the owner must confirm (economics phase 3,
--          item 5): early access $180 a month on OpenAI and Anthropic, $25 a
--          month cash on Perplexity, Google, E2B and every provider no other
--          line names, and $6 a day across all providers. The public Free day
--          line is 0, so provisional Free refuses until the owner sets it.
--
-- Overshoot: a line is never held past its limit. Recorded spend can exceed a
--          line only by tool spend that settles onto a different line than its
--          hold (bounded by the per-turn tool caps of each turn in flight), and
--          by voice spend recorded after the session, bounded by the voice
--          sessions admitted while the line still had room. A turn that fails
--          after output records what AGI absorbed on top of its zero charge;
--          its output was fitted to its hold, so that stays within the hold.
--          A lease the recovery sweep expires counts zero, as the account is
--          refunded; what AGI may have paid for it reaches the cost ledger.
--
-- Reverse: down/0441_free_usage_budget_ledger.down.sql
-- =============================================================================

begin;

alter table public.free_daily_usage_reservations
  add column funding_class text,
  add column feature text,
  add column tool_cost_microusd bigint,
  add column absorbed_cost_microusd bigint;

alter table public.free_daily_usage_reservations
  add constraint free_daily_usage_reservations_funding_class_known
    check (funding_class is null or funding_class = any (array[
      'early_access', 'founder_promotion', 'provider_promotion', 'public_free'
    ])),
  add constraint free_daily_usage_reservations_feature_known
    check (feature is null or feature = any (array[
      'chat', 'background', 'search', 'image', 'voice', 'sandbox', 'places'
    ])),
  add constraint free_daily_usage_reservations_absorbed_cost_non_negative
    check (absorbed_cost_microusd is null or absorbed_cost_microusd >= 0),
  add constraint free_daily_usage_reservations_tool_cost_bounded
    check (tool_cost_microusd is null
      or (tool_cost_microusd >= 0 and tool_cost_microusd <= coalesce(actual_cost_microusd, 0)));

comment on column public.free_daily_usage_reservations.funding_class is
  'Who funds this reservation, decided at reserve time: early_access, founder_promotion, provider_promotion or public_free. Null on rows written before 0441.';
comment on column public.free_daily_usage_reservations.absorbed_cost_microusd is
  'Provider spend of a turn that failed after the provider produced tokens: never charged to the account''s windows, paid by AGI, so counted against the budget lines.';
comment on column public.free_daily_usage_reservations.tool_cost_microusd is
  'The part of actual_cost_microusd spent on tools (search, grounding) rather than the model provider, so budgets can attribute it.';

create table public.free_usage_budget_lines (
  id text primary key check (id ~ '^[a-z][a-z0-9_]{2,63}$'),
  funding_class text not null check (funding_class = any (array['early_access', 'public_free'])),
  period text not null check (period = any (array['day', 'month'])),
  providers text[],
  includes_unlisted boolean not null default false,
  limit_microusd bigint not null check (limit_microusd >= 0),
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

comment on table public.free_usage_budget_lines is
  'Global Free spend budgets in microUSD at the route price AGI pays. A request charges every active line of its funding class whose providers include its provider (null providers = all; includes_unlisted = providers no other line of the class names).';

insert into public.free_usage_budget_lines
  (id, funding_class, period, providers, includes_unlisted, limit_microusd)
values
  ('early_access_credit_month', 'early_access', 'month', array['openai', 'anthropic'], false, 180000000),
  ('early_access_cash_month', 'early_access', 'month', array['perplexity', 'google', 'e2b'], true, 25000000),
  ('early_access_all_day', 'early_access', 'day', null, false, 6000000),
  ('public_free_all_day', 'public_free', 'day', null, false, 0);

create table public.free_usage_budget_counters (
  line_id text not null references public.free_usage_budget_lines(id) on delete cascade,
  period_start date not null,
  held_microusd bigint not null default 0,
  spent_microusd bigint not null default 0,
  alerted_pct integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (line_id, period_start)
);

comment on table public.free_usage_budget_counters is
  'Open holds and settled spend per budget line and period, maintained by the reservation trigger. held + spent is what the line has committed.';

create table public.free_usage_budget_alerts (
  line_id text not null references public.free_usage_budget_lines(id) on delete cascade,
  period_start date not null,
  threshold_pct integer not null,
  committed_microusd bigint not null,
  limit_microusd bigint not null,
  crossed_at timestamptz not null default now(),
  reported_at timestamptz,
  primary key (line_id, period_start, threshold_pct)
);

comment on table public.free_usage_budget_alerts is
  'One row the first time a budget line crosses each configured threshold in a period. reported_at is set once the application has raised it.';

create table public.free_usage_external_spend (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(id) on delete cascade,
  funding_class text not null check (funding_class = any (array['early_access', 'public_free'])),
  provider text not null check (char_length(provider) between 1 and 100),
  feature text not null check (feature = any (array['voice'])),
  spent_microusd bigint not null check (spent_microusd >= 0),
  source_ref text not null unique check (char_length(source_ref) between 1 and 300),
  created_at timestamptz not null default now()
);

comment on table public.free_usage_external_spend is
  'Free spend that has no reservation row (live voice), counted against the global budget lines.';

alter table public.free_usage_budget_lines enable row level security;
alter table public.free_usage_budget_lines force row level security;
alter table public.free_usage_budget_counters enable row level security;
alter table public.free_usage_budget_counters force row level security;
alter table public.free_usage_budget_alerts enable row level security;
alter table public.free_usage_budget_alerts force row level security;
alter table public.free_usage_external_spend enable row level security;
alter table public.free_usage_external_spend force row level security;

revoke all on public.free_usage_budget_lines from app_rls;
revoke all on public.free_usage_budget_counters from app_rls;
revoke all on public.free_usage_budget_alerts from app_rls;
revoke all on public.free_usage_external_spend from app_rls;

create function public.free_usage_period_start(p_period text, p_at timestamptz)
returns date
language sql
immutable
as $$
  select case p_period
    when 'day' then (p_at at time zone 'UTC')::date
    else date_trunc('month', p_at at time zone 'UTC')::date
  end;
$$;

create function public.free_usage_period_end(p_period text, p_start date)
returns timestamptz
language sql
immutable
as $$
  select (case p_period
    when 'day' then p_start + 1
    else (p_start + interval '1 month')::date
  end)::timestamp at time zone 'UTC';
$$;

create function public.free_usage_line_covers(
  p_line public.free_usage_budget_lines,
  p_provider text
)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select p_line.providers is null
      or p_provider = any (p_line.providers)
      or (p_line.includes_unlisted and not exists (
            select 1 from public.free_usage_budget_lines other
             where other.funding_class = p_line.funding_class
               and other.active
               and other.providers is not null
               and p_provider = any (other.providers)
          ));
$$;

-- Creates the counter rows a class needs for the period containing p_at and
-- locks all of them in (period_start, line) order. Every writer of the
-- counters calls this first, and a transaction that touches two periods
-- (moving a hold opened yesterday onto a row made today) takes the older one
-- first, so their acquisition order never crosses.
create function public.free_usage_lock_counters(p_class text, p_at timestamptz)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.free_usage_budget_counters (line_id, period_start)
  select line.id, public.free_usage_period_start(line.period, p_at)
    from public.free_usage_budget_lines line
   where line.funding_class = p_class
   order by 2, 1
  on conflict (line_id, period_start) do nothing;

  perform 1
    from public.free_usage_budget_counters counter
    join public.free_usage_budget_lines line on line.id = counter.line_id
   where line.funding_class = p_class
     and counter.period_start = public.free_usage_period_start(line.period, p_at)
   order by counter.period_start, counter.line_id
   for update of counter;
end;
$$;

revoke all on function public.free_usage_lock_counters(text, timestamptz) from public;

create function public.free_usage_apply_to_lines(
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

-- What one reservation row contributes: its hold while open, its spend once
-- settled (what the account was charged plus what AGI absorbed for a failed
-- turn), with tool spend under 'web_tools'.
create function public.free_usage_apply_reservation(
  p_row public.free_daily_usage_reservations,
  p_sign integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_provider text := coalesce(p_row.provider, 'unknown');
  v_tool bigint := coalesce(p_row.tool_cost_microusd, 0);
begin
  if p_row.funding_class is null
    or p_row.funding_class <> all (array['early_access', 'public_free']) then
    return;
  end if;
  if p_row.settled_at is null then
    perform public.free_usage_apply_to_lines(
      p_row.funding_class, v_provider, p_row.created_at, p_sign * p_row.reserved_microusd, 0);
  else
    perform public.free_usage_apply_to_lines(
      p_row.funding_class, v_provider, p_row.created_at,
      0, p_sign * (coalesce(p_row.actual_cost_microusd, 0) - v_tool
                   + coalesce(p_row.absorbed_cost_microusd, 0)));
    perform public.free_usage_apply_to_lines(
      p_row.funding_class, 'web_tools', p_row.created_at, 0, p_sign * v_tool);
  end if;
end;
$$;

revoke all on function public.free_usage_apply_reservation(public.free_daily_usage_reservations, integer) from public;

create function public.free_usage_reservation_counters()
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
  if tg_op in ('UPDATE', 'DELETE') then
    perform public.free_usage_apply_reservation(old, -1);
  end if;
  if tg_op in ('INSERT', 'UPDATE') then
    perform public.free_usage_apply_reservation(new, 1);
  end if;
  return null;
end;
$$;

create trigger trg_free_usage_reservation_counters
  after insert or update or delete on public.free_daily_usage_reservations
  for each row execute function public.free_usage_reservation_counters();

create function public.free_usage_external_spend_counters()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  perform public.free_usage_lock_counters(new.funding_class, new.created_at);
  perform public.free_usage_apply_to_lines(
    new.funding_class, new.provider, new.created_at, 0, new.spent_microusd);
  return null;
end;
$$;

create trigger trg_free_usage_external_spend_counters
  after insert on public.free_usage_external_spend
  for each row execute function public.free_usage_external_spend_counters();

-- Remaining room for p_provider in p_class, over every active line that
-- covers it. Callers must already hold free_usage_lock_counters for the class.
create function public.free_usage_class_room(p_class text, p_provider text)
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

-- Decides one Free request. Run it inside the caller's reservation
-- transaction, after the per-user lock, and insert the hold before
-- committing: the counter locks it takes are what make the budget atomic.
--
-- p_route_class: 'metered' for a request the Free windows pay; 'provider_pool'
-- and 'founder_promotion' for requests a free pool or a promotion pays.
-- p_outside_default: the deploy-time outside-cohort mode, used while the
-- controls row leaves it null.
create function public.free_usage_admit(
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
  if not v_has_member and v_controls.existing_accounts_before is not null then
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
grant execute on function public.free_usage_admit(text, text, text, text, text) to app_rls;

comment on function public.free_usage_admit(text, text, text, text, text) is
  'Admission for one Free request: kill switches, cohort, budget lines, outside-cohort mode. Locks the charged class''s counter rows; the caller inserts its hold in the same transaction.';

create function public.free_usage_record_external_spend(
  p_user_id text,
  p_provider text,
  p_feature text,
  p_spent_microusd bigint,
  p_source_ref text
)
returns text
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_controls public.free_usage_controls%rowtype;
  v_class text := 'public_free';
  v_inserted integer;
begin
  if p_user_id is null or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'free usage spend for another account';
  end if;
  select * into v_controls from public.free_usage_controls where id;
  if found and v_controls.cohort_enabled and now() < v_controls.cohort_ends_at and exists (
    select 1 from public.early_access_cohort_members member
     where member.user_id = p_user_id and member.revoked_at is null and member.expires_at > now()
  ) then
    v_class := 'early_access';
  end if;
  insert into public.free_usage_external_spend
    (user_id, funding_class, provider, feature, spent_microusd, source_ref)
  values (p_user_id, v_class, p_provider, p_feature, greatest(0, p_spent_microusd), p_source_ref)
  on conflict (source_ref) do nothing;
  get diagnostics v_inserted = row_count;
  return case when v_inserted = 1 then v_class else null end;
end;
$$;

revoke all on function public.free_usage_record_external_spend(text, text, text, bigint, text) from public;
grant execute on function public.free_usage_record_external_spend(text, text, text, bigint, text) to app_rls;

comment on function public.free_usage_record_external_spend(text, text, text, bigint, text) is
  'Counts Free spend that has no reservation row (live voice) against the budget lines of the account''s current class. Returns that class, or null when the source was already recorded.';

-- Accounts whose Free spend since p_since is at least p_factor times the
-- median of the accounts that spent in the same class, and at least the floor.
-- Reads only the reservation ledger; it stores nothing.
create function public.free_usage_cost_outliers(
  p_since timestamptz,
  p_factor numeric,
  p_floor_microusd bigint
)
returns table(user_id text, funding_class text, spent_microusd bigint, median_microusd bigint)
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  with per_account as (
    select reservation.user_id,
           reservation.funding_class,
           sum(coalesce(reservation.actual_cost_microusd, reservation.reserved_microusd)
              + coalesce(reservation.absorbed_cost_microusd, 0))::bigint as spent
      from public.free_daily_usage_reservations reservation
     where reservation.created_at >= p_since
       and reservation.funding_class = any (array['early_access', 'public_free'])
     group by 1, 2
  ),
  medians as (
    select per_account.funding_class,
           percentile_cont(0.5) within group (order by per_account.spent) as median
      from per_account
     group by 1
  )
  select per_account.user_id, per_account.funding_class, per_account.spent,
         floor(medians.median)::bigint
    from per_account
    join medians using (funding_class)
   where per_account.spent >= p_floor_microusd
     and per_account.spent >= p_factor * medians.median
   order by per_account.spent desc
   limit 100;
$$;

revoke all on function public.free_usage_cost_outliers(timestamptz, numeric, bigint) from public;

-- Returns budget alerts not yet raised and marks them raised. Not granted to
-- app_rls: the sweep runs on the unscoped handle and raises each alert as an
-- error-level log event.
create function public.free_usage_take_alerts(p_limit integer)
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

commit;
