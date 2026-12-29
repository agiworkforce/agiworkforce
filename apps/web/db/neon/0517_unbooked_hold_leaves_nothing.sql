-- =============================================================================
-- Migration 0517: a hold that was not booked leaves nothing behind to charge
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : BILLING-UNBOOKED-RESERVATION-LEFT-RESERVING-01. When the deduction of
--          a reservation met a retryable failure (a deadlock, a serialization
--          failure, a timeout), the turn was refused but its request stayed
--          'reserving' beside a queued settlement job. The queue then charged
--          the estimate for a turn that never ran, and the plan breaker kept its
--          hold. A provider step that failed the same way left a queued job too.
--
-- Change : both functions raise the failure they caught instead of returning
--          'unavailable', so PostgreSQL removes the request, the job and the
--          hold with the statement. Everything else in both bodies is as 0182
--          and 0429 wrote it.
--
-- Order  : signatures, grants and every other answer are unchanged. The release
--          code before and after this migration answers the raised failure as it
--          answered 'unavailable' (503, billing unavailable), and already runs a
--          deadlock or serialization failure once more, which is now a clean
--          second attempt. If the code comes first nothing breaks: the old
--          answer is still understood.
--
-- Rows   : a request already left 'reserving' is not changed here. Lease
--          recovery refunds it, as before.
--
-- Locks  : none on a table; two functions are replaced.
-- =============================================================================

begin;
set local lock_timeout = '5s';

create or replace function public.reserve_managed_usage_request_microusd(
  p_user_id text,
  p_idempotency_key text,
  p_request_hash text,
  p_provider text,
  p_model text,
  p_estimated_cost_microusd bigint,
  p_lease_token text,
  p_lease_seconds integer default 900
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
  v_request public.managed_usage_requests%rowtype;
  v_settlement record;
  v_lease_seconds integer;
begin
  if p_user_id is null
    or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'managed usage tenant mismatch';
  end if;
  if p_idempotency_key is null
    or length(p_idempotency_key) < 8
    or length(p_idempotency_key) > 128 then
    raise exception using errcode = '22023', message = 'invalid idempotency key';
  end if;
  if p_request_hash is null or p_request_hash !~ '^[a-f0-9]{64}$' then
    raise exception using errcode = '22023', message = 'invalid request hash';
  end if;
  if p_provider is null or btrim(p_provider) = ''
    or p_model is null or btrim(p_model) = ''
    or p_estimated_cost_microusd is null or p_estimated_cost_microusd < 0
    or p_lease_token is null or length(p_lease_token) not between 1 and 128 then
    raise exception using errcode = '22023', message = 'invalid managed usage reservation';
  end if;

  v_lease_seconds := greatest(60, least(coalesce(p_lease_seconds, 900), 21600));

  insert into public.managed_usage_requests (
    user_id,
    idempotency_key,
    request_hash,
    provider,
    model,
    estimated_cost_microusd,
    estimated_cost_cents,
    lease_token,
    lease_expires_at
  ) values (
    p_user_id,
    p_idempotency_key,
    p_request_hash,
    p_provider,
    p_model,
    p_estimated_cost_microusd,
    public.microusd_to_cents_mirror(p_estimated_cost_microusd),
    p_lease_token,
    now() + make_interval(secs => v_lease_seconds)
  )
  on conflict (user_id, idempotency_key) do nothing;

  select request_row.* into v_request
  from public.managed_usage_requests request_row
  where request_row.user_id = p_user_id
    and request_row.idempotency_key = p_idempotency_key
  for update;

  if not found then
    raise exception using errcode = 'P0001', message = 'managed usage reservation unavailable';
  end if;

  if v_request.request_hash is distinct from p_request_hash
    or v_request.provider is distinct from p_provider
    or v_request.model is distinct from p_model then
    return query select
      'conflict'::text,
      v_request.status,
      null::text,
      v_request.estimated_cost_microusd,
      v_request.reservation_settlement_status,
      'IDEMPOTENCY_CONFLICT'::text;
    return;
  end if;

  if v_request.status in ('completed', 'released', 'outcome_unknown', 'declined') then
    return query select
      v_request.status,
      v_request.status,
      null::text,
      v_request.estimated_cost_microusd,
      coalesce(v_request.final_settlement_status, v_request.reservation_settlement_status),
      v_request.final_error_code;
    return;
  end if;

  if v_request.status in ('reserved', 'provider_started') then
    if v_request.lease_token = p_lease_token
      and v_request.lease_expires_at > now() then
      return query select
        'acquired'::text,
        'reserved'::text,
        v_request.lease_token,
        v_request.estimated_cost_microusd,
        v_request.reservation_settlement_status,
        null::text;
    else
      return query select
        'in_progress'::text,
        v_request.status,
        null::text,
        v_request.estimated_cost_microusd,
        v_request.reservation_settlement_status,
        null::text;
    end if;
    return;
  end if;

  select settlement.* into v_settlement
  from public.enqueue_credit_settlement_microusd(
    p_user_id,
    v_request.estimated_cost_microusd,
    'Managed usage reservation: ' || v_request.provider || '/' || v_request.model,
    jsonb_build_object(
      'type', 'managed_usage_reservation',
      'managed_usage_request_id', v_request.id,
      'provider', v_request.provider,
      'model', v_request.model
    ),
    'managed-reserve:' || v_request.id::text
  ) settlement;

  if not found then
    raise exception using errcode = 'P0001', message = 'managed usage reservation returned no result';
  end if;

  if v_settlement.settlement_status = 'succeeded'
    and v_settlement.deduction_success then
    update public.managed_usage_requests request_row
    set status = 'reserved',
        lease_token = p_lease_token,
        lease_expires_at = now() + make_interval(secs => v_lease_seconds),
        reservation_settlement_status = 'succeeded',
        final_error_code = null,
        updated_at = now()
    where request_row.id = v_request.id;

    return query select
      'acquired'::text,
      'reserved'::text,
      p_lease_token,
      v_request.estimated_cost_microusd,
      'succeeded'::text,
      null::text;
    return;
  end if;

  if v_settlement.settlement_status = 'pending' then
    -- The deduction met a retryable failure. Aborting leaves no request, no
    -- settlement job and no breaker hold, so nothing is charged for a turn that
    -- never ran and the caller may try the same key again.
    raise exception using
      errcode = coalesce(v_settlement.error_code, '40001'),
      message = 'managed usage reservation was not booked';
  end if;

  update public.managed_usage_requests request_row
  set status = 'declined',
      reservation_settlement_status = 'terminal',
      final_error_code = coalesce(v_settlement.error_code, 'INSUFFICIENT_CREDITS'),
      finalized_at = now(),
      updated_at = now()
  where request_row.id = v_request.id;

  return query select
    'declined'::text,
    'declined'::text,
    null::text,
    v_request.estimated_cost_microusd,
    'terminal'::text,
    coalesce(v_settlement.error_code, 'INSUFFICIENT_CREDITS')::text;
end;
$$;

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
    -- As in the reservation: a step that never ran leaves no queued deduction.
    raise exception using
      errcode = coalesce(v_settlement.error_code, '40001'),
      message = 'provider-step reservation was not booked';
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

commit;
