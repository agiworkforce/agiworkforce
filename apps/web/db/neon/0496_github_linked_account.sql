-- =============================================================================
-- Migration 0496: a GitHub link names the GitHub account that made it
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : a link stores the repositories its GitHub account could read and
--          push to on the day it was made, and every later use trusted that
--          list. Someone removed from an organization or a repository kept the
--          access recorded for them, because the App's token acts as the
--          installation and GitHub cannot refuse it on their behalf. To ask
--          GitHub about that person again, the link has to say who they are.
--
-- What   : github_installations gains the linking account's GitHub user id and
--          login, and github_install_authorizations carries both from the
--          user-authorization callback to the link. The id is what identifies
--          the account: a login can be given up and taken by someone else.
--
-- Empty  : existing links and installs in flight keep nulls. A link without
--          the account still reads public repositories; private ones, and any
--          write, ask the person to reconnect GitHub. Only a link whose
--          installation_authority is account_owner needs no question and is not
--          affected. A link made before 0466 has no authority recorded, so it
--          asks for a reconnect on a personal account too.
--
-- Access : unchanged. app_rls holds table-wide privileges on both tables with
--          no column grants (0037), and both stay behind their forced
--          row-level security policies (0171, 0343).
--
-- Depends: 0466_github_installation_authority_and_verified_snapshot
-- Reverse: down/0496_github_linked_account.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

alter table public.github_installations
  add column if not exists linked_github_user_id bigint,
  add column if not exists linked_github_login text;

comment on column public.github_installations.linked_github_user_id is
  'The GitHub user id of the account that authorized this link. Its standing on a repository is read from GitHub before the repository is used. NULL for a link made before this column.';

alter table public.github_install_authorizations
  add column if not exists verified_github_user_id bigint,
  add column if not exists verified_github_login text;

commit;
