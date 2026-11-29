-- =============================================================================
-- Migration 0437: every organization's managed spend is held to a ceiling, under
-- an organization lock, counting what its members hold as well as what they spent
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : The organization spend checks ran in the application before the
--          per-user lock, read settled cost only, and one of them admitted the
--          turn whenever its state could not be read. Members on many devices
--          could all pass the check at the same moment and every in-flight turn
--          ran past the cap. Enterprise had no ceiling at all: each member's
--          period ledger held $1,000,000 and no contract value bounded it, and
--          an organization whose first invoice was unpaid could spend without
--          limit until it was 90 days overdue.
--
-- Shape  : managed_usage_requests.funding_organization_id records, as each
--          request is written, the organization that pays for it: the
--          organization the member owns, else the first one they hold a seat
--          in, by organization id. This is the rule
--          resolveEnterpriseFundingOrganizationId applies in the application,
--          and it ignores the workspace the request selected, so a member
--          cannot move spend off a capped organization with
--          `x-agi-organization-id: personal`.
--
--          organization_spend_ceiling_microusd resolves the organization's
--          ceiling for this calendar month (UTC, the invoice month) as the least
--          of:
--            - a customer spend limit set to block (organization_spend_limits);
--            - the workspace policy's monthlySpendCapCents;
--            - for an Enterprise organization, the contract ceiling: included
--              usage plus any committed block, plus an overage cap only where
--              the contract names both an overage price and a cap. A contract
--              that sets no usage value gets the configured default per seat.
--          and its billing state:
--            activation_pending  no invoice paid yet (a Stripe invoice marked
--                                paid, including out of band, or a reconciled
--                                bank transfer), no contract on record, or an
--                                order form that is unsigned or disagrees with
--                                Stripe: the activation ceiling applies on top;
--            active              normal;
--            invoice_overdue     the oldest open invoice is past due, still
--                                admitted, alerts continue;
--            suspended           overdue by the configured number of days, or
--                                the contract has ended: no managed spend is
--                                admitted.
--          The state is derived from the invoice dates and now() on each call,
--          never from the collection cron's stored stage, so a missed cron run
--          cannot leave an overdue organization admitted. Nothing here deletes,
--          hides or locks organization data; suspension refuses new spend only.
--
--          organization_spend_policy is the single configuration row. Its
--          seeded values are proposals pending owner approval: a default
--          ceiling of 10,000,000 microUSD per seat per month (the Team seat's
--          monthly allowance, 2,000 credits), the same activation ceiling per
--          seat, suspension at 14 days overdue, and alerts at 80% and 100%.
--          Each contract can override the activation ceiling and the overdue
--          days, and is the only place an overage cap can be set.
--
--          managed_usage_organization_admission_microusd (0429's hook) gets its
--          body. Under the per-user lock the reservation functions already
--          hold, it takes the organization's advisory lock, reads the month's
--          settled spend plus every in-flight hold of every member, and admits
--          only when that sum plus this reservation or step stays within the
--          ceiling. Every member's reservation for one organization therefore
--          checks and books one at a time, on any device. An organization with
--          no ceiling, such as a Team with no customer limit, is not locked and
--          not summed. The hook is security definer because it sums other
--          members' rows, which the caller's row-level security hides; it still
--          refuses a caller whose user id is not the tenant's.
--
--          Any failure to resolve the funding organization, the configuration
--          or the ceiling raises, so the reservation fails and nothing is
--          booked; the application maps that to 503 billing_unavailable.
--          Crossing 80% or 100% writes one row per organization, month and
--          threshold to organization_spend_ceiling_alerts in the same
--          transaction.
--
-- Order  : after 0426, 0429, 0430 and 0431, and before any code that reads
--          the ceiling: that code refuses every governed turn with 503 until
--          this is applied.
--
-- Backfill: requests created this calendar month, or still in flight, by
--          anyone who owns or belongs to an organization get their funding
--          organization, so a deploy does not hand every organization a fresh
--          month.
--
-- Depends: 0429 (hook, observed_cost_microusd), 0163 and 0228
--          (organization_billing_contracts), 0288 (offline payments), 0142 (organization_spend_limits),
--          0076 (organization_admin_policies), 0085 (organizations billing
--          columns), 0182 (microUSD request columns)
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- Configuration
-- ---------------------------------------------------------------------------

create table public.organization_spend_policy (
  singleton boolean primary key default true check (singleton),
  default_ceiling_microusd_per_seat bigint not null
    check (default_ceiling_microusd_per_seat > 0),
  activation_ceiling_microusd_per_seat bigint not null
    check (activation_ceiling_microusd_per_seat > 0),
  overdue_suspend_after_days integer not null
    check (overdue_suspend_after_days between 0 and 90),
  alert_threshold_pcts integer[] not null
    check (
      cardinality(alert_threshold_pcts) between 1 and 5
      and 0 < all (alert_threshold_pcts)
      and 100 >= all (alert_threshold_pcts)
    ),
  updated_at timestamptz not null default now()
);

create trigger set_organization_spend_policy_updated_at
  before update on public.organization_spend_policy
  for each row execute function public.set_row_updated_at();

comment on table public.organization_spend_policy is
  'One row: the organization spend ceiling defaults. default_ceiling_microusd_per_seat applies to an Enterprise organization whose contract sets no usage value; activation_ceiling_microusd_per_seat applies until the first invoice is paid; overdue_suspend_after_days is how long after an invoice falls due managed spend stops. The seeded values are proposals pending owner approval. No application role can read or write it.';

insert into public.organization_spend_policy (
  default_ceiling_microusd_per_seat,
  activation_ceiling_microusd_per_seat,
  overdue_suspend_after_days,
  alert_threshold_pcts
) values (10000000, 10000000, 14, array[80, 100]);

alter table public.organization_spend_policy enable row level security;
alter table public.organization_spend_policy force row level security;
revoke all on public.organization_spend_policy from public, app_rls;

alter table public.organization_billing_contracts
  add column overage_cap_cents_per_period bigint
    check (overage_cap_cents_per_period is null or overage_cap_cents_per_period > 0),
  add column activation_ceiling_cents_per_period bigint
    check (activation_ceiling_cents_per_period is null or activation_ceiling_cents_per_period > 0),
  add column overdue_suspend_after_days integer
    check (overdue_suspend_after_days is null or overdue_suspend_after_days between 0 and 90);

comment on column public.organization_billing_contracts.overage_cap_cents_per_period is
  'The most metered overage the contract authorizes in one calendar month, in cents. Overage is admitted only when this and overage_stripe_price_id are both set; otherwise the ceiling is the included usage and committed block.';
comment on column public.organization_billing_contracts.activation_ceiling_cents_per_period is
  'Overrides the per-seat activation ceiling for this contract until its first invoice is paid, in cents per calendar month.';
comment on column public.organization_billing_contracts.overdue_suspend_after_days is
  'Overrides organization_spend_policy.overdue_suspend_after_days for this contract.';

-- ---------------------------------------------------------------------------
-- Which organization pays for a request
-- ---------------------------------------------------------------------------

create function public.managed_usage_funding_organization_id(p_user_id text)
returns uuid
language sql
volatile
security definer
set search_path = pg_catalog, public
as $$
  select governing.organization_id
  from (
    select organization_row.id as organization_id, 0 as priority
    from public.organizations organization_row
    where organization_row.owner_user_id = p_user_id
    union all
    select member_row.organization_id, 1 as priority
    from public.organization_members member_row
    where member_row.user_id = p_user_id
  ) governing
  group by governing.organization_id
  order by min(governing.priority) asc, governing.organization_id asc
  limit 1;
$$;

revoke all on function public.managed_usage_funding_organization_id(text) from public;

comment on function public.managed_usage_funding_organization_id(text) is
  'The organization that pays for a user''s managed usage: the one they own, else the first they belong to by id. The same rule as resolveEnterpriseFundingOrganizationId in the application; it never reads the workspace a request selected.';

alter table public.managed_usage_requests
  add column funding_organization_id uuid
    references public.organizations(id) on delete set null;

comment on column public.managed_usage_requests.funding_organization_id is
  'The organization paying for this request, fixed when the request is written (managed_usage_funding_organization_id). The organization spend ceiling sums by this column; organization_id is the workspace the request selected and can be personal.';

create index idx_managed_usage_requests_funding_org_created
  on public.managed_usage_requests (funding_organization_id, created_at)
  where funding_organization_id is not null;

create function public.managed_usage_requests_set_funding_organization()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if new.funding_organization_id is null then
    new.funding_organization_id := public.managed_usage_funding_organization_id(new.user_id);
  end if;
  return new;
end;
$$;

revoke all on function public.managed_usage_requests_set_funding_organization() from public;

create trigger managed_usage_requests_set_funding_organization
  before insert on public.managed_usage_requests
  for each row execute function public.managed_usage_requests_set_funding_organization();

update public.managed_usage_requests request_row
set funding_organization_id = public.managed_usage_funding_organization_id(request_row.user_id)
where request_row.funding_organization_id is null
  and (
    request_row.created_at >= date_trunc('month', now() at time zone 'utc') at time zone 'utc'
    or request_row.status in ('reserving', 'reserved', 'provider_started')
  )
  and request_row.user_id in (
    select organization_row.owner_user_id
    from public.organizations organization_row
    where organization_row.owner_user_id is not null
    union
    select member_row.user_id
    from public.organization_members member_row
  );

-- ---------------------------------------------------------------------------
-- What an organization has used this month
-- ---------------------------------------------------------------------------

create function public.organization_month_spend_microusd(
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

revoke all on function public.organization_month_spend_microusd(uuid, timestamptz) from public;

comment on function public.organization_month_spend_microusd(uuid, timestamptz) is
  'An organization''s managed usage this calendar month (UTC) at the billed price: settled_microusd is what finished requests charged, held_microusd what in-flight requests hold (their holds, or their recorded spend where that is higher). Requests are counted by funding_organization_id.';

-- ---------------------------------------------------------------------------
-- The ceiling and the billing state
-- ---------------------------------------------------------------------------

create function public.organization_spend_ceiling_microusd(p_organization_id uuid)
returns table(
  governed boolean,
  billing_state text,
  ceiling_microusd bigint,
  ceiling_source text,
  days_past_due integer
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_policy public.organization_spend_policy%rowtype;
  v_organization public.organizations%rowtype;
  v_contract public.organization_billing_contracts%rowtype;
  v_has_contract boolean := false;
  v_enterprise boolean;
  v_seats bigint;
  v_contract_ceiling bigint;
  v_activation_ceiling bigint;
  v_suspend_after integer;
  v_days_past_due integer := 0;
  v_state text := null;
  v_ceiling bigint := null;
  v_source text := null;
  v_customer_limit bigint;
  v_policy_cap bigint;
begin
  select * into v_policy from public.organization_spend_policy where singleton;
  if not found then
    raise exception using
      errcode = 'P0001',
      message = 'organization spend policy is not configured';
  end if;

  select * into v_organization
  from public.organizations organization_row
  where organization_row.id = p_organization_id;
  if not found then
    raise exception using
      errcode = 'P0001',
      message = 'funding organization not found';
  end if;

  select * into v_contract
  from public.organization_billing_contracts contract_row
  where contract_row.organization_id = p_organization_id;
  v_has_contract := found;

  v_enterprise := lower(coalesce(v_organization.billing_plan_tier, '')) = 'enterprise'
    or (v_has_contract and v_contract.ended_at is null);

  if v_enterprise then
    v_seats := greatest(
      coalesce(v_organization.licensed_seats, 1),
      case when v_has_contract then v_contract.committed_seats else 1 end,
      1
    );

    if v_has_contract
      and v_contract.included_usage_cents_per_period + v_contract.committed_usage_block_cents > 0 then
      v_contract_ceiling :=
        (v_contract.included_usage_cents_per_period + v_contract.committed_usage_block_cents)
        * 10000;
      v_source := 'contract';
    else
      v_contract_ceiling := v_policy.default_ceiling_microusd_per_seat * v_seats;
      v_source := 'default';
    end if;

    if v_has_contract
      and v_contract.overage_stripe_price_id is not null
      and v_contract.overage_cap_cents_per_period is not null then
      v_contract_ceiling := v_contract_ceiling + v_contract.overage_cap_cents_per_period * 10000;
    end if;

    v_suspend_after := coalesce(
      case when v_has_contract then v_contract.overdue_suspend_after_days end,
      v_policy.overdue_suspend_after_days
    );

    if v_has_contract and v_contract.oldest_open_invoice_due_at is not null
      and v_contract.oldest_open_invoice_due_at < now() then
      v_days_past_due := floor(
        extract(epoch from now() - v_contract.oldest_open_invoice_due_at) / 86400
      )::integer;
    end if;

    if v_has_contract and v_contract.ended_at is not null then
      v_state := 'suspended';
      v_source := 'contract_ended';
    elsif v_has_contract and v_contract.oldest_open_invoice_due_at is not null
      and now() >= v_contract.oldest_open_invoice_due_at + make_interval(days => v_suspend_after) then
      v_state := 'suspended';
      v_source := 'invoice_overdue';
    elsif not v_has_contract
      or v_contract.activation_blocked_reason is not null
      or not (
        exists (
          select 1
          from public.organization_billing_invoices invoice_row
          where invoice_row.organization_id = p_organization_id
            and invoice_row.status = 'paid'
            and invoice_row.amount_due_cents > 0
        )
        or exists (
          select 1
          from public.enterprise_offline_payment_records payment_row
          where payment_row.organization_id = p_organization_id
            and payment_row.reconciled_at is not null
        )
      ) then
      v_state := 'activation_pending';
      v_activation_ceiling := coalesce(
        case when v_has_contract then v_contract.activation_ceiling_cents_per_period * 10000 end,
        v_policy.activation_ceiling_microusd_per_seat * v_seats
      );
      if v_activation_ceiling < v_contract_ceiling then
        v_contract_ceiling := v_activation_ceiling;
        v_source := 'activation';
      end if;
    elsif v_days_past_due > 0 then
      v_state := 'invoice_overdue';
    else
      v_state := 'active';
    end if;

    v_ceiling := case when v_state = 'suspended' then 0 else v_contract_ceiling end;
  end if;

  select limit_row.monthly_cap_cents::bigint * 10000 into v_customer_limit
  from public.organization_spend_limits limit_row
  where limit_row.organization_id = p_organization_id
    and limit_row.enforcement = 'block';

  if v_customer_limit is not null and (v_ceiling is null or v_customer_limit < v_ceiling) then
    v_ceiling := v_customer_limit;
    v_source := 'customer_limit';
  end if;

  select case
      when jsonb_typeof(policy_row.metadata -> 'monthlySpendCapCents') = 'number'
        and (policy_row.metadata ->> 'monthlySpendCapCents')::numeric > 0
      then floor((policy_row.metadata ->> 'monthlySpendCapCents')::numeric * 10000)::bigint
    end
  into v_policy_cap
  from public.organization_admin_policies policy_row
  where policy_row.organization_id = p_organization_id;

  if v_policy_cap is not null and (v_ceiling is null or v_policy_cap < v_ceiling) then
    v_ceiling := v_policy_cap;
    v_source := 'workspace_policy';
  end if;

  if v_state = 'suspended' then
    v_ceiling := 0;
  end if;

  return query select
    v_ceiling is not null,
    coalesce(v_state, 'not_invoiced'),
    v_ceiling,
    v_source,
    v_days_past_due;
end;
$$;

revoke all on function public.organization_spend_ceiling_microusd(uuid) from public;

comment on function public.organization_spend_ceiling_microusd(uuid) is
  'An organization''s managed spend ceiling for the calendar month in microUSD and the billing state it was derived in (activation_pending, active, invoice_overdue, suspended, or not_invoiced for an organization with no contract). The ceiling is the least of a blocking customer limit, the workspace policy cap and, for Enterprise, the contract ceiling (included usage, committed block and a capped overage), the configured default per seat where the contract sets no usage, and the activation ceiling until an invoice is paid. A suspended organization''s ceiling is 0. governed is false only when nothing applies.';

-- ---------------------------------------------------------------------------
-- Alerts
-- ---------------------------------------------------------------------------

create table public.organization_spend_ceiling_alerts (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  period_start date not null,
  threshold_pct integer not null check (threshold_pct between 1 and 100),
  billing_state text not null,
  ceiling_source text,
  ceiling_microusd bigint not null check (ceiling_microusd >= 0),
  used_microusd bigint not null check (used_microusd >= 0),
  created_at timestamptz not null default now(),
  notified_at timestamptz,
  primary key (organization_id, period_start, threshold_pct)
);

create index idx_organization_spend_ceiling_alerts_unnotified
  on public.organization_spend_ceiling_alerts (created_at)
  where notified_at is null;

comment on table public.organization_spend_ceiling_alerts is
  'One row the first time in a calendar month an organization''s managed usage, settled plus held, reaches each alert threshold of its ceiling, written by the admission hook in the reservation''s own transaction. notified_at is set once the crossing has been announced.';

alter table public.organization_spend_ceiling_alerts enable row level security;
alter table public.organization_spend_ceiling_alerts force row level security;
revoke all on public.organization_spend_ceiling_alerts from public, app_rls;

-- ---------------------------------------------------------------------------
-- The admission hook
-- ---------------------------------------------------------------------------

create or replace function public.managed_usage_organization_admission_microusd(
  p_user_id text,
  p_idempotency_key text,
  p_parent_request_id uuid,
  p_operation text,
  p_estimated_cost_microusd bigint,
  p_is_overage boolean,
  p_is_flagship boolean
)
returns table(
  decision text,
  error_code text
)
language plpgsql
volatile
security definer
set search_path = pg_catalog, public
as $$
declare
  v_organization_id uuid;
  v_ceiling record;
  v_spend record;
  v_used bigint;
  v_after bigint;
  v_refused boolean;
  v_level bigint;
  v_threshold integer;
  v_thresholds integer[];
  v_period_start date := (date_trunc('month', now() at time zone 'utc'))::date;
begin
  if p_user_id is null
    or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'managed usage tenant mismatch';
  end if;
  if p_operation is null
    or p_operation not in ('reserve', 'provider_step', 'extra_usage')
    or p_estimated_cost_microusd is null or p_estimated_cost_microusd < 0 then
    raise exception using errcode = '22023', message = 'invalid organization admission';
  end if;

  v_organization_id := public.managed_usage_funding_organization_id(p_user_id);
  if v_organization_id is null then
    return;
  end if;

  select * into v_ceiling
  from public.organization_spend_ceiling_microusd(v_organization_id);
  if not found or v_ceiling.governed is null then
    raise exception using errcode = 'P0001', message = 'organization spend ceiling unavailable';
  end if;
  if not v_ceiling.governed then
    return;
  end if;
  if v_ceiling.ceiling_microusd is null or v_ceiling.ceiling_microusd < 0 then
    raise exception using errcode = 'P0001', message = 'organization spend ceiling unavailable';
  end if;

  if v_ceiling.billing_state = 'suspended' then
    return query select
      'organization_billing_restricted'::text,
      'ORGANIZATION_BILLING_RESTRICTED'::text;
    return;
  end if;

  -- Lock order: the caller holds the per-user lock; this takes the
  -- organization's; the platform hook takes its own after this returns.
  perform pg_advisory_xact_lock(
    hashtextextended('managed-usage-org:' || v_organization_id::text, 0)
  );

  select * into v_spend
  from public.organization_month_spend_microusd(v_organization_id);
  if not found or v_spend.settled_microusd is null or v_spend.held_microusd is null then
    raise exception using errcode = 'P0001', message = 'organization spend unavailable';
  end if;

  v_used := v_spend.settled_microusd + v_spend.held_microusd;
  v_after := v_used + p_estimated_cost_microusd;
  v_refused := v_after > v_ceiling.ceiling_microusd;
  -- An admitted request is announced at the level it brings the organization
  -- to; a refused one at the level already reached, and its refusal is the
  -- 100% crossing: from then on requests are turned away.
  v_level := case when v_refused then v_used else v_after end;

  select policy_row.alert_threshold_pcts into v_thresholds
  from public.organization_spend_policy policy_row
  where policy_row.singleton;

  if v_ceiling.ceiling_microusd > 0 then
    foreach v_threshold in array coalesce(v_thresholds, array[]::integer[]) loop
      if (v_threshold = 100 and v_refused)
        or v_level * 100 >= v_ceiling.ceiling_microusd * v_threshold then
        insert into public.organization_spend_ceiling_alerts (
          organization_id, period_start, threshold_pct, billing_state,
          ceiling_source, ceiling_microusd, used_microusd
        ) values (
          v_organization_id, v_period_start, v_threshold, v_ceiling.billing_state,
          v_ceiling.ceiling_source, v_ceiling.ceiling_microusd, v_level
        ) on conflict (organization_id, period_start, threshold_pct) do nothing;
      end if;
    end loop;
  end if;

  if not v_refused then
    return;
  end if;

  return query select
    case when v_ceiling.ceiling_source = 'activation'
      then 'organization_activation_limit'
      else 'organization_spend_cap'
    end::text,
    case when v_ceiling.ceiling_source = 'activation'
      then 'ORGANIZATION_ACTIVATION_LIMIT_REACHED'
      else 'ORGANIZATION_SPEND_CEILING_REACHED'
    end::text;
end;
$$;

revoke all on function public.managed_usage_organization_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) from public;
grant execute on function public.managed_usage_organization_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) to app_rls;

comment on function public.managed_usage_organization_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) is
  'Organization spend admission for a managed reservation (reserve, extra_usage) or provider step (provider_step), called under the per-user lock after the plan checks and before anything is booked. Resolves the funding organization; when it has a ceiling (organization_spend_ceiling_microusd), refuses a suspended organization outright, else takes the organization advisory lock and admits only while the month''s settled spend plus every member''s in-flight holds plus this estimate stays within the ceiling, recording 80% and 100% crossings. Zero rows admit. Raises, so nothing is booked, when the funding organization, configuration or ceiling cannot be read.';

commit;
