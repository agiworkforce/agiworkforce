-- Reversal of 0445: cost rows can no longer record a stopped task.
--
-- WHAT THIS COSTS: rows written as 'stopped' are rewritten to 'delivered', which
-- is how they were recorded before 0445, and task_economics loses its stopped
-- measures. Deploy the build that does not write 'stopped' first.

begin;

update public.provider_cost_events
   set task_outcome = 'delivered'
 where task_outcome = 'stopped';

alter table public.provider_cost_events
  drop constraint if exists provider_cost_events_task_outcome_check,
  add constraint provider_cost_events_task_outcome_check
    check (task_outcome = any (array['delivered', 'undelivered']));

drop function if exists public.task_economics(timestamptz, timestamptz);

create function public.task_economics(p_start timestamptz, p_end timestamptz)
returns table(
  delivered_tasks bigint,
  delivered_task_cost_cents bigint,
  repeated_tasks bigint,
  repeat_cost_cents bigint,
  undelivered_events bigint,
  undelivered_cost_cents bigint,
  unattributed_cost_cents bigint
)
language sql
stable
as $$
  with window_events as (
    select event.task_ref,
           event.task_outcome,
           event.provider_cost_cents,
           row_number() over (
             partition by event.task_ref
                 order by event.occurred_at, event.id
           ) as attempt
      from public.provider_cost_events event
     where event.occurred_at >= p_start
       and event.occurred_at < p_end
       and event.task_ref is not null
  ), delivered as (
    select * from window_events where task_outcome = 'delivered'
  )
  select
    (select count(*) from delivered where attempt = 1)::bigint,
    (select coalesce(sum(provider_cost_cents), 0) from delivered where attempt = 1)::bigint,
    (select count(distinct task_ref) from delivered where attempt > 1)::bigint,
    (select coalesce(sum(provider_cost_cents), 0) from delivered where attempt > 1)::bigint,
    (select count(*) from window_events where task_outcome = 'undelivered')::bigint,
    (select coalesce(sum(provider_cost_cents), 0)
       from window_events where task_outcome = 'undelivered')::bigint,
    (select coalesce(sum(event.provider_cost_cents), 0)
       from public.provider_cost_events event
      where event.occurred_at >= p_start
        and event.occurred_at < p_end
        and event.task_ref is null)::bigint;
$$;

delete from public.schema_migrations where filename = '0445_cost_event_stopped_outcome.sql';

commit;
