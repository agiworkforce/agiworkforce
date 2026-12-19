-- =============================================================================
-- Migration 0475: Stripe event idempotency stores real instants, and records
--                 events that can never be processed
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : billing QA defects D-16 and D-18 (Stripe test-mode run, 2026-12-12).
--          D-16: the 0020 functions wrote `timezone('utc', now())`, a
--          timestamp WITHOUT time zone holding UTC wall time, into timestamptz
--          columns. Postgres reads it back in the session zone, so on a
--          session that is not UTC `processed_at`, `locked_at` and
--          `updated_at` are skewed by the zone offset, and the ten minute
--          stale-lock window drifts with it. The functions now write `now()`.
--          D-18: an event whose account or Price this deployment can never
--          resolve was marked `failed` and delivered again until Stripe gave
--          up. `unprocessable` is the auditable state for it: the
--          delivery is acknowledged and the reason is kept in `last_error`.
--          Only `succeeded` is final: an operator who fixes the cause and
--          resends the event from the Dashboard or CLI gets it processed.
--
-- Shape  : `processed_stripe_events_status_check` gains `unprocessable`; the
--          four functions of 0020 section 2 are replaced, one is added. Rows
--          already written are left as they are: their offset cannot be
--          recovered without knowing each writer's session zone.
--
-- Depends: 0020 (processed_stripe_events, the idempotency functions)
-- =============================================================================

begin;

alter table public.processed_stripe_events
  drop constraint if exists processed_stripe_events_status_check;

alter table public.processed_stripe_events
  add constraint processed_stripe_events_status_check
  check (status = any (array['processing'::text, 'succeeded'::text, 'failed'::text, 'unprocessable'::text]));

alter table public.processed_stripe_events
  alter column updated_at set default now();

create or replace function public.process_stripe_event_idempotent(
  p_event_id text
)
returns boolean
language plpgsql
as $$
declare
  v_status text;
  v_locked_at timestamptz;
  v_now timestamptz := now();
  v_lock_stale_interval interval := interval '10 minutes';
begin
  insert into public.processed_stripe_events (
    event_id,
    processed_at,
    status,
    attempts,
    locked_at,
    updated_at,
    last_error
  )
  values (
    p_event_id,
    v_now,
    'processing',
    1,
    v_now,
    v_now,
    null
  )
  on conflict (event_id) do nothing;

  if found then
    return true;
  end if;

  select status, locked_at
  into v_status, v_locked_at
  from public.processed_stripe_events
  where event_id = p_event_id;

  if v_status = 'succeeded' then
    return false;
  end if;

  if v_status = 'processing'
     and v_locked_at is not null
     and v_locked_at > (v_now - v_lock_stale_interval) then
    return false;
  end if;

  update public.processed_stripe_events
  set status = 'processing',
      attempts = coalesce(attempts, 0) + 1,
      locked_at = v_now,
      updated_at = v_now
  where event_id = p_event_id;

  return true;
end;
$$;

create or replace function public.check_idempotent_stripe_event(
  p_event_id text
)
returns boolean
language plpgsql
as $$
begin
  return public.process_stripe_event_idempotent(p_event_id);
end;
$$;

create or replace function public.mark_stripe_event_succeeded(
  p_event_id text
)
returns boolean
language plpgsql
as $$
begin
  update public.processed_stripe_events
  set status = 'succeeded',
      updated_at = now(),
      last_error = null
  where event_id = p_event_id;

  return found;
end;
$$;

create or replace function public.mark_stripe_event_failed(
  p_event_id text,
  p_error text
)
returns boolean
language plpgsql
as $$
begin
  update public.processed_stripe_events
  set status = 'failed',
      updated_at = now(),
      last_error = left(p_error, 4000)
  where event_id = p_event_id;

  return found;
end;
$$;

create or replace function public.mark_stripe_event_unprocessable(
  p_event_id text,
  p_reason text
)
returns boolean
language plpgsql
as $$
begin
  update public.processed_stripe_events
  set status = 'unprocessable',
      updated_at = now(),
      last_error = left(p_reason, 4000)
  where event_id = p_event_id;

  return found;
end;
$$;

commit;
