-- =============================================================================
-- Migration 0530: a disconnected connector remembers whether what it sent is gone
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : disconnecting a Google connector erased its tokens and kept what it
--          had returned in chats and runs. Google's Workspace AI Tools Addendum,
--          clause 2(d), does not allow that from 2027-02-01
--          (CONNECTOR-GOOGLE-DATA-KEPT-AFTER-DISCONNECT-01). The removal starts
--          with the disconnect; a turn that was still running can write a result
--          after it, so a daily pass looks again and has to know what is left.
--
-- Shape  : connector_oauth_grants.results_erased_at, null until that pass found
--          nothing more to remove for a revoked grant. Every disconnect clears it.
--
-- Rows   : a nullable column with no default does not rewrite the table. Google
--          connections ended before this file have no value either, so the daily
--          pass removes what they left as well.
--
-- Locks  : one short lock on connector_oauth_grants, and an index over its
--          revoked rows, one per ended connection.
--
-- Access : the table's own grants and row policies cover the column.
--
-- Order  : before the build that writes the column.
-- Depends: 0097 (connector_oauth_grants)
-- Reverse: down/0530_disconnected_connector_results.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

alter table public.connector_oauth_grants
  add column if not exists results_erased_at timestamptz;

comment on column public.connector_oauth_grants.results_erased_at is
  'When the daily pass found nothing left of what this ended Google connection had returned. Null while it is connected or due.';

create index if not exists connector_oauth_grants_results_due_idx
  on public.connector_oauth_grants (revoked_at desc)
  where revoked_at is not null and results_erased_at is null;

commit;
