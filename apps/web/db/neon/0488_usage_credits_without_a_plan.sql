-- =============================================================================
-- Migration 0488: bought credits work without a plan
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : A person on Free may buy credits (D-2026-12-24-06). Three facts
--          stood in the way. The switch that lets bought credits pay was a
--          column of `subscriptions`, a row a person who never subscribed does
--          not have. A purchase is credited to the open credit period, and
--          only a paid plan opens one, so the payment was taken and nothing
--          was credited. And when a plan ended, its last period ended too, and
--          credits that last 12 months could no longer be spent.
--
-- What   : profiles.usage_credits_enabled is the one switch. It starts at what
--          the subscription says, and a write by a release from before this
--          migration is copied to it by a trigger.
--          profiles.usage_credits_held_at stops bought credits from paying
--          while an early fraud warning on a purchase is open, and
--          usage_credits_hold_references names every warned charge, so clearing
--          one of two does not release the other. Nothing moves in the ledger,
--          so a release restores exactly what was there.
--          usage_credits_enabled(user) is on and not held; the three functions
--          that read the subscription's column read it instead.
--          open_prepaid_credit_period(user) returns the open credit period, or
--          opens one with an allowance of 0. Nothing in it resets, so it has no
--          month: it stays open until a plan's period replaces it, or credits
--          of a person who stops coming would sit in an ended period and expire
--          without the reminder. Free's own allowance stays in the Free ledger,
--          so it is never given twice.
--          absorb_plan_free_credits ends such a period and moves its balance
--          when a plan's period opens or is extended in place. Opening a plan's
--          period, opening a plan-free one and crediting a purchase take the
--          lock admission takes, so a purchase never lands in a period that
--          has just ended.
--          profiles.credit_checkout_* is the one credit checkout an account may
--          have open; what it would buy counts against the purchase limits.
--          A dispute no longer takes bought credits: it holds them, and
--          retire_credit_purchase_microusd takes only what is left of the
--          disputed purchase once it is lost.
--          draw_overage_from_prepaid_credits draws a turn that ran while a
--          period ended once, not from both periods.
--          cover_managed_usage_step_microusd holds what a run's next step is
--          expected to cost, measured against the spend and the hold of the
--          request row, for plans and bought credits alike.
--          settle_managed_usage_credits_microusd (0415) charges what a finished
--          call cost above its hold as far as the balance goes, down to zero,
--          instead of refusing the difference. On a plan the windows count the
--          whole cost.
--          A call that does not run on credits never takes from them unless
--          extra usage is on.
--          reserve_managed_usage_request_on_credits_microusd lets an account
--          without a plan run a limited number of turns at once
--          (managed_usage_requests.credit_call_seen_at says which still run).
--
-- Rows   : profiles of accounts whose subscription has overage_enabled.
--
-- Access : The functions run with the caller's rights, except the two that
--          already ran as definer (0346, 0118 lineage) and usage_credits_enabled,
--          which a definer function calls. Grants on replaced functions are kept.
--
-- Depends: 0182, 0298, 0299, 0346, 0414, 0415, 0431 (the replaced functions and the
--          purchase-lot functions called here)
-- =============================================================================

begin;

alter table public.profiles
  add column if not exists usage_credits_enabled boolean not null default false,
  add column if not exists usage_credits_held_at timestamptz,
  add column if not exists usage_credits_hold_references text[] not null default '{}',
  add column if not exists credit_checkout_key text,
  add column if not exists credit_checkout_usd integer,
  add column if not exists credit_checkout_session_id text,
  add column if not exists credit_checkout_started_at timestamptz;

create index if not exists idx_credit_transactions_purchase_card
  on public.credit_transactions ((metadata->>'card_hash'), created_at)
  where transaction_type = 'purchase' and metadata ? 'card_hash';

update public.profiles profile_row
set usage_credits_enabled = true
from public.subscriptions subscription_row
where subscription_row.user_id = profile_row.id
  and subscription_row.overage_enabled
  and not profile_row.usage_credits_enabled;

create or replace function public.copy_overage_switch_to_profile()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  update public.profiles
  set usage_credits_enabled = new.overage_enabled
  where id = new.user_id
    and usage_credits_enabled is distinct from new.overage_enabled;
  return null;
end;
$$;

drop trigger if exists copy_overage_switch_to_profile on public.subscriptions;
create trigger copy_overage_switch_to_profile
  after update of overage_enabled on public.subscriptions
  for each row
  when (old.overage_enabled is distinct from new.overage_enabled)
  execute function public.copy_overage_switch_to_profile();

create or replace function public.usage_credits_enabled(p_user_id text)
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select coalesce(bool_or(
           profile_row.usage_credits_enabled and profile_row.usage_credits_held_at is null
         ), false)
  from public.profiles profile_row
  where profile_row.id = p_user_id;
$$;

create or replace function public.lock_credit_account(p_user_id text)
returns void
language sql
set search_path = public, pg_temp
as $$
  select pg_advisory_xact_lock(hashtextextended('managed-usage:' || p_user_id, 0));
$$;

create or replace function public.open_prepaid_credit_period(p_user_id text)
returns uuid
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_account_id uuid;
begin
  if p_user_id is null or p_user_id = '' then
    raise exception using errcode = '22023', message = 'a credit period needs an account';
  end if;

  -- The lock admission takes, so two purchases, or a purchase and a turn, never
  -- open two periods. What is open is asked by the clock, not by the start of
  -- this transaction: a plan may have ended the period while this one waited.
  perform public.lock_credit_account(p_user_id);

  select account_row.id into v_account_id
  from public.token_credits account_row
  where account_row.user_id = p_user_id
    and account_row.period_start <= clock_timestamp()
    and account_row.period_end > clock_timestamp()
  order by account_row.period_end desc
  limit 1;

  if v_account_id is not null then
    return v_account_id;
  end if;

  insert into public.token_credits (
    user_id, subscription_id, period_start, period_end,
    credits_allocated_microusd, credits_allocated_cents,
    credits_used_microusd, credits_used_cents,
    flagship_used_today_microusd, flagship_used_today_cents, flagship_cap_reset_date
  ) values (
    p_user_id, null, now(), now() + interval '100 years',
    0, 0, 0, 0, 0, 0, current_date
  )
  returning id into v_account_id;

  return v_account_id;
end;
$$;

-- A period with no plan holds only bought credits. A plan's period replaces it,
-- or it would outlive the plan's and stay the row every balance reads. Only a
-- plan-free period is emptied here: a plan's ended period keeps its figures
-- after they were carried, so moving them again would give them twice.
create or replace function public.absorb_plan_free_credits(p_user_id text, p_account_id uuid)
returns bigint
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_row public.token_credits%rowtype;
  v_purchased bigint;
  v_moved bigint := 0;
begin
  perform public.lock_credit_account(p_user_id);

  update public.token_credits plan_free_row
  set period_end = greatest(plan_free_row.period_start, now()),
      updated_at = now()
  where plan_free_row.user_id = p_user_id
    and plan_free_row.id <> p_account_id
    and plan_free_row.subscription_id is null
    and plan_free_row.period_end > now();

  if exists (
    select 1
    from public.expiring_credit_purchases purchase_row
    where purchase_row.user_id = p_user_id
      and purchase_row.credit_account_id is distinct from p_account_id
      and purchase_row.expired_at is null
      and purchase_row.remaining_microusd > 0
  ) then
    perform public.reconcile_expiring_credit_purchases(p_user_id, p_account_id);
  end if;

  for v_row in
    select plan_free_row.*
    from public.token_credits plan_free_row
    where plan_free_row.user_id = p_user_id
      and plan_free_row.id <> p_account_id
      and plan_free_row.subscription_id is null
      and plan_free_row.top_up_allocated_microusd > 0
    order by plan_free_row.id
    for update
  loop
    v_purchased := least(
      v_row.top_up_allocated_microusd,
      greatest(v_row.credits_allocated_microusd - v_row.credits_used_microusd, 0)
    );
    continue when v_purchased <= 0;
    perform public.post_purchased_credit_adjustment(
      p_user_id, v_row.id, -v_purchased, 'reset',
      'absorb_out:' || gen_random_uuid()::text,
      'Purchased credits moved to the plan',
      jsonb_build_object('to_credit_account_id', p_account_id)
    );
    perform public.post_purchased_credit_adjustment(
      p_user_id, p_account_id, v_purchased, 'reset',
      'absorb_in:' || gen_random_uuid()::text,
      'Purchased credits moved to the plan',
      jsonb_build_object('from_credit_account_id', v_row.id)
    );
    v_moved := v_moved + v_purchased;
  end loop;

  return v_moved;
