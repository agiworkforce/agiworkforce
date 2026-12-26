-- =============================================================================
-- Migration 0500: the workspace console's governance reads ask for a permission
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : 0200 made a permission, not a role name, decide who administers a
--          workspace, and 0267 moved three later read policies to it. Seven
--          more still test for the owner or admin role. A member who holds the
--          permission through a custom, additional or group role passes the
--          route's check and is then shown no legal holds, no retention runs,
--          no audit destination and no encryption key, as if none existed.
--
-- What   : drops and re-creates those read policies with the permission the
--          route in front of each table already requires:
--            legal_holds, legal_hold_custodians, organization_retention_sweeps
--              and ediscovery_exports        content.govern
--            organization_audit_destinations policy.manage
--            organization_encryption_keys and organization_key_rewrap_runs
--                                            admin.policy.view
--          Owners and admins hold all three through their built-in roles.
--
-- Access : select for app_rls only, as before. No grant changes.
--
-- Depends: 0200 (app_has_org_permission), 0248 (the admin.* keys).
-- Reverse: down/0500_governance_reads_ask_for_permissions.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

drop policy if exists legal_holds_admin_read on public.legal_holds;
create policy legal_holds_admin_read
  on public.legal_holds for select to app_rls
  using (public.app_has_org_permission(organization_id, 'content.govern'));

drop policy if exists legal_hold_custodians_admin_read on public.legal_hold_custodians;
create policy legal_hold_custodians_admin_read
  on public.legal_hold_custodians for select to app_rls
  using (
    exists (
      select 1
        from public.legal_holds h
       where h.id = legal_hold_custodians.hold_id
         and public.app_has_org_permission(h.organization_id, 'content.govern')
    )
  );

drop policy if exists retention_sweeps_admin_read on public.organization_retention_sweeps;
create policy retention_sweeps_admin_read
  on public.organization_retention_sweeps for select to app_rls
  using (public.app_has_org_permission(organization_id, 'content.govern'));

drop policy if exists ediscovery_exports_admin_read on public.ediscovery_exports;
create policy ediscovery_exports_admin_read
  on public.ediscovery_exports for select to app_rls
  using (public.app_has_org_permission(organization_id, 'content.govern'));

drop policy if exists audit_destinations_admin_read on public.organization_audit_destinations;
create policy audit_destinations_admin_read
  on public.organization_audit_destinations for select to app_rls
  using (public.app_has_org_permission(organization_id, 'policy.manage'));

drop policy if exists organization_encryption_keys_admin_read
  on public.organization_encryption_keys;
create policy organization_encryption_keys_admin_read
  on public.organization_encryption_keys for select to app_rls
  using (public.app_has_org_permission(organization_id, 'admin.policy.view'));

drop policy if exists organization_key_rewrap_runs_admin_read
  on public.organization_key_rewrap_runs;
create policy organization_key_rewrap_runs_admin_read
  on public.organization_key_rewrap_runs for select to app_rls
  using (public.app_has_org_permission(organization_id, 'admin.policy.view'));

commit;
