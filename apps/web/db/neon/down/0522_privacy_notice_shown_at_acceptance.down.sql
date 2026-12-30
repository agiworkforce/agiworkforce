-- Reverses 0522_privacy_notice_shown_at_acceptance.sql.
--
-- DESTROYS EVIDENCE. The column is the only record of which Privacy Policy an
-- account was shown, and it cannot be rebuilt. Take the code back first: it
-- writes the column on every acceptance.
--
-- Export before running if any version has been recorded:
--   \copy (select id, privacy_notice_version, terms_accepted_at, terms_accepted_surface from public.profiles where privacy_notice_version is not null) to 'privacy-notices.csv' csv header

begin;
set local lock_timeout = '5s';

alter table public.profiles
  drop column if exists privacy_notice_version;

delete from public.schema_migrations where filename = '0522_privacy_notice_shown_at_acceptance.sql';

commit;