end;
$$;

-- What is left of one purchase, taken once its dispute is lost. Credits of the
-- buyer's other purchases stay where they are.
create or replace function public.retire_credit_purchase_microusd(
  p_user_id text, p_charge_id text, p_dispute_id text
)
returns bigint
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_lot record;
  v_account public.token_credits%rowtype;
  v_amount bigint;
begin
  perform public.lock_credit_account(p_user_id);
  perform public.reconcile_expiring_credit_purchases(p_user_id);

  select purchase_row.id, purchase_row.credit_account_id, purchase_row.remaining_microusd
  into v_lot
  from public.expiring_credit_purchases purchase_row
  join public.credit_transactions transaction_row
    on transaction_row.id = purchase_row.credit_transaction_id
  where purchase_row.user_id = p_user_id
    and transaction_row.metadata->>'charge_id' = p_charge_id
    and purchase_row.expired_at is null
    and purchase_row.remaining_microusd > 0
  for update of purchase_row;

  if v_lot.id is null or v_lot.credit_account_id is null then
    -- Null when no purchase names the charge, 0 when one does and is used up.
    return case when exists (
      select 1 from public.credit_transactions transaction_row
      where transaction_row.user_id = p_user_id
        and transaction_row.transaction_type = 'purchase'
        and transaction_row.metadata->>'charge_id' = p_charge_id
    ) then 0 end;
  end if;

  select account_row.* into v_account
  from public.token_credits account_row
  where account_row.id = v_lot.credit_account_id
  for update;

  v_amount := least(
    v_lot.remaining_microusd,
    v_account.top_up_allocated_microusd,
    greatest(v_account.credits_allocated_microusd - v_account.credits_used_microusd, 0)
  );

  perform public.post_purchased_credit_adjustment(
    p_user_id, v_account.id, -v_amount, 'adjustment',
    'dispute_lost:' || p_dispute_id,
    'Purchased credits withdrawn after a lost dispute',
    jsonb_build_object(
      'dispute_id', p_dispute_id, 'charge_id', p_charge_id, 'top_up_microusd', v_amount
    )
  );
  update public.expiring_credit_purchases
  set remaining_microusd = remaining_microusd - v_amount
  where id = v_lot.id;

  return v_amount;
end;
$$;

create or replace function public.prepaid_credit_balances_microusd(p_user_id text)
 RETURNS TABLE(account_id uuid, bonus_microusd bigint, purchased_microusd bigint, expiring_purchased_microusd bigint, overage_headroom_microusd bigint, next_bonus_expiry timestamp with time zone, next_purchase_expiry timestamp with time zone)
 LANGUAGE sql
 STABLE
AS $function$
  with account_row as (
    select credits.id,
           credits.credits_allocated_microusd - credits.credits_used_microusd as remaining,
           credits.top_up_allocated_microusd as purchased_allocated
    from public.token_credits credits
    where credits.user_id = p_user_id
      and credits.period_end > now()
    order by credits.period_end desc
    limit 1
  ),
  in_flight as (
    select public.overage_in_flight_microusd(p_user_id) as amount
  ),
  bonus_pool as (
    select coalesce(sum(grant_row.remaining_microusd), 0)::bigint as pooled,
           min(grant_row.expires_at) as next_expiry
    from public.bonus_credit_grants grant_row
    join account_row on account_row.id = grant_row.credit_account_id
    where grant_row.revoked_at is null
      and grant_row.remaining_microusd > 0
  ),
  purchase_pool as (
    select coalesce(sum(purchase_row.remaining_microusd), 0)::bigint as pooled,
           min(purchase_row.expires_at) as next_expiry
    from public.expiring_credit_purchases purchase_row
    join account_row on account_row.id = purchase_row.credit_account_id
    where purchase_row.expired_at is null
      and purchase_row.remaining_microusd > 0
  ),
  overage_setting as (
    select public.usage_credits_enabled(p_user_id) as enabled
  ),
  spend_cap as (
    select greatest(
             limit_row.monthly_cap_microusd - public.personal_overage_spent_microusd(p_user_id),
             0
           )::bigint as remaining
    from public.personal_spend_limits limit_row
    where limit_row.user_id = p_user_id
  ),
  settled as (
    select account_row.id,
           least(
             account_row.purchased_allocated,
             greatest(account_row.remaining + in_flight.amount, 0)
           ) as purchased,
           least(
             bonus_pool.pooled,
             greatest(account_row.remaining + in_flight.amount - account_row.purchased_allocated, 0)
           ) as bonus,
           account_row.purchased_allocated,
           purchase_pool.pooled as expiring_pooled,
           in_flight.amount as in_flight,
           bonus_pool.next_expiry,
           purchase_pool.next_expiry as next_purchase_expiry,
           overage_setting.enabled as overage_enabled
    from account_row, in_flight, bonus_pool, purchase_pool, overage_setting
  ),
  drawn as (
    select settled.*,
           least(
             settled.expiring_pooled,
             greatest(
               settled.purchased
                 - greatest(settled.purchased_allocated - settled.expiring_pooled, 0),
               0
             )
           ) as expiring,
           case
             when settled.overage_enabled then greatest(settled.in_flight - settled.bonus, 0)
             else 0
           end as purchased_draw
    from settled
  )
  select drawn.id,
         greatest(drawn.bonus - drawn.in_flight, 0)::bigint,
         greatest(drawn.purchased - drawn.purchased_draw, 0)::bigint,
         greatest(drawn.expiring - drawn.purchased_draw, 0)::bigint,
         least(
           (greatest(drawn.bonus - drawn.in_flight, 0)
             + case
                 when drawn.overage_enabled then greatest(drawn.purchased - drawn.purchased_draw, 0)
                 else 0
               end),
           coalesce((select spend_cap.remaining from spend_cap), 9223372036854775807)
         )::bigint,
         drawn.next_expiry,
         drawn.next_purchase_expiry
  from drawn;
$function$;

create or replace function public.reserve_managed_usage_request_on_extra_usage_microusd(p_user_id text, p_idempotency_key text, p_request_hash text, p_provider text, p_model text, p_estimated_cost_microusd bigint, p_lease_token text, p_lease_seconds integer, p_is_flagship boolean)
 RETURNS TABLE(reservation_decision text, request_status text, lease_token text, estimated_cost_microusd bigint, settlement_status text, error_code text)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_usage_credits_on boolean;
  v_headroom bigint;
  v_request_id uuid;
  v_reservation record;
  v_hook record;
