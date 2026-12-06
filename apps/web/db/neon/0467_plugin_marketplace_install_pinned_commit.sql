-- =============================================================================
-- Migration 0467: an install from a user's own plugin marketplace is pinned to
-- the commit whose skills were scanned
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : skills of a plugin from a user-registered GitHub marketplace are
--          fetched from the source's branch every time they are loaded, so the
--          repository owner can change a skill after it was scanned and every
--          installer loads the new text (security finding S-F79). The install
--          now records the commit its skills were scanned at and a hash of the
--          scanned skill text, so the skills are fetched only at that commit
--          and refused when the fetched bytes do not match.
--
-- Shape  : plugin_marketplace_installations gains source_commit_sha (a full
--          40-character lowercase git commit SHA) and skills_content_hash (a
--          64-character lowercase SHA-256 hex digest). Both are nullable with
--          no default and no backfill: an install from the curated catalog
--          never sets them, and an install made before this migration stays
--          null until it is installed or updated again.
--
-- Access : unchanged, and no grant statement is needed. app_rls holds
--          table-wide SELECT, INSERT, UPDATE and DELETE (0159), with no
--          column-level grants, so the new columns are covered and a column
--          grant here would narrow nothing. The table stays behind forced row
--          level security: plugin_marketplace_installations_user_isolation
--          (0159) limits every command to the row's own user_id. No policy
--          changes.
--
-- Depends: 0159_plugin_marketplace_sources,
--          0232_plugin_package_signing_and_permission_review
-- =============================================================================

begin;

alter table public.plugin_marketplace_installations
  add column if not exists source_commit_sha text
    check (source_commit_sha is null or source_commit_sha ~ '^[0-9a-f]{40}$');

alter table public.plugin_marketplace_installations
  add column if not exists skills_content_hash text
    check (skills_content_hash is null or skills_content_hash ~ '^[0-9a-f]{64}$');

comment on column public.plugin_marketplace_installations.source_commit_sha is
  'For a plugin from a user-registered marketplace: the git commit its skills were scanned at. Skills are fetched only at this commit, never from the moving branch. Null for the curated catalog and for installs made before 0467.';

comment on column public.plugin_marketplace_installations.skills_content_hash is
  'SHA-256 hex of the skill text scanned at source_commit_sha. Skills fetched at that commit whose bytes do not hash to this value are refused before they are cached or loaded. Null for the curated catalog and for installs made before 0467.';

commit;
