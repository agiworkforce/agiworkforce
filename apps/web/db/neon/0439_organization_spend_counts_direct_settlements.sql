-- =============================================================================
-- Migration 0439: a charge settled outside a request counts toward the
-- organization ceiling
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : 0437 sums an organization's usage from managed_usage_requests. Two
--          charges settle straight to the credit ledger with no request row: a
--          search whose hold could not be placed is charged after the fact,
--          and a turn whose lease was recovered and that then delivered is
--          charged by a late settlement. Both are real spend by a member, and
--          neither reached the ceiling, so an organization could pass it by
--          every such charge.
--
-- Shape  : credit_transactions.funding_organization_id is set, as a deduction
--          with no managed_usage_request_id is written, to the member's funding
--          organization (0437's rule). A deduction that belongs to a request is
--          left unset, because the request already counts it.
--          organization_month_spend_microusd adds those deductions to the
--          settled figure, so the admission hook counts them under the same
--          organization lock, and organization_member_spend_microusd shows them
--          per member.
--
-- Backfill: deductions of this calendar month with no request get their
--          funding organization.
--
-- Depends: 0437 (funding rule, month sum), 0438 (member view), 0182
--          (credit_transactions.amount_microusd)
-- =============================================================================

begin;

alter table public.credit_transactions
  add column funding_organization_id uuid
    references public.organizations(id) on delete set null;

comment on column public.credit_transactions.funding_organization_id is
  'For a deduction settled with no managed usage request (a deferred search charge, a late settlement after lease recovery): the organization that funds the member, fixed when it is written. The organization spend ceiling counts these; a request''s own deductions are counted through the request and leave this null.';

create index idx_credit_transactions_funding_org_created
  on public.credit_transactions (funding_organization_id, created_at)
  where funding_organization_id is not null;

create function public.credit_transactions_set_funding_organization()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.funding_organization_id is null
    and new.transaction_type = 'deduction'
    and coalesce(new.metadata ->> 'managed_usage_request_id', '') = '' then
    new.funding_organization_id := public.managed_usage_funding_organization_id(new.user_id);
  end if;
  return new;
end;
$$;

revoke all on function public.credit_transactions_set_funding_organization() from public;

create trigger credit_transactions_set_funding_organization
  before insert on public.credit_transactions
  for each row execute function public.credit_transactions_set_funding_organization();

update public.credit_transactions transaction_row
set funding_organization_id = public.managed_usage_funding_organization_id(transaction_row.user_id)
where transaction_row.funding_organization_id is null
  and transaction_row.transaction_type = 'deduction'
  and coalesce(transaction_row.metadata ->> 'managed_usage_request_id', '') = ''
  and transaction_row.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
  and transaction_row.user_id in (
    select organization_row.owner_user_id
    from public.organizations organization_row
    where organization_row.owner_user_id is not null
    union
    select member_row.user_id
    from public.organization_members member_row
  );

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
  ),
  requests as (
    select
      coalesce(sum(coalesce(request_row.actual_cost_microusd, 0)) filter (
        where request_row.status not in ('reserving', 'reserved', 'provider_started')
          and request_row.created_at >= bounds.period_start
      ), 0)::bigint as settled,
      coalesce(sum(greatest(
        request_row.estimated_cost_microusd,
        coalesce(request_row.observed_cost_microusd, 0)
      )) filter (
        where request_row.status in ('reserving', 'reserved', 'provider_started')
      ), 0)::bigint as held
    from bounds
    join public.managed_usage_requests request_row
      on request_row.funding_organization_id = p_organization_id
     -- An in-flight request lives at most 24 hours from creation (0178), so one
     -- created before the month began can still hold allowance now.
     and request_row.created_at >= bounds.period_start - interval '24 hours'
     and (
       request_row.created_at >= bounds.period_start
       or request_row.status in ('reserving', 'reserved', 'provider_started')
     )
  ),
  direct as (
    select coalesce(sum(transaction_row.amount_microusd), 0)::bigint as settled
    from bounds
    join public.credit_transactions transaction_row
      on transaction_row.funding_organization_id = p_organization_id
     and transaction_row.created_at >= bounds.period_start
     and transaction_row.transaction_type = 'deduction'
  )
  select requests.settled + direct.settled, requests.held
  from requests, direct;
$$;

comment on function public.organization_month_spend_microusd(uuid, timestamptz) is
  'An organization''s managed usage this calendar month (UTC) at the billed price: settled_microusd is what finished requests charged plus deductions settled with no request (0439), held_microusd what in-flight requests hold (their holds, or their recorded spend where that is higher). Counted by funding organization.';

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
  ),
  usage as (
    select
      request_row.user_id,
      case
        when request_row.status not in ('reserving', 'reserved', 'provider_started')
          and request_row.created_at >= bounds.period_start
        then coalesce(request_row.actual_cost_microusd, 0)
        else 0
      end as settled,
      case
        when request_row.status in ('reserving', 'reserved', 'provider_started')
        then greatest(request_row.estimated_cost_microusd, coalesce(request_row.observed_cost_microusd, 0))
        else 0
      end as held,
      case when request_row.created_at >= bounds.period_start then 1 else 0 end as requests
    from bounds
    join public.managed_usage_requests request_row
      on request_row.funding_organization_id = p_organization_id
     and request_row.created_at >= bounds.period_start - interval '24 hours'
     and (
       request_row.created_at >= bounds.period_start
       or request_row.status in ('reserving', 'reserved', 'provider_started')
     )
    union all
    select transaction_row.user_id, transaction_row.amount_microusd, 0, 0
    from bounds
    join public.credit_transactions transaction_row
      on transaction_row.funding_organization_id = p_organization_id
     and transaction_row.created_at >= bounds.period_start
     and transaction_row.transaction_type = 'deduction'
  )
  select member.*
  from (
    select
      usage.user_id,
      sum(usage.settled)::bigint as settled_microusd,
      sum(usage.held)::bigint as held_microusd,
      sum(usage.requests)::bigint as request_count
    from usage
    group by usage.user_id
  ) member
  order by member.settled_microusd + member.held_microusd desc, member.user_id
  limit greatest(least(coalesce(p_limit, 20), 200), 1);
$$;

commit;