begin
  if p_user_id is null
    or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'managed usage tenant mismatch';
  end if;
  if p_estimated_cost_microusd is null or p_estimated_cost_microusd < 0
    or p_is_flagship is null then
    raise exception using errcode = '22023', message = 'invalid managed usage limits';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('managed-usage:' || p_user_id, 0)
  );

  if exists (
    select 1
    from public.managed_usage_requests request_row
    where request_row.user_id = p_user_id
      and request_row.idempotency_key = p_idempotency_key
  ) then
    return query
    select legacy.*
    from public.reserve_managed_usage_request_microusd(
      p_user_id,
      p_idempotency_key,
      p_request_hash,
      p_provider,
      p_model,
      p_estimated_cost_microusd,
      p_lease_token,
      p_lease_seconds
    ) legacy;
    return;
  end if;

  v_usage_credits_on := public.usage_credits_enabled(p_user_id);

  v_headroom := greatest(coalesce((
    select balances.overage_headroom_microusd
    from public.prepaid_credit_balances_microusd(p_user_id) balances
  ), 0), 0);

  if not v_usage_credits_on or p_estimated_cost_microusd > v_headroom then
    return query select
      'extra_usage_required'::text,
      'declined'::text,
      null::text,
      p_estimated_cost_microusd,
      null::text,
      'EXTRA_USAGE_REQUIRED'::text;
    return;
  end if;

  for v_hook in
    select hook.decision, hook.error_code
    from public.managed_usage_organization_admission_microusd(
      p_user_id, p_idempotency_key, null::uuid, 'extra_usage',
      p_estimated_cost_microusd, true, p_is_flagship
    ) hook
    where hook.decision is not null
    union all
    select hook.decision, hook.error_code
    from public.managed_usage_platform_admission_microusd(
      p_user_id, p_idempotency_key, null::uuid, 'extra_usage',
      p_estimated_cost_microusd, true, p_is_flagship
    ) hook
    where hook.decision is not null
  loop
    return query select
      v_hook.decision::text,
      'declined'::text,
      null::text,
      p_estimated_cost_microusd,
      null::text,
      v_hook.error_code::text;
    return;
  end loop;

  select legacy.* into v_reservation
  from public.reserve_managed_usage_request_microusd(
    p_user_id,
    p_idempotency_key,
    p_request_hash,
    p_provider,
    p_model,
    p_estimated_cost_microusd,
    p_lease_token,
    p_lease_seconds
  ) legacy;

  if not found then
    raise exception using
      errcode = 'P0001',
      message = 'managed usage reservation returned no result';
  end if;

  if v_reservation.reservation_decision = 'acquired' then
    update public.managed_usage_requests request_row
    set is_flagship = p_is_flagship,
        is_overage = true,
        updated_at = now()
    where request_row.user_id = p_user_id
      and request_row.idempotency_key = p_idempotency_key
    returning request_row.id into v_request_id;

    update public.credit_transactions transaction_row
    set metadata = coalesce(transaction_row.metadata, '{}'::jsonb)
      || jsonb_build_object('is_flagship', p_is_flagship, 'is_overage', true)
    where transaction_row.user_id = p_user_id
      and transaction_row.metadata->>'managed_usage_request_id' = v_request_id::text;
  end if;

  return query select
    v_reservation.reservation_decision::text,
    v_reservation.request_status::text,
    v_reservation.lease_token::text,
    v_reservation.estimated_cost_microusd::bigint,
    v_reservation.settlement_status::text,
    v_reservation.error_code::text;
end;
$function$;

alter table public.managed_usage_requests
  add column if not exists credit_call_seen_at timestamptz,
  add column if not exists credit_call_server text;

-- Admission of a chat turn that runs on credits without a plan. Nothing but the
-- balance limits such an account, and each running turn may pass its hold once, so
-- only p_concurrent_limit of them run at a time. A turn counts while the process
-- that runs it says so: it writes credit_call_seen_at every minute, and a turn not
-- seen for p_alive_seconds is taken for lost, however long its lease is. What a
-- turn starts (searches, pictures) is reserved elsewhere and does not count.
create or replace function public.reserve_managed_usage_request_on_credits_microusd(
  p_user_id text,
  p_idempotency_key text,
  p_request_hash text,
  p_provider text,
  p_model text,
  p_estimated_cost_microusd bigint,
  p_lease_token text,
  p_lease_seconds integer,
  p_is_flagship boolean,
  p_concurrent_limit integer,
  p_alive_seconds integer,
  p_server text
)
returns table(
  reservation_decision text,
  request_status text,
  lease_token text,
  estimated_cost_microusd bigint,
  settlement_status text,
  error_code text
)
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
declare
  v_reservation record;
begin
  if p_user_id is null
    or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'managed usage tenant mismatch';
  end if;
  if p_concurrent_limit is null or p_concurrent_limit < 1
    or p_alive_seconds is null or p_alive_seconds < 1 then
    raise exception using errcode = '22023', message = 'invalid managed usage limits';
  end if;

  perform public.lock_credit_account(p_user_id);

  if not exists (
      select 1 from public.managed_usage_requests request_row
      where request_row.user_id = p_user_id
        and request_row.idempotency_key = p_idempotency_key
    )
    and (
      select count(*) from public.managed_usage_requests request_row
      where request_row.user_id = p_user_id
        and request_row.credit_call_seen_at > now() - make_interval(secs => p_alive_seconds)
        and request_row.status in ('reserving', 'reserved', 'provider_started')
        and request_row.lease_expires_at > now()
    ) >= p_concurrent_limit then
    return query select
      'usage_credits_busy'::text,
      'declined'::text,
      null::text,
      p_estimated_cost_microusd,
      null::text,
      'USAGE_CREDITS_BUSY'::text;
    return;
  end if;

  select reserved.* into v_reservation
  from public.reserve_managed_usage_request_on_extra_usage_microusd(
    p_user_id, p_idempotency_key, p_request_hash, p_provider, p_model,
    p_estimated_cost_microusd, p_lease_token, p_lease_seconds, p_is_flagship
  ) reserved;

  if v_reservation.reservation_decision = 'acquired' then
    update public.managed_usage_requests request_row
    set credit_call_seen_at = now(),
        credit_call_server = p_server
    where request_row.user_id = p_user_id
      and request_row.idempotency_key = p_idempotency_key;
  end if;

  return query select
    v_reservation.reservation_decision::text,
    v_reservation.request_status::text,
    v_reservation.lease_token::text,
    v_reservation.estimated_cost_microusd::bigint,
    v_reservation.settlement_status::text,
    v_reservation.error_code::text;
end;
$$;

revoke all on function public.reserve_managed_usage_request_on_credits_microusd(
  text, text, text, text, text, bigint, text, integer, boolean, integer, integer, text
) from public;
grant execute on function public.reserve_managed_usage_request_on_credits_microusd(
  text, text, text, text, text, bigint, text, integer, boolean, integer, integer, text
) to app_rls;

-- What a running request is expected to cost next is held before each step. The
-- step says what it is expected to cost, the least the room has to cover for it
-- to run, and what the run has spent. The hold and the spend it is measured
-- against are the request row's own, read under admission's lock, so a run that
-- goes on in a new process never starts again from nothing.
--
-- It holds what is expected, or what is left when that is less and still covers
-- the least. A run that has to finish (research on a plan, once admitted) is
-- never refused for a window or for the month: it holds what is left. A step
-- asked again adds only what is still short. Its top-ups take operation numbers
-- above 500000000, which no step reaches, because the step's own number is
-- already decided. available_microusd is what this step may use of the hold.
create or replace function public.cover_managed_usage_step_microusd(
  p_user_id text,
  p_idempotency_key text,
  p_request_hash text,
  p_lease_token text,
  p_operation_key text,
  p_spent_microusd bigint,
  p_expected_microusd bigint,
  p_minimum_microusd bigint,
  p_session_cap_microusd bigint,
  p_weekly_cap_microusd bigint,
  p_flagship_weekly_cap_microusd bigint,
  p_is_flagship boolean,
  p_has_to_finish boolean default false,
  p_artifact_subject text default null,
  p_artifact_window_hours integer default null,
  p_artifact_cap_microusd bigint default null
)
returns table(
  extension_decision text,
  request_status text,
  estimated_cost_microusd bigint,
  settlement_status text,
  error_code text,
  available_microusd bigint
)
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_request public.managed_usage_requests%rowtype;
  v_extension public.managed_usage_request_extensions%rowtype;
  v_result record;
  v_key text;
  v_ask bigint;
  v_full bigint;
  v_least bigint;
  v_plan_room bigint;
  v_headroom bigint;
  v_finishes boolean;
  v_admitted boolean;
  v_done boolean;
  v_kept boolean := false;
