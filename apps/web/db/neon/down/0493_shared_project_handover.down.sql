-- Reversal of 0493: the handover function goes and the 0421 source guard returns.
--
-- WHAT THIS COSTS: a workspace project can no longer move to another member, so
-- erasing the account of a person who shared one stays unfinished: the erasure
-- keeps the shared project and the profile for its next run instead of deleting
-- what the team still uses. Projects already handed over keep their new owner;
-- their ledger rows moved with them, so they still match. The memories of a
-- project deleted from now on stay listed again; those already cleared are gone.

begin;

drop trigger if exists delete_project_memories on public.user_projects;
drop function if exists public.delete_project_memories();
drop function if exists public.hand_over_shared_project(uuid, text, jsonb);

create or replace function public.guard_project_knowledge_object_scope()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  if old.deleted_at is null and new.deleted_at is not null
    and current_setting('transaction_isolation') <> 'read committed' then
    raise exception 'Project retirement requires a fresh source snapshot' using errcode = '40001';
  end if;
  if old.deleted_at is null and new.deleted_at is not null then
    perform k.id from public.project_knowledge_files k
      where k.project_id=old.id and k.deleted_at is null order by k.id for update;
    perform objects.fingerprint from public.project_knowledge_objects objects
      where objects.fingerprint in (
        select public.project_knowledge_object_fingerprint(k.storage_uri)
          from public.project_knowledge_files k where k.project_id=old.id and k.deleted_at is null
      ) order by objects.fingerprint for update;
  end if;
  if (new.user_id is distinct from old.user_id or new.organization_id is distinct from old.organization_id)
    and exists (select 1 from public.project_knowledge_files where project_id = old.id and deleted_at is null and nullif(storage_uri, '') is not null) then
    if new.user_id is distinct from old.user_id
      or old.organization_id is null
      or new.organization_id is not null
      or exists (select 1 from public.organizations where id = old.organization_id) then
      raise exception 'Project source ownership cannot change without a reviewed source transfer' using errcode = '23514';
    end if;
    update public.project_knowledge_objects objects
       set organization_id = null, updated_at = now()
     where objects.organization_id = old.organization_id
       and objects.fingerprint in (
         select public.project_knowledge_object_fingerprint(k.storage_uri)
           from public.project_knowledge_files k
          where k.project_id = old.id and k.deleted_at is null and nullif(k.storage_uri, '') is not null
       );
  end if;
  return new;
end
$$;

revoke all on function public.guard_project_knowledge_object_scope() from public, app_rls;

delete from public.schema_migrations where filename = '0493_shared_project_handover.sql';

commit;
