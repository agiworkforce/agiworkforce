-- =============================================================================
-- Migration 0510: a suspended owner or admin no longer reads support access
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : The read policies of 0229 ask for the owner or admin role and not for
--          the state of the membership. The route in front of them refuses a
--          suspended admin, but the policies, which are meant to hold without
--          the route, let that person read every row of the workspace.
--
-- What   : drops and re-creates both policies with status = 'active' added.
--
-- Access : select for app_rls only, as before. No grant changes.
--
-- Depends: 0229 (the two tables and policies)
-- Reverse: down/0510_support_access_reads_need_an_active_member.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

drop policy if exists support_access_grants_workspace_read on public.support_access_grants;
create policy support_access_grants_workspace_read
  on public.support_access_grants
  for select to app_rls
  using (
    exists (
      select 1 from public.organization_members m
       where m.organization_id = support_access_grants.organization_id
         and m.user_id = public.current_app_user_id()
         and m.status = 'active'
         and m.role in ('owner', 'admin')
    )
  );

drop policy if exists support_access_events_workspace_read on public.support_access_events;
create policy support_access_events_workspace_read
  on public.support_access_events
  for select to app_rls
  using (
    exists (
      select 1 from public.organization_members m
       where m.organization_id = support_access_events.organization_id
         and m.user_id = public.current_app_user_id()
         and m.status = 'active'
         and m.role in ('owner', 'admin')
    )
  );

commit;