begin
  if p_user_id is null
    or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'managed usage tenant mismatch';
  end if;
  if p_operation_key is null
    or p_operation_key !~ '^provider:[1-9][0-9]{0,8}$'
    or p_spent_microusd is null or p_spent_microusd < 0
    or p_expected_microusd is null or p_expected_microusd < 0
    or p_minimum_microusd is null or p_minimum_microusd < 0
    or p_minimum_microusd > p_expected_microusd
    or p_has_to_finish is null then
    raise exception using errcode = '22023', message = 'invalid provider-step reservation';
  end if;

  perform public.lock_credit_account(p_user_id);

  update public.managed_usage_requests request_row
  set observed_cost_microusd = greatest(
        coalesce(request_row.observed_cost_microusd, 0),
        p_spent_microusd
      ),
      updated_at = now()
  where request_row.user_id = p_user_id
    and request_row.idempotency_key = p_idempotency_key
    and request_row.request_hash = p_request_hash
    and request_row.lease_token = p_lease_token
    and request_row.status in ('reserved', 'provider_started');

  for v_pass in 1..4 loop
    select request_row.* into v_request
    from public.managed_usage_requests request_row
    where request_row.user_id = p_user_id
      and request_row.idempotency_key = p_idempotency_key
    for update;

    v_finishes := p_has_to_finish and not coalesce(v_request.is_overage, false);
    v_full := greatest(0, coalesce(v_request.observed_cost_microusd, 0) + p_expected_microusd
      - coalesce(v_request.estimated_cost_microusd, 0));
    v_least := greatest(0, coalesce(v_request.observed_cost_microusd, 0) + p_minimum_microusd
      - coalesce(v_request.estimated_cost_microusd, 0));
    -- On a plan the next step needs its own room only. What earlier ones cost above
    -- their hold is settled with the run.
    if not coalesce(v_request.is_overage, false) then
      v_least := least(v_least, p_minimum_microusd);
    end if;
    -- A hold that covers the least already is admitted: it may grow with the plan,
    -- but it is not weighed against the windows again nor moved to bought credits.
    v_admitted := v_least = 0 and not coalesce(v_request.is_overage, false);

    v_headroom := greatest(coalesce((
      select balances.overage_headroom_microusd
      from public.prepaid_credit_balances_microusd(p_user_id) balances
    ), 0), 0);
    -- The month's room as admission counts it: what the plan gave, less what was
    -- used of it, without bought or granted credits. Null when no period is open.
    select greatest(
             credits.credits_allocated_microusd
               - credits.credits_used_microusd
               - credits.top_up_allocated_microusd
               - coalesce((
                   select sum(grant_row.remaining_microusd)
                   from public.bonus_credit_grants grant_row
                   where grant_row.credit_account_id = credits.id
                     and grant_row.revoked_at is null
                     and grant_row.remaining_microusd > 0
                 ), 0)
               + public.overage_in_flight_microusd(p_user_id),
             0
           )
    into v_plan_room
    from public.token_credits credits
    where credits.user_id = p_user_id
      and credits.period_end > now()
    order by credits.period_end desc
    limit 1;

    v_ask := case
      when v_request.is_overage then
        case when v_full > v_headroom and v_least <= v_headroom then v_headroom else v_full end
      when v_plan_room is null or v_full <= v_plan_room then v_full
      when v_least <= v_plan_room or v_finishes or v_admitted then v_plan_room
      when v_full > v_headroom and v_least <= v_headroom then v_headroom
      else v_full
    end;
    -- A window was full on the pass before, so only bought credits can pay now.
    if v_kept and not v_request.is_overage then
      v_ask := least(v_ask, v_headroom);
    end if;
    v_done := true;

    -- A top-up whose booking is still open is finished first, under its own key,
    -- so the same money is never held twice.
    select extension_row.* into v_extension
    from public.managed_usage_request_extensions extension_row
    where extension_row.request_id = v_request.id
      and extension_row.status = 'reserving'
    order by extension_row.created_at
    limit 1;

    if found then
      v_key := v_extension.operation_key;
      v_ask := v_extension.estimated_cost_microusd;
      v_done := false;
    elsif v_request.initial_provider_operation_key is null then
      v_key := p_operation_key;
      v_done := v_ask = 0;
    else
      select extension_row.* into v_extension
      from public.managed_usage_request_extensions extension_row
      where extension_row.request_id = v_request.id
        and extension_row.operation_key = p_operation_key;

      if v_ask = 0
        and (
          v_request.initial_provider_operation_key = p_operation_key
          or v_extension.status = 'extended'
        ) then
        v_key := p_operation_key;
        v_ask := coalesce(v_extension.estimated_cost_microusd, 0);
      elsif v_extension.request_id is null
        and v_request.initial_provider_operation_key <> p_operation_key then
        v_key := p_operation_key;
      else
        select 'provider:' || (500000001 + count(*))::text into v_key
        from public.managed_usage_request_extensions extension_row
        where extension_row.request_id = v_request.id
          and split_part(extension_row.operation_key, ':', 2)::bigint > 500000000;
      end if;
    end if;

    if p_artifact_subject is null then
      select extended.* into v_result
      from public.extend_managed_usage_request_provider_step_microusd(
        p_user_id, p_idempotency_key, p_request_hash, p_lease_token, v_key, v_ask,
        case when v_finishes or v_admitted then null else p_session_cap_microusd end,
        case when v_finishes or v_admitted then null else p_weekly_cap_microusd end,
        case when v_finishes or v_admitted then null else p_flagship_weekly_cap_microusd end,
        p_is_flagship
      ) extended;
    else
      select extended.* into v_result
      from public.extend_artifact_runtime_usage_provider_step_microusd(
        p_user_id, p_idempotency_key, p_request_hash, p_lease_token, v_key, v_ask,
        case when v_admitted then null else p_session_cap_microusd end,
        case when v_admitted then null else p_weekly_cap_microusd end,
        case when v_admitted then null else p_flagship_weekly_cap_microusd end,
        p_is_flagship, p_artifact_subject, p_artifact_window_hours, p_artifact_cap_microusd
      ) extended;
    end if;

    if not v_kept
      and v_done
      and v_result.extension_decision in ('session_limit', 'weekly_limit', 'flagship_weekly_limit')
      and v_ask > v_headroom
      and v_headroom > 0
      and v_least <= v_headroom then
      v_kept := true;
    else
      exit when v_done
        or v_result.extension_decision not in ('covered', 'extended', 'already_extended');
    end if;
  end loop;

  -- What could not be added was only wished for: the hold covers the least.
  if v_least = 0
    and v_result.extension_decision not in
      ('covered', 'extended', 'already_extended', 'conflict', 'unavailable') then
    v_result.extension_decision := 'covered';
    v_result.error_code := null;
  end if;

  return query select
    v_result.extension_decision::text,
    v_result.request_status::text,
    v_result.estimated_cost_microusd::bigint,
    v_result.settlement_status::text,
    v_result.error_code::text,
    greatest(
      0,
      v_result.estimated_cost_microusd - coalesce(v_request.observed_cost_microusd, 0)
    )::bigint;
end;
$$;

revoke all on function public.cover_managed_usage_step_microusd(
  text, text, text, text, text, bigint, bigint, bigint, bigint, bigint, bigint, boolean, boolean,
  text, integer, bigint
) from public;
grant execute on function public.cover_managed_usage_step_microusd(
  text, text, text, text, text, bigint, bigint, bigint, bigint, bigint, bigint, boolean, boolean,
  text, integer, bigint
) to app_rls;

-- 0415's function with one change: the amount a finished call is charged when the
-- balance does not cover it. Who may write, and what a release may give back, stay
-- as they were.
CREATE OR REPLACE FUNCTION public.settle_managed_usage_credits_microusd(p_user_id text, p_amount_microusd bigint, p_description text DEFAULT NULL::text, p_metadata jsonb DEFAULT '{}'::jsonb, p_idempotency_key text DEFAULT NULL::text)
 RETURNS TABLE(success boolean, remaining_microusd bigint, error text, code text, daily_limit_microusd bigint, daily_used_microusd bigint, daily_remaining_microusd bigint, reset_in_hours numeric)
 LANGUAGE plpgsql
