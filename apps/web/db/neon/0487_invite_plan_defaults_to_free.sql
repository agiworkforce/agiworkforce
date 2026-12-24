-- =============================================================================
-- Migration 0487: an invite that names no plan gives Free
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : The Basic plan was removed from the product on 2026-12-24
--          (D-2026-12-24-05). Two defaults from 0442 still wrote `basic`: the
--          default of beta_invites.plan_tier and the plan claim_beta_invite
--          falls back to. A forgotten value must give less access, never a paid
--          plan, so both fall back to Free.
--
-- What   : beta_invites.plan_tier defaults to 'free'. claim_beta_invite is
--          restated whole; only its plan default changes, and an invite stored
--          with the removed `basic` key grants Free.
--
-- Rows   : None is changed. subscriptions_plan_tier_check (0474) still accepts
--          `basic`, so a row written before the removal stays valid; every
--          reader takes it as Free (renamed-plan-keys.ts).
--
-- Access : Unchanged. `create or replace` keeps the function's grants.
--
-- Depends: 0442 (claim_beta_invite, the default)
-- =============================================================================

begin;

alter table public.beta_invites alter column plan_tier set default 'free';

create or replace function public.claim_beta_invite(
  p_user_id text,
  p_invite_id uuid,
  p_plan_tier text default 'free'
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

  v_plan_tier := coalesce(v_invite.plan_tier, p_plan_tier, 'free');
  if v_plan_tier = 'basic' then
    v_plan_tier := 'free';
  end if;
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

commit;
