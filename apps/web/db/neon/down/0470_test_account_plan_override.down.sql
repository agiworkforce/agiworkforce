-- Reversal of 0470: the plan override on test accounts is removed.
--
-- WHAT THIS COSTS: every test account's stored plan override and who set it are
-- lost; the registry entries and the audit events that recorded each change
-- remain. Every test account is served by its own billing again at once. The
-- entitlement owner reads a missing column as no override, so a build that
-- still reads it keeps working.

begin;

alter table public.test_accounts
  drop constraint if exists test_accounts_override_has_expiry;

alter table public.test_accounts
  drop column if exists override_expires_at,
  drop column if exists override_updated_by,
  drop column if exists override_updated_at,
  drop column if exists plan_override;

delete from public.schema_migrations where filename = '0470_test_account_plan_override.sql';

commit;