AS $function$
declare
  v_account public.token_credits%rowtype;
  v_existing_result jsonb;
  v_result jsonb;
  v_remaining bigint;
  v_request_id text;
  v_operation_key text;
  v_operation_type text;
  v_expected_key text;
  v_request_created_at timestamptz;
  v_active_settled bigint;
  v_prior_settled bigint;
  v_active_release bigint;
  v_prior_release bigint;
  v_left bigint;
  v_take bigint;
  v_carried bigint;
  v_restore bigint;
  v_restored bigint := 0;
  v_index integer;
  v_prior record;
  v_prior_account public.token_credits%rowtype;
  v_prior_ids uuid[] := array[]::uuid[];
  v_prior_takes bigint[] := array[]::bigint[];
  v_is_overage boolean;
  v_room bigint;
  v_debit bigint := p_amount_microusd;
  v_metadata jsonb := coalesce(p_metadata, '{}'::jsonb);
begin
  if p_user_id is null
    or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'managed usage tenant mismatch';
  end if;
  if p_amount_microusd is null then
    raise exception using errcode = '22023', message = 'managed usage amount is required';
  end if;
  if p_idempotency_key is null
    or length(p_idempotency_key) < 1
    or length(p_idempotency_key) > 255 then
    raise exception using errcode = '22023', message = 'valid idempotency_key is required';
  end if;

  v_operation_type := coalesce(p_metadata->>'type', '');
  v_request_id := coalesce(p_metadata->>'managed_usage_request_id', '');
  v_operation_key := coalesce(p_metadata->>'operation_key', '');

  if v_operation_type not in (
    'managed_usage_reservation',
    'managed_usage_extension',
    'managed_usage_finalization',
    'managed_usage_outcome_unknown'
  ) or v_request_id = '' then
    raise exception using errcode = '22023', message = 'invalid managed usage settlement metadata';
  end if;

  v_expected_key := case
    when v_operation_type = 'managed_usage_reservation'
      then 'managed-reserve:' || v_request_id
    when v_operation_type = 'managed_usage_extension'
      and v_operation_key ~ '^provider:[1-9][0-9]{0,8}$'
      then 'managed-extend:' || v_request_id || ':' || v_operation_key
    else 'managed-final:' || v_request_id
  end;
  if p_idempotency_key is distinct from v_expected_key then
    raise exception using errcode = '22023', message = 'invalid managed usage settlement key';
  end if;
  if not exists (
    select 1
    from public.managed_usage_requests request_row
    where request_row.user_id = p_user_id
      and request_row.id::text = v_request_id
  ) then
    raise exception using errcode = '22023', message = 'managed usage request not found';
  end if;

  select key_row.result into v_existing_result
  from public.credit_idempotency_keys key_row
  where key_row.idempotency_key = p_idempotency_key
    and key_row.user_id = p_user_id
    and key_row.expires_at > now();

  if v_existing_result is not null then
    return query select
      (v_existing_result->>'success')::boolean,
      public.settlement_result_microusd(v_existing_result, 'remaining_microusd', 'remaining_cents'),
      v_existing_result->>'error',
      v_existing_result->>'code',
      0::bigint, 0::bigint, 0::bigint, 0::numeric;
    return;
  end if;

  select account_row.* into v_account
  from public.token_credits account_row
  where account_row.user_id = p_user_id
    and account_row.period_start <= now()
    and account_row.period_end > now()
  order by account_row.period_end desc
  limit 1
  for update;

  if v_account is null then
    v_result := public.build_settlement_result(false, 0, 'no active credit account found',
      'NO_ACCOUNT', 0, 0, 0, 0::numeric);
    insert into public.credit_idempotency_keys (idempotency_key, user_id, result)
    values (p_idempotency_key, p_user_id, v_result)
    on conflict (idempotency_key) do nothing;
    return query select
      false, 0::bigint, 'no active credit account found'::text, 'NO_ACCOUNT'::text,
      0::bigint, 0::bigint, 0::bigint, 0::numeric;
    return;
  end if;

  v_remaining := v_account.credits_allocated_microusd - v_account.credits_used_microusd;

  -- What a call cost above its hold is owed: the provider was paid. A call on
  -- credits takes what is left of the balance, down to exactly zero. A call on a
  -- plan takes the plan's own room, and bought or granted credits only while extra
  -- usage is on and as far as its limit allows. Its row carries the whole cost all
  -- the same, so the windows count the call in full although it passes the limit.
  -- A new hold is never booked past the balance.
  if p_amount_microusd > 0
    and v_operation_type in ('managed_usage_finalization', 'managed_usage_outcome_unknown') then
    select request_row.is_overage into v_is_overage
    from public.managed_usage_requests request_row
    where request_row.user_id = p_user_id
      and request_row.id::text = v_request_id;

    v_room := greatest(v_remaining, 0);
    if not v_is_overage then
      select least(
               v_room,
               greatest(
                 v_remaining
                   - v_account.top_up_allocated_microusd
                   - coalesce((
                       select sum(grant_row.remaining_microusd)
                       from public.bonus_credit_grants grant_row
                       where grant_row.credit_account_id = v_account.id
                         and grant_row.revoked_at is null
                         and grant_row.remaining_microusd > 0
                     ), 0)
                   + public.overage_in_flight_microusd(p_user_id),
                 0
               )
                 + case
                     when public.usage_credits_enabled(p_user_id) then coalesce((
                       select greatest(balances.overage_headroom_microusd, 0)
                       from public.prepaid_credit_balances_microusd(p_user_id) balances
                     ), 0)
                     else 0
                   end
             )
      into v_room;
    end if;

    if v_room < p_amount_microusd then
      v_debit := v_room;
      v_metadata := v_metadata
        || jsonb_build_object('uncollected_microusd', p_amount_microusd - v_debit);
      if v_is_overage then
        p_amount_microusd := v_debit;
      end if;
    end if;
  elsif p_amount_microusd > 0 and v_remaining < p_amount_microusd then
    v_result := public.build_settlement_result(false, v_remaining,
      'billing period credit limit exceeded', 'BILLING_PERIOD_LIMIT_REACHED',
      0, 0, 0, 0::numeric);
    insert into public.credit_idempotency_keys (idempotency_key, user_id, result)
    values (p_idempotency_key, p_user_id, v_result)
    on conflict (idempotency_key) do nothing;
    return query select
      false,
      v_remaining,
      'billing period credit limit exceeded'::text,
      'BILLING_PERIOD_LIMIT_REACHED'::text,
      0::bigint, 0::bigint, 0::bigint, 0::numeric;
    return;
  end if;

  -- A release lowers usage on the active account up to what this request
  -- settled there, and the rest on the earlier accounts it settled on before a
  -- renewal. Purchased credit a renewal left behind because of that earlier
  -- debit is carried forward again; plan allowance of an ended period is not.
  if p_amount_microusd < 0 then
    select request_row.created_at into v_request_created_at
    from public.managed_usage_requests request_row
    where request_row.user_id = p_user_id
      and request_row.id::text = v_request_id;

    select
      coalesce(sum(transaction_row.amount_microusd) filter (
        where transaction_row.credit_account_id = v_account.id
      ), 0)::bigint,
      coalesce(sum(transaction_row.amount_microusd) filter (
        where transaction_row.credit_account_id <> v_account.id
      ), 0)::bigint
    into v_active_settled, v_prior_settled
    from public.credit_transactions transaction_row
    where transaction_row.user_id = p_user_id
      and transaction_row.transaction_type = 'deduction'
      and transaction_row.created_at >= v_request_created_at
      and transaction_row.metadata->>'managed_usage_request_id' = v_request_id;

    v_prior_release := least(
      greatest(-p_amount_microusd - greatest(v_active_settled, 0), 0),
      greatest(v_prior_settled, 0)
    );

    if v_prior_release > 0 then
      v_active_release := -p_amount_microusd - v_prior_release;

      perform 1
      from public.token_credits account_row
      where account_row.user_id = p_user_id
        and account_row.id <> v_account.id
        and account_row.id in (
          select transaction_row.credit_account_id
          from public.credit_transactions transaction_row
          where transaction_row.user_id = p_user_id
            and transaction_row.transaction_type = 'deduction'
            and transaction_row.created_at >= v_request_created_at
            and transaction_row.metadata->>'managed_usage_request_id' = v_request_id
        )
      order by account_row.id
      for update;

      v_left := v_prior_release;
      for v_prior in
        select settled.account_id,
               least(settled.settled_microusd, account_row.credits_used_microusd)
                 as releasable_microusd
        from (
          select transaction_row.credit_account_id as account_id,
                 sum(transaction_row.amount_microusd)::bigint as settled_microusd
          from public.credit_transactions transaction_row
          where transaction_row.user_id = p_user_id
            and transaction_row.transaction_type = 'deduction'
            and transaction_row.created_at >= v_request_created_at
            and transaction_row.metadata->>'managed_usage_request_id' = v_request_id
            and transaction_row.credit_account_id <> v_account.id
          group by transaction_row.credit_account_id
        ) settled
        join public.token_credits account_row on account_row.id = settled.account_id
        where settled.settled_microusd > 0
        order by account_row.period_end desc, account_row.id
      loop
        exit when v_left = 0;
        v_take := least(v_left, greatest(v_prior.releasable_microusd, 0));
        if v_take > 0 then
          v_prior_ids := v_prior_ids || v_prior.account_id;
          v_prior_takes := v_prior_takes || v_take;
          v_left := v_left - v_take;
        end if;
      end loop;

      if v_left > 0 or v_account.credits_used_microusd < v_active_release then
        v_result := public.build_settlement_result(false, v_remaining,
          'managed usage release exceeds settled usage', 'INVALID_MANAGED_USAGE_RELEASE',
          0, 0, 0, 0::numeric);
        insert into public.credit_idempotency_keys (idempotency_key, user_id, result)
        values (p_idempotency_key, p_user_id, v_result)
        on conflict (idempotency_key) do nothing;
        return query select
          false,
          v_remaining,
          'managed usage release exceeds settled usage'::text,
          'INVALID_MANAGED_USAGE_RELEASE'::text,
          0::bigint, 0::bigint, 0::bigint, 0::numeric;
        return;
      end if;

      for v_index in 1 .. coalesce(array_length(v_prior_ids, 1), 0) loop
        select account_row.* into v_prior_account
        from public.token_credits account_row
        where account_row.id = v_prior_ids[v_index];
        v_take := v_prior_takes[v_index];

        v_restore := least(
            v_prior_account.top_up_allocated_microusd,
            greatest(
              v_prior_account.credits_allocated_microusd
                - v_prior_account.credits_used_microusd + v_take,
              0
            )
          )
          - least(
            v_prior_account.top_up_allocated_microusd,
            greatest(
              v_prior_account.credits_allocated_microusd
                - v_prior_account.credits_used_microusd,
              0
            )
          );

        select coalesce(sum((transaction_row.metadata->>'carried_top_up_microusd')::bigint), 0)::bigint
        into v_carried
        from public.credit_transactions transaction_row
        where transaction_row.credit_account_id = v_account.id
          and transaction_row.transaction_type = 'reset'
          and transaction_row.metadata->>'from_credit_account_id' = v_prior_account.id::text;

        v_restore := least(
          v_restore,
          greatest(v_prior_account.top_up_allocated_microusd - v_carried, 0)
        );

        update public.token_credits account_row
        set credits_used_microusd = account_row.credits_used_microusd - v_take,
            credits_used_cents = public.microusd_to_cents_mirror(
              account_row.credits_used_microusd - v_take
            ),
            credits_allocated_microusd = account_row.credits_allocated_microusd - v_restore,
            credits_allocated_cents = public.microusd_to_cents_mirror(
              account_row.credits_allocated_microusd - v_restore
            ),
            top_up_allocated_microusd = account_row.top_up_allocated_microusd - v_restore,
            top_up_allocated_cents = public.microusd_to_cents_mirror(
              account_row.top_up_allocated_microusd - v_restore
            ),
            updated_at = now()
        where account_row.id = v_prior_account.id;

        insert into public.credit_transactions (
          user_id,
          credit_account_id,
          transaction_type,
          amount_microusd,
          amount_cents,
          description,
          metadata
        ) values (
          p_user_id,
          v_prior_account.id,
          'deduction',
          -v_take,
          public.microusd_to_cents_mirror(-v_take),
          p_description,
          coalesce(p_metadata, '{}'::jsonb)
            || jsonb_build_object(
                 'type', 'managed_usage_prior_period_release',
                 'settlement_type', v_operation_type,
                 'settlement_idempotency_key', p_idempotency_key,
                 'idempotency_key',
                   p_idempotency_key || ':prior:' || v_prior_account.id::text
               )
        );

        if v_restore > 0 then
          insert into public.credit_transactions (
            user_id,
            credit_account_id,
            transaction_type,
            amount_microusd,
            amount_cents,
            description,
            metadata
          ) values (
            p_user_id,
            v_prior_account.id,
            'adjustment',
            -v_restore,
            public.microusd_to_cents_mirror(-v_restore),
            'Purchased credits carried to the next billing period',
            jsonb_build_object(
              'type', 'managed_usage_prior_period_carry',
              'purchased_credit_event',
                'release_carry_out:' || p_idempotency_key || ':' || v_prior_account.id::text,
              'settlement_idempotency_key', p_idempotency_key,
              'idempotency_key',
                p_idempotency_key || ':carry_out:' || v_prior_account.id::text,
              'to_credit_account_id', v_account.id
            )
          );

          update public.token_credits account_row
          set credits_allocated_microusd = account_row.credits_allocated_microusd + v_restore,
              credits_allocated_cents = public.microusd_to_cents_mirror(
                account_row.credits_allocated_microusd + v_restore
              ),
              top_up_allocated_microusd = account_row.top_up_allocated_microusd + v_restore,
              top_up_allocated_cents = public.microusd_to_cents_mirror(
                account_row.top_up_allocated_microusd + v_restore
              ),
              updated_at = now()
          where account_row.id = v_account.id;

          insert into public.credit_transactions (
            user_id,
            credit_account_id,
            transaction_type,
            amount_microusd,
            amount_cents,
            description,
            metadata
          ) values (
            p_user_id,
            v_account.id,
            'adjustment',
            v_restore,
            public.microusd_to_cents_mirror(v_restore),
            'Purchased credits carried from the previous billing period',
            jsonb_build_object(
              'type', 'managed_usage_prior_period_carry',
              'purchased_credit_event',
                'release_carry_in:' || p_idempotency_key || ':' || v_prior_account.id::text,
              'settlement_idempotency_key', p_idempotency_key,
              'idempotency_key',
                p_idempotency_key || ':carry_in:' || v_prior_account.id::text,
              'from_credit_account_id', v_prior_account.id
            )
          );

          v_restored := v_restored + v_restore;
        end if;
      end loop;

      -- Written last so draw_overage_from_prepaid_credits fires once, on the
      -- active account, over the request's whole net settlement.
      update public.token_credits account_row
      set credits_used_microusd = account_row.credits_used_microusd - v_active_release,
          credits_used_cents = public.microusd_to_cents_mirror(
            account_row.credits_used_microusd - v_active_release
          ),
          updated_at = now()
      where account_row.id = v_account.id;

      insert into public.credit_transactions (
        user_id,
        credit_account_id,
        transaction_type,
        amount_microusd,
        amount_cents,
        description,
        metadata
      ) values (
        p_user_id,
        v_account.id,
        'deduction',
        -v_active_release,
        public.microusd_to_cents_mirror(-v_active_release),
        p_description,
        coalesce(p_metadata, '{}'::jsonb)
          || jsonb_build_object('idempotency_key', p_idempotency_key)
      );

      v_remaining := v_remaining + v_restored + v_active_release;
      v_result := public.build_settlement_result(true, v_remaining, null, null,
        0, 0, 0, 0::numeric);
      insert into public.credit_idempotency_keys (idempotency_key, user_id, result)
      values (p_idempotency_key, p_user_id, v_result)
      on conflict (idempotency_key) do nothing;

      return query select
        true,
        v_remaining,
        null::text,
        null::text,
        0::bigint, 0::bigint, 0::bigint, 0::numeric;
      return;
    end if;
  end if;

  -- A negative reconciliation may only release a reservation that has already
  -- contributed to this billing-period ledger. Failing closed prevents a bad
  -- retry or forged payload from manufacturing account credit.
  if p_amount_microusd < 0 and v_account.credits_used_microusd < -p_amount_microusd then
    v_result := public.build_settlement_result(false, v_remaining,
      'managed usage release exceeds settled usage', 'INVALID_MANAGED_USAGE_RELEASE',
      0, 0, 0, 0::numeric);
    insert into public.credit_idempotency_keys (idempotency_key, user_id, result)
    values (p_idempotency_key, p_user_id, v_result)
    on conflict (idempotency_key) do nothing;
    return query select
      false,
      v_remaining,
      'managed usage release exceeds settled usage'::text,
      'INVALID_MANAGED_USAGE_RELEASE'::text,
      0::bigint, 0::bigint, 0::bigint, 0::numeric;
    return;
  end if;

  update public.token_credits account_row
  set credits_used_microusd = account_row.credits_used_microusd + v_debit,
      credits_used_cents = public.microusd_to_cents_mirror(
        account_row.credits_used_microusd + v_debit
      ),
      updated_at = now()
  where account_row.id = v_account.id;

  insert into public.credit_transactions (
    user_id,
    credit_account_id,
    transaction_type,
    amount_microusd,
    amount_cents,
    description,
    metadata
  ) values (
    p_user_id,
    v_account.id,
    'deduction',
    p_amount_microusd,
    public.microusd_to_cents_mirror(p_amount_microusd),
    p_description,
    v_metadata || jsonb_build_object('idempotency_key', p_idempotency_key)
  );

  v_result := public.build_settlement_result(true, v_remaining - v_debit, null, null,
    0, 0, 0, 0::numeric);
  insert into public.credit_idempotency_keys (idempotency_key, user_id, result)
  values (p_idempotency_key, p_user_id, v_result)
  on conflict (idempotency_key) do nothing;

  return query select
    true,
    v_remaining - v_debit,
    null::text,
    null::text,
    0::bigint, 0::bigint, 0::bigint, 0::numeric;
