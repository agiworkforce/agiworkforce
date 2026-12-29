-- Reversal of 0551: the audit guard admits the table owner again, as in 0123.
--
-- WHAT THIS COSTS: no row. The service connection can again change and remove
-- audit rows outside the purges.
--
-- ROLLBACK ORDER: either order works. No build depends on the stricter guard.

begin;
set local lock_timeout = '5s';

drop trigger if exists security_audit_logs_no_truncate on public.security_audit_logs;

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

  if current_user is distinct from table_owner then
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
  'Append-only guard for the security audit trail. Survives a blanket re-grant, which the 0043 REVOKE alone does not. Admits the table owner so the SECURITY DEFINER retention and erasure purges still run.';

alter function public.cleanup_old_security_logs() reset agi.audit_purge;
alter function public.delete_user_data(text) reset agi.audit_purge;

delete from public.schema_migrations
 where filename = '0551_audit_trail_changes_only_in_its_purges.sql';

commit;
