-- Reversal of 0467: an install from a user's own plugin marketplace no longer
-- records the commit and the hash of the skills that were scanned.
--
-- WHAT THIS COSTS: every recorded pin is lost. Reapplying 0467 leaves those
-- installs null, so they are pinned again only when installed or updated again.
--
-- ROLLBACK ORDER matters. A build that reads or writes these columns fails
-- against a schema without them, so every marketplace install and skill load
-- errors until that build is rolled back. Roll the deployment back first, then
-- run this. Rolling the code back also reopens S-F79: skills from a
-- user-registered marketplace follow the source's branch, so its owner can
-- change them after they were scanned.

begin;

alter table public.plugin_marketplace_installations
  drop column if exists skills_content_hash,
  drop column if exists source_commit_sha;

delete from public.schema_migrations
 where filename = '0467_plugin_marketplace_install_pinned_commit.sql';

commit;
