-- =============================================================================
-- Migration 0498: a Team seat has one allowance, and an ended plan leaves none
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : Two faults of the usage periods in token_credits.
--
--          A period belongs to a person, so every new person in a Team seat
--          started with a full allowance. Removing a member who had used
--          theirs and inviting the next gave the workspace another month of
--          usage, as often as it was repeated.
--
--          The balance, the deduction and admission read the open period that
--          ends last. A plan that was refunded or canceled before its time
--          left its period open, with nothing in it or with what the plan had
--          left. A person who then held a Team seat was refused, although the
--          seat had its whole allowance, until the seat's own next period.
--
-- What   : managed_usage_organization_admission_microusd refuses plan usage of
--          a member who joined during the current period once everyone the
--          subscription funds in that period, people who have left included,
--          has used twice what its seats include. Twice, so that every seat
--          can change hands once in a period and the new person still has a
--          full allowance. Members who were there when the period began are
--          never refused by it, and nor is usage paid with bought or given
--          credits, or work inside a request already admitted. A seat's allowance comes from the plan catalog in the
--          transaction-local settings agi.standard_seat_allowance_microusd and
--          agi.premium_seat_allowance_microusd, sent in the statement that
--          reserves, as the breaker's bound is (0441). Code from before this
--          migration sends none, and every request is then admitted as before.
--          What that function used to be (0436) keeps its body as
--          managed_usage_organization_ceiling_admission_microusd.
--
--          end_plan_credit_period closes the open periods of a subscription
--          that has ended and moves the bought and given credits in them to
--          the period that is open next, or to one without a plan (0488).
--          Calling it again finds no open period and changes nothing.
--
--          revoke_plan_allowance_microusd (0299) leaves given credits alone. It
--          took them back with the refunded plan, which had not paid for them.
--
-- Locks  : the per-user lock, then the organization's, as 0436 takes them.
--
-- Access : the admission function runs as its owner, because it sums other
--          members' periods; it refuses a caller asking for another account.
--          Only the billing connection may end a period.
--
-- Empty  : no existing row is touched.
--
-- Depends: 0299 (plan refunds), 0436 (organization admission), 0488 (periods
--          without a plan), 0497 (the index the sum uses)
-- Reverse: down/0498_seat_allowance_and_ended_plan_period.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

alter function public.managed_usage_organization_admission_microusd(
  text, text, uuid, text, bigint, boolean, boolean
) rename to managed_usage_organization_ceiling_admission_microusd;

