-- =============================================================================
-- Migration 0493: a project shared with a workspace outlives its creator's account
--
-- destructive: the delete drops the new owner's own access row on a project handed to them, since
-- an owner needs no grant to their own project. The backfill clears the memories of a Health space
-- that is already deleted, which its delete dialog said were deleted with it. Settings, Memory
-- still lists them, so they disappear from there for good.
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a shared project belongs to the person who created it. When that
--          person deleted their account, the project, the workspace's share of
--          it and every source in it went too, including files teammates added.
--          Nothing could move the project to someone else first: 0217 lets only
--          the project's owner change its owner, and 0419 refuses any change of
--          owner while the project holds a stored source.
--
-- Shape  : hand_over_shared_project(project, new owner, source copies) moves one
--          live project that is shared with a workspace to an active member of
--          that workspace. In one statement sequence it moves the ledger rows
--          of the live sources, the search index rows of those sources, the
--          project row and the share. A personal project that was shared joins
--          the workspace it was shared with, so its new owner does not receive
--          it in their personal space. It returns false when the project is not
--          shared, is already deleted, or the person is not an active member.
--
--          A copy of a project uses the same stored object as the original, and
--          the ledger gives an object one owner. When the other project already
--          went to another workspace, the caller copies the object first and
--          names the new key for each source in source copies. A ledger row
--          that left the leaving owner is never taken back, so a source without
--          such a copy makes the scope guard refuse the whole handover.
--          0419's source guard admits one more change of owner: the ledger
--          already names the new owner and workspace for every live stored
--          source, which only a caller that may write the ledger can arrange.
--          0217's owner guard is unchanged: the function acts for the leaving
--          owner while it writes the project row, and then restores the caller.
--
--          Deleting a project also left every person's memories of it active:
--          they were still listed, with no project, and nothing removed them,
--          since user_memories.project_id cascades only when the row itself
--          goes. An AFTER UPDATE trigger on user_projects, run as the definer
--          because a member's rows are invisible to the owner, now tombstones
--          them with the project, with the same assignments 0454 uses for an
--          agent's memories, whichever client deletes the project.
--
-- Rows   : memories of Health spaces that are already deleted are tombstoned
--          once. Those of other projects deleted before this stay where they
--          are: the dialog then said nothing about them, and the customer can
--          still see and delete each one. No project moves until the function
--          is called.
--
-- Access : the handover function is not executable by app_rls or public. Only the
--          service connection that erases an account calls it.
--
-- Depends: 0086 (organization_shared_projects, organization_project_access),
--          0010 and 0135 (user_memories, project_id), 0202 (retrieval_documents, retrieval_chunks), 0217 (the owner guard),
--          0337 (space_kind), 0419 (project_knowledge_objects), 0421 (the
--          source guard replaced), 0491 (the index the memory trigger reads)
-- =============================================================================

begin;
set local lock_timeout = '5s';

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
  if new.user_id is distinct from old.user_id then
    if exists (
      select 1 from public.project_knowledge_files k
       where k.project_id = old.id and k.deleted_at is null and nullif(k.storage_uri, '') is not null
         and not exists (
           select 1 from public.project_knowledge_objects objects
            where objects.fingerprint = public.project_knowledge_object_fingerprint(k.storage_uri)
              and objects.state = 'referenced'
              and objects.user_id = new.user_id
              and objects.organization_id is not distinct from new.organization_id
         )
    ) then
      raise exception 'Project source ownership cannot change without a reviewed source transfer' using errcode = '23514';
    end if;
  elsif new.organization_id is distinct from old.organization_id
    and exists (select 1 from public.project_knowledge_files where project_id = old.id and deleted_at is null and nullif(storage_uri, '') is not null) then
    if old.organization_id is null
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

create or replace function public.hand_over_shared_project(
  target_project uuid, new_owner text, source_copies jsonb default '{}'::jsonb
)
returns boolean language plpgsql volatile security definer set search_path = pg_catalog, public
as $$
declare
  previous_owner text;
  previous_workspace uuid;
  archived boolean;
  sharing_workspace uuid;
  caller text := coalesce(current_setting('request.jwt.claim.sub', true), '');
begin
  select p.user_id, p.organization_id, p.is_archived, s.organization_id
    into previous_owner, previous_workspace, archived, sharing_workspace
    from public.user_projects p
    join public.organization_shared_projects s on s.project_id = p.id
   where p.id = target_project
     and p.deleted_at is null
     and (p.organization_id is null or p.organization_id = s.organization_id)
     for update of p, s;
  if not found or new_owner is null or new_owner = previous_owner then
    return false;
  end if;
  if not exists (
    select 1 from public.organization_members m
     where m.organization_id = sharing_workspace and m.user_id = new_owner and m.status = 'active'
  ) then
    return false;
  end if;

  if source_copies <> '{}'::jsonb then
    -- An archived project admits no change of source; it is archived again below.
    update public.user_projects set is_archived = false where id = target_project and is_archived;
    update public.project_knowledge_files k
       set storage_uri = source_copies ->> k.id::text, updated_at = now()
     where k.project_id = target_project and k.deleted_at is null and source_copies ? k.id::text;
  end if;

  update public.project_knowledge_objects objects
     set user_id = new_owner, organization_id = sharing_workspace, updated_at = now()
   where objects.state = 'referenced'
     and objects.user_id = previous_owner
     and objects.organization_id is not distinct from previous_workspace
     and objects.fingerprint in (
       select public.project_knowledge_object_fingerprint(k.storage_uri)
         from public.project_knowledge_files k
        where k.project_id = target_project and k.deleted_at is null and nullif(k.storage_uri, '') is not null
     );

  update public.retrieval_chunks chunks
     set user_id = new_owner, organization_id = sharing_workspace
    from public.retrieval_documents documents
    join public.project_knowledge_files k on k.id = documents.project_knowledge_file_id
   where chunks.document_id = documents.id and k.project_id = target_project;
  update public.retrieval_documents documents
     set user_id = new_owner, organization_id = sharing_workspace, updated_at = now()
    from public.project_knowledge_files k
   where k.id = documents.project_knowledge_file_id and k.project_id = target_project;

  perform set_config('request.jwt.claim.sub', previous_owner, true);
  update public.user_projects
     set user_id = new_owner, organization_id = sharing_workspace, is_archived = archived,
         updated_at = now()
   where id = target_project;
  perform set_config('request.jwt.claim.sub', caller, true);

  update public.organization_shared_projects
     set shared_by_user_id = new_owner
   where project_id = target_project;
  delete from public.organization_project_access
   where project_id = target_project and user_id = new_owner;
  return true;
end
$$;

create or replace function public.delete_project_memories()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $$
begin
  update public.user_memories
     set is_deleted = true, content = '', category = null, import_key = null, updated_at = now()
   where project_id = new.id
     and is_deleted = false;
  return null;
end
$$;

drop trigger if exists delete_project_memories on public.user_projects;
create trigger delete_project_memories
  after update of deleted_at on public.user_projects
  for each row
  when (old.deleted_at is null and new.deleted_at is not null)
  execute function public.delete_project_memories();

update public.user_memories memory
   set is_deleted = true, content = '', category = null, import_key = null, updated_at = now()
  from public.user_projects project
 where project.id = memory.project_id
   and project.space_kind = 'health'
   and project.deleted_at is not null
   and memory.is_deleted = false;

revoke all on function public.guard_project_knowledge_object_scope() from public, app_rls;
revoke all on function public.delete_project_memories() from public, app_rls;
revoke all on function public.hand_over_shared_project(uuid, text, jsonb) from public, app_rls;

commit;
