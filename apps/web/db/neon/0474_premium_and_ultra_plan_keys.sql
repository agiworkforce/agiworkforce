-- =============================================================================
-- Migration 0474: Premium and Ultra are stored under the names they are sold as
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : The owner named the plans Free, Basic, Premium, Max and Ultra on
--          2026-12-12. The catalog keys follow (billing-catalog.ts), so the
--          plan sold as Premium is `premium` (was `pro`) and the plan sold as
--          Ultra is `ultra` (was `max_15x`).
--
-- What   : Rewrites both old keys in every column that stores a plan key:
--          subscriptions.plan_tier, organizations.billing_plan_tier,
--          waitlist.plan, beta_invites.plan_tier,
--          mobile_iap_transactions.plan_tier and product_key,
--          test_accounts.plan_override, usage_limit_promotions.plans and
--          managed_usage_plan_breakers.plan_tier. Every changed value is
--          recorded first in plan_key_migration_0474_backup, so the reversal
--          restores each row. No row, amount, credit or ledger entry is
--          removed or re-priced.
--
-- Order  : Apply, then deploy. subscriptions_plan_tier_check accepts both
--          spellings, so the previous deployment can still write between the
--          two steps; the new code reads an old key as the plan it became
--          (renamed-plan-keys.ts). The previous deployment cannot read a
--          rewritten row, so do not leave a long gap.
--
-- Untouched: ad_turn_facts and the per-day breaker tables record what a plan
--          was called when the event happened.
--
-- Rows   : Every rewritten table enforces row-level security, so the
--          migration turns it off for its own transaction. A runner without
--          BYPASSRLS then fails with an error instead of rewriting only the
--          rows its session can see.
-- =============================================================================

begin;

set local row_security = off;

create table if not exists public.plan_key_migration_0474_backup (
  table_name text not null,
  column_name text not null,
  row_id text not null,
  old_value text not null,
  new_value text not null,
  migrated_at timestamptz not null default now(),
  primary key (table_name, column_name, row_id)
);

comment on table public.plan_key_migration_0474_backup is
  'The plan key each row held before migration 0474 rewrote it; read by its reversal only.';

alter table public.plan_key_migration_0474_backup enable row level security;
revoke all on public.plan_key_migration_0474_backup from public, app_rls;

alter table public.subscriptions
  drop constraint if exists subscriptions_plan_tier_check,
  add constraint subscriptions_plan_tier_check
  check (plan_tier = any (array[
    'free'::text,
    'basic'::text,
    'premium'::text,
    'max'::text,
    'ultra'::text,
    'team'::text,
    'enterprise'::text,
    'pro'::text,
    'max_15x'::text
  ]));

insert into public.plan_key_migration_0474_backup
  (table_name, column_name, row_id, old_value, new_value)
select stored.table_name, stored.column_name, stored.row_id, stored.old_value, renamed.new_value
  from (
    select 'subscriptions' as table_name, 'plan_tier' as column_name, id::text as row_id,
           plan_tier as old_value
      from public.subscriptions
    union all
    select 'organizations', 'billing_plan_tier', id::text, billing_plan_tier
      from public.organizations
    union all
    select 'waitlist', 'plan', id::text, plan from public.waitlist
    union all
    select 'beta_invites', 'plan_tier', id::text, plan_tier from public.beta_invites
    union all
    select 'mobile_iap_transactions', 'plan_tier', id::text, plan_tier
      from public.mobile_iap_transactions
    union all
    select 'test_accounts', 'plan_override', id::text, plan_override from public.test_accounts
  ) as stored
  join (values ('pro', 'premium'), ('max_15x', 'ultra')) as renamed (old_key, new_value)
    on lower(btrim(stored.old_value)) = renamed.old_key
on conflict do nothing;

insert into public.plan_key_migration_0474_backup
  (table_name, column_name, row_id, old_value, new_value)
select 'mobile_iap_transactions', 'product_key', stored.id::text, stored.product_key,
       renamed.new_value
  from public.mobile_iap_transactions as stored
  join (values
    ('subscription_pro_monthly', 'subscription_premium_monthly'),
    ('subscription_max_15x_monthly', 'subscription_ultra_monthly')
  ) as renamed (old_key, new_value)
    on stored.product_key = renamed.old_key
on conflict do nothing;

update public.subscriptions as target
   set plan_tier = backup.new_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'subscriptions' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id::text;

update public.organizations as target
   set billing_plan_tier = backup.new_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'organizations' and backup.column_name = 'billing_plan_tier'
   and backup.row_id = target.id::text;

update public.waitlist as target
   set plan = backup.new_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'waitlist' and backup.column_name = 'plan'
   and backup.row_id = target.id::text;

update public.beta_invites as target
   set plan_tier = backup.new_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'beta_invites' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id::text;

update public.mobile_iap_transactions as target
   set plan_tier = backup.new_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'mobile_iap_transactions' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id::text;

update public.mobile_iap_transactions as target
   set product_key = backup.new_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'mobile_iap_transactions' and backup.column_name = 'product_key'
   and backup.row_id = target.id::text;

update public.test_accounts as target
   set plan_override = backup.new_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'test_accounts' and backup.column_name = 'plan_override'
   and backup.row_id = target.id::text;

insert into public.plan_key_migration_0474_backup
  (table_name, column_name, row_id, old_value, new_value)
select 'usage_limit_promotions', 'plans', id, plans::text,
       array_replace(array_replace(plans, 'pro', 'premium'), 'max_15x', 'ultra')::text
  from public.usage_limit_promotions
 where plans && array['pro', 'max_15x']::text[]
on conflict do nothing;

update public.usage_limit_promotions as target
   set plans = backup.new_value::text[]
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'usage_limit_promotions' and backup.column_name = 'plans'
   and backup.row_id = target.id;

insert into public.plan_key_migration_0474_backup
  (table_name, column_name, row_id, old_value, new_value)
select 'managed_usage_plan_breakers', 'plan_tier', renamed.new_value, stored.plan_tier,
       renamed.new_value
  from public.managed_usage_plan_breakers as stored
  join (values ('pro', 'premium'), ('max_15x', 'ultra')) as renamed (old_key, new_value)
    on stored.plan_tier = renamed.old_key
 where not exists (
   select 1 from public.managed_usage_plan_breakers as taken
    where taken.plan_tier = renamed.new_value
 )
on conflict do nothing;

update public.managed_usage_plan_breakers as target
   set plan_tier = backup.new_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'managed_usage_plan_breakers' and backup.column_name = 'plan_tier'
   and backup.old_value = target.plan_tier;

commit;
