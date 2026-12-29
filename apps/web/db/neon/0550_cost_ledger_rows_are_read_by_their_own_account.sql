-- =============================================================================
-- Migration 0550: the customer role sees only its own rows of the cost ledger
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : provider_cost_events and cogs_adjustments (0127) have no row-level
--          security, and the default grants of 0037 give app_rls every right on
--          them, so a statement run for one account could read or change the
--          cost rows of all.
--
-- What   : provider_cost_events gets row-level security: app_rls may read and add
--          the rows of the account it acts for, which free dictation, live
--          voice and the search allowance do, and may no longer change or
--          remove any. cogs_adjustments is closed to app_rls: only store and
--          billing jobs write it. The service connection owns both tables and is
--          not affected, so the summaries, the reconciliation and account
--          erasure keep reading every row.
--
-- Depends: 0127 (the tables), 0037 (current_app_user_id, app_rls)
-- Order  : before or after the code; no build depends on it.
-- Reverse: down/0550_cost_ledger_rows_are_read_by_their_own_account.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

revoke all on public.provider_cost_events from app_rls;
grant select, insert on public.provider_cost_events to app_rls;
alter table public.provider_cost_events enable row level security;

drop policy if exists provider_cost_events_own_read on public.provider_cost_events;
create policy provider_cost_events_own_read
  on public.provider_cost_events
  for select to app_rls
  using (user_id = (select public.current_app_user_id()));

drop policy if exists provider_cost_events_own_insert on public.provider_cost_events;
create policy provider_cost_events_own_insert
  on public.provider_cost_events
  for insert to app_rls
  with check (user_id = (select public.current_app_user_id()));

revoke all on public.cogs_adjustments from app_rls;

commit;
