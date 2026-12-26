-- Reversal of 0500: the organization spend ceiling is the organization
-- admission hook again.
--
-- WHAT THIS COSTS: each new person in a Team seat starts with a full allowance,
-- however many held the seat before, and the refund of a plan takes given credits
-- back with it. The billing webhooks that end a plan early
-- call end_plan_credit_period, so roll the code back first. No row is changed:
-- periods already closed stay closed.

begin;
set local lock_timeout = '5s';

drop function if exists public.end_plan_credit_period(text, uuid);

drop function if exists public.managed_usage_organization_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
);
alter function public.managed_usage_organization_ceiling_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) rename to managed_usage_organization_admission_microusd;

create or replace function public.revoke_plan_allowance_microusd(
  p_user_id text,
  p_account_id uuid,
  p_amount_microusd bigint,
  p_reason text
)
returns bigint
language plpgsql
as $$
declare
  v_account public.token_credits%rowtype;
  v_remaining bigint;
  v_plan_remaining bigint;
  v_revoked bigint;
begin
  if p_amount_microusd <= 0 then
    raise exception 'plan refund amount must be positive';
  end if;

  select account_row.* into v_account
  from public.token_credits account_row
  where account_row.id = p_account_id
    and account_row.user_id = p_user_id
  for update;

  if v_account.id is null then
    return 0;
  end if;

  v_remaining := greatest(v_account.credits_allocated_microusd - v_account.credits_used_microusd, 0);
  v_plan_remaining := v_remaining - least(v_account.top_up_allocated_microusd, v_remaining);
  v_revoked := least(p_amount_microusd, v_plan_remaining);

  update public.token_credits
  set credits_used_microusd = credits_used_microusd + v_revoked,
      credits_used_cents = public.microusd_to_cents_mirror(credits_used_microusd + v_revoked),
      updated_at = now()
  where id = v_account.id;

  insert into public.credit_transactions (
    user_id, credit_account_id, amount_microusd, amount_cents,
    transaction_type, description, metadata
  ) values (
    p_user_id,
    v_account.id,
    -p_amount_microusd,
    public.microusd_to_cents_mirror(-p_amount_microusd),
    'refund',
    p_reason,
    jsonb_build_object('plan_refund', true, 'balance_revoked_microusd', v_revoked)
  );

  return v_revoked;
end;
$$;

delete from public.schema_migrations
 where filename = '0500_seat_allowance_and_ended_plan_period.sql';

commit;
