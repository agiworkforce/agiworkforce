-- destructive: the breaker trigger deletes a finished request's own row in managed_usage_plan_breaker_holds, bookkeeping this migration creates; no existing row is touched.
-- =============================================================================
-- Migration 0442: funding class in the cost ledger, and a per-plan daily
--                 spend breaker on the paid path
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : The owner needs the cost of goods split by who funds it: the
--          temporary early-access allowance, founder-funded promotions,
--          provider-funded free pools, the permanent public Free plan, and
--          paid subscription allowances. The cost ledger had no such column,
--          and Free chat turns wrote no provider_cost_events row at all.
--          Separately, nothing bounded what one plan's accounts together could
--          spend in a day on the paid path.
--
-- What   : provider_cost_events gains funding_class, written by the Free
--          settlement and lease-expiry paths. cogs_funding_class_breakdown
--          is cogs_summary's event-level spend (provider cost, billed, and the
--          0430 absorbed and uncollected measures, defined the same way) split
--          by class. It sits beside cogs_summary rather than changing its
--          one-row shape, because the payment adjustments cogs_summary adds
--          (fees, refunds, tax) belong to no funding class. A row without a class whose source is the paid
--          managed ledger ('managed_usage:') is reported as paid_subscription;
--          any other unclassified row (infrastructure, support, shadow traffic)
--          as unclassified, never folded into a class.
--
--          managed_usage_platform_admission_microusd (0429) gets its body: a
--          per-plan daily breaker. Each paid reservation, provider step and
--          extra-usage reservation adds its estimate to its plan's counter for
--          the UTC day under that row's lock, and is refused when the counter
--          would pass expected x trip_multiple. When a request completes, is
--          released or declined, a trigger on managed_usage_requests removes
--          its estimates (outcome_unknown keeps them), and a trigger on
--          provider_cost_events adds what AGI paid: the provider cost of each
--          'managed_usage:' row and of each 'absorbed_managed_usage:' row a
--          failed-after-output turn writes. The counter is the day's AGI-paid
--          provider cost plus the estimates in flight. A cost row that is
--          never written (its writer logs the loss) is not counted. Crossing expected x alert_multiple, and tripping, each
--          write one alert row. A plan without its own row uses the '*' row;
--          with neither, the hook refuses (fail closed).
--
-- Seed   : '*' expects $5 a day per plan, alerts at 3x ($15) and trips at 5x
--          ($25). Placeholders the owner must confirm.
--
-- Plan   : resolved from subscriptions (active or trialing), else 'free'.
--          A Team seat without its own subscription row is counted as 'free'.
--
-- Depends: 0429 (the hook signature), 0430 (the absorbed and uncollected
--          measures), 0182 (managed_usage_requests microUSD)
-- Reverse: down/0442_funding_class_cogs_and_plan_breaker.down.sql
-- =============================================================================

begin;

alter table public.provider_cost_events
  add column funding_class text;

alter table public.provider_cost_events
  add constraint provider_cost_events_funding_class_known
    check (funding_class is null or funding_class = any (array[
      'early_access', 'founder_promotion', 'provider_promotion', 'public_free', 'paid_subscription'
    ]));

comment on column public.provider_cost_events.funding_class is
  'Who funds the cost: early_access, founder_promotion, provider_promotion, public_free or paid_subscription. Null when the writer did not know; see cogs_funding_class_breakdown.';

