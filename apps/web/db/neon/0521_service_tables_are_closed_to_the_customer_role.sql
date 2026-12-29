-- =============================================================================
-- Migration 0521: tables only the service uses are closed to the customer role
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : the default grants of 0037 give app_rls every right on each new
--          table. These have no row-level security, so nothing limited what a
--          statement run for a customer could read or change in them.
--
-- What   : app_rls loses every right on them. Each was traced to its readers:
--          connector registration, the GitHub and Stripe webhooks, billing
--          retention, the cost reconciliation, the object backup, the version
--          and health checks, the release downloads and account erasure, all on
--          the service connection, which owns the tables and is not affected.
--          Tables a signed-in person's own request reaches are not in here.
--          The view bookmarked_messages (0022) goes too: it reads as its owner,
--          so the policies of the tables under it do not apply, and no code
--          uses it.
--
-- Depends: 0037 (app_rls and its default grants)
-- Order  : before or after the code; no build depends on it.
-- Reverse: down/0521_service_tables_are_closed_to_the_customer_role.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

revoke all on public.account_lockout_attempts from app_rls;
revoke all on public.github_pr_review_attempts from app_rls;
revoke all on public.github_webhook_deliveries from app_rls;
revoke all on public.mcp_oauth_clients from app_rls;
revoke all on public.object_backup_replicas from app_rls;
revoke all on public.processed_stripe_events from app_rls;
revoke all on public.provider_cost_reconciliation_days from app_rls;
revoke all on public.release_channels from app_rls;
revoke all on public.release_downloads from app_rls;
revoke all on public.releases from app_rls;
revoke all on public.schema_migrations from app_rls;
revoke all on public.bookmarked_messages from app_rls;

commit;
