-- Reversal of 0490: an agent answers to its builder whether or not they are
-- still in the workspace it belongs to.
--
-- WHAT THIS COSTS: a removed member can again read, add files to and delete an
-- agent of the workspace they left, unless the removal moved it to the owner.
-- Agents already moved stay with their new owner; the previous one is not kept.

begin;

create or replace function public.app_owns_user_agent(target_agent_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
      from public.user_agents agent
     where agent.id = target_agent_id
       and agent.user_id = public.current_app_user_id()
  );
$$;

drop policy if exists user_agents_owner on public.user_agents;
create policy user_agents_owner
  on public.user_agents for all to app_rls
  using (user_id = (select public.current_app_user_id()))
  with check (
    user_id = (select public.current_app_user_id())
    and (
      organization_id is null
      or public.app_org_resource_is_readable(organization_id)
    )
  );

delete from public.schema_migrations where filename = '0490_departed_member_agents.sql';

commit;