end;
$function$;

create or replace function public.draw_overage_from_prepaid_credits()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_account public.token_credits%rowtype;
  v_to_draw bigint;
  v_purchased_draw bigint;
  v_prior_draw bigint;
  v_take bigint;
  v_lot record;
  v_overage_enabled boolean;
begin
  select coalesce(sum(transaction_row.amount_microusd), 0)::bigint,
         coalesce(sum(transaction_row.amount_microusd) filter (
           where transaction_row.credit_account_id <> new.credit_account_id
         ), 0)::bigint
  into v_to_draw, v_prior_draw
  from public.credit_transactions transaction_row
  where transaction_row.user_id = new.user_id
    and transaction_row.transaction_type = 'deduction'
    and transaction_row.metadata->>'is_overage' = 'true'
    and transaction_row.metadata->>'managed_usage_request_id'
      = new.metadata->>'managed_usage_request_id';

  if v_to_draw <= 0 then
    return null;
  end if;

  select account_row.* into v_account
  from public.token_credits account_row
  where account_row.id = new.credit_account_id
  for update;

  if not found then
    return null;
  end if;

  for v_lot in
    select grant_row.id, grant_row.remaining_microusd
    from public.bonus_credit_grants grant_row
    where grant_row.credit_account_id = v_account.id
      and grant_row.revoked_at is null
      and grant_row.remaining_microusd > 0
    order by grant_row.expires_at, grant_row.created_at, grant_row.id
    for update
  loop
    exit when v_to_draw = 0;
    v_take := least(v_lot.remaining_microusd, v_to_draw);
    update public.bonus_credit_grants
    set remaining_microusd = remaining_microusd - v_take
    where id = v_lot.id;
    v_to_draw := v_to_draw - v_take;
  end loop;

  if v_to_draw = 0 then
    return null;
  end if;

  -- A hold placed while a turn runs stops new turns, not the draw of a turn
  -- already admitted, so the switch is read without the hold.
  select coalesce(profile_row.usage_credits_enabled, false) into v_overage_enabled
  from public.profiles profile_row
  where profile_row.id = new.user_id;

  v_purchased_draw := least(v_to_draw, v_account.top_up_allocated_microusd);
  if not v_overage_enabled or v_purchased_draw <= 0 then
    return null;
  end if;

  v_to_draw := v_purchased_draw;
  for v_lot in
    select purchase_row.id, purchase_row.remaining_microusd
    from public.expiring_credit_purchases purchase_row
    where purchase_row.credit_account_id = v_account.id
      and purchase_row.expired_at is null
      and purchase_row.remaining_microusd > 0
    order by purchase_row.expires_at, purchase_row.created_at, purchase_row.id
    for update
  loop
    exit when v_to_draw = 0;
    v_take := least(v_lot.remaining_microusd, v_to_draw);
    update public.expiring_credit_purchases
    set remaining_microusd = remaining_microusd - v_take
    where id = v_lot.id;
    v_to_draw := v_to_draw - v_take;
  end loop;

  -- What the turn used in a period that has ended was left there when the rest
  -- of the balance moved here, so only this period's share comes off this one.
  v_purchased_draw := greatest(v_purchased_draw - greatest(v_prior_draw, 0), 0);
  update public.token_credits
  set top_up_allocated_microusd = top_up_allocated_microusd - v_purchased_draw,
      top_up_allocated_cents =
        public.microusd_to_cents_mirror(top_up_allocated_microusd - v_purchased_draw),
      updated_at = now()
  where id = v_account.id;

  return null;
