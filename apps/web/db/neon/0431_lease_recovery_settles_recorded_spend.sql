-- =============================================================================
-- Migration 0431: lease recovery settles the spend a turn recorded
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : recover_stale_managed_usage_requests refunded the whole hold of
--          every request whose lease expired, including a tool turn whose
--          steps had already returned and streamed their output. If the
--          process had died nothing charged it again, and if it finished late
--          the charge went through the 30%-a-day deduction path and could be
--          refused. Delivered work was refunded.
--
-- Shape  : the function keeps its 0359 body (claim binding, skip-locked batch,
--          the reserving branch) with one change. A request whose provider
--          started is settled at the spend it recorded through
--          record_managed_usage_observed_cost_microusd (0429), never above its
--          hold, and only the rest of the hold is released; the row keeps that
--          figure as actual_cost_microusd with final_error_code
--          OUTCOME_UNKNOWN_SPEND_SETTLED. A request that recorded nothing is
--          released in full, as before. The settlement is a release or zero,
--          never a positive charge, so it cannot be refused at the billing
--          period edge.
--
--          A turn that finishes after recovery reads actual_cost_microusd and
--          charges only what it cost beyond it, so recorded spend is never
--          charged twice.
--
-- Empty  : no rows are rewritten. Requests recovered before this migration
--          keep their full refund.
--
-- Depends: 0429 (observed_cost_microusd), 0359 (the body replaced)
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

commit;
