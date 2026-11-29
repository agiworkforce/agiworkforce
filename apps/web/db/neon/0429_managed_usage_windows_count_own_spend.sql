-- =============================================================================
-- Migration 0429: a turn's rolling windows count what it spent, not what it held
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : 0426 stopped a turn's own holds from refusing its own next step by
--          leaving the turn out of its rolling-window sums altogether. That
--          also removed the window as a bound on the turn: one tool turn
--          admitted under a 5-hour cap could keep booking steps until the
--          billing period ran out (a Premium turn reproduced at eight steps,
--          731,232 microUSD held against a 250,000 cap). Its sandbox and search
--          children were unbounded the same way through the parent key.
--
--          The window should measure spend. A turn's holds are estimates sized
--          on the full output allowance and run far above what it spends; what
--          it has spent is known once each provider call returns. This
--          migration counts a turn at its recorded spend in place of its holds,
--          so a step or child is admitted on the plan only while the window,
--          with the turn's real spend in it, still has allowance left. The
--          turn that crosses the cap still finishes its current step, as 0420
--          intends, and the next one is refused or goes to usage credits.
--
-- Shape  : managed_usage_requests.observed_cost_microusd is the request's spend
--          so far at the price the user is billed, written by
--          record_managed_usage_observed_cost_microusd as each provider call
--          returns. It only rises, and only while the request is in flight.
--
--          extend_managed_usage_request_provider_step_microusd and the 14-
--          argument reserve_managed_usage_request_with_limits_microusd are
--          replaced from their 0426 bodies. When the request (for extend) or
--          its parent (for a child reservation) has a recorded spend, its holds
--          leave the rolling sums and that spend enters them, in the same
--          windows its holds counted in: not when it is overage usage, and the
--          flagship window only when it is flagship. When nothing is recorded,
--          its holds count exactly as in 0420, so a caller that records nothing
--          is bounded by its own estimates, never left unbounded. The billing
--          period edge is unchanged and still counts every hold.
--
--          Two admission hooks run under the per-user lock once a reservation
--          or step has passed the plan checks and before anything is booked:
--          managed_usage_organization_admission_microusd (organization spend)
--          and managed_usage_platform_admission_microusd (cross-account
--          ceilings and circuit breakers). Both admit everything here; each has
--          a single owner who replaces only its body. A hook refuses by
--          returning one row whose decision is not null. Lock order is the
--          per-user lock, then whatever the organization hook takes, then
--          whatever the platform hook takes. The extra-usage reservation is
--          replaced from its 0346 body only to call the same hooks.
--
--          Every signature is unchanged, so code that predates this migration
--          keeps working: it records no spend and gets 0420 counting.
--
-- Order  : apply together with 0426, before deploying code that passes a
--          parent key or records spend. Code that probes for
--          record_managed_usage_observed_cost_microusd works on 0425 and on
--          this schema.
--
-- Empty  : no rows are rewritten; the new column is null on every request.
--
-- Depends: 0426 (both admission bodies replaced), 0346 (extra-usage body
--          replaced), 0182 (managed_usage_requests)
-- =============================================================================

begin;

alter table public.managed_usage_requests
  add column observed_cost_microusd bigint;

alter table public.managed_usage_requests
  add constraint managed_usage_requests_observed_cost_non_negative
  check (observed_cost_microusd is null or observed_cost_microusd >= 0);

comment on column public.managed_usage_requests.observed_cost_microusd is
  'What the request has spent so far at the price the user is billed, as its provider calls return. Null until the first report. The rolling windows count an in-flight request at this figure instead of its holds.';

create function public.record_managed_usage_observed_cost_microusd(
  p_user_id text,
  p_idempotency_key text,
  p_request_hash text,
  p_lease_token text,
  p_observed_cost_microusd bigint
)
returns table(
  operation_result text,
  observed_cost_microusd bigint
)
language plpgsql
as $$
declare
  v_observed bigint;
