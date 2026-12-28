-- Reversal of 0510: the support access read policies ask for the role alone again.
--
-- WHAT THIS COSTS: no row. A suspended owner or admin can again read the support
-- access of the workspace through the database, though the route refuses them.
--
-- ROLLBACK ORDER: either order works. No build depends on these policies.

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
         and m.role in ('owner', 'admin')
    )
  );

delete from public.schema_migrations
 where filename = '0510_support_access_reads_need_an_active_member.sql';

commit;
