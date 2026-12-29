-- Reversal of 0519: the customer role has every right on the cost ledger again.
--
-- WHAT THIS COSTS: no row. The customer role can again read and change the cost
-- rows of every account.
--
-- ROLLBACK ORDER: either order works. No build depends on these policies.

begin;
set local lock_timeout = '5s';

drop policy if exists provider_cost_events_own_read on public.provider_cost_events;
drop policy if exists provider_cost_events_own_insert on public.provider_cost_events;
alter table public.provider_cost_events disable row level security;
grant select, insert, update, delete on public.provider_cost_events to app_rls;

grant select, insert, update, delete on public.cogs_adjustments to app_rls;

delete from public.schema_migrations
 where filename = '0519_cost_ledger_rows_are_read_by_their_own_account.sql';

commit;
