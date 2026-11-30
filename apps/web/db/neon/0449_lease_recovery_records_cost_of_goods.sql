-- =============================================================================
-- Migration 0449: lease recovery writes the cost of goods of a turn it recovers
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a turn whose process died left no provider cost row
--          (BILLING-DEAD-PROCESS-NO-COST-ROW-01). Recovery (0431) settled the
--          spend the turn had recorded, but the cost row is written only by the
--          process's own finalization, so cogs_summary missed both what the
--          returned calls cost and the call still in flight when the process
--          died, which the provider bills and nobody is charged for.
--
-- Shape  : recover_stale_managed_usage_requests keeps its 0431 body. For a
--          request whose provider started it now also writes, as estimates:
--            - the 'managed_usage:' row at the observed spend it settled
--              (customer charge = that spend, outcome undelivered, as the
--              application records an outcome_unknown turn);
--            - an 'absorbed_managed_usage:...:lease_recovery' row for the
--              in-flight call, estimated at one call's admission hold and
--              booked through book_managed_usage_absorbed_cost_microusd, so it
--              is capped by the turn's hold less what recovery charged and
--              what the turn already absorbed.
--          Both carry metadata.recoveryEstimate. A turn that finishes after
--          recovery supersedes them with its measured cost (the application
--          zeroes them and renames them ':superseded'), so one turn's cost is
--          never counted twice.
--
-- Empty  : turns recovered before this migration get no rows.
--
-- Depends: 0431 (body replaced), 0444 (absorbed cap), 0436 (funding org)
-- =============================================================================

begin;

create or replace function public.recover_stale_managed_usage_requests(
  p_batch_size integer default 100
)
returns integer
language plpgsql
as $$
declare
  v_request public.managed_usage_requests%rowtype;
  v_reservation_status text;
  v_settlement record;
  v_recovered integer := 0;
  v_subject text := nullif(current_setting('request.jwt.claim.sub', true), '');
  v_charge bigint;
  v_source_ref text;
  v_in_flight bigint;
  v_absorbed record;
