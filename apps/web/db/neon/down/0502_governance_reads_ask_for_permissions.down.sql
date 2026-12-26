-- Reversal of 0502: the governance read policies test for the owner or admin role again.
--
-- WHAT THIS COSTS: no row. A member who holds the permission through a custom,
-- additional or group role is again shown an empty legal hold, retention,
-- audit destination and encryption key list.
--
-- ROLLBACK ORDER: either order works. No build depends on these policies.

begin;
set local lock_timeout = '5s';

drop policy if exists legal_holds_admin_read on public.legal_holds;
create policy legal_holds_admin_read
  on public.legal_holds for select to app_rls
  using (
    exists (
      select 1
        from public.organization_members m
       where m.organization_id = legal_holds.organization_id
         and m.user_id = public.current_app_user_id()
         and m.role = any (array['owner', 'admin'])
    )
  );

drop policy if exists retention_sweeps_admin_read on public.organization_retention_sweeps;
create policy retention_sweeps_admin_read
  on public.organization_retention_sweeps for select to app_rls
  using (
    exists (
      select 1
        from public.organization_members m
       where m.organization_id = organization_retention_sweeps.organization_id
         and m.user_id = public.current_app_user_id()
         and m.role = any (array['owner', 'admin'])
    )
  );

drop policy if exists ediscovery_exports_admin_read on public.ediscovery_exports;
create policy ediscovery_exports_admin_read
  on public.ediscovery_exports for select to app_rls
  using (
    exists (
      select 1
        from public.organization_members m
       where m.organization_id = ediscovery_exports.organization_id
         and m.user_id = public.current_app_user_id()
         and m.role = any (array['owner', 'admin'])
    )
  );

drop policy if exists audit_destinations_admin_read on public.organization_audit_destinations;
create policy audit_destinations_admin_read
  on public.organization_audit_destinations for select to app_rls
  using (
    exists (
      select 1
        from public.organization_members m
       where m.organization_id = organization_audit_destinations.organization_id
         and m.user_id = public.current_app_user_id()
         and m.role = any (array['owner', 'admin'])
    )
  );

drop policy if exists organization_encryption_keys_admin_read on public.organization_encryption_keys;
create policy organization_encryption_keys_admin_read
  on public.organization_encryption_keys for select to app_rls
  using (
    exists (
      select 1
        from public.organization_members m
       where m.organization_id = organization_encryption_keys.organization_id
         and m.user_id = public.current_app_user_id()
         and m.role = any (array['owner', 'admin'])
    )
  );

drop policy if exists organization_key_rewrap_runs_admin_read on public.organization_key_rewrap_runs;
create policy organization_key_rewrap_runs_admin_read
  on public.organization_key_rewrap_runs for select to app_rls
  using (
    exists (
      select 1
        from public.organization_members m
       where m.organization_id = organization_key_rewrap_runs.organization_id
         and m.user_id = public.current_app_user_id()
         and m.role = any (array['owner', 'admin'])
    )
  );

drop policy if exists legal_hold_custodians_admin_read on public.legal_hold_custodians;
create policy legal_hold_custodians_admin_read
  on public.legal_hold_custodians for select to app_rls
  using (
    exists (
      select 1
        from public.legal_holds h
        join public.organization_members m on m.organization_id = h.organization_id
       where h.id = legal_hold_custodians.hold_id
         and m.user_id = public.current_app_user_id()
         and m.role = any (array['owner', 'admin'])
    )
  );

delete from public.schema_migrations
 where filename = '0502_governance_reads_ask_for_permissions.sql';

commit;
