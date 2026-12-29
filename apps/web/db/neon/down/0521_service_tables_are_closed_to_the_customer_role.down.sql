-- Reversal of 0521: the customer role has every right on the service tables again.
--
-- WHAT THIS COSTS: no row. A statement run for a customer could again read and
-- change these tables whole.
--
-- ROLLBACK ORDER: either order works. No build depends on the narrower rights.

begin;
set local lock_timeout = '5s';

grant select, insert, update, delete on public.account_lockout_attempts to app_rls;
grant select, insert, update, delete on public.github_pr_review_attempts to app_rls;
grant select, insert, update, delete on public.github_webhook_deliveries to app_rls;
grant select, insert, update, delete on public.mcp_oauth_clients to app_rls;
grant select, insert, update, delete on public.object_backup_replicas to app_rls;
grant select, insert, update, delete on public.processed_stripe_events to app_rls;
grant select, insert, update, delete on public.provider_cost_reconciliation_days to app_rls;
grant select, insert, update, delete on public.release_channels to app_rls;
grant select, insert, update, delete on public.release_downloads to app_rls;
grant select, insert, update, delete on public.releases to app_rls;
grant select, insert, update, delete on public.schema_migrations to app_rls;
grant select, insert, update, delete on public.bookmarked_messages to app_rls;

delete from public.schema_migrations
 where filename = '0521_service_tables_are_closed_to_the_customer_role.sql';

commit;
