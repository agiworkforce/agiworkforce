-- Reversal of 0518: an ended Google connection forgets whether what it sent is gone.
--
-- WHAT THIS COSTS: only that note. Results that were removed stay removed, and
-- nothing removes what is left of a connection until the column is back.
--
-- ROLLBACK ORDER: roll the web build back first. The current one writes the column
-- on every disconnect.

begin;
set local lock_timeout = '5s';

drop index if exists public.connector_oauth_grants_results_due_idx;

alter table public.connector_oauth_grants drop column if exists results_erased_at;

delete from public.schema_migrations
 where filename = '0518_disconnected_connector_results.sql';

commit;
