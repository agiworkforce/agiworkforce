-- Reversal of 0465: a GitHub link no longer records the linking user's
-- authority over the installation, and an in-flight install no longer holds
-- GitHub's proof.
--
-- WHAT THIS COSTS: the recorded authority of every link and the snapshots on
-- in-flight installs (they last ten minutes). Reapplying 0465 leaves every
-- existing link with a null authority, which reads as none, so no link can
-- uninstall the App at GitHub until its user reconnects GitHub.
--
-- ROLLBACK ORDER matters. A build that reads or writes these columns fails
-- against a schema without them, so every GitHub link and install step errors
-- until that build is rolled back. Roll the deployment back first, then run
-- this. Rolling the code back also reopens S-F84 (a disconnect by any linked
-- user uninstalls the App for the whole account) and S-F85 (the install
-- callbacks name an account before GitHub has proved the user can reach it).

begin;

alter table public.github_install_authorizations
  drop constraint if exists github_install_authorizations_verified_snapshot_complete,
  drop constraint if exists github_install_authorizations_verified_authority_check,
  drop constraint if exists github_install_authorizations_verified_account_type_check;

alter table public.github_install_authorizations
  drop column if exists verified_at,
  drop column if exists verified_installation_authority,
  drop column if exists verified_writable_repositories,
  drop column if exists verified_repositories,
  drop column if exists verified_account_type,
  drop column if exists verified_account_login;

alter table public.github_installations
  drop constraint if exists github_installations_installation_authority_check;

alter table public.github_installations
  drop column if exists installation_authority;

delete from public.schema_migrations
 where filename = '0465_github_installation_authority_and_verified_snapshot.sql';

commit;
