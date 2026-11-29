-- =============================================================================
-- Migration 0438: the operator can see each organization's spend against its
-- ceiling, and each member's share of it
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : 0437 holds every organization to a ceiling, but nothing showed the
--          operator how close any organization was to it, which members drove
--          it, or what AGI paid providers for it. The cost-of-goods summary
--          reported company totals only.
--
-- Shape  : organization_spend_overview lists, for the calendar month (UTC),
--          every organization that has a ceiling or funded any managed usage:
--          its billing state and ceiling (0437), what its members' finished
--          requests charged and what their in-flight requests hold, the share
--          of the ceiling that is, the highest alert threshold crossed, and
--          what the provider cost ledger recorded against it.
--          organization_member_spend_microusd breaks one organization's month
--          down by member, largest first.
--
--          Both read every organization and member, so they are security
--          definer and granted to no application role: only the operator's
--          privileged connection reads them.
--
-- Depends: 0437 (funding_organization_id, ceiling, spend, alerts),
--          0166 (provider_cost_events.organization_id)
-- =============================================================================

begin;

create function public.organization_spend_overview(p_period_start timestamptz default null)
returns table(
  organization_id uuid,
  organization_name text,
  billing_state text,
  ceiling_source text,
  ceiling_microusd bigint,
  settled_microusd bigint,
  held_microusd bigint,
  used_pct numeric,
  highest_alert_pct integer,
  provider_cost_cents bigint,
  members_with_spend bigint
)
language sql
volatile
security definer
set search_path = pg_catalog, public
as $$
  with bounds as (
    select coalesce(
      p_period_start,
      date_trunc('month', now() at time zone 'utc') at time zone 'utc'
    ) as period_start
  ),
  candidates as (
    select distinct request_row.funding_organization_id as organization_id
    from public.managed_usage_requests request_row, bounds
    where request_row.funding_organization_id is not null
      and request_row.created_at >= bounds.period_start - interval '24 hours'
    union
    select contract_row.organization_id
    from public.organization_billing_contracts contract_row
    where contract_row.ended_at is null
    union
    select organization_row.id
    from public.organizations organization_row
    where lower(coalesce(organization_row.billing_plan_tier, '')) = 'enterprise'
    union
    select limit_row.organization_id
    from public.organization_spend_limits limit_row
    where limit_row.enforcement = 'block'
  )
  select
    candidate.organization_id,
    organization_row.name,
    ceiling.billing_state,
    ceiling.ceiling_source,
    ceiling.ceiling_microusd,
    spend.settled_microusd,
    spend.held_microusd,
    case
      when ceiling.ceiling_microusd is null or ceiling.ceiling_microusd = 0 then null
      else round(
        (spend.settled_microusd + spend.held_microusd)::numeric * 100 / ceiling.ceiling_microusd,
        2
      )
    end,
    (
      select max(alert_row.threshold_pct)
      from public.organization_spend_ceiling_alerts alert_row, bounds
      where alert_row.organization_id = candidate.organization_id
        and alert_row.period_start = (date_trunc('month', bounds.period_start at time zone 'utc'))::date
    ),
    (
      select coalesce(sum(event.provider_cost_cents), 0)::bigint
      from public.provider_cost_events event, bounds
      where event.organization_id = candidate.organization_id
        and event.occurred_at >= bounds.period_start
    ),
    (
      select count(distinct request_row.user_id)
      from public.managed_usage_requests request_row, bounds
      where request_row.funding_organization_id = candidate.organization_id
        and request_row.created_at >= bounds.period_start
    )
  from candidates candidate
  join public.organizations organization_row on organization_row.id = candidate.organization_id
  cross join lateral public.organization_spend_ceiling_microusd(candidate.organization_id) ceiling
  cross join lateral public.organization_month_spend_microusd(
    candidate.organization_id,
    (select bounds.period_start from bounds)
  ) spend
  order by 8 desc nulls last, spend.settled_microusd + spend.held_microusd desc;
$$;

revoke all on function public.organization_spend_overview(timestamptz) from public;

comment on function public.organization_spend_overview(timestamptz) is
  'Operator view: every organization with a ceiling or managed usage this calendar month (UTC), with its billing state, ceiling, settled and held usage at the billed price, the share of the ceiling used, the highest alert threshold crossed, the provider cost recorded against it and how many members spent. Not granted to any application role.';

create function public.organization_member_spend_microusd(
  p_organization_id uuid,
  p_period_start timestamptz default null,
  p_limit integer default 20
)
returns table(
  user_id text,
  settled_microusd bigint,
  held_microusd bigint,
  request_count bigint
)
language sql
volatile
security definer
set search_path = pg_catalog, public
as $$
  with bounds as (
    select coalesce(
      p_period_start,
      date_trunc('month', now() at time zone 'utc') at time zone 'utc'
    ) as period_start
  )
  select member.*
  from (
    select
      request_row.user_id,
      coalesce(sum(coalesce(request_row.actual_cost_microusd, 0)) filter (
        where request_row.status not in ('reserving', 'reserved', 'provider_started')
          and request_row.created_at >= bounds.period_start
      ), 0)::bigint as settled_microusd,
      coalesce(sum(greatest(
        request_row.estimated_cost_microusd,
        coalesce(request_row.observed_cost_microusd, 0)
      )) filter (
        where request_row.status in ('reserving', 'reserved', 'provider_started')
      ), 0)::bigint as held_microusd,
      count(*) filter (where request_row.created_at >= bounds.period_start) as request_count
    from bounds
    join public.managed_usage_requests request_row
      on request_row.funding_organization_id = p_organization_id
     and request_row.created_at >= bounds.period_start - interval '24 hours'
     and (
       request_row.created_at >= bounds.period_start
       or request_row.status in ('reserving', 'reserved', 'provider_started')
     )
    group by request_row.user_id
  ) member
  order by member.settled_microusd + member.held_microusd desc, member.user_id
  limit greatest(least(coalesce(p_limit, 20), 200), 1);
$$;

revoke all on function public.organization_member_spend_microusd(uuid, timestamptz, integer) from public;

comment on function public.organization_member_spend_microusd(uuid, timestamptz, integer) is
  'Operator view: one organization''s managed usage this calendar month (UTC) by member, settled and held at the billed price, largest first, at most p_limit members (1 to 200). Not granted to any application role.';

commit;
