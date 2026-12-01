-- =============================================================================
-- Migration 0458: the workspace spend limit is stored in micro-dollars
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a credit is half a cent (MICROUSD_PER_CREDIT 5,000), but the
--          workspace spend limit (0142) kept its cap in whole cents, so the
--          settings route rounded every odd number of credits up: a cap of 5
--          credits was stored as 3 cents and enforced as 6 credits. The
--          personal spend limit (0378) and the ledger already use microUSD;
--          the workspace limit now does too, so a cap round-trips exactly.
--
-- Shape  : the expand step. organization_spend_limits gains
--          monthly_cap_microusd, backfilled exactly (cents * 10,000);
--          monthly_cap_cents becomes nullable so a cap written in microUSD
--          leaves it empty, and a row must carry one of the two. A trigger
--          copies a cents value an older release writes into the microUSD
--          column, so a cap edited from that release is not shadowed by the
--          stale microUSD value while both releases run.
--          organization_spend_ceiling_microusd (0436) is redefined to read
--          the microUSD cap, falling back to cents for a row a release that
--          predates this one wrote; nothing else in it changes. Dropping
--          monthly_cap_cents is a later contract migration, once no running
--          release writes it. The alert log (0194) keeps its own cents
--          snapshot of the cap at the time of an alert.
--
-- Access : unchanged. app_rls keeps select through the member-read policy.
--
-- Empty  : every existing cap keeps its value; none changes.
--
-- Depends: 0142 (organization_spend_limits), 0436 (ceiling function)
-- =============================================================================

begin;

alter table public.organization_spend_limits
  add column if not exists monthly_cap_microusd bigint;

alter table public.organization_spend_limits
  add constraint organization_spend_limits_cap_microusd_positive
    check (monthly_cap_microusd is null or monthly_cap_microusd > 0);

update public.organization_spend_limits
   set monthly_cap_microusd = monthly_cap_cents::bigint * 10000
 where monthly_cap_microusd is null;

alter table public.organization_spend_limits
  alter column monthly_cap_cents drop not null;

alter table public.organization_spend_limits
  add constraint organization_spend_limits_cap_present
    check (monthly_cap_microusd is not null or monthly_cap_cents is not null);

create or replace function public.organization_spend_limits_sync_cap()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  if new.monthly_cap_cents is not null
     and (tg_op = 'INSERT' or new.monthly_cap_cents is distinct from old.monthly_cap_cents) then
    new.monthly_cap_microusd := new.monthly_cap_cents::bigint * 10000;
  end if;
  return new;
end;
$$;

revoke all on function public.organization_spend_limits_sync_cap() from public;

drop trigger if exists organization_spend_limits_sync_cap on public.organization_spend_limits;
create trigger organization_spend_limits_sync_cap
  before insert or update on public.organization_spend_limits
  for each row execute function public.organization_spend_limits_sync_cap();

comment on column public.organization_spend_limits.monthly_cap_microusd is
  'Calendar-month ceiling in microUSD, the ledger''s unit, so a cap of any whole number of credits is kept exactly. Read before monthly_cap_cents, which only a release older than 0456 writes. Enforcement is eventual, not exact: the decision is cached briefly, so a workspace can overshoot by roughly one cache window of spend.';

create or replace function public.organization_spend_ceiling_microusd(p_organization_id uuid)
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

  select coalesce(limit_row.monthly_cap_microusd, limit_row.monthly_cap_cents::bigint * 10000)
    into v_customer_limit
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

commit;
