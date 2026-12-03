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
--          per-plan daily breaker that trips only on a metering or accounting
--          leak, never on customers using what they bought. Its ceiling is
--          computed, never seeded: the sum, over the accounts on the plan
--          today, of the most each may legitimately spend in a day (the
--          weekly cap bounds it, with the 5-hour cap turned over through a
--          day and the period budget; computed from the catalog by
--          lib/server/plan-spend-breaker.ts and sent with each reservation as
--          a transaction-local setting, because the hook signature is fixed),
--          and never less than the plan's active subscriptions times that
--          amount, times trip_margin. Expected spend is that same sum times
--          expected_share; an alert row is written when spend reaches
--          alert_multiple times expected, and another when the breaker trips.
--
--          What it counts is what AGI pays: each non-overage reservation and
--          provider step adds its estimate under the plan-day row lock; when
--          the request completes, is released or declined its estimates leave
--          (outcome_unknown keeps them), and a trigger on provider_cost_events
--          adds the provider cost of its 'managed_usage:' row and of each
--          'absorbed_managed_usage:' row a failed-after-output turn writes.
--          Customer-paid extra usage and top-ups (is_overage) are not
--          counted: revenue covers them. Contract plans the catalog marks
--          uncapped are left to the organization spend cap. A reservation
--          that arrives without the setting is refused (fail closed), as is a
--          plan with neither its own row nor the '*' row.
--
-- Seed   : '*' trip_margin 1.5 (trip at 150% of what the plan's accounts can
--          legitimately spend), expected_share 0.25, alert_multiple 2 (alert
--          at 50%). Dimensionless placeholders the owner must confirm.
--
-- Plan   : resolved from subscriptions (active or trialing), else 'free'.
--          A Team seat without its own subscription row is counted as 'free';
--          it still adds its own legitimate amount to the ceiling.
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
  trip_margin numeric not null check (trip_margin >= 1),
  expected_share numeric not null check (expected_share > 0 and expected_share <= 1),
  alert_multiple numeric not null check (alert_multiple > 0),
  updated_at timestamptz not null default now(),
  constraint managed_usage_plan_breakers_alert_before_trip
    check (expected_share * alert_multiple <= trip_margin)
);

comment on table public.managed_usage_plan_breakers is
  'Multiples for the per-plan daily spend breaker. The ceiling is computed: what the plan''s accounts can legitimately spend today x trip_margin. Expected spend is that x expected_share; alert at expected x alert_multiple. The * row applies to plans without their own.';

insert into public.managed_usage_plan_breakers
  (plan_tier, trip_margin, expected_share, alert_multiple)
values ('*', 1.5, 0.25, 2);

create table public.managed_usage_plan_daily_accounts (
  plan_tier text not null,
  day date not null,
  user_id text not null,
  legitimate_microusd bigint not null check (legitimate_microusd >= 0),
  primary key (plan_tier, day, user_id)
);

comment on table public.managed_usage_plan_daily_accounts is
  'Each account that reserved on a plan in a UTC day, with the most it may legitimately spend that day; their sum is the breaker''s basis.';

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
alter table public.managed_usage_plan_daily_accounts enable row level security;
alter table public.managed_usage_plan_daily_accounts force row level security;
alter table public.managed_usage_plan_breaker_alerts enable row level security;
alter table public.managed_usage_plan_breaker_alerts force row level security;

revoke all on public.managed_usage_plan_breakers from app_rls;
revoke all on public.managed_usage_plan_daily_spend from app_rls;
revoke all on public.managed_usage_plan_breaker_holds from app_rls;
revoke all on public.managed_usage_plan_breaker_alerts from app_rls;
revoke all on public.managed_usage_plan_daily_accounts from app_rls;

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
  v_setting text := nullif(current_setting('agi.breaker_user_daily_max_microusd', true), '');
  v_user_max bigint;
  v_plan text;
  v_breaker public.managed_usage_plan_breakers%rowtype;
  v_day date := (now() at time zone 'UTC')::date;
  v_spend public.managed_usage_plan_daily_spend%rowtype;
  v_amount bigint := greatest(0, coalesce(p_estimated_cost_microusd, 0));
  v_accounts_sum bigint;
  v_subscriptions bigint;
  v_legitimate bigint;
  v_trip bigint;
  v_alert bigint;
begin
  if v_claim is not null and v_claim <> '' and v_claim is distinct from p_user_id then
    raise exception using errcode = '42501', message = 'platform admission for another account';
  end if;

  -- Customer-paid extra usage and top-ups: revenue covers them.
  if p_is_overage or p_operation = 'extra_usage' then
    return;
  end if;

  if v_setting is null then
    return query select 'platform_daily_limit'::text, 'PLATFORM_BREAKER_UNCONFIGURED'::text;
    return;
  end if;
  if v_setting = 'unbounded' then
    return;
  end if;
  if v_setting !~ '^[0-9]{1,18}$' then
    return query select 'platform_daily_limit'::text, 'PLATFORM_BREAKER_UNCONFIGURED'::text;
    return;
  end if;
  v_user_max := v_setting::bigint;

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

  insert into public.managed_usage_plan_daily_accounts (plan_tier, day, user_id, legitimate_microusd)
  values (v_plan, v_day, p_user_id, v_user_max)
  on conflict (plan_tier, day, user_id) do update
    set legitimate_microusd = greatest(
      managed_usage_plan_daily_accounts.legitimate_microusd, excluded.legitimate_microusd
    );

  insert into public.managed_usage_plan_daily_spend (plan_tier, day)
  values (v_plan, v_day)
  on conflict (plan_tier, day) do nothing;
  select * into v_spend
    from public.managed_usage_plan_daily_spend
   where plan_tier = v_plan and day = v_day
   for update;

  select coalesce(sum(account.legitimate_microusd), 0)::bigint into v_accounts_sum
    from public.managed_usage_plan_daily_accounts account
   where account.plan_tier = v_plan and account.day = v_day;
  select count(*)::bigint into v_subscriptions
    from public.subscriptions subscription
   where subscription.plan_tier = v_plan
     and subscription.status = any (array['active', 'trialing']);
  v_legitimate := greatest(v_accounts_sum, v_subscriptions * v_user_max);
  v_trip := floor(v_legitimate * v_breaker.trip_margin)::bigint;
  v_alert := floor(v_legitimate * v_breaker.expected_share * v_breaker.alert_multiple)::bigint;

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
  'Cross-account admission: the per-plan daily spend breaker (0442). Refuses new non-overage work once the plan''s AGI-paid spend today would pass what its accounts can legitimately spend x trip_margin. Zero rows admit.';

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
  if new.source_ref like 'managed\_usage:%' escape '\' and exists (
    select 1 from public.managed_usage_requests request
     where request.user_id = new.user_id
       and request.is_overage
       and new.source_ref = 'managed_usage:' || request.user_id || ':'
                            || request.idempotency_key || ':' || request.request_hash
  ) then
    return null;
  end if;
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