begin
  for v_request in
    select request_row.*
    from public.managed_usage_requests request_row
    where request_row.status in ('reserving', 'reserved', 'provider_started')
      and request_row.lease_expires_at <= now()
      and (v_subject is null or request_row.user_id = v_subject)
    order by request_row.lease_expires_at, request_row.created_at
    limit greatest(1, least(coalesce(p_batch_size, 100), 500))
    for update skip locked
  loop
    if v_request.status = 'reserving' then
      select job.status into v_reservation_status
      from public.credit_settlement_jobs job
      where job.user_id = v_request.user_id
        and job.idempotency_key = 'managed-reserve:' || v_request.id::text;

      if v_reservation_status in ('pending', 'processing') then
        continue;
      end if;
      if v_reservation_status is null or v_reservation_status = 'terminal' then
        update public.managed_usage_requests request_row
        set status = 'outcome_unknown',
            actual_cost_microusd = 0,
            actual_cost_cents = 0,
            final_settlement_status = v_reservation_status,
            final_error_code = 'OUTCOME_UNKNOWN_BEFORE_RESERVATION',
            finalized_at = now(),
            updated_at = now()
        where request_row.id = v_request.id;
        v_recovered := v_recovered + 1;
        continue;
      end if;
    end if;

    -- Spend the turn recorded as its provider calls returned is work it
    -- delivered: it is settled, never above the hold, and only the rest of the
    -- hold is released. A request that recorded nothing is released in full.
    v_charge := case
      when v_request.provider_started_at is not null
        then least(
          greatest(coalesce(v_request.observed_cost_microusd, 0), 0),
          v_request.estimated_cost_microusd
        )
      else 0
    end;

    perform set_config('request.jwt.claim.sub', v_request.user_id, true);
    select settlement.* into v_settlement
    from public.enqueue_credit_settlement_microusd(
      v_request.user_id,
      v_charge - v_request.estimated_cost_microusd,
      'Managed usage outcome-unknown reservation release',
      jsonb_build_object(
        'type', 'managed_usage_outcome_unknown',
        'managed_usage_request_id', v_request.id,
        'provider', v_request.provider,
        'model', v_request.model,
        'provider_started', v_request.provider_started_at is not null,
        'client_delivered', v_request.client_delivered_at is not null,
        'settled_observed_microusd', v_charge
      ),
      'managed-final:' || v_request.id::text
    ) settlement;
    perform set_config('request.jwt.claim.sub', coalesce(v_subject, ''), true);

    update public.managed_usage_requests request_row
    set status = 'outcome_unknown',
        actual_cost_microusd = v_charge,
        actual_cost_cents = public.microusd_to_cents_mirror(v_charge),
        usage = case
          when v_charge > 0 then jsonb_build_object('accounting', 'recovered_observed_spend')
          else '{}'::jsonb
        end,
        final_settlement_status = v_settlement.settlement_status,
        final_error_code = coalesce(
          v_settlement.error_code,
          case when v_charge > 0 then 'OUTCOME_UNKNOWN_SPEND_SETTLED' else 'OUTCOME_UNKNOWN' end
        ),
        finalized_at = now(),
        updated_at = now()
    where request_row.id = v_request.id;

    -- The process that owned the turn is gone, so nothing else writes its cost
    -- of goods. Both rows are estimates the turn's own finalization replaces
    -- if it finishes late (recoveryEstimate in the metadata).
    if v_request.provider_started_at is not null then
      v_source_ref := 'managed_usage:' || v_request.user_id || ':'
                      || v_request.idempotency_key || ':' || v_request.request_hash;

      -- What the returned calls cost, at the billed price they recorded.
      if v_charge > 0 then
        insert into public.provider_cost_events (
          user_id, organization_id, capability, provider, model, unit_basis, units,
          provider_cost_cents, billed_cents, source_ref, task_outcome, task_ref,
          customer_canonical_microusd, provider_estimated_cost_microusd, metadata
        ) values (
          v_request.user_id, v_request.funding_organization_id, 'chat',
          coalesce(v_request.provider, 'unknown'), v_request.model, 'token', 0,
          public.microusd_to_cents_mirror(v_charge), 0, v_source_ref, 'undelivered',
          v_request.request_hash, v_charge, v_charge,
          jsonb_build_object(
            'accounting', 'recovered_observed_spend',
            'recoveryEstimate', true,
            'estimateBasis', 'observed_cost_microusd'
          )
        )
        on conflict (source_ref) do nothing;
      end if;

      -- The call that was in flight when the process died: the provider bills
      -- it and nobody is charged. It is estimated at one call's admission
      -- hold (the turn's hold less its step extensions; every step is held at
      -- that size), and booked against the turn's absorbed cap (0444) so the
      -- turn's charge plus what it absorbs never exceeds its hold.
      select greatest(0, v_request.estimated_cost_microusd - coalesce(sum(extension.estimated_cost_microusd), 0))
        into v_in_flight
        from public.managed_usage_request_extensions extension
       where extension.request_id = v_request.id
         and extension.status = 'extended';
      v_in_flight := least(v_in_flight, greatest(0, v_request.estimated_cost_microusd - v_charge));

      if v_in_flight > 0 then
        perform set_config('request.jwt.claim.sub', v_request.user_id, true);
        select booking.* into v_absorbed
          from public.book_managed_usage_absorbed_cost_microusd(
            v_request.user_id, v_request.idempotency_key, v_request.request_hash,
            'lease_recovery', v_in_flight
          ) booking;
        perform set_config('request.jwt.claim.sub', coalesce(v_subject, ''), true);

        if v_absorbed.granted_microusd > 0 then
          insert into public.provider_cost_events (
            user_id, organization_id, capability, provider, model, unit_basis, units,
            provider_cost_cents, billed_cents, source_ref, task_outcome, task_ref,
            customer_canonical_microusd, provider_estimated_cost_microusd, metadata
          ) values (
            v_request.user_id, v_request.funding_organization_id, 'chat',
            coalesce(v_request.provider, 'unknown'), v_request.model, 'token', 0,
            public.microusd_to_cents_mirror(v_absorbed.granted_microusd), 0,
            'absorbed_' || v_source_ref || ':lease_recovery', 'undelivered',
            v_request.request_hash, 0, v_absorbed.granted_microusd,
            jsonb_build_object(
              'accounting', 'absorbed_provider_attempt',
              'absorbedReason', 'process_lost',
              'absorbedAttemptRef', 'lease_recovery',
              'recoveryEstimate', true,
              'estimateBasis', 'call_admission_hold'
            ) || case when v_absorbed.granted_microusd < v_in_flight
                   then jsonb_build_object('absorbedBeyondCapMicrousd',
                                           v_in_flight - v_absorbed.granted_microusd)
                   else '{}'::jsonb end
          )
          on conflict (source_ref) do nothing;
        end if;
      end if;
    end if;

    v_recovered := v_recovered + 1;
  end loop;

  return v_recovered;
end;
$$;

comment on function public.recover_stale_managed_usage_requests(integer) is
  'Recovers reservations whose lease expired without a terminal outcome: spend the request recorded after its provider started is settled (never above the hold) and the rest of the hold is refunded; a request that recorded nothing is refunded in full. A request whose provider started also gets estimated cost rows: its settled spend, and the call in flight when its process died as absorbed cost capped by the hold (0449). Scheduled by /api/cron/recover-reservations four times an hour, and again by the daily /api/cron/reconcile-credits drain as a backstop. Safe to run concurrently: rows are taken for update skip locked and every settlement and cost row is idempotent by key. Batch size is clamped to 500 per call, so a deeper backlog drains across sweeps.';

commit;
