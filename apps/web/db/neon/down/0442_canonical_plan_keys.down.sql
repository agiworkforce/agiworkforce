-- Reversal of 0442: stored plan keys go back to what each row held before.
--
-- WHAT THIS COSTS: every row 0442 rewrote holds its retired spelling again
-- (hobby, pro_plus, ...), which the current application refuses loudly as an
-- unrecognised plan. Deploy the build that still read those spellings first.
-- subscriptions_plan_tier_check accepts 'hobby' again and the beta_invites
-- default and claim_beta_invite go back to 'hobby'. No row is deleted.

begin;

set local row_security = off;

alter table public.subscriptions
  drop constraint if exists subscriptions_plan_tier_check,
  add constraint subscriptions_plan_tier_check
  check (plan_tier = any (array[
    'free'::text,
    'hobby'::text,
    'basic'::text,
    'pro'::text,
    'max'::text,
    'max_15x'::text,
    'team'::text,
    'enterprise'::text
  ]));

update public.subscriptions as target
   set plan_tier = backup.old_value
  from public.plan_key_migration_0446_backup as backup
 where backup.table_name = 'subscriptions' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id;

update public.organizations as target
   set billing_plan_tier = backup.old_value
  from public.plan_key_migration_0446_backup as backup
 where backup.table_name = 'organizations' and backup.column_name = 'billing_plan_tier'
   and backup.row_id = target.id;

update public.waitlist as target
   set plan = backup.old_value
  from public.plan_key_migration_0446_backup as backup
 where backup.table_name = 'waitlist' and backup.column_name = 'plan'
   and backup.row_id = target.id;

update public.beta_invites as target
   set plan_tier = backup.old_value
  from public.plan_key_migration_0446_backup as backup
 where backup.table_name = 'beta_invites' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id;

update public.mobile_iap_transactions as target
   set plan_tier = backup.old_value
  from public.plan_key_migration_0446_backup as backup
 where backup.table_name = 'mobile_iap_transactions' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id;

alter table public.beta_invites alter column plan_tier set default 'hobby';

create or replace function public.claim_beta_invite(
  p_user_id text,
  p_invite_id uuid,
  p_plan_tier text default 'hobby'
)
returns json
language plpgsql
as $$
declare
  v_invite record;
  v_any_redemption record;
  v_existing_subscription record;
  v_redemption_id uuid;
  v_subscription_id uuid;
  v_plan_tier text;
  v_trial_days integer;
begin
  select * into v_invite
  from public.beta_invites
  where id = p_invite_id
  for update;

  if not found then
    return json_build_object('success', false, 'error', 'invite not found');
  end if;

  if not v_invite.is_active then
    return json_build_object('success', false, 'error', 'invite is not active');
  end if;

  if v_invite.expires_at is not null and v_invite.expires_at < now() then
    return json_build_object('success', false, 'error', 'invite has expired');
  end if;

  if v_invite.max_uses is not null and v_invite.current_uses >= v_invite.max_uses then
    return json_build_object('success', false, 'error', 'invite has reached maximum uses');
  end if;

  select id into v_any_redemption
  from public.beta_redemptions
  where user_id = p_user_id
  limit 1;

  if found then
    return json_build_object('success', false, 'error', 'you have already claimed an offer');
  end if;

  select id into v_existing_subscription
  from public.subscriptions
  where user_id = p_user_id
    and status in ('active', 'trialing', 'past_due')
    and plan_tier <> 'free'
  limit 1;

  if found then
    return json_build_object('success', false, 'error', 'you already have an active subscription');
  end if;

  v_plan_tier := coalesce(v_invite.plan_tier, p_plan_tier, 'hobby');
  v_trial_days := coalesce(v_invite.trial_days, 0);

  insert into public.beta_redemptions (invite_id, user_id)
  values (p_invite_id, p_user_id)
  returning id into v_redemption_id;

  update public.beta_invites
  set current_uses = current_uses + 1
  where id = p_invite_id;

  insert into public.subscriptions (
    user_id,
    plan_tier,
    status,
    current_period_start,
    current_period_end,
    stripe_coupon_id,
    updated_at
  ) values (
    p_user_id,
    v_plan_tier,
    'trialing',
    now(),
    now() + (v_trial_days || ' days')::interval,
    v_invite.stripe_coupon_id,
    now()
  )
  on conflict (user_id) do update set
    plan_tier = excluded.plan_tier,
    status = excluded.status,
    current_period_start = excluded.current_period_start,
    current_period_end = excluded.current_period_end,
    stripe_coupon_id = excluded.stripe_coupon_id,
    updated_at = now()
  returning id into v_subscription_id;

  return json_build_object(
    'success', true,
    'redemption_id', v_redemption_id,
    'subscription_id', v_subscription_id,
    'plan_tier', v_plan_tier,
    'trial_days', v_trial_days,
    'discount_percent', v_invite.discount_percent,
    'stripe_coupon_id', v_invite.stripe_coupon_id
  );
end;
$$;

drop table if exists public.plan_key_migration_0446_backup;

delete from public.schema_migrations where filename = '0442_canonical_plan_keys.sql';

commit;