end;
$function$;

create or replace function public.carry_prepaid_credits_into_new_account()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_previous public.token_credits%rowtype;
  v_purchased bigint;
begin
  if new.period_end > now() then
    perform public.absorb_plan_free_credits(new.user_id, new.id);
  end if;

  if new.period_end <= now()
    or exists (
      select 1
      from public.token_credits other_row
      where other_row.user_id = new.user_id
        and other_row.id <> new.id
        and other_row.period_end > new.period_end
    )
  then
    return null;
  end if;

  select previous_row.* into v_previous
  from public.token_credits previous_row
  where previous_row.user_id = new.user_id
    and previous_row.id <> new.id
  order by previous_row.period_end desc
  limit 1
  for update;

  if exists (
    select 1
    from public.expiring_credit_purchases purchase_row
    where purchase_row.user_id = new.user_id
      and purchase_row.expired_at is null
      and purchase_row.remaining_microusd > 0
  ) then
    perform public.reconcile_expiring_credit_purchases(new.user_id, new.id);
  end if;

  if exists (
    select 1
    from public.bonus_credit_grants grant_row
    where grant_row.user_id = new.user_id
      and grant_row.revoked_at is null
      and grant_row.remaining_microusd > 0
  ) then
    perform public.reconcile_bonus_credit_grants(new.user_id, new.id);
  end if;

  if v_previous.id is not null
    and v_previous.subscription_id is not null
    and new.top_up_allocated_microusd = 0 then
    select previous_row.* into v_previous
    from public.token_credits previous_row
    where previous_row.id = v_previous.id;

    v_purchased := least(
      v_previous.top_up_allocated_microusd,
      greatest(v_previous.credits_allocated_microusd - v_previous.credits_used_microusd, 0)
    );

    if v_purchased > 0 then
      perform public.post_purchased_credit_adjustment(
        new.user_id,
        v_previous.id,
        -v_purchased,
        'reset',
        'carry_out:' || new.id::text,
        'Purchased credits carried to the new plan',
        jsonb_build_object('to_credit_account_id', new.id)
      );
      perform public.post_purchased_credit_adjustment(
        new.user_id,
        new.id,
        v_purchased,
        'reset',
        'carry_in:' || v_previous.id::text,
        'Purchased credits carried from the previous plan',
        jsonb_build_object('from_credit_account_id', v_previous.id)
      );
    end if;
  end if;

  return null;
