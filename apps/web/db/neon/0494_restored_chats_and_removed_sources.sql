-- =============================================================================
-- Migration 0494: what comes back with a chat, and what goes with a source
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : Three records did not follow the thing they belong to.
--          Archiving or deleting a chat takes its artifacts and research
--          reports out of the retrieval index with it, and 0244 says the copy
--          "is rebuilt on restore". Only the chat itself was: the other two
--          are queued by triggers on their own rows, which a restore does not
--          touch, so search never found them again.
--          A page published from the Library was stored without the chat its
--          file came from, so deleting the chat, which deletes its published
--          pages, left it public.
--          Removing a project source left the versions it had replaced: they
--          are in no list, and the purge only takes rows marked deleted.
--          File search keeps a project's chat files inside the project, and
--          knows them only through the chat. Once the chat is purged, 30 days
--          after it was deleted or by workspace retention, the file stays and
--          the link is gone, so chats outside the project would find it.
--
-- What   : retrieval_track_conversation also queues the chat's live artifacts
--          and completed reports when the chat goes from withdrawn (deleted,
--          temporary or archived) to live.
--          media_assets.removed_chat_project_ids holds the projects of the
--          purged chats a file was made in or sent in, written by a trigger on
--          the chat, so every path that deletes one is covered. It is empty for
--          chats purged before this: nothing says which project they were in.
--
-- Backfill: the artifacts and reports of live chats that have no document are
--          queued. Each is indexed once, which may call the embedding provider:
--          read the count in the first query below before applying.
--          Published pages of a Library file take the chat of that file while
--          the chat is live. A page whose chat was already deleted keeps a null
--          chat and stays public: count them with the second query below.
--          Replaced versions whose source is gone are marked deleted, and the
--          daily purge removes them after its usual window. A project under a
--          legal hold keeps them. A row the object accounting refuses is left
--          as it is and named in a warning.
--
-- destructive: the function deletes the retrieval documents of a chat that was
--          deleted, archived or made temporary, exactly as 0244's does. They
--          are a derived copy, and a restore now queues all of them again.
--
-- Access : the new function runs as the caller, and app_rls already updates
--          these rows.
--
-- Locks  : the column and the trigger come last, after the backfills, so
--          media_assets and web_conversations are blocked only until the commit
--          that follows. Neither rewrites a table.
--
-- Depends: 0095 (published_artifacts), 0107 (media_assets.conversation_id), 0202 and 0244 (retrieval index), 0419
--          (app_project_content_held, project knowledge objects)
-- =============================================================================

begin;

create or replace function public.retrieval_track_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.deleted_at is not null or new.is_temporary or new.archived then
    delete from public.retrieval_documents
     where conversation_id = new.id
        or artifact_id in (select a.id from public.web_artifacts a where a.conversation_id = new.id)
        or research_report_id in (
          select r.id from public.research_reports r where r.conversation_id = new.id
        );
    return new;
  end if;
  perform public.retrieval_enqueue_document(
    new.user_id, new.organization_id, 'conversation', new.id, new.title
  );
  if tg_op = 'UPDATE' then
    if old.deleted_at is null and not old.is_temporary and not old.archived then
      perform public.retrieval_mark_stale('conversation', new.id);
    else
      perform public.retrieval_enqueue_document(
        a.user_id, a.organization_id, 'artifact', a.id, a.title
      )
         from public.web_artifacts a
        where a.conversation_id = new.id and a.deleted_at is null;
      perform public.retrieval_enqueue_document(
        r.user_id, new.organization_id, 'research_report', r.id, r.title
      )
         from public.research_reports r
        where r.conversation_id = new.id and r.status = 'completed';
    end if;
  end if;
  return new;
end;
$$;

select public.retrieval_enqueue_document(a.user_id, a.organization_id, 'artifact', a.id, a.title)
  from public.web_artifacts a
  join public.web_conversations c on c.id = a.conversation_id
 where a.deleted_at is null
   and c.deleted_at is null and not c.is_temporary and not c.archived
   and not exists (
     select 1 from public.retrieval_documents d
      where d.source_kind = 'artifact' and d.source_id = a.id
   );

select public.retrieval_enqueue_document(
         r.user_id, c.organization_id, 'research_report', r.id, r.title
       )
  from public.research_reports r
  join public.web_conversations c on c.id = r.conversation_id
 where r.status = 'completed'
   and c.deleted_at is null and not c.is_temporary and not c.archived
   and not exists (
     select 1 from public.retrieval_documents d
      where d.source_kind = 'research_report' and d.source_id = r.id
   );

update public.published_artifacts page
   set conversation_id = chat.id
  from public.media_assets asset
  join public.web_conversations chat
    on chat.id = asset.conversation_id and chat.user_id = asset.user_id
 where page.conversation_id is null
   and page.artifact_id = asset.id::text
   and page.user_id = asset.user_id
   and chat.deleted_at is null;

do $$
declare
  orphan uuid;
