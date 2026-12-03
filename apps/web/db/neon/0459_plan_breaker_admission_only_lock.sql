-- destructive: admission deletes the plan-day change rows it folds into the plan-day counter, bookkeeping this migration creates; no existing row is touched.
-- =============================================================================
-- Migration 0459: only admission locks the plan-day breaker row
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : finishing a turn while the same account starts the next one
--          deadlocked (40P01), and the turn failed with "Managed usage
--          billing is temporarily unavailable". The plan-day row of the
--          per-plan breaker (0441) is shared by every account on a plan, and
--          two paths locked it in opposite order to the account's own rows:
--
--          reservation and provider step: account advisory lock, plan-day
--            row (platform admission hook, FOR UPDATE), then the account's
--            credit row (token_credits) when the hold is booked;
--          finalization: the request row, the account's credit row
--            (settlement), then the plan-day row (the status trigger
--            managed_usage_plan_breaker_settle, at the very end).
--
--          Each waited on the other's credit or plan-day row. When the
--          finalization lost, the error surfaced; when the reservation lost,
--          enqueue_credit_settlement_microusd caught the deadlock inside its
--          settlement, the reservation returned 'unavailable' with error code
--          40P01, and nothing reached the server log. The lease-recovery and
--          settlement-queue sweeps hit the same row from the cost trigger
--          (managed_usage_plan_breaker_cost) between accounts, so a
--          per-account lock in finalization alone would not have closed it.
--
-- What   : the plan-day row is locked by admission only. The two triggers
--          append a signed change to managed_usage_plan_daily_spend_changes
--          (an insert, which waits on no other transaction's row), and
--          admission folds the plan-day's changes into committed_microusd
--          under the row lock it already takes, before it compares against
--          the ceiling. So the lock order is one order everywhere: account
--          advisory lock, organization advisory lock, plan-day row, then
--          the account's rows; settlement and the sweeps take account rows
--          only and never wait on the plan-day row. What the breaker counts
--          is unchanged: committed_microusd plus the plan-day's unfolded
--          changes, which admission folds before every decision.
--
-- Access : the change table has forced row-level security and no grants;
--          only the SECURITY DEFINER trigger functions and the admission
--          hook write it.
--
-- Empty  : no existing row changes; the first admission of a plan-day after
--          this migration folds whatever the triggers appended.
--
-- Depends: 0441 (the breaker tables, hook and triggers), 0429 (the hook
--          signature), 0432 (hooked reservations run as SECURITY DEFINER)
-- Reverse: down/0459_plan_breaker_admission_only_lock.down.sql
-- =============================================================================

begin;

create table public.managed_usage_plan_daily_spend_changes (
  id bigint generated always as identity primary key,
  plan_tier text not null,
  day date not null,
  delta_microusd bigint not null,
  created_at timestamptz not null default now()
);

create index managed_usage_plan_daily_spend_changes_plan_day
  on public.managed_usage_plan_daily_spend_changes (plan_tier, day);

comment on table public.managed_usage_plan_daily_spend_changes is
  'Signed changes to a plan-day''s breaker spend written by settlement (a finished request''s holds leaving, a cost row arriving) without locking the plan-day row. Admission folds them into managed_usage_plan_daily_spend under its row lock; a plan-day''s spend is committed_microusd plus its unfolded changes.';

alter table public.managed_usage_plan_daily_spend_changes enable row level security;
alter table public.managed_usage_plan_daily_spend_changes force row level security;
revoke all on public.managed_usage_plan_daily_spend_changes from public, app_rls;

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
  v_folded bigint;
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

  -- Admission is the only writer that locks this row (0459). Settlement
  -- appends to managed_usage_plan_daily_spend_changes instead, so no
  -- transaction that holds an account's credit row ever waits here.
  insert into public.managed_usage_plan_daily_spend (plan_tier, day)
  values (v_plan, v_day)
  on conflict (plan_tier, day) do nothing;
  select * into v_spend
    from public.managed_usage_plan_daily_spend
   where plan_tier = v_plan and day = v_day
   for update;

  with folded as (
    delete from public.managed_usage_plan_daily_spend_changes change
     where change.plan_tier = v_plan and change.day = v_day
    returning change.delta_microusd
  )
  select coalesce(sum(folded.delta_microusd), 0)::bigint into v_folded from folded;
  if v_folded <> 0 then
    update public.managed_usage_plan_daily_spend
       set committed_microusd = greatest(0, committed_microusd + v_folded),
           updated_at = now()
     where plan_tier = v_plan and day = v_day
    returning * into v_spend;
  end if;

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
  'Cross-account admission: the per-plan daily spend breaker (0442). Refuses new non-overage work once the plan''s AGI-paid spend today would pass what its accounts can legitimately spend x trip_margin. The only path that locks the plan-day row (0459): it folds the settlement changes appended since the last admission into the counter before it decides. Zero rows admit.';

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
  -- with the request's cost row (managed_usage_plan_breaker_cost). Appended,
  -- never written to the plan-day row: this runs after settlement has locked
  -- the account's credit row, and admission holds the plan-day row while it
  -- waits for that credit row (0459).
  if v_hold.admitted_microusd <> 0 then
    insert into public.managed_usage_plan_daily_spend_changes (plan_tier, day, delta_microusd)
    values (v_hold.plan_tier, v_hold.day, -v_hold.admitted_microusd);
  end if;
  return null;
end;
$$;

-- The breaker sums what AGI pays, not what the customer was charged: each
-- paid managed cost row ('managed_usage:') and each absorbed row for a turn
-- that failed after output ('absorbed_managed_usage:', customer charge 0)
-- adds its provider cost to the plan's day. The plan is resolved as the hook
-- resolves it. Appended, never written to the plan-day row (0459): the
-- sweeps insert cost rows for many accounts in one transaction.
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
  insert into public.managed_usage_plan_daily_spend_changes (plan_tier, day, delta_microusd)
  values (v_plan, v_day, v_cost);
  return null;
end;
$$;

commit;