end;
$function$;

create or replace function public.get_or_create_credit_account_microusd(p_user_id text, p_subscription_id uuid, p_period_start timestamp with time zone, p_period_end timestamp with time zone, p_credits_allocated_microusd bigint)
 RETURNS uuid
 LANGUAGE plpgsql
AS $function$
declare
  v_account_id uuid;
begin
  perform public.lock_credit_account(p_user_id);

  select id into v_account_id
  from public.token_credits
  where user_id = p_user_id
    and subscription_id = p_subscription_id
    and period_start = p_period_start
    and period_end = p_period_end;

  if v_account_id is not null then
    if p_period_end > now() then
      perform public.absorb_plan_free_credits(p_user_id, v_account_id);
    end if;
    return v_account_id;
  end if;

  insert into public.token_credits (
    user_id,
    subscription_id,
    period_start,
    period_end,
    credits_allocated_microusd,
    credits_allocated_cents,
    credits_used_microusd,
    credits_used_cents,
    flagship_used_today_microusd,
    flagship_used_today_cents,
    flagship_cap_reset_date
  ) values (
    p_user_id,
    p_subscription_id,
    p_period_start,
    p_period_end,
    p_credits_allocated_microusd,
    public.microusd_to_cents_mirror(p_credits_allocated_microusd),
    0,
    0,
    0,
    0,
    current_date
  )
  returning id into v_account_id;

  insert into public.credit_transactions (
    user_id, credit_account_id, transaction_type,
    amount_microusd, amount_cents, description
  ) values (
    p_user_id, v_account_id, 'allocation',
    p_credits_allocated_microusd,
    public.microusd_to_cents_mirror(p_credits_allocated_microusd),
    'initial credit allocation for billing period'
  );

  return v_account_id;
end;
$function$;

create or replace function public.reset_credits_for_period_microusd(p_user_id text, p_subscription_id uuid, p_period_start timestamp with time zone, p_period_end timestamp with time zone, p_credits_allocated_microusd bigint)
 RETURNS uuid
 LANGUAGE plpgsql
AS $function$
declare
  v_account_id uuid;
  v_previous public.token_credits%rowtype;
  v_remaining_microusd bigint := 0;
  v_carried_top_up_microusd bigint := 0;
  v_allocated_microusd bigint;
begin
  perform public.lock_credit_account(p_user_id);

  select id into v_account_id
  from public.token_credits
  where user_id = p_user_id
    and subscription_id = p_subscription_id
    and period_start = p_period_start
    and period_end = p_period_end
  limit 1;
  if v_account_id is not null then
    if p_period_end > now() then
      perform public.absorb_plan_free_credits(p_user_id, v_account_id);
    end if;
    return v_account_id;
  end if;

  select account_row.* into v_previous
  from public.token_credits account_row
  where account_row.user_id = p_user_id
    and account_row.subscription_id = p_subscription_id
    and account_row.period_start < p_period_start
  order by account_row.period_end desc
  limit 1
  for update;

  if v_previous.id is not null and exists (
    select 1
    from public.expiring_credit_purchases purchase_row
    where purchase_row.user_id = p_user_id
      and purchase_row.expired_at is null
      and purchase_row.remaining_microusd > 0
      and purchase_row.expires_at <= now()
  ) then
    perform public.reconcile_expiring_credit_purchases(p_user_id, v_previous.id);

    select account_row.* into v_previous
    from public.token_credits account_row
    where account_row.id = v_previous.id;
  end if;

  if v_previous.id is not null then
    v_remaining_microusd := greatest(
      v_previous.credits_allocated_microusd - v_previous.credits_used_microusd,
      0
    );

    v_carried_top_up_microusd := least(
      v_previous.top_up_allocated_microusd,
      v_remaining_microusd
    );
  end if;

  v_allocated_microusd := p_credits_allocated_microusd + v_carried_top_up_microusd;

  insert into public.token_credits (
    user_id,
    subscription_id,
    period_start,
    period_end,
    credits_allocated_microusd,
    credits_allocated_cents,
    top_up_allocated_microusd,
    top_up_allocated_cents,
    credits_used_microusd,
    credits_used_cents,
    flagship_used_today_microusd,
    flagship_used_today_cents,
    flagship_cap_reset_date
  ) values (
    p_user_id,
    p_subscription_id,
    p_period_start,
    p_period_end,
    v_allocated_microusd,
    public.microusd_to_cents_mirror(v_allocated_microusd),
    v_carried_top_up_microusd,
    public.microusd_to_cents_mirror(v_carried_top_up_microusd),
    0,
    0,
    0,
    0,
    current_date
  )
  returning id into v_account_id;

  insert into public.credit_transactions (
    user_id, credit_account_id, transaction_type,
    amount_microusd, amount_cents, description, metadata
  ) values (
    p_user_id,
    v_account_id,
    'reset',
    v_allocated_microusd,
    public.microusd_to_cents_mirror(v_allocated_microusd),
    'credit reset for new billing period',
    jsonb_build_object(
      'carried_top_up_microusd', v_carried_top_up_microusd,
      'carried_top_up_cents', public.microusd_to_cents_mirror(v_carried_top_up_microusd),
      'from_credit_account_id', v_previous.id
    )
  );

  return v_account_id;
end;
$function$;

create or replace function public.revoke_disputed_credits_microusd(p_user_id text, p_dispute_id text)
 RETURNS TABLE(account_id uuid, revoked_microusd bigint, top_up_microusd bigint)
 LANGUAGE plpgsql
AS $function$
declare
  v_account public.token_credits%rowtype;
  v_remaining bigint;
  v_top_up bigint;
begin
  select account_row.* into v_account
  from public.token_credits account_row
  where account_row.user_id = p_user_id
    and account_row.period_end > now()
  order by account_row.period_end desc
  limit 1
  for update;

  if v_account.id is null then
    return query select null::uuid, 0::bigint, 0::bigint;
    return;
  end if;

  v_remaining := greatest(v_account.credits_allocated_microusd - v_account.credits_used_microusd, 0);
  -- Bought credits are held by profiles.usage_credits_hold_references, not taken:
  -- only the disputed purchase is taken, and only once the dispute is lost.
  v_remaining := v_remaining - least(v_account.top_up_allocated_microusd, v_remaining);
  v_top_up := 0;

  if v_remaining > 0 then
    update public.token_credits
    set credits_used_microusd = credits_used_microusd + v_remaining,
        credits_used_cents =
          public.microusd_to_cents_mirror(credits_used_microusd + v_remaining),
        updated_at = now()
    where id = v_account.id;

    insert into public.credit_transactions (
      user_id, credit_account_id, transaction_type,
      amount_microusd, amount_cents, description, metadata
    ) values (
      p_user_id,
      v_account.id,
      'adjustment',
      -v_remaining,
      public.microusd_to_cents_mirror(-v_remaining),
      'Dispute revocation ' || p_dispute_id,
      jsonb_build_object('dispute_id', p_dispute_id, 'top_up_microusd', v_top_up)
    );
  end if;

  return query select v_account.id, v_remaining, v_top_up;
end;
$function$;

commit;