begin
  if p_user_id is null
    or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'managed usage tenant mismatch';
  end if;
  if p_observed_cost_microusd is null or p_observed_cost_microusd < 0 then
    raise exception using errcode = '22023', message = 'invalid observed managed usage cost';
  end if;

  update public.managed_usage_requests request_row
  set observed_cost_microusd = greatest(
        coalesce(request_row.observed_cost_microusd, 0),
        p_observed_cost_microusd
      ),
      updated_at = now()
  where request_row.user_id = p_user_id
    and request_row.idempotency_key = p_idempotency_key
    and request_row.request_hash = p_request_hash
    and request_row.lease_token = p_lease_token
    and request_row.status in ('reserved', 'provider_started')
  returning request_row.observed_cost_microusd into v_observed;

  if not found then
    return query select 'conflict'::text, null::bigint;
    return;
  end if;

  return query select 'recorded'::text, v_observed;
end;
$$;

revoke all on function public.record_managed_usage_observed_cost_microusd(
  text, text, text, text, bigint
) from public;
grant execute on function public.record_managed_usage_observed_cost_microusd(
  text, text, text, text, bigint
) to app_rls;

comment on function public.record_managed_usage_observed_cost_microusd(
  text, text, text, text, bigint
) is
  'Records what an in-flight managed request has spent so far, at the billed price. The figure only rises. A request with a recorded spend is counted at that spend, not at its holds, in the rolling windows that admit its next step and its children.';

create function public.managed_usage_organization_admission_microusd(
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
as $$
begin
  return;
end;
$$;

revoke all on function public.managed_usage_organization_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) from public;
grant execute on function public.managed_usage_organization_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) to app_rls;

comment on function public.managed_usage_organization_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) is
  'Organization spend admission for a managed reservation (p_operation reserve or extra_usage) or provider step (provider_step), called under the per-user lock after the plan checks and before anything is booked. Zero rows admit; a row with a non-null decision refuses with that decision and error code. Admits everything until its owner replaces the body.';

create function public.managed_usage_platform_admission_microusd(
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
as $$
begin
  return;
end;
$$;

revoke all on function public.managed_usage_platform_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) from public;
grant execute on function public.managed_usage_platform_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) to app_rls;

comment on function public.managed_usage_platform_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) is
  'Cross-account admission (platform spend ceilings, circuit breakers) for a managed reservation or provider step, called under the per-user lock after the organization hook. Zero rows admit; a row with a non-null decision refuses with that decision and error code. Admits everything until its owner replaces the body.';