create function public.cogs_funding_class_breakdown(p_start timestamptz, p_end timestamptz)
returns table(
  funding_class text,
  provider_cost_cents bigint,
  provider_estimated_cost_microusd bigint,
  billed_cents bigint,
  customer_canonical_microusd bigint,
  absorbed_provider_cost_cents bigint,
  absorbed_provider_estimated_cost_microusd bigint,
  uncollected_cents bigint,
  events bigint
)
language sql
stable
as $$
  select coalesce(
           event.funding_class,
           case when event.source_ref like 'managed\_usage:%' escape '\'
                  or event.source_ref like 'absorbed\_managed\_usage:%' escape '\'
                then 'paid_subscription' else 'unclassified' end
         ) as funding_class,
         coalesce(sum(event.provider_cost_cents), 0)::bigint,
         coalesce(sum(event.provider_estimated_cost_microusd), 0)::bigint,
         coalesce(sum(event.billed_cents), 0)::bigint,
         coalesce(sum(event.customer_canonical_microusd), 0)::bigint,
         coalesce(sum(event.provider_cost_cents) filter (
           where event.task_outcome = 'undelivered'
         ), 0)::bigint,
         coalesce(sum(event.provider_estimated_cost_microusd) filter (
           where event.task_outcome = 'undelivered'
         ), 0)::bigint,
         round(coalesce(sum(
           case
             when jsonb_typeof(event.metadata->'uncollectedMicrousd') = 'number'
               then greatest((event.metadata->>'uncollectedMicrousd')::numeric, 0)
             else 0
           end
         ), 0) / 10000)::bigint,
         count(*)::bigint
    from public.provider_cost_events event
   where event.occurred_at >= p_start
     and event.occurred_at < p_end
   group by 1
   order by 1;
$$;

comment on function public.cogs_funding_class_breakdown(timestamptz, timestamptz) is
  'Provider cost, billed and canonical value per funding class for a period. Unclassified rows stay separate.';

create table public.managed_usage_plan_breakers (
  plan_tier text primary key check (plan_tier ~ '^(\*|[a-z][a-z0-9_]{0,31})$'),
  expected_daily_microusd bigint not null check (expected_daily_microusd > 0),
  alert_multiple numeric not null check (alert_multiple > 0),
  trip_multiple numeric not null check (trip_multiple > 0),
  updated_at timestamptz not null default now(),
  constraint managed_usage_plan_breakers_alert_before_trip check (alert_multiple <= trip_multiple)
);

comment on table public.managed_usage_plan_breakers is
  'Per-plan daily spend breaker for paid managed usage: alert at expected x alert_multiple, refuse new work at expected x trip_multiple. The * row applies to plans without their own.';

insert into public.managed_usage_plan_breakers
  (plan_tier, expected_daily_microusd, alert_multiple, trip_multiple)
values ('*', 5000000, 3, 5);

create table public.managed_usage_plan_daily_spend (
  plan_tier text not null,
  day date not null,
  committed_microusd bigint not null default 0,
  alerted boolean not null default false,
  tripped boolean not null default false,
  updated_at timestamptz not null default now(),
  primary key (plan_tier, day)
);

comment on table public.managed_usage_plan_daily_spend is
  'Admitted estimates, corrected to billed actuals on completion, per plan and UTC day.';

create table public.managed_usage_plan_breaker_holds (
  user_id text not null,
  idempotency_key text not null,
  plan_tier text not null,
  day date not null,
  admitted_microusd bigint not null default 0,
  primary key (user_id, idempotency_key)
);

comment on table public.managed_usage_plan_breaker_holds is
  'What the breaker counted for one managed request (its reservation and every step), until the request finishes.';

create table public.managed_usage_plan_breaker_alerts (
  plan_tier text not null,
  day date not null,
  kind text not null check (kind = any (array['alert', 'trip'])),
  committed_microusd bigint not null,
  threshold_microusd bigint not null,
  crossed_at timestamptz not null default now(),
  reported_at timestamptz,
  primary key (plan_tier, day, kind)
);

alter table public.managed_usage_plan_breakers enable row level security;
alter table public.managed_usage_plan_breakers force row level security;
alter table public.managed_usage_plan_daily_spend enable row level security;
alter table public.managed_usage_plan_daily_spend force row level security;
alter table public.managed_usage_plan_breaker_holds enable row level security;
alter table public.managed_usage_plan_breaker_holds force row level security;
alter table public.managed_usage_plan_breaker_alerts enable row level security;
alter table public.managed_usage_plan_breaker_alerts force row level security;

