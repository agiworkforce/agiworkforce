-- =============================================================================
-- Migration 0522: the privacy notice an account was shown is kept with its terms
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : the sentence that records an acceptance of the terms links the
--          Privacy Policy too, but only the terms version was stored. Nothing
--          could show which notice a person had in front of them, which India's
--          DPDP Act, section 6(10), asks for from 2027-05-13.
--
-- What   : one nullable column on profiles, written together with the terms
--          acceptance, so terms_accepted_at and terms_accepted_surface say when
--          and where the notice was shown. It is a record that the notice was
--          shown, not a consent: consents stay in consent_records. As with 0102,
--          only the latest acceptance survives. NULL for every account that
--          accepted before this migration, which is the truth about them.
--
-- Depends: 0102 (the terms columns)
-- Order  : before the code; the code writes the column on every acceptance.
-- Reverse: down/0522_privacy_notice_shown_at_acceptance.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

alter table public.profiles
  add column if not exists privacy_notice_version text;

comment on column public.profiles.privacy_notice_version is
  'Revision date of the Privacy Policy linked when terms_version was accepted, matching POLICY_LAST_UPDATED.privacy. Shown, not consented to. NULL means no record.';

commit;
