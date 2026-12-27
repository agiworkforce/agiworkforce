-- Reverses 0505: puts back the checks of 0220 and 0338, which Postgres cannot
-- evaluate, so no workspace key and no passkey can be saved again.
--
-- This refuses to run while either table holds a row. Under the old checks a
-- saved key could not be rotated or revoked, and a person who signs in with a
-- passkey would be locked out, because each of those writes to the row.

begin;

do $$
begin
  if exists (select 1 from public.organization_encryption_keys)
     or exists (select 1 from public.account_security_credentials) then
    raise exception 'Cannot reverse 0505: workspace keys or passkeys are saved, and the checks it replaced would refuse every change to them.';
  end if;
end $$;

alter table public.organization_encryption_keys
  drop constraint organization_encryption_keys_wrapped_data_key_check,
  add constraint organization_encryption_keys_wrapped_data_key_check check (
    wrapped_data_key ~ '^[A-Za-z0-9+/=_-]{1,8192}$'
  );

alter table public.account_security_credentials
  drop constraint account_security_credentials_credential_id_check,
  add constraint account_security_credentials_credential_id_check check (
    credential_id ~ '^[A-Za-z0-9_-]{16,1400}$'
  ),
  drop constraint account_security_credentials_public_key_check,
  add constraint account_security_credentials_public_key_check check (
    public_key ~ '^[A-Za-z0-9_-]{16,4096}$'
  );

delete from public.schema_migrations where filename = '0505_saved_keys_pass_their_checks.sql';

commit;
