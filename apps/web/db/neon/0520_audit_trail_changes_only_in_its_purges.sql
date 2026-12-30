-- =============================================================================
-- Migration 0520: the audit trail changes only inside its two purges
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : The guard of 0123 admits the table owner, so the retention and
--          erasure purges can delete. The service connection is that owner, so
--          any statement it runs could also rewrite or remove audit rows, the
--          staff console's records among them.
--
-- What   : the two purge functions turn on the setting agi.audit_purge for their
--          own delete and turn it off after it, and the guard asks for the
--          setting as well as for the owner. The guard also refuses TRUNCATE.
--          The setting is made inside the functions: ALTER FUNCTION ... SET takes
--          a superuser for a setting of ours, which the owner on Neon is not.
--
-- Limit  : it stops a wrong or injected statement, not someone who holds the
--          service credential and means to. The owner can still do it by hand:
--          turn the setting on in a transaction, or drop the triggers. That
--          takes a service role that owns nothing.
--
-- destructive: nothing is given up; TRUNCATE appears only as the statement the guard refuses.
--
-- Depends: 0043 (the purges), 0123 (the guard)
-- Order  : before or after the code; no build changes or removes audit rows
--          outside the purges.
-- Reverse: down/0520_audit_trail_changes_only_in_its_purges.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

-- The functions of 0020 as 0043 left them, with the setting around their audit delete.
create or replace function public.cleanup_old_security_logs()
returns integer
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_deleted integer;
begin
  perform set_config('agi.audit_purge', 'on', true);
  delete from public.security_audit_logs
  where created_at < now() - interval '90 days';

  get diagnostics v_deleted = row_count;
  perform set_config('agi.audit_purge', '', true);
  return v_deleted;
end;
$$;

create or replace function public.delete_user_data(
  p_user_id text
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public, pg_temp
as $$
declare
  v_deleted_counts jsonb := '{}'::jsonb;
  v_count integer;
begin
  if p_user_id is null then
    return jsonb_build_object(
      'success', false,
      'error', 'user_id is required',
      'deleted_at', null
    );
  end if;

  delete from public.credit_transactions where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('credit_transactions', v_count);

  delete from public.token_credits where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('token_credits', v_count);

  delete from public.subscriptions where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('subscriptions', v_count);

  delete from public.beta_redemptions where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('beta_redemptions', v_count);

  delete from public.device_authorization_codes where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('device_authorization_codes', v_count);

  delete from public.desktop_devices where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('desktop_devices', v_count);

  delete from public.mobile_devices where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('mobile_devices', v_count);

  delete from public.sync_data where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('sync_data', v_count);

  delete from public.api_keys where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('api_keys', v_count);

  perform set_config('agi.audit_purge', 'on', true);
  delete from public.security_audit_logs where user_id = p_user_id;
  get diagnostics v_count = row_count;
  perform set_config('agi.audit_purge', '', true);
  v_deleted_counts := v_deleted_counts || jsonb_build_object('security_audit_logs', v_count);

  delete from public.revoked_jwts where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('revoked_jwts', v_count);

  delete from public.account_sessions where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('account_sessions', v_count);

  delete from public.search_history where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('search_history', v_count);

  delete from public.account_lockout_attempts where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('account_lockout_attempts', v_count);

  delete from public.waitlist where user_id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('waitlist', v_count);

  delete from public.profiles where id = p_user_id;
  get diagnostics v_count = row_count;
  v_deleted_counts := v_deleted_counts || jsonb_build_object('profiles', v_count);

  return jsonb_build_object(
    'success', true,
    'user_id', p_user_id,
    'deleted_at', now(),
    'deleted_counts', v_deleted_counts,
    'gdpr_article', 'Article 17 - Right to erasure'
  );

exception
  when others then
    return jsonb_build_object(
      'success', false,
      'error', sqlerrm,
      'error_detail', sqlstate,
      'user_id', p_user_id
    );
end;
$$;

create or replace function public.security_audit_logs_forbid_mutation()
returns trigger
language plpgsql
as $$
declare
  table_owner text;
begin
  select pg_get_userbyid(relowner)
    into table_owner
    from pg_class
   where oid = 'public.security_audit_logs'::regclass;

  if tg_op = 'TRUNCATE'
     or current_user is distinct from table_owner
     or current_setting('agi.audit_purge', true) is distinct from 'on' then
    raise exception
      'security_audit_logs is append-only: % is not permitted for role %',
      tg_op, current_user
      using errcode = 'insufficient_privilege',
            hint = 'Audit history is corrected by appending a new event. Retention and erasure purge through the SECURITY DEFINER functions cleanup_old_security_logs() and delete_user_data().';
  end if;

  return case when tg_op = 'DELETE' then old else new end;
end;
$$;

comment on function public.security_audit_logs_forbid_mutation() is
  'Append-only guard for the security audit trail. Admits only the two purge functions, which turn on agi.audit_purge and run as the table owner.';

drop trigger if exists security_audit_logs_no_truncate on public.security_audit_logs;
create trigger security_audit_logs_no_truncate
  before truncate on public.security_audit_logs
  for each statement
  execute function public.security_audit_logs_forbid_mutation();

commit;
