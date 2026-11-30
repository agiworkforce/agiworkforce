-- =============================================================================
-- Migration 0446: a queued settlement that later goes terminal records its shortfall
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : when a turn costs more than its hold, finalization enqueues the
--          difference as a durable settlement job. A job refused outright at
--          finalization is recorded as uncollected on the turn's cost row
--          (0430). A job that was first queued and only later went terminal
--          left the cost row saying the whole amount was charged, so
--          cogs_summary reported revenue that was never collected.
--
-- Shape  : a trigger on credit_settlement_jobs, when a managed-usage
--          finalization job with a positive amount moves to 'terminal', marks
--          the turn's 'managed_usage:' cost row the way the synchronous path
--          does: customer_canonical_microusd loses the uncollected amount and
--          metadata gains uncollectedMicrousd with uncollectedReason
--          'settlement_terminal_after_queue'. A row already marked is left
--          alone, and so is a job refused inside finalization itself, which
--          the application already marks. If the cost row is not there yet, a zero-cost
--          'absorbed_managed_usage:...:uncollected' row carries the amount, so
--          the shortfall is counted once either way. A release (negative
--          amount) is a refund that did not happen, not a shortfall, and is
--          not touched.
--
-- Empty  : jobs already terminal are not revisited.
--
-- Depends: 0182 (finalization job metadata), 0430 (uncollectedMicrousd)
-- =============================================================================

begin;

create function public.managed_usage_record_queued_shortfall()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request record;
  v_source_ref text;
  v_marked integer;
begin
  if new.status is distinct from 'terminal'
    or old.status = 'terminal'
    or new.amount_microusd <= 0
    or new.metadata->>'type' is distinct from 'managed_usage_finalization' then
    return null;
  end if;

  select request_row.user_id, request_row.idempotency_key, request_row.request_hash,
         request_row.provider, request_row.model
    into v_request
    from public.managed_usage_requests request_row
   where request_row.id::text = new.metadata->>'managed_usage_request_id'
     and request_row.user_id = new.user_id
     -- Finalization records the job's first answer here. A job that went
     -- terminal inside finalization has none yet, and the application marks
     -- that shortfall itself; only one first answered 'pending' is ours.
     and request_row.final_settlement_status = 'pending';
  if not found then
    return null;
  end if;

  v_source_ref := 'managed_usage:' || v_request.user_id || ':'
                  || v_request.idempotency_key || ':' || v_request.request_hash;

  update public.provider_cost_events event
     set customer_canonical_microusd =
           greatest(0, coalesce(event.customer_canonical_microusd, 0) - new.amount_microusd),
         metadata = coalesce(event.metadata, '{}'::jsonb) || jsonb_build_object(
           'uncollectedMicrousd', new.amount_microusd,
           'uncollectedReason', 'settlement_terminal_after_queue'
         )
   where event.source_ref = v_source_ref
     and not (coalesce(event.metadata, '{}'::jsonb) ? 'uncollectedMicrousd');
  get diagnostics v_marked = row_count;

  if v_marked = 0 and not exists (
    select 1 from public.provider_cost_events event where event.source_ref = v_source_ref
  ) then
    insert into public.provider_cost_events (
      user_id, capability, provider, model, unit_basis, units,
      provider_cost_cents, billed_cents, source_ref, task_outcome, task_ref,
      customer_canonical_microusd, provider_estimated_cost_microusd, metadata
    ) values (
      v_request.user_id, 'chat', coalesce(v_request.provider, 'unknown'), v_request.model,
      'token', 0, 0, 0,
      'absorbed_' || v_source_ref || ':uncollected', 'delivered', v_request.request_hash,
      0, 0,
      jsonb_build_object(
        'uncollectedMicrousd', new.amount_microusd,
        'uncollectedReason', 'settlement_terminal_after_queue'
      )
    )
    on conflict (source_ref) do nothing;
  end if;

  return null;
end;
$$;

revoke all on function public.managed_usage_record_queued_shortfall() from public;

comment on function public.managed_usage_record_queued_shortfall() is
  'Marks the uncollected part of a managed-usage turn on its cost row when its queued above-hold settlement goes terminal.';

create trigger trg_managed_usage_record_queued_shortfall
  after update of status on public.credit_settlement_jobs
  for each row execute function public.managed_usage_record_queued_shortfall();

commit;
