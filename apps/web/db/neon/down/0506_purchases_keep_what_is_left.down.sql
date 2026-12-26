-- Reversal of 0506: a new period settles the purchase records twice again, as in 0488.
--
-- WHAT THIS COSTS: from then on every renewal writes what is left of each purchase down as
-- spent, so those credits never expire and a lost dispute takes nothing back. No row is changed.

begin;
set local lock_timeout = '5s';

create or replace function public.carry_prepaid_credits_into_new_account()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_previous public.token_credits%rowtype;
  v_purchased bigint;
begin
  if new.period_end > now() then
    perform public.absorb_plan_free_credits(new.user_id, new.id);
  end if;

  if new.period_end <= now()
    or exists (
      select 1
      from public.token_credits other_row
      where other_row.user_id = new.user_id
        and other_row.id <> new.id
        and other_row.period_end > new.period_end
    )
  then
    return null;
  end if;

  select previous_row.* into v_previous
  from public.token_credits previous_row
  where previous_row.user_id = new.user_id
    and previous_row.id <> new.id
  order by previous_row.period_end desc
  limit 1
  for update;

  if exists (
    select 1
    from public.expiring_credit_purchases purchase_row
    where purchase_row.user_id = new.user_id
      and purchase_row.expired_at is null
      and purchase_row.remaining_microusd > 0
  ) then
    perform public.reconcile_expiring_credit_purchases(new.user_id, new.id);
  end if;

  if exists (
    select 1
    from public.bonus_credit_grants grant_row
    where grant_row.user_id = new.user_id
      and grant_row.revoked_at is null
      and grant_row.remaining_microusd > 0
  ) then
    perform public.reconcile_bonus_credit_grants(new.user_id, new.id);
  end if;

  if v_previous.id is not null
    and v_previous.subscription_id is not null
    and new.top_up_allocated_microusd = 0 then
    select previous_row.* into v_previous
    from public.token_credits previous_row
    where previous_row.id = v_previous.id;

    v_purchased := least(
      v_previous.top_up_allocated_microusd,
      greatest(v_previous.credits_allocated_microusd - v_previous.credits_used_microusd, 0)
    );

    if v_purchased > 0 then
      perform public.post_purchased_credit_adjustment(
        new.user_id,
        v_previous.id,
        -v_purchased,
        'reset',
        'carry_out:' || new.id::text,
        'Purchased credits carried to the new plan',
        jsonb_build_object('to_credit_account_id', new.id)
      );
      perform public.post_purchased_credit_adjustment(
        new.user_id,
        new.id,
        v_purchased,
        'reset',
        'carry_in:' || v_previous.id::text,
        'Purchased credits carried from the previous plan',
        jsonb_build_object('from_credit_account_id', v_previous.id)
      );
    end if;
  end if;

  return null;
end;
$function$;

delete from public.schema_migrations where filename = '0506_purchases_keep_what_is_left.sql';

commit;
