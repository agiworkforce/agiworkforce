-- =============================================================================
-- Migration 0465: record who a GitHub link's user is to the installation, and
-- hold GitHub's proof on the in-flight install
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : (S-F84) Disconnecting GitHub uninstalled the App at GitHub for the
--          whole account, whoever had linked it. A member who could only see
--          one repository could link an organization's installation and later
--          remove the App for everyone. (S-F85) The install callbacks named
--          the installation's account from an installation id taken from the
--          setup URL, which anyone can choose, before GitHub had proved the
--          authorizing user can reach it.
--
-- Shape  : github_installations gains installation_authority, one of
--          account_owner (the installation is on the linking user's own
--          account), org_admin (GitHub reported the linking user as an active
--          admin of the organization) or none. github_install_authorizations
--          gains the proof GitHub gave at the user-authorization callback: the
--          account's login and type, the repositories the user can reach, the
--          ones it can push to, and the same authority, with verified_at set
--          last. A check holds that a row with verified_at set carries every
--          part of the snapshot, so the pending and complete steps can answer
--          from the row alone.
--
-- Empty  : every existing link keeps a null authority, which reads as none: it
--          can be removed from AGI but never uninstalls the App at GitHub, and
--          a user who owns the account regains that by reconnecting. Install
--          rows in flight when this applies have no verified_at, so the new
--          build cannot finish them; they last ten minutes and the starter
--          begins again.
--
-- Access : unchanged, and no grant statement is needed. app_rls holds
--          table-wide SELECT, INSERT, UPDATE and DELETE on both tables (0037
--          default privileges), with no column-level grants, so the new
--          columns are covered and a column grant here would narrow nothing.
--          Both tables stay behind forced row level security:
--          github_installations_user_isolation (0171) and
--          github_install_authorizations_user_isolation (0343), each limiting
--          every command to the row's own user_id. No policy changes.
--
-- Depends: 0171_github_installations_row_level_security,
--          0343_github_install_app_return
-- =============================================================================

begin;

alter table public.github_installations
  add column if not exists installation_authority text;

alter table public.github_installations
  add constraint github_installations_installation_authority_check
    check (
      installation_authority is null
      or installation_authority in ('account_owner', 'org_admin', 'none')
    );

comment on column public.github_installations.installation_authority is
  'account_owner: the installation is on the linking GitHub user''s own account. org_admin: GitHub reported the linking user as an active admin of the organization. none, or NULL for a link made before this column: the user can see repositories under the installation but may not act for all of it, so a disconnect only unlinks and never uninstalls the App.';

alter table public.github_install_authorizations
  add column if not exists verified_account_login text,
  add column if not exists verified_account_type text,
  add column if not exists verified_repositories text[],
  add column if not exists verified_writable_repositories text[],
  add column if not exists verified_installation_authority text,
  add column if not exists verified_at timestamptz;

alter table public.github_install_authorizations
  add constraint github_install_authorizations_verified_account_type_check
    check (verified_account_type is null or verified_account_type in ('User', 'Organization')),
  add constraint github_install_authorizations_verified_authority_check
    check (
      verified_installation_authority is null
      or verified_installation_authority in ('account_owner', 'org_admin', 'none')
    ),
  add constraint github_install_authorizations_verified_snapshot_complete
    check (
      verified_at is null
      or (
        installation_id is not null
        and verified_account_login is not null
        and verified_account_type is not null
        and verified_repositories is not null
        and verified_writable_repositories is not null
        and verified_installation_authority is not null
      )
    );

comment on column public.github_install_authorizations.verified_at is
  'When GitHub proved, at the user-authorization callback, that the authorizing user can reach installation_id. Until it is set the install names no account and cannot be linked.';

commit;
