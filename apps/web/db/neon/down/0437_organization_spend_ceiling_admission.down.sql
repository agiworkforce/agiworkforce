-- Reversal of 0437: the organization admission hook returns to 0429's body,
-- which admits everything, and the ceiling, its configuration, the funding
-- attribution and the crossing ledger are removed.
--
-- WHAT THIS COSTS: no organization ceiling is enforced at reservation any
-- more. A customer spend limit set to block is then checked only by the
-- application before the per-user lock, so members on many devices can pass
-- it together, and an Enterprise organization is bounded only by each
-- member's period ledger. Unpaid and overdue organizations are no longer
-- refused spend. The recorded 80% and 100% crossings and each request's
-- funding organization are dropped; nothing billed depends on them. Code that
-- reads organization_spend_ceiling_microusd or organization_month_spend_microusd
-- must be rolled back first, or every governed turn is refused as
-- billing_unavailable.

begin;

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
as $$
begin
  return;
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
  'Organization spend admission for a managed reservation (p_operation reserve or extra_usage) or provider step (provider_step), called under the per-user lock after the plan checks and before anything is booked. Zero rows admit; a row with a non-null decision refuses with that decision and error code. Admits everything until its owner replaces the body.';

drop table public.organization_spend_ceiling_alerts;
drop function public.organization_spend_ceiling_microusd(uuid);
drop function public.organization_month_spend_microusd(uuid, timestamptz);

drop trigger managed_usage_requests_set_funding_organization on public.managed_usage_requests;
drop function public.managed_usage_requests_set_funding_organization();
drop index public.idx_managed_usage_requests_funding_org_created;
alter table public.managed_usage_requests drop column funding_organization_id;
drop function public.managed_usage_funding_organization_id(text);

alter table public.organization_billing_contracts
  drop column overdue_suspend_after_days,
  drop column activation_ceiling_cents_per_period,
  drop column overage_cap_cents_per_period;

drop table public.organization_spend_policy;

delete from public.schema_migrations
where filename = '0437_organization_spend_ceiling_admission.sql';

commit;
