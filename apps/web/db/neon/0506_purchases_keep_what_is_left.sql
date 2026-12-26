-- =============================================================================
-- Migration 0506: what is left of a purchase stays on record through a new period
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : Each purchase of credits keeps what is left of it, which decides when
--          it expires, what the expiry reminder says and how much a lost card
--          dispute can take back. Since 0488 a new period moves those records
--          first (absorb_plan_free_credits) and the credits after them. In
--          between, the insert trigger settled the records once more, against a
--          period that held no credits yet, and wrote every one down as spent.
--          The credits themselves arrived and could be used, but never expired,
--          and a lost dispute over them took nothing. Every renewal did this.
--
-- What   : carry_prepaid_credits_into_new_account settles the records only when
--          one of them is not on the new period yet. The rest of the function is
--          as in 0488.
--
-- Rows   : none is changed. 0488 and this file are applied in one run, so no
--          renewal falls between them. Where one did, a record written down as
--          spent cannot be told from one that was.
--
-- Access : unchanged. The function keeps its owner, search_path and trigger.
--
-- Depends: 0298 (purchase records), 0488 (absorb_plan_free_credits)
-- Reverse: down/0506_purchases_keep_what_is_left.down.sql
-- =============================================================================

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
      and purchase_row.credit_account_id is distinct from new.id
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

commit;
