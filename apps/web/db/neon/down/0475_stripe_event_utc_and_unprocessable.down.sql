-- Reversal of 0475: the idempotency functions return to the 0020 definitions
-- (UTC wall time written into timestamptz columns) and the `unprocessable`
-- status is removed.
--
-- WHAT THIS COSTS: every event recorded as `unprocessable` becomes `failed`,
-- so the next delivery of it is processed again and returns 500 until Stripe
-- stops retrying. The skew of D-16 comes back on sessions that are not UTC. A
-- build that calls mark_stripe_event_unprocessable fails those calls until it
-- is replaced, so roll the web build back first.

begin;

update public.processed_stripe_events
   set status = 'failed'
 where status = 'unprocessable';

drop function if exists public.mark_stripe_event_unprocessable(text, text);

alter table public.processed_stripe_events
  drop constraint if exists processed_stripe_events_status_check;

alter table public.processed_stripe_events
  add constraint processed_stripe_events_status_check
  check (status = any (array['processing'::text, 'succeeded'::text, 'failed'::text]));

alter table public.processed_stripe_events
  alter column updated_at set default timezone('utc'::text, now());

create or replace function public.process_stripe_event_idempotent(
  p_event_id text
)
returns boolean
language plpgsql
as $$
declare
  v_status text;
  v_locked_at timestamptz;
  v_now timestamptz := timezone('utc'::text, now());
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
      updated_at = timezone('utc'::text, now()),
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
      updated_at = timezone('utc'::text, now()),
      last_error = left(p_error, 4000)
  where event_id = p_event_id;

  return found;
end;
$$;

delete from public.schema_migrations where filename = '0475_stripe_event_utc_and_unprocessable.sql';

commit;