create function public.managed_usage_organization_admission_microusd(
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
  v_standard bigint :=
    nullif(current_setting('agi.standard_seat_allowance_microusd', true), '')::bigint;
  v_premium bigint :=
    nullif(current_setting('agi.premium_seat_allowance_microusd', true), '')::bigint;
  v_seat record;
  v_used bigint;
begin
  if p_user_id is null
    or p_user_id is distinct from public.current_app_user_id() then
    raise exception using errcode = '42501', message = 'managed usage tenant mismatch';
  end if;

  if p_operation = 'reserve'
    and not p_is_overage
    and v_standard > 0
    and v_premium > 0 then
    select period_row.subscription_id, period_row.period_start, organization_row.id as organization_id,
           2 * (
             least(organization_row.licensed_premium_seats, organization_row.licensed_seats) * v_premium
             + greatest(organization_row.licensed_seats - organization_row.licensed_premium_seats, 0)
               * v_standard
           ) as ceiling_microusd
      into v_seat
      from (
        select account_row.subscription_id, account_row.period_start
          from public.token_credits account_row
         where account_row.user_id = p_user_id
           and account_row.period_end > now()
         order by account_row.period_end desc
         limit 1
      ) period_row
      join public.subscriptions funding
        on funding.id = period_row.subscription_id
       and funding.user_id <> p_user_id
      join public.organization_members member_row
        on member_row.user_id = p_user_id
       and member_row.joined_at >= period_row.period_start
      join public.organizations organization_row
        on organization_row.id = member_row.organization_id
       and (
         organization_row.stripe_subscription_id = funding.stripe_subscription_id
         or organization_row.owner_user_id = funding.user_id
       )
     order by (organization_row.stripe_subscription_id = funding.stripe_subscription_id) desc nulls last,
              organization_row.id
     limit 1;

    if found then
      perform pg_advisory_xact_lock(
        hashtextextended('managed-usage-org:' || v_seat.organization_id::text, 0)
      );

      select coalesce(sum(greatest(
               account_row.credits_used_microusd - coalesce(on_credits.used_microusd, 0), 0
             )), 0)::bigint
        into v_used
        from public.token_credits account_row
        left join lateral (
          select sum(transaction_row.amount_microusd) as used_microusd
            from public.credit_transactions transaction_row
           where transaction_row.credit_account_id = account_row.id
             and transaction_row.transaction_type = 'deduction'
             and transaction_row.metadata->>'is_overage' = 'true'
        ) on_credits on true
       where account_row.subscription_id = v_seat.subscription_id
         and account_row.period_start = v_seat.period_start;

      if v_used >= v_seat.ceiling_microusd then
        return query select
          'organization_seat_allowance'::text,
          'ORGANIZATION_SEAT_ALLOWANCE_REACHED'::text;
        return;
      end if;
    end if;
  end if;

  return query
  select ceiling_check.decision, ceiling_check.error_code
    from public.managed_usage_organization_ceiling_admission_microusd(
      p_user_id, p_idempotency_key, p_parent_request_id, p_operation,
      p_estimated_cost_microusd, p_is_overage, p_is_flagship
    ) ceiling_check;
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
  'Organization admission for a managed reservation or provider step, called under the per-user lock. First, plan usage of a member who joined during the current period is refused once everyone the subscription funds in that period, people who have left included, has used twice what its seats include. Then managed_usage_organization_ceiling_admission_microusd (0436) holds the organization to its spend ceiling. Zero rows admit.';

create function public.end_plan_credit_period(p_user_id text, p_subscription_id uuid)
returns integer
language plpgsql
set search_path = public, pg_temp
as $$
declare
  v_ended uuid[];
  v_next uuid;
  v_row public.token_credits%rowtype;
  v_purchased bigint;
begin
  perform public.lock_credit_account(p_user_id);

  with ended as (
    update public.token_credits account_row
       set period_end = greatest(account_row.period_start, now()),
           updated_at = now()
     where account_row.user_id = p_user_id
       and account_row.subscription_id = p_subscription_id
       and account_row.period_end > now()
    returning account_row.id
  )
  select array_agg(ended.id) into v_ended from ended;
  if v_ended is null then
    return 0;
  end if;

  select account_row.id into v_next
    from public.token_credits account_row
   where account_row.user_id = p_user_id
     and account_row.period_end > now()
   order by account_row.period_end desc
   limit 1;

  if v_next is null then
    if exists (
      select 1
        from public.token_credits account_row
       where account_row.id = any(v_ended)
         and (
           (account_row.top_up_allocated_microusd > 0
             and account_row.credits_allocated_microusd > account_row.credits_used_microusd)
           or exists (
             select 1
               from public.bonus_credit_grants grant_row
              where grant_row.credit_account_id = account_row.id
                and grant_row.revoked_at is null
                and grant_row.remaining_microusd > 0
           )
         )
    ) then
      -- Its insert trigger moves the credits (carry_prepaid_credits_into_new_account).
      perform public.open_prepaid_credit_period(p_user_id);
    end if;
    return cardinality(v_ended);
  end if;

  perform public.reconcile_expiring_credit_purchases(p_user_id, v_next);
  perform public.reconcile_bonus_credit_grants(p_user_id, v_next);

  for v_row in
    select account_row.*
      from public.token_credits account_row
     where account_row.id = any(v_ended)
     order by account_row.id
     for update
  loop
    v_purchased := least(
      v_row.top_up_allocated_microusd,
      greatest(v_row.credits_allocated_microusd - v_row.credits_used_microusd, 0)
    );
    continue when v_purchased <= 0;
    -- Not a 'reset': the rolling windows would start again from one.
    perform public.post_purchased_credit_adjustment(
      p_user_id, v_row.id, -v_purchased, 'adjustment',
      'plan_end_out:' || v_next::text,
      'Purchased credits moved when the plan ended',
      jsonb_build_object('to_credit_account_id', v_next)
    );
    perform public.post_purchased_credit_adjustment(
      p_user_id, v_next, v_purchased, 'adjustment',
      'plan_end_in:' || v_row.id::text,
      'Purchased credits moved when the plan ended',
      jsonb_build_object('from_credit_account_id', v_row.id)
    );
  end loop;

  return cardinality(v_ended);
end;
$$;

revoke all on function public.end_plan_credit_period(text, uuid) from public;

comment on function public.end_plan_credit_period(text, uuid) is
  'Closes the open usage periods of a subscription that has ended and moves their bought and given credits to the period open next, or to one without a plan. Returns how many it closed; a repeat closes none.';

-- As in 0299, but credits a person was given stay theirs, as bought ones do.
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
  v_given bigint;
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
  select coalesce(sum(grant_row.remaining_microusd), 0) into v_given
    from public.bonus_credit_grants grant_row
   where grant_row.credit_account_id = v_account.id
     and grant_row.revoked_at is null
     and grant_row.remaining_microusd > 0;
  v_plan_remaining := greatest(v_remaining - v_account.top_up_allocated_microusd - v_given, 0);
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

commit;
