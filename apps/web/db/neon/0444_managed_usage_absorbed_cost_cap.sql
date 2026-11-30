-- =============================================================================
-- Migration 0444: provider cost AGI absorbs for a turn is booked against a cap
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a turn can cost the company provider spend it never charges: an
--          attempt that was retried or rotated away from, an attempt timed out
--          or abandoned, a page-repair step, a durable twin that was replaced.
--          Each is recorded as an absorbed, undelivered cost row with no
--          customer charge. Those rows are estimates written by more than one
--          process (the request, its durable step, recovery), so nothing in
--          memory can bound what one turn absorbs in total.
--
-- Shape  : managed_usage_requests.absorbed_cost_microusd is the absorbed
--          spend booked for the request so far. book_managed_usage_absorbed_
--          cost_microusd grants each new absorbed amount only up to the
--          request's hold (estimated_cost_microusd, which includes every step
--          extension) less what is already booked, under the request row's
--          lock, and is idempotent per attempt reference: booking the same
--          attempt twice grants it once. The caller writes the cost row at the
--          granted amount and keeps the rest in its metadata.
--
-- Empty  : 0 on every existing row.
--
-- Depends: 0182 (managed_usage_requests), 0429 (observed_cost_microusd)
-- =============================================================================

begin;

alter table public.managed_usage_requests
  add column absorbed_cost_microusd bigint not null default 0,
  add column absorbed_attempt_refs text[] not null default '{}';

alter table public.managed_usage_requests
  add constraint managed_usage_requests_absorbed_cost_non_negative
    check (absorbed_cost_microusd >= 0),
  add constraint managed_usage_requests_absorbed_attempt_refs_bounded
    check (cardinality(absorbed_attempt_refs) <= 64);

comment on column public.managed_usage_requests.absorbed_cost_microusd is
  'Provider spend AGI absorbed for this request (retried, rotated, abandoned or repair attempts), never charged to the user. Bounded by estimated_cost_microusd.';
comment on column public.managed_usage_requests.absorbed_attempt_refs is
  'The attempt references already booked into absorbed_cost_microusd, so a retried booking of one attempt grants nothing more.';

create function public.book_managed_usage_absorbed_cost_microusd(
  p_user_id text,
  p_idempotency_key text,
  p_request_hash text,
  p_attempt_ref text,
  p_absorbed_cost_microusd bigint
)
returns table(
  operation_result text,
  granted_microusd bigint,
  absorbed_cost_microusd bigint,
  cap_microusd bigint
)
language plpgsql
as $$
declare
  v_row record;
  v_granted bigint;
begin
  if p_user_id is null
    or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'managed usage tenant mismatch';
  end if;
  if p_absorbed_cost_microusd is null or p_absorbed_cost_microusd < 0 then
    raise exception using errcode = '22023', message = 'invalid absorbed managed usage cost';
  end if;
  if p_attempt_ref is null or char_length(p_attempt_ref) not between 1 and 200 then
    raise exception using errcode = '22023', message = 'invalid absorbed attempt reference';
  end if;

  select request_row.estimated_cost_microusd,
         request_row.absorbed_cost_microusd,
         request_row.absorbed_attempt_refs
    into v_row
    from public.managed_usage_requests request_row
   where request_row.user_id = p_user_id
     and request_row.idempotency_key = p_idempotency_key
     and request_row.request_hash = p_request_hash
   for update;

  if not found then
    return query select 'not_found'::text, 0::bigint, null::bigint, null::bigint;
    return;
  end if;

  if p_attempt_ref = any (v_row.absorbed_attempt_refs) then
    return query select 'already_booked'::text, 0::bigint,
      v_row.absorbed_cost_microusd, v_row.estimated_cost_microusd;
    return;
  end if;

  if cardinality(v_row.absorbed_attempt_refs) >= 64 then
    return query select 'cap_reached'::text, 0::bigint,
      v_row.absorbed_cost_microusd, v_row.estimated_cost_microusd;
    return;
  end if;

  v_granted := least(
    p_absorbed_cost_microusd,
    greatest(0, coalesce(v_row.estimated_cost_microusd, 0) - v_row.absorbed_cost_microusd)
  );

  update public.managed_usage_requests request_row
     set absorbed_cost_microusd = request_row.absorbed_cost_microusd + v_granted,
         absorbed_attempt_refs = request_row.absorbed_attempt_refs || p_attempt_ref,
         updated_at = now()
   where request_row.user_id = p_user_id
     and request_row.idempotency_key = p_idempotency_key
     and request_row.request_hash = p_request_hash;

  return query select
    case when v_granted < p_absorbed_cost_microusd then 'capped' else 'booked' end::text,
    v_granted,
    v_row.absorbed_cost_microusd + v_granted,
    v_row.estimated_cost_microusd;
end;
$$;

revoke all on function public.book_managed_usage_absorbed_cost_microusd(
  text, text, text, text, bigint
) from public;
grant execute on function public.book_managed_usage_absorbed_cost_microusd(
  text, text, text, text, bigint
) to app_rls;

comment on function public.book_managed_usage_absorbed_cost_microusd(
  text, text, text, text, bigint
) is
  'Books absorbed provider spend for one attempt of a request, granting at most the request''s hold less what is already booked. Idempotent per attempt reference.';

commit;
