-- =============================================================================
-- Migration 0503: workspace keys and passkeys can be saved
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : 0220 checks a wrapped workspace key, and 0338 a passkey's id and its
--          public key, with a pattern that repeats up to 8192, 1400 and 4096
--          times. Postgres allows a repetition count of at most 255 and reads
--          the pattern only when a row is written, so the tables were created
--          and every insert into them then failed with "invalid repetition
--          count(s)". No workspace could enrol its own key, and nobody could
--          register a passkey for Advanced Account Security.
--
-- What   : each check keeps its name, its characters and its limits, and now
--          tests the characters and the length apart.
--
-- Rows   : none to change. The old checks refused every value, so both tables
--          are empty wherever they were in force. A row put there without them
--          that breaks the new ones stops this migration, which then changes
--          nothing.
--
-- Access : unchanged. No grant, policy or function is touched.
--
-- Depends: 0220 (organization_encryption_keys), 0338
--          (account_security_credentials)
-- Reverse: down/0503_saved_keys_pass_their_checks.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

alter table public.organization_encryption_keys
  drop constraint organization_encryption_keys_wrapped_data_key_check,
  add constraint organization_encryption_keys_wrapped_data_key_check check (
    wrapped_data_key ~ '^[A-Za-z0-9+/=_-]+$' and char_length(wrapped_data_key) <= 8192
  );

alter table public.account_security_credentials
  drop constraint account_security_credentials_credential_id_check,
  add constraint account_security_credentials_credential_id_check check (
    credential_id ~ '^[A-Za-z0-9_-]+$' and char_length(credential_id) between 16 and 1400
  ),
  drop constraint account_security_credentials_public_key_check,
  add constraint account_security_credentials_public_key_check check (
    public_key ~ '^[A-Za-z0-9_-]+$' and char_length(public_key) between 16 and 4096
  );

commit;
