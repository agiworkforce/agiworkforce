-- Reversal of 0438: deductions settled with no request stop counting toward
-- the organization ceiling, and their funding organization is dropped.
--
-- WHAT THIS COSTS: a deferred search charge or a late settlement after lease
-- recovery no longer counts toward its organization's ceiling, so an
-- organization can pass the ceiling by every such charge. Nothing billed
-- depends on the dropped column.

begin;

create or replace function public.organization_month_spend_microusd(
  p_organization_id uuid,
  p_period_start timestamptz default null
)
returns table(
  settled_microusd bigint,
  held_microusd bigint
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
  select
    coalesce(sum(coalesce(request_row.actual_cost_microusd, 0)) filter (
      where request_row.status not in ('reserving', 'reserved', 'provider_started')
        and request_row.created_at >= bounds.period_start
    ), 0)::bigint,
    coalesce(sum(greatest(
      request_row.estimated_cost_microusd,
      coalesce(request_row.observed_cost_microusd, 0)
    )) filter (
      where request_row.status in ('reserving', 'reserved', 'provider_started')
    ), 0)::bigint
  from bounds
  join public.managed_usage_requests request_row
    on request_row.funding_organization_id = p_organization_id
   -- An in-flight request lives at most 24 hours from creation (0178), so one
   -- created before the month began can still hold allowance now.
   and request_row.created_at >= bounds.period_start - interval '24 hours'
   and (
     request_row.created_at >= bounds.period_start
     or request_row.status in ('reserving', 'reserved', 'provider_started')
   );
$$;

create or replace function public.organization_member_spend_microusd(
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

comment on function public.organization_month_spend_microusd(uuid, timestamptz) is
  'An organization''s managed usage this calendar month (UTC) at the billed price: settled_microusd is what finished requests charged, held_microusd what in-flight requests hold (their holds, or their recorded spend where that is higher). Requests are counted by funding_organization_id.';

drop trigger credit_transactions_set_funding_organization on public.credit_transactions;
drop function public.credit_transactions_set_funding_organization();
drop index public.idx_credit_transactions_funding_org_created;
alter table public.credit_transactions drop column funding_organization_id;

delete from public.schema_migrations
where filename = '0438_organization_spend_counts_direct_settlements.sql';

commit;
