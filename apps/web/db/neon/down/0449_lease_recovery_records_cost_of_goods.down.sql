-- Reversal of 0449: lease recovery no longer writes cost rows for the turns it recovers.
--
-- WHAT THIS COSTS: a turn whose process died is again missing from the cost
-- of goods. Cost rows already written are kept.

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
    v_recovered := v_recovered + 1;
  end loop;

  return v_recovered;
end;
$$;

comment on function public.recover_stale_managed_usage_requests(integer) is
  'Recovers reservations whose lease expired without a terminal outcome: spend the request recorded after its provider started is settled (never above the hold) and the rest of the hold is refunded; a request that recorded nothing is refunded in full. Scheduled by /api/cron/recover-reservations four times an hour, and again by the daily /api/cron/reconcile-credits drain as a backstop. Safe to run concurrently: rows are taken for update skip locked and every settlement is idempotent by key. Batch size is clamped to 500 per call, so a deeper backlog drains across sweeps.';

delete from public.schema_migrations where filename = '0449_lease_recovery_records_cost_of_goods.sql';

commit;
