-- Reversal of 0459: settlement writes the plan-day breaker row directly again,
-- as 0441 left it, and the change table is folded in and dropped.
--
-- WHAT THIS COSTS: the lock-order inversion returns. A finalization (or a
-- lease-recovery or settlement-queue sweep) can again wait on the plan-day row
-- while holding an account's credit row that a reservation on the same plan
-- is waiting for, and one of them fails with 40P01. Nothing is lost: every
-- unfolded change is added to its plan-day counter before the table goes.

begin;

insert into public.managed_usage_plan_daily_spend (plan_tier, day, committed_microusd)
select change.plan_tier, change.day, greatest(0, sum(change.delta_microusd))::bigint
  from public.managed_usage_plan_daily_spend_changes change
 group by change.plan_tier, change.day
on conflict (plan_tier, day) do update
  set committed_microusd = greatest(
        0,
        managed_usage_plan_daily_spend.committed_microusd
          + (select coalesce(sum(change.delta_microusd), 0)
               from public.managed_usage_plan_daily_spend_changes change
              where change.plan_tier = excluded.plan_tier and change.day = excluded.day)
      ),
      updated_at = now();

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

create or replace function public.managed_usage_plan_breaker_settle()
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

create or replace function public.managed_usage_plan_breaker_cost()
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

drop table public.managed_usage_plan_daily_spend_changes;

delete from public.schema_migrations where filename = '0459_plan_breaker_admission_only_lock.sql';

commit;
