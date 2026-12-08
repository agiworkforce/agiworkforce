-- =============================================================================
-- Migration 0471: the plan override a registered test account may carry
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--                   Another branch may take 0471; renumber at merge.
--
-- Why    : D-2026-12-08-07 (docs/decisions/2026-12-08-staff-console-roles.md).
--          The CEO and Engineering need to try a test account on any paid plan
--          without a payment, a Stripe record or a hand-written subscriptions
--          row. The registry from 0470 is the only place such an override may
--          land.
--
-- Shape  : expand only. plan_override is the plan the account is served as,
--          or null for none. Which plans are allowed is the billing catalog's
--          answer, checked by the web app on every write and every read, so
--          no plan name is written into this table. override_updated_at and
--          override_updated_by say who set the current value and when; the
--          full before-and-after history is in security_audit_logs.
--
-- Read   : the entitlement owner (apps/web/lib/services/entitlement-resolution.ts)
--          reads the override on every resolution, and applies it only while
--          the entry is not removed, the override has not expired (every
--          override carries an expiry, D-2026-12-08-13), the account's own
--          billing is free of charge with no payment-provider record, no seat
--          entitles it and it has bought nothing. Removing the entry ends the override at once,
--          because the read requires removed_at is null; nothing is copied
--          into subscriptions or the credit ledger.
--
-- Access : unchanged from 0470: service connection only, app_rls holds nothing.
--
-- Depends: 0470 (test_accounts)
-- =============================================================================

begin;

alter table public.test_accounts
  add column if not exists plan_override text
    check (plan_override is null or plan_override ~ '^[a-z][a-z0-9_]{0,31}$'),
  add column if not exists override_updated_at timestamptz,
  add column if not exists override_updated_by text
    check (override_updated_by is null or char_length(override_updated_by) between 1 and 255),
  add column if not exists override_expires_at timestamptz;

-- An override always ends: one with no expiry is not served. The length is the
-- staff limit test_account_override_days (0470), applied by the web app when it
-- is set, so a change of the limit never rewrites an override already granted.
alter table public.test_accounts
  drop constraint if exists test_accounts_override_has_expiry;
alter table public.test_accounts
  add constraint test_accounts_override_has_expiry
  check (plan_override is null or override_expires_at is not null);

comment on column public.test_accounts.plan_override is
  'The plan this test account is served as while the entry is active, or null. Allowed plans come from the billing catalog in the web app, never from this table.';
comment on column public.test_accounts.override_expires_at is
  'When plan_override stops being served. The entitlement owner ignores an override whose expiry is missing or past, on the database clock.';
comment on column public.test_accounts.override_updated_by is
  'Who last set or cleared plan_override. No foreign key: the record outlives the actor''s account.';

commit;