create or replace function public.reserve_managed_usage_request_with_limits_microusd(
  p_user_id text,
  p_idempotency_key text,
  p_request_hash text,
  p_provider text,
  p_model text,
  p_estimated_cost_microusd bigint,
  p_lease_token text,
  p_lease_seconds integer,
  p_session_cap_microusd bigint,
  p_weekly_cap_microusd bigint,
  p_flagship_weekly_cap_microusd bigint,
  p_is_flagship boolean,
  p_top_up_headroom_microusd bigint default 0,
  p_parent_idempotency_key text default null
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
as $$
declare
  v_session_used bigint := 0;
  v_weekly_used bigint := 0;
  v_flagship_weekly_used bigint := 0;
  v_headroom bigint;
  v_plan_period_remaining bigint;
  v_is_overage boolean := false;
  v_request_id uuid;
  v_reservation record;
  v_parent public.managed_usage_requests%rowtype;
  v_parent_request_id uuid;
  v_parent_spend bigint;
  v_hook record;
begin
  if p_user_id is null
    or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'managed usage tenant mismatch';
  end if;
  if p_estimated_cost_microusd is null or p_estimated_cost_microusd < 0
    or (p_session_cap_microusd is not null and p_session_cap_microusd < 0)
    or (p_weekly_cap_microusd is not null and p_weekly_cap_microusd < 0)
    or (p_flagship_weekly_cap_microusd is not null and p_flagship_weekly_cap_microusd < 0)
    or p_is_flagship is null then
    raise exception using errcode = '22023', message = 'invalid managed usage limits';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('managed-usage:' || p_user_id, 0)
  );

  v_headroom := greatest(coalesce((
    select balances.overage_headroom_microusd
    from public.prepaid_credit_balances_microusd(p_user_id) balances
  ), 0), 0);

  select credits.credits_allocated_microusd
         - credits.credits_used_microusd
         - credits.top_up_allocated_microusd
         - coalesce((
             select sum(grant_row.remaining_microusd)
             from public.bonus_credit_grants grant_row
             where grant_row.credit_account_id = credits.id
               and grant_row.revoked_at is null
               and grant_row.remaining_microusd > 0
           ), 0)
         + public.overage_in_flight_microusd(p_user_id)
  into v_plan_period_remaining
  from public.token_credits credits
  where credits.user_id = p_user_id
    and credits.period_end > now()
  order by credits.period_end desc
  limit 1;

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

  -- A parent counts at its recorded spend in place of its holds. With no
  -- recorded spend it is not singled out, so its holds count as 0420 counts
  -- them. Nor is a parent that moved to usage credits mid-turn: its earlier
  -- holds were booked on the plan and stay in the windows as they are.
  if p_parent_idempotency_key is not null then
    select request_row.* into v_parent
    from public.managed_usage_requests request_row
    where request_row.user_id = p_user_id
      and request_row.idempotency_key = p_parent_idempotency_key
      and request_row.status in ('reserving', 'reserved', 'provider_started');
    if found
      and v_parent.observed_cost_microusd is not null
      and not v_parent.is_overage then
      v_parent_request_id := v_parent.id;
      v_parent_spend := v_parent.observed_cost_microusd;
    end if;
  end if;

  select
    coalesce(sum(transaction_row.amount_microusd) filter (
      where transaction_row.created_at >= now() - interval '5 hours'
        and transaction_row.metadata->>'is_overage' is distinct from 'true'
    ), 0)::bigint,
    coalesce(sum(transaction_row.amount_microusd) filter (
      where transaction_row.metadata->>'is_overage' is distinct from 'true'
    ), 0)::bigint,
    coalesce(sum(transaction_row.amount_microusd) filter (
      where transaction_row.metadata->>'is_flagship' = 'true'
        and transaction_row.metadata->>'is_overage' is distinct from 'true'
    ), 0)::bigint
  into v_session_used, v_weekly_used, v_flagship_weekly_used
  from public.credit_transactions transaction_row
  where transaction_row.user_id = p_user_id
    and transaction_row.transaction_type = 'deduction'
    and (
      v_parent_request_id is null
      or transaction_row.metadata->>'managed_usage_request_id' is distinct from v_parent_request_id::text
    )
    and transaction_row.created_at >= now() - interval '7 days'
    and transaction_row.created_at > coalesce(
      (
        select max(reset_row.created_at)
        from public.credit_transactions reset_row
        where reset_row.user_id = p_user_id
          and reset_row.transaction_type = 'reset'
      ),
      '-infinity'::timestamptz
    );

  if v_parent_request_id is not null then
    v_session_used := v_session_used + v_parent_spend;
    v_weekly_used := v_weekly_used + v_parent_spend;
    if v_parent.is_flagship then
      v_flagship_weekly_used := v_flagship_weekly_used + v_parent_spend;
    end if;
  end if;

  if p_session_cap_microusd is not null
    and v_session_used >= p_session_cap_microusd then
    if p_estimated_cost_microusd <= v_headroom then
      v_is_overage := true;
    else
      return query select
        'session_limit'::text,
        'declined'::text,
        null::text,
        p_estimated_cost_microusd,
        null::text,
        'ROLLING_FIVE_HOUR_LIMIT_REACHED'::text;
      return;
    end if;
  end if;

  if p_weekly_cap_microusd is not null
    and v_weekly_used >= p_weekly_cap_microusd then
    if p_estimated_cost_microusd <= v_headroom then
      v_is_overage := true;
    else
      return query select
        'weekly_limit'::text,
        'declined'::text,
        null::text,
        p_estimated_cost_microusd,
        null::text,
        'ROLLING_WEEKLY_LIMIT_REACHED'::text;
      return;
    end if;
  end if;

  if p_is_flagship
    and p_flagship_weekly_cap_microusd is not null
    and v_flagship_weekly_used >= p_flagship_weekly_cap_microusd then
    if p_estimated_cost_microusd <= v_headroom then
      v_is_overage := true;
    else
      return query select
        'flagship_weekly_limit'::text,
        'declined'::text,
        null::text,
        p_estimated_cost_microusd,
        null::text,
        'FLAGSHIP_WEEKLY_LIMIT_REACHED'::text;
      return;
    end if;
  end if;

  if not v_is_overage
    and v_plan_period_remaining is not null
    and p_estimated_cost_microusd > v_plan_period_remaining then
    if p_estimated_cost_microusd <= v_headroom then
      v_is_overage := true;
    else
      return query select
        'declined'::text,
        'declined'::text,
        null::text,
        p_estimated_cost_microusd,
        null::text,
        'INSUFFICIENT_CREDITS'::text;
      return;
    end if;
  end if;

  for v_hook in
    select hook.decision, hook.error_code
    from public.managed_usage_organization_admission_microusd(
      p_user_id, p_idempotency_key, v_parent.id, 'reserve',
      p_estimated_cost_microusd, v_is_overage, p_is_flagship
    ) hook
    where hook.decision is not null
    union all
    select hook.decision, hook.error_code
    from public.managed_usage_platform_admission_microusd(
      p_user_id, p_idempotency_key, v_parent.id, 'reserve',
      p_estimated_cost_microusd, v_is_overage, p_is_flagship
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
        is_overage = v_is_overage,
        updated_at = now()
    where request_row.user_id = p_user_id
      and request_row.idempotency_key = p_idempotency_key
    returning request_row.id into v_request_id;

    update public.credit_transactions transaction_row
    set metadata = coalesce(transaction_row.metadata, '{}'::jsonb)
      || jsonb_build_object('is_flagship', p_is_flagship, 'is_overage', v_is_overage)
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
$$;

comment on function public.reserve_managed_usage_request_with_limits_microusd(
  text, text, text, text, text, bigint, text, integer, bigint, bigint, bigint, boolean, bigint, text
) is
  'Admits a request on the plan while each rolling window it counts against has allowance left, counting only deductions newer than the account''s latest usage reset and letting that one request finish past the cap, and while the billing period''s plan allowance covers its estimate. Otherwise it is admitted on bonus or purchased headroom (read under the per-user lock; purchased only while usage credits are on) and marked is_overage, or refused. The organization and platform admission hooks then run under the same lock. p_top_up_headroom_microusd is ignored. p_parent_idempotency_key names the in-flight request this one runs inside, such as a chat turn that starts a sandbox; once that parent has recorded its spend, the windows count the parent at that spend instead of its holds.';

create or replace function public.extend_managed_usage_request_provider_step_microusd(
  p_user_id text,
  p_idempotency_key text,
  p_request_hash text,
  p_lease_token text,
  p_operation_key text,
  p_estimated_cost_microusd bigint,
  p_session_cap_microusd bigint,
  p_weekly_cap_microusd bigint,
  p_flagship_weekly_cap_microusd bigint,
  p_is_flagship boolean,
  p_top_up_headroom_microusd bigint default 0
)
returns table(
  extension_decision text,
  request_status text,
  estimated_cost_microusd bigint,
  settlement_status text,
  error_code text
)
language plpgsql
as $$
declare
  v_request public.managed_usage_requests%rowtype;
  v_extension public.managed_usage_request_extensions%rowtype;
  v_settlement record;
  v_session_used bigint := 0;
  v_weekly_used bigint := 0;
  v_flagship_weekly_used bigint := 0;
  v_renewed_lease timestamptz;
  v_headroom bigint;
  v_plan_period_remaining bigint;
  v_was_overage boolean;
  v_limit_code text;
  v_counts_spend boolean;
  v_hook record;
begin
  if p_user_id is null
    or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'managed usage tenant mismatch';
  end if;
  if p_operation_key is null
    or p_operation_key !~ '^provider:[1-9][0-9]{0,8}$'
    or p_estimated_cost_microusd is null or p_estimated_cost_microusd < 0
    or (p_session_cap_microusd is not null and p_session_cap_microusd < 0)
    or (p_weekly_cap_microusd is not null and p_weekly_cap_microusd < 0)
    or (p_flagship_weekly_cap_microusd is not null and p_flagship_weekly_cap_microusd < 0)
    or p_is_flagship is null then
    raise exception using errcode = '22023', message = 'invalid provider-step reservation';
  end if;

  perform pg_advisory_xact_lock(
    hashtextextended('managed-usage:' || p_user_id, 0)
  );

  v_headroom := greatest(coalesce((
    select balances.overage_headroom_microusd
    from public.prepaid_credit_balances_microusd(p_user_id) balances
  ), 0), 0);

  select credits.credits_allocated_microusd
         - credits.credits_used_microusd
         - credits.top_up_allocated_microusd
         - coalesce((
             select sum(grant_row.remaining_microusd)
             from public.bonus_credit_grants grant_row
             where grant_row.credit_account_id = credits.id
               and grant_row.revoked_at is null
               and grant_row.remaining_microusd > 0
           ), 0)
         + public.overage_in_flight_microusd(p_user_id)
  into v_plan_period_remaining
  from public.token_credits credits
  where credits.user_id = p_user_id
    and credits.period_end > now()
  order by credits.period_end desc
  limit 1;

  select request_row.* into v_request
  from public.managed_usage_requests request_row
  where request_row.user_id = p_user_id
    and request_row.idempotency_key = p_idempotency_key
  for update;

  if not found
    or v_request.request_hash is distinct from p_request_hash
    or v_request.lease_token is distinct from p_lease_token
    or v_request.is_flagship is distinct from p_is_flagship
    or v_request.status <> 'provider_started'
    or v_request.lease_expires_at <= now() then
    return query select
      'conflict'::text,
      coalesce(v_request.status, 'unknown')::text,
      coalesce(v_request.estimated_cost_microusd, 0)::bigint,
      null::text,
      'STATE_CONFLICT'::text;
    return;
  end if;

  -- 0178's renewal, reproduced: reaching here proves the turn is still
  -- executing, so its lease moves out at least an hour, never shortening a
  -- longer window a caller reserved up front, and never past the absolute
  -- ceiling measured from creation.
  update public.managed_usage_requests request_row
  set lease_expires_at = least(
        greatest(
          request_row.lease_expires_at,
          now() + make_interval(secs => 3600)
        ),
        request_row.created_at + make_interval(secs => 86400)
      ),
      updated_at = now()
  where request_row.id = v_request.id
  returning request_row.lease_expires_at into v_renewed_lease;
  v_request.lease_expires_at := v_renewed_lease;

  if v_request.initial_provider_operation_key is null then
    update public.managed_usage_requests request_row
    set initial_provider_operation_key = p_operation_key,
        updated_at = now()
    where request_row.id = v_request.id;

    return query select
      'covered'::text,
      v_request.status,
      v_request.estimated_cost_microusd,
      v_request.reservation_settlement_status,
      null::text;
    return;
  end if;

  if v_request.initial_provider_operation_key = p_operation_key then
    return query select
      'covered'::text,
      v_request.status,
      v_request.estimated_cost_microusd,
      v_request.reservation_settlement_status,
      null::text;
    return;
  end if;

  insert into public.managed_usage_request_extensions (
    request_id,
    user_id,
    operation_key,
    estimated_cost_microusd,
    estimated_cost_cents
  ) values (
    v_request.id,
    p_user_id,
    p_operation_key,
    p_estimated_cost_microusd,
    public.microusd_to_cents_mirror(p_estimated_cost_microusd)
  ) on conflict (request_id, operation_key) do nothing;

  select extension_row.* into v_extension
  from public.managed_usage_request_extensions extension_row
  where extension_row.request_id = v_request.id
    and extension_row.operation_key = p_operation_key
  for update;

  if not found
    or v_extension.estimated_cost_microusd is distinct from p_estimated_cost_microusd then
    return query select
      'conflict'::text,
      v_request.status,
      v_request.estimated_cost_microusd,
      v_extension.settlement_status,
      'IDEMPOTENCY_CONFLICT'::text;
    return;
  end if;

  if v_extension.status = 'extended' then
    return query select
      'already_extended'::text,
      v_request.status,
      v_request.estimated_cost_microusd,
      v_extension.settlement_status,
      null::text;
    return;
  end if;

  if v_extension.status = 'declined' then
    return query select
      case v_extension.error_code
        when 'ROLLING_FIVE_HOUR_LIMIT_REACHED' then 'session_limit'
        when 'ROLLING_WEEKLY_LIMIT_REACHED' then 'weekly_limit'
        when 'FLAGSHIP_WEEKLY_LIMIT_REACHED' then 'flagship_weekly_limit'
        else 'declined'
      end,
      v_request.status,
      v_request.estimated_cost_microusd,
      v_extension.settlement_status,
      v_extension.error_code;
    return;
  end if;

  -- The request counts at its recorded spend in place of its holds. With no
  -- recorded spend its holds count, as in 0420.
  v_counts_spend := v_request.observed_cost_microusd is not null;

  select
    coalesce(sum(transaction_row.amount_microusd) filter (
      where transaction_row.created_at >= now() - interval '5 hours'
        and transaction_row.metadata->>'is_overage' is distinct from 'true'
    ), 0)::bigint,
    coalesce(sum(transaction_row.amount_microusd) filter (
      where transaction_row.metadata->>'is_overage' is distinct from 'true'
    ), 0)::bigint,
    coalesce(sum(transaction_row.amount_microusd) filter (
      where transaction_row.metadata->>'is_flagship' = 'true'
        and transaction_row.metadata->>'is_overage' is distinct from 'true'
    ), 0)::bigint
  into v_session_used, v_weekly_used, v_flagship_weekly_used
  from public.credit_transactions transaction_row
  where transaction_row.user_id = p_user_id
    and transaction_row.transaction_type = 'deduction'
    and (
      not v_counts_spend
      or transaction_row.metadata->>'managed_usage_request_id' is distinct from v_request.id::text
    )
    and transaction_row.created_at >= now() - interval '7 days'
    and transaction_row.created_at > coalesce(
      (
        select max(reset_row.created_at)
        from public.credit_transactions reset_row
        where reset_row.user_id = p_user_id
          and reset_row.transaction_type = 'reset'
      ),
      '-infinity'::timestamptz
    );

  if v_counts_spend and not v_request.is_overage then
    v_session_used := v_session_used + v_request.observed_cost_microusd;
    v_weekly_used := v_weekly_used + v_request.observed_cost_microusd;
    if v_request.is_flagship then
      v_flagship_weekly_used := v_flagship_weekly_used + v_request.observed_cost_microusd;
    end if;
  end if;

  if p_session_cap_microusd is not null
    and v_session_used >= p_session_cap_microusd then
    v_limit_code := 'ROLLING_FIVE_HOUR_LIMIT_REACHED';
  elsif p_weekly_cap_microusd is not null
    and v_weekly_used >= p_weekly_cap_microusd then
    v_limit_code := 'ROLLING_WEEKLY_LIMIT_REACHED';
  elsif p_is_flagship
    and p_flagship_weekly_cap_microusd is not null
    and v_flagship_weekly_used >= p_flagship_weekly_cap_microusd then
    v_limit_code := 'FLAGSHIP_WEEKLY_LIMIT_REACHED';
  elsif not v_request.is_overage
    and v_plan_period_remaining is not null
    and p_estimated_cost_microusd > v_plan_period_remaining then
    v_limit_code := 'INSUFFICIENT_CREDITS';
  end if;

  v_was_overage := v_request.is_overage;
  if v_was_overage or v_limit_code is not null then
    if p_estimated_cost_microusd > v_headroom then
      v_limit_code := coalesce(v_limit_code, 'INSUFFICIENT_CREDITS');
      update public.managed_usage_request_extensions extension_row
      set status = 'declined',
          error_code = v_limit_code,
          updated_at = now()
      where extension_row.request_id = v_request.id
        and extension_row.operation_key = p_operation_key;

      return query select
        case v_limit_code
          when 'ROLLING_FIVE_HOUR_LIMIT_REACHED' then 'session_limit'
          when 'ROLLING_WEEKLY_LIMIT_REACHED' then 'weekly_limit'
          when 'FLAGSHIP_WEEKLY_LIMIT_REACHED' then 'flagship_weekly_limit'
          else 'declined'
        end,
        v_request.status,
        v_request.estimated_cost_microusd,
        null::text,
        v_limit_code;
      return;
    end if;
  end if;

  for v_hook in
    select hook.decision, hook.error_code
    from public.managed_usage_organization_admission_microusd(
      p_user_id, p_idempotency_key, null::uuid, 'provider_step',
      p_estimated_cost_microusd, v_was_overage or v_limit_code is not null, p_is_flagship
    ) hook
    where hook.decision is not null
    union all
    select hook.decision, hook.error_code
    from public.managed_usage_platform_admission_microusd(
      p_user_id, p_idempotency_key, null::uuid, 'provider_step',
      p_estimated_cost_microusd, v_was_overage or v_limit_code is not null, p_is_flagship
    ) hook
    where hook.decision is not null
  loop
    update public.managed_usage_request_extensions extension_row
    set status = 'declined',
        error_code = v_hook.error_code,
        updated_at = now()
    where extension_row.request_id = v_request.id
      and extension_row.operation_key = p_operation_key;

    return query select
      v_hook.decision::text,
      v_request.status,
      v_request.estimated_cost_microusd,
      null::text,
      v_hook.error_code::text;
    return;
  end loop;

  if not v_was_overage and v_limit_code is not null then
    update public.managed_usage_requests request_row
    set is_overage = true,
        updated_at = now()
    where request_row.id = v_request.id;
  end if;

  select settlement.* into v_settlement
  from public.enqueue_credit_settlement_microusd(
    p_user_id,
    p_estimated_cost_microusd,
    'Managed usage provider-step reservation',
    jsonb_build_object(
      'type', 'managed_usage_extension',
      'managed_usage_request_id', v_request.id,
      'provider', v_request.provider,
      'model', v_request.model,
      'operation_key', p_operation_key
    ),
    'managed-extend:' || v_request.id::text || ':' || p_operation_key
  ) settlement;

  if not found then
    raise exception using errcode = 'P0001', message = 'provider-step reservation returned no result';
  end if;

  if v_settlement.settlement_status = 'succeeded'
    and v_settlement.deduction_success then
    update public.managed_usage_requests request_row
    set estimated_cost_microusd =
          request_row.estimated_cost_microusd + p_estimated_cost_microusd,
        estimated_cost_cents = public.microusd_to_cents_mirror(
          request_row.estimated_cost_microusd + p_estimated_cost_microusd
        ),
        updated_at = now()
    where request_row.id = v_request.id
    returning request_row.estimated_cost_microusd into v_request.estimated_cost_microusd;

    update public.managed_usage_request_extensions extension_row
    set status = 'extended',
        settlement_status = 'succeeded',
        error_code = null,
        updated_at = now()
    where extension_row.request_id = v_request.id
      and extension_row.operation_key = p_operation_key;

    return query select
      'extended'::text,
      v_request.status,
      v_request.estimated_cost_microusd,
      'succeeded'::text,
      null::text;
    return;
  end if;

  if v_settlement.settlement_status = 'pending' then
    update public.managed_usage_request_extensions extension_row
    set settlement_status = 'pending',
        error_code = v_settlement.error_code,
        updated_at = now()
    where extension_row.request_id = v_request.id
      and extension_row.operation_key = p_operation_key;

    return query select
      'unavailable'::text,
      v_request.status,
      v_request.estimated_cost_microusd,
      'pending'::text,
      v_settlement.error_code;
    return;
  end if;

  if not v_was_overage then
    update public.managed_usage_requests request_row
    set is_overage = false,
        updated_at = now()
    where request_row.id = v_request.id
      and request_row.is_overage;
  end if;

  update public.managed_usage_request_extensions extension_row
  set status = 'declined',
      settlement_status = 'terminal',
      error_code = coalesce(v_settlement.error_code, 'INSUFFICIENT_CREDITS'),
      updated_at = now()
  where extension_row.request_id = v_request.id
    and extension_row.operation_key = p_operation_key;

  return query select
    'declined'::text,
    v_request.status,
    v_request.estimated_cost_microusd,
    'terminal'::text,
    coalesce(v_settlement.error_code, 'INSUFFICIENT_CREDITS')::text;
end;
$$;

comment on function public.extend_managed_usage_request_provider_step_microusd(
  text, text, text, text, text, bigint, bigint, bigint, bigint, boolean, bigint
) is
  'Idempotently reserves each provider operation in microUSD under the original tenant, request, lease, rolling caps, and billing-period balance, renewing the lease as 0178 requires. A step of a plan request runs on the plan while its rolling windows, counted from the account''s latest usage reset and counting the request at its recorded spend (or, before any is recorded, at its holds), have allowance left and the period''s plan allowance covers the step; otherwise it is admitted from headroom read under the per-user lock and from then on the request is overage usage. The organization and platform admission hooks then run under the same lock. p_top_up_headroom_microusd is ignored.';

create or replace function public.reserve_managed_usage_request_on_extra_usage_microusd(
  p_user_id text,
  p_idempotency_key text,
  p_request_hash text,
  p_provider text,
  p_model text,
  p_estimated_cost_microusd bigint,
  p_lease_token text,
  p_lease_seconds integer,
  p_is_flagship boolean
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
as $$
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

  select coalesce(bool_or(subscription_row.overage_enabled), false)
    into v_usage_credits_on
  from public.subscriptions subscription_row
  where subscription_row.user_id = p_user_id;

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
$$;

commit;
