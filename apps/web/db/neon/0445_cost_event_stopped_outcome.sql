-- =============================================================================
-- Migration 0445: a stopped turn's cost is recorded as stopped, not delivered
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a turn the user stopped is still charged for what it consumed, but
--          its cost rows (the chat turn and every search it ran) were written
--          with task_outcome 'delivered', so cost per delivered task, repeat
--          cost and the product event all counted a stopped turn as finished
--          work (E2E-66).
--
-- Shape  : provider_cost_events.task_outcome also accepts 'stopped': the user
--          stopped the task, and what it consumed was charged. It is neither
--          delivered work nor cost AGI absorbed, so the absorbed measures,
--          which read 'undelivered', and the organization spend sum, which
--          excludes only 'undelivered', keep counting it as charged spend.
--          task_economics gains stopped_tasks and stopped_cost_cents, and its
--          delivered measures stop counting stopped work.
--
-- Empty  : existing rows keep their outcome; no row is rewritten.
--
-- Depends: 0129 (task_outcome and task_economics)
-- =============================================================================

begin;

alter table public.provider_cost_events
  drop constraint if exists provider_cost_events_task_outcome_check,
  add constraint provider_cost_events_task_outcome_check
    check (task_outcome = any (array['delivered', 'undelivered', 'stopped']));

drop function if exists public.task_economics(timestamptz, timestamptz);

create function public.task_economics(p_start timestamptz, p_end timestamptz)
returns table(
  delivered_tasks bigint,
  delivered_task_cost_cents bigint,
  repeated_tasks bigint,
  repeat_cost_cents bigint,
  undelivered_events bigint,
  undelivered_cost_cents bigint,
  unattributed_cost_cents bigint,
  stopped_tasks bigint,
  stopped_cost_cents bigint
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
        and event.task_ref is null)::bigint,
    (select count(distinct task_ref) from window_events where task_outcome = 'stopped')::bigint,
    (select coalesce(sum(provider_cost_cents), 0)
       from window_events where task_outcome = 'stopped')::bigint;
$$;

comment on column public.provider_cost_events.task_outcome is
  'How the settlement that produced this cost ended: delivered; undelivered when the client never confirmed receipt or AGI absorbed it; stopped when the user stopped the task and what it consumed was charged.';

comment on function public.task_economics(timestamptz, timestamptz) is
  'Quality-adjusted cost: first-attempt cost per delivered task, repeat cost, the cost of work the user may never have received, and the charged cost of tasks the user stopped.';

commit;
