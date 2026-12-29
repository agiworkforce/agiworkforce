-- =============================================================================
-- Migration 0551: the audit trail changes only inside its two purges
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : The guard of 0123 admits the table owner, so the retention and
--          erasure purges can delete. The service connection is that owner, so
--          any statement it runs could also rewrite or remove audit rows, the
--          staff console's records among them.
--
-- What   : the two purge functions carry the setting agi.audit_purge, which
--          PostgreSQL sets on entry and takes back on return, and the guard asks
--          for it as well as for the owner. The guard also refuses TRUNCATE.
--
-- Limit  : it stops a wrong or injected statement, not someone who holds the
--          service credential and means to: the owner of a table can always drop
--          its triggers. That takes a service role that owns nothing.
--
-- destructive: nothing is given up; TRUNCATE appears only as the statement the guard refuses.
--
-- Depends: 0043 (the purges), 0123 (the guard)
-- Order  : before or after the code; no build changes or removes audit rows
--          outside the purges.
-- Reverse: down/0551_audit_trail_changes_only_in_its_purges.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

alter function public.cleanup_old_security_logs() set agi.audit_purge = 'on';
alter function public.delete_user_data(text) set agi.audit_purge = 'on';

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
  'Append-only guard for the security audit trail. Admits only the two purge functions, which carry agi.audit_purge and run as the table owner.';

drop trigger if exists security_audit_logs_no_truncate on public.security_audit_logs;
create trigger security_audit_logs_no_truncate
  before truncate on public.security_audit_logs
  for each statement
  execute function public.security_audit_logs_forbid_mutation();

commit;
