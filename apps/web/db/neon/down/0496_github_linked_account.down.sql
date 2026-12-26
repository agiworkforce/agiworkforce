-- Reversal of 0496: a GitHub link no longer names the GitHub account that made it.
--
-- WHAT THIS COSTS: the recorded account of every link. Reapplying 0496 leaves
-- those links without one, so their owners are asked to reconnect GitHub before
-- a private repository or a write works again.
--
-- ROLLBACK ORDER matters. A build that reads or writes these columns fails
-- against a schema without them, so roll the deployment back first, then run
-- this. Rolling the code back also reopens the defect: someone removed from a
-- GitHub organization or repository keeps the access recorded when they linked.

begin;

alter table public.github_install_authorizations
  drop column if exists verified_github_login,
  drop column if exists verified_github_user_id;

alter table public.github_installations
  drop column if exists linked_github_login,
  drop column if exists linked_github_user_id;

delete from public.schema_migrations
 where filename = '0496_github_linked_account.sql';

commit;
