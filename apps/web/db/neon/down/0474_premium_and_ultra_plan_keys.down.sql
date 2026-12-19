-- Reversal of 0474: every stored plan key goes back to its old spelling.
--
-- WHAT THIS COSTS: rows written under the new keys after 0474 are renamed to
-- the old subscriptions keys too, so deploy the build from before the rename
-- first. No row is deleted.

begin;

set local row_security = off;

update public.subscriptions as target
   set plan_tier = backup.old_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'subscriptions' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id::text;

update public.organizations as target
   set billing_plan_tier = backup.old_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'organizations' and backup.column_name = 'billing_plan_tier'
   and backup.row_id = target.id::text;

update public.waitlist as target
   set plan = backup.old_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'waitlist' and backup.column_name = 'plan'
   and backup.row_id = target.id::text;

update public.beta_invites as target
   set plan_tier = backup.old_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'beta_invites' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id::text;

update public.mobile_iap_transactions as target
   set plan_tier = backup.old_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'mobile_iap_transactions' and backup.column_name = 'plan_tier'
   and backup.row_id = target.id::text;

update public.mobile_iap_transactions as target
   set product_key = backup.old_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'mobile_iap_transactions' and backup.column_name = 'product_key'
   and backup.row_id = target.id::text;

update public.test_accounts as target
   set plan_override = backup.old_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'test_accounts' and backup.column_name = 'plan_override'
   and backup.row_id = target.id::text;

update public.usage_limit_promotions as target
   set plans = backup.old_value::text[]
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'usage_limit_promotions' and backup.column_name = 'plans'
   and backup.row_id = target.id;

update public.managed_usage_plan_breakers as target
   set plan_tier = backup.old_value
  from public.plan_key_migration_0474_backup as backup
 where backup.table_name = 'managed_usage_plan_breakers' and backup.column_name = 'plan_tier'
   and backup.new_value = target.plan_tier;

update public.subscriptions set plan_tier = 'pro' where plan_tier = 'premium';
update public.subscriptions set plan_tier = 'max_15x' where plan_tier = 'ultra';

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

drop table if exists public.plan_key_migration_0474_backup;

delete from public.schema_migrations where filename = '0474_premium_and_ultra_plan_keys.sql';

commit;