revoke all on public.managed_usage_plan_breakers from app_rls;
revoke all on public.managed_usage_plan_daily_spend from app_rls;
revoke all on public.managed_usage_plan_breaker_holds from app_rls;
revoke all on public.managed_usage_plan_breaker_alerts from app_rls;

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
security definer
set search_path = public, pg_temp
as $$
declare
  v_claim text := public.current_app_user_id();
  v_plan text;
  v_breaker public.managed_usage_plan_breakers%rowtype;
  v_day date := (now() at time zone 'UTC')::date;
  v_spend public.managed_usage_plan_daily_spend%rowtype;
  v_amount bigint := greatest(0, coalesce(p_estimated_cost_microusd, 0));
  v_trip bigint;
  v_alert bigint;
begin
  if v_claim is not null and v_claim <> '' and v_claim is distinct from p_user_id then
    raise exception using errcode = '42501', message = 'platform admission for another account';
  end if;

  select subscription.plan_tier into v_plan
    from public.subscriptions subscription
   where subscription.user_id = p_user_id
     and subscription.status = any (array['active', 'trialing'])
   limit 1;
  v_plan := coalesce(v_plan, 'free');

  select * into v_breaker from public.managed_usage_plan_breakers where plan_tier = v_plan;
  if not found then
    select * into v_breaker from public.managed_usage_plan_breakers where plan_tier = '*';
  end if;
  if not found then
    return query select 'platform_daily_limit'::text, 'PLATFORM_BREAKER_UNCONFIGURED'::text;
    return;
  end if;

  v_trip := floor(v_breaker.expected_daily_microusd * v_breaker.trip_multiple)::bigint;
  v_alert := floor(v_breaker.expected_daily_microusd * v_breaker.alert_multiple)::bigint;

  insert into public.managed_usage_plan_daily_spend (plan_tier, day)
  values (v_plan, v_day)
  on conflict (plan_tier, day) do nothing;
  select * into v_spend
    from public.managed_usage_plan_daily_spend
   where plan_tier = v_plan and day = v_day
   for update;

  if v_spend.committed_microusd + v_amount > v_trip then
    if not v_spend.tripped then
      update public.managed_usage_plan_daily_spend
         set tripped = true, updated_at = now()
       where plan_tier = v_plan and day = v_day;
      insert into public.managed_usage_plan_breaker_alerts
        (plan_tier, day, kind, committed_microusd, threshold_microusd)
      values (v_plan, v_day, 'trip', v_spend.committed_microusd, v_trip)
      on conflict do nothing;
    end if;
    return query select 'platform_daily_limit'::text, 'PLATFORM_DAILY_LIMIT_REACHED'::text;
    return;
  end if;

  update public.managed_usage_plan_daily_spend
     set committed_microusd = committed_microusd + v_amount,
         alerted = alerted or committed_microusd + v_amount >= v_alert,
         updated_at = now()
   where plan_tier = v_plan and day = v_day;
  if not v_spend.alerted and v_spend.committed_microusd + v_amount >= v_alert then
    insert into public.managed_usage_plan_breaker_alerts
      (plan_tier, day, kind, committed_microusd, threshold_microusd)
    values (v_plan, v_day, 'alert', v_spend.committed_microusd + v_amount, v_alert)
    on conflict do nothing;
  end if;

  insert into public.managed_usage_plan_breaker_holds
    (user_id, idempotency_key, plan_tier, day, admitted_microusd)
  values (p_user_id, p_idempotency_key, v_plan, v_day, v_amount)
  on conflict (user_id, idempotency_key) do update
    set admitted_microusd = managed_usage_plan_breaker_holds.admitted_microusd + excluded.admitted_microusd;
  return;
end;
$$;

comment on function public.managed_usage_platform_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) is
  'Cross-account admission: the per-plan daily spend breaker (0442). Adds the estimate to the plan''s UTC-day counter under its row lock and refuses past expected x trip_multiple. Zero rows admit.';