begin
  for orphan in
    with recursive kept as (
      select f.id, f.supersedes_id
        from public.project_knowledge_files f
       where f.deleted_at is null and f.superseded_at is null
      union
      select f.id, f.supersedes_id
        from kept
        join public.project_knowledge_files f on f.id = kept.supersedes_id
    )
    select f.id
      from public.project_knowledge_files f
      join public.user_projects p on p.id = f.project_id and p.deleted_at is null
     where f.superseded_at is not null
       and f.deleted_at is null
       and f.id not in (select id from kept)
       and not exists (
         select 1 from public.project_knowledge_files current
          where current.project_id = f.project_id
            and current.file_name = f.file_name
            and current.deleted_at is null
            and current.superseded_at is null
       )
       and not public.app_project_content_held(f.project_id, 'project_file')
  loop
    begin
      update public.project_knowledge_files
         set deleted_at = now(), updated_at = now()
       where id = orphan;
    exception when others then
      raise warning 'project knowledge version % was left as it is: %', orphan, sqlerrm;
    end;
  end loop;
end;
$$;

create or replace function public.files_keep_the_project_of_a_purged_chat()
returns trigger
language plpgsql
set search_path = pg_catalog, public
as $$
begin
  update public.media_assets asset
     set removed_chat_project_ids =
           array_append(asset.removed_chat_project_ids, old.project_id)
   where asset.user_id = old.user_id
     and asset.id = any (array(
       select made.id from public.media_assets made where made.conversation_id = old.id
       union
       select case when attachment->>'assetId' ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$'
                   then (attachment->>'assetId')::uuid end
         from public.web_messages message
        cross join lateral jsonb_array_elements(
          case when jsonb_typeof(message.metadata->'attachments') = 'array'
               then message.metadata->'attachments' else '[]'::jsonb end
        ) attachment
        where message.conversation_id = old.id
     ))
     and old.project_id <> all (coalesce(asset.removed_chat_project_ids, '{}'));
  return old;
end;
$$;

revoke all on function public.files_keep_the_project_of_a_purged_chat() from public;

alter table public.media_assets
  add column if not exists removed_chat_project_ids text[];

comment on column public.media_assets.removed_chat_project_ids is
  'Projects of the purged chats this file was made in or sent in. File search keeps the file inside '
  'them. Null while every such chat still exists.';

drop trigger if exists trg_web_conversations_files_keep_project on public.web_conversations;
create trigger trg_web_conversations_files_keep_project
  before delete on public.web_conversations
  for each row
  when (old.project_id is not null)
  execute function public.files_keep_the_project_of_a_purged_chat();

commit;

-- =============================================================================
-- VERIFICATION : run MANUALLY on a throwaway branch before production.
-- (Commented so it never runs during apply.)
-- =============================================================================
-- -- 1. Before applying: how many documents this will queue for indexing.
-- --    SELECT (SELECT count(*) FROM public.web_artifacts a
-- --              JOIN public.web_conversations c ON c.id = a.conversation_id
-- --             WHERE a.deleted_at IS NULL AND c.deleted_at IS NULL
-- --               AND NOT c.is_temporary AND NOT c.archived
-- --               AND NOT EXISTS (SELECT 1 FROM public.retrieval_documents d
-- --                                WHERE d.artifact_id = a.id))
-- --         + (SELECT count(*) FROM public.research_reports r
-- --              JOIN public.web_conversations c ON c.id = r.conversation_id
-- --             WHERE r.status = 'completed' AND c.deleted_at IS NULL
-- --               AND NOT c.is_temporary AND NOT c.archived
-- --               AND NOT EXISTS (SELECT 1 FROM public.retrieval_documents d
-- --                                WHERE d.research_report_id = r.id));
--
-- -- 2. Public pages of a Library file whose chat is already deleted. They were
-- --    promised gone; removing them is a separate decision:
-- --    SELECT count(*) FROM public.published_artifacts page
-- --      JOIN public.media_assets asset
-- --        ON asset.id::text = page.artifact_id AND asset.user_id = page.user_id
-- --      JOIN public.web_conversations chat ON chat.id = asset.conversation_id
-- --     WHERE page.conversation_id IS NULL AND chat.deleted_at IS NOT NULL;
--
-- -- 3. A chat archived and unarchived has its artifacts back, queued:
-- --    UPDATE public.web_conversations SET archived = true  WHERE id = '<id>';
-- --    UPDATE public.web_conversations SET archived = false WHERE id = '<id>';
-- --    SELECT source_kind, status FROM public.retrieval_documents
-- --     WHERE conversation_id = '<id>' OR artifact_id IN
-- --       (SELECT id FROM public.web_artifacts WHERE conversation_id = '<id>');
-- --    EXPECT: the chat and each live artifact, all 'pending'
--
-- -- 4. A file of a project chat names the project once the chat row is deleted:
-- --    DELETE FROM public.web_conversations WHERE id = '<chat in a project>';
-- --    SELECT removed_chat_project_ids FROM public.media_assets WHERE id = '<its file>';
-- --    EXPECT: {<the project id>}
-- =============================================================================
