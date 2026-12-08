-- Reversal of 0469: staff roles, the test-account registry and the staff limits are removed.
--
-- WHAT THIS COSTS: every staff role grant and revocation, every test-account
-- registration, the stored staff limits and every per-day usage count are lost;
-- the audit events that recorded each change remain. After it, nobody but a
-- platform operator reaches an admin surface and the limits fall back to
-- nothing, so deploy a build that does not read these tables first, or every
-- staff request fails closed with a 404.

begin;

drop table if exists public.staff_limit_usage;
drop table if exists public.staff_limits;

drop index if exists public.test_accounts_one_active_entry_per_account;
drop table if exists public.test_accounts;

drop index if exists public.staff_roles_account_history;
drop index if exists public.staff_roles_one_active_role_per_account;
drop table if exists public.staff_roles;

delete from public.schema_migrations where filename = '0469_staff_roles.sql';

commit;
