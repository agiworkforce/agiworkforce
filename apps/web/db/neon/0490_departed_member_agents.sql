-- =============================================================================
-- Migration 0490: an agent built in a workspace is out of reach once its builder leaves
--
-- destructive: the only delete drops the new owner's own access row on an agent that is moved to
-- them, since an owner needs no grant to their own agent; no agent, file or chat is removed.
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : user_agents_owner let a person read and delete every agent they had
--          built, and app_owns_user_agent let them add files to it, without
--          asking whether they were still in the workspace it belongs to. A
--          removed member could put text into the agent their colleagues use,
--          or delete it with every colleague's thread, memory and schedules.
--          Nobody left in the workspace could manage that agent either.
--
-- What   : both now also require that the agent has no workspace, or that the
--          workspace is still readable to the person, as the policy's check
--          for new and changed rows always did. The removal itself moves the
--          shared agents of the person who leaves to the workspace owner
--          (deprovision-service.ts).
--
-- Rows   : a shared agent whose builder is already gone from its workspace
--          moves to the workspace owner with its files, as the removal does
--          from now on. Every other row is untouched.
--
-- Access : `create or replace` keeps the function's grants; the policy is for
--          app_rls, as before.
--
-- Depends: 0200 (app_org_resource_is_readable), 0370 (user_agents)
-- =============================================================================

begin;
set local lock_timeout = '5s';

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
       and (
         agent.organization_id is null
         or public.app_org_resource_is_readable(agent.organization_id)
       )
  );
$$;

drop policy if exists user_agents_owner on public.user_agents;
create policy user_agents_owner
  on public.user_agents for all to app_rls
  using (
    user_id = (select public.current_app_user_id())
    and (
      organization_id is null
      or public.app_org_resource_is_readable(organization_id)
    )
  )
  with check (
    user_id = (select public.current_app_user_id())
    and (
      organization_id is null
      or public.app_org_resource_is_readable(organization_id)
    )
  );

with orphaned as (
  select agent.id, organization.owner_user_id as new_owner
    from public.user_agents agent
    join public.organizations organization on organization.id = agent.organization_id
   where agent.visibility <> 'private'
     and organization.owner_user_id is not null
     and not exists (
       select 1
         from public.organization_members member
        where member.organization_id = agent.organization_id
          and member.user_id = agent.user_id
     )
), moved as (
  update public.user_agents agent
     set user_id = orphaned.new_owner
    from orphaned
   where agent.id = orphaned.id
  returning agent.id, agent.user_id
), files as (
  update public.user_agent_files file
     set user_id = moved.user_id
    from moved
   where file.agent_id = moved.id
)
delete from public.user_agent_access access
 using moved
 where access.agent_id = moved.id
   and access.user_id = moved.user_id;

commit;
