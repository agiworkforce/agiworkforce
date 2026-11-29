-- =============================================================================
-- Migration 0446: every stored plan key is a billing catalog key
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : The owner retired every old plan spelling on 2026-11-29. A retired
--          spelling read by a client or a router that did not know it fell to
--          Free, which is how pro_plus came to be served as Free. The catalog's
--          own keys (packages/contracts/types/src/billing-catalog.ts) are now
--          the only plan keys, and parseBillingPlanTier no longer folds any
--          spelling into a plan, so every stored one is rewritten here.
--
-- What   : Rewrites the retired spellings in each column that stores a plan
--          key: subscriptions.plan_tier, organizations.billing_plan_tier,
--          waitlist.plan, beta_invites.plan_tier and
--          mobile_iap_transactions.plan_tier.
--            hobby                         -> basic
--            pro_plus, pro+                -> max   (pro_plus billed as Max)
--            max-15x, max15x, max_20x,
--            max-20x                       -> max_15x (the plan sold as Ultra)
--          Case and surrounding space are folded the same way. max_plus and
--          max+ are not rewritten: no catalog ever said whether they were Max
--          or Ultra, and guessing could grant or withhold a plan. A row still
--          holding one is refused loudly by the application until a person
--          reconciles it.
--          Every value changed is recorded first in
--          plan_key_migration_0446_backup, so the reversal restores each row
--          exactly. Nothing is deleted: no row, amount, credit or ledger entry
--          is removed or re-priced; only the plan label is rewritten.
--          subscriptions_plan_tier_check stops accepting 'hobby', the
--          beta_invites.plan_tier default becomes 'basic', and
--          claim_beta_invite defaults to 'basic' instead of 'hobby'.
--
-- Ledgers: credit_transactions and token_credits are append-only for owners
--          and store no plan key; they are not touched.
-- Rows   : Every rewritten table enforces row-level security, so the
--          migration turns it off for its own transaction. A runner without
--          BYPASSRLS then fails with an error instead of rewriting only the
--          rows its session can see.
-- =============================================================================

begin;

set local row_security = off;

create table if not exists public.plan_key_migration_0446_backup (
  table_name text not null,
  column_name text not null,
  row_id uuid not null,
  old_value text not null,
  new_value text not null,
  migrated_at timestamptz not null default now(),
  primary key (table_name, column_name, row_id)
);

comment on table public.plan_key_migration_0446_backup is
  'The plan key each row held before migration 0446 rewrote it; read by its reversal only.';

alter table public.plan_key_migration_0446_backup enable row level security;
revoke all on public.plan_key_migration_0446_backup from public, app_rls;

insert into public.plan_key_migration_0446_backup
  (table_name, column_name, row_id, old_value, new_value)
select stored.table_name, stored.column_name, stored.row_id, stored.old_value, retired.new_value
  from (
    select 'subscriptions' as table_name, 'plan_tier' as column_name, id as row_id,
           plan_tier as old_value
      from public.subscriptions
    union all
    select 'organizations', 'billing_plan_tier', id, billing_plan_tier from public.organizations
    union all
    select 'waitlist', 'plan', id, plan from public.waitlist
    union all
    select 'beta_invites', 'plan_tier', id, plan_tier from public.beta_invites
    union all
    select 'mobile_iap_transactions', 'plan_tier', id, plan_tier
      from public.mobile_iap_transactions
  ) as stored
  join (values
    ('hobby', 'basic'),
    ('pro_plus', 'max'),
    ('pro+', 'max'),
    ('max-15x', 'max_15x'),
    ('max15x', 'max_15x'),
    ('max_20x', 'max_15x'),
    ('max-20x', 'max_15x')
  ) as retired (spelling, new_value)
    on lower(btrim(stored.old_value)) = retired.spelling
on conflict do nothing;

update public.subscriptions as target
   set plan_tier = backup.new_value
  from public.plan_key_migration_0446_backup as backup
 where backup.table_name = 'subscriptions' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id;

update public.organizations as target
   set billing_plan_tier = backup.new_value
  from public.plan_key_migration_0446_backup as backup
 where backup.table_name = 'organizations' and backup.column_name = 'billing_plan_tier'
   and backup.row_id = target.id;

update public.waitlist as target
   set plan = backup.new_value
  from public.plan_key_migration_0446_backup as backup
 where backup.table_name = 'waitlist' and backup.column_name = 'plan'
   and backup.row_id = target.id;

update public.beta_invites as target
   set plan_tier = backup.new_value
  from public.plan_key_migration_0446_backup as backup
 where backup.table_name = 'beta_invites' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id;

update public.mobile_iap_transactions as target
   set plan_tier = backup.new_value
  from public.plan_key_migration_0446_backup as backup
 where backup.table_name = 'mobile_iap_transactions' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id;

alter table public.subscriptions
  drop constraint if exists subscriptions_plan_tier_check,
  add constraint subscriptions_plan_tier_check
  check (plan_tier = any (array[
    'free'::text,
    'basic'::text,
    'pro'::text,
    'max'::text,
    'max_15x'::text,
    'team'::text,
    'enterprise'::text
  ]));

alter table public.beta_invites alter column plan_tier set default 'basic';

-- claim_beta_invite is restated whole: only its plan default changes, from 'hobby' to 'basic'.
create or replace function public.claim_beta_invite(
  p_user_id text,
  p_invite_id uuid,
  p_plan_tier text default 'basic'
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

  v_plan_tier := coalesce(v_invite.plan_tier, p_plan_tier, 'basic');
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