-- Replaces a finished request's counted estimates with its billed actual.
create function public.managed_usage_plan_breaker_settle()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_hold public.managed_usage_plan_breaker_holds%rowtype;
begin
  if new.status is not distinct from old.status
    or new.status <> all (array['completed', 'released', 'declined']) then
    return null;
  end if;
  delete from public.managed_usage_plan_breaker_holds hold
   where hold.user_id = new.user_id and hold.idempotency_key = new.idempotency_key
  returning * into v_hold;
  if not found then
    return null;
  end if;
  -- The estimates leave the counter here; what AGI actually paid comes back
  -- with the request's cost row (managed_usage_plan_breaker_cost).
  update public.managed_usage_plan_daily_spend
     set committed_microusd = greatest(0, committed_microusd - v_hold.admitted_microusd),
         updated_at = now()
   where plan_tier = v_hold.plan_tier and day = v_hold.day;
  return null;
end;
$$;

create trigger trg_managed_usage_plan_breaker_settle
  after update of status on public.managed_usage_requests
  for each row execute function public.managed_usage_plan_breaker_settle();

-- The breaker sums what AGI pays, not what the customer was charged: each
-- paid managed cost row ('managed_usage:') and each absorbed row for a turn
-- that failed after output ('absorbed_managed_usage:', customer charge 0)
-- adds its provider cost to the plan's day. The plan is resolved as the hook
-- resolves it.
create function public.managed_usage_plan_breaker_cost()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_plan text;
  v_day date := (new.occurred_at at time zone 'UTC')::date;
  v_cost bigint := greatest(
    coalesce(new.provider_estimated_cost_microusd, 0),
    coalesce(new.provider_cost_cents, 0)::bigint * 10000
  );
begin
  if new.user_id is null or v_cost <= 0
    or (new.source_ref not like 'managed\_usage:%' escape '\'
        and new.source_ref not like 'absorbed\_managed\_usage:%' escape '\') then
    return null;
  end if;
  select subscription.plan_tier into v_plan
    from public.subscriptions subscription
   where subscription.user_id = new.user_id
     and subscription.status = any (array['active', 'trialing'])
   limit 1;
  v_plan := coalesce(v_plan, 'free');
  insert into public.managed_usage_plan_daily_spend (plan_tier, day, committed_microusd)
  values (v_plan, v_day, v_cost)
  on conflict (plan_tier, day) do update
    set committed_microusd = managed_usage_plan_daily_spend.committed_microusd + excluded.committed_microusd,
        updated_at = now();
  return null;
end;
$$;

create trigger trg_managed_usage_plan_breaker_cost
  after insert on public.provider_cost_events
  for each row execute function public.managed_usage_plan_breaker_cost();

-- Breaker alerts not yet raised, marked raised. Unscoped sweep only.
create function public.managed_usage_take_plan_breaker_alerts(p_limit integer)
returns table(
  plan_tier text,
  day date,
  kind text,
  committed_microusd bigint,
  threshold_microusd bigint,
  crossed_at timestamptz
)
language sql
security definer
set search_path = public, pg_temp
as $$
  with taken as (
    select alert.plan_tier, alert.day, alert.kind
      from public.managed_usage_plan_breaker_alerts alert
     where alert.reported_at is null
     order by alert.crossed_at
     limit greatest(1, p_limit)
     for update skip locked
  )
  update public.managed_usage_plan_breaker_alerts alert
     set reported_at = now()
    from taken
   where alert.plan_tier = taken.plan_tier
     and alert.day = taken.day
     and alert.kind = taken.kind
  returning alert.plan_tier, alert.day, alert.kind,
            alert.committed_microusd, alert.threshold_microusd, alert.crossed_at;
$$;

revoke all on function public.managed_usage_take_plan_breaker_alerts(integer) from public;

commit;
