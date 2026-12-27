-- Reverses 0494: restoring a chat again leaves its artifacts and research
-- reports out of the retrieval index.
--
-- The documents the migration queued stay: they are what the index should hold,
-- and nothing marks which ones it added. Published pages keep the chat they
-- were given. Replaced versions it marked deleted stay marked, because nothing
-- tells them from versions a person removed; until the purge takes them,
-- clearing deleted_at on a version by hand brings it back.
--
-- Dropping removed_chat_project_ids loses which project a purged chat was in,
-- for good. The file search that reads the column must be rolled back first.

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
  if tg_op = 'UPDATE' and old.deleted_at is null and not old.is_temporary and not old.archived then
    perform public.retrieval_mark_stale('conversation', new.id);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_web_conversations_files_keep_project on public.web_conversations;
drop function if exists public.files_keep_the_project_of_a_purged_chat();
alter table public.media_assets drop column if exists removed_chat_project_ids;

delete from public.schema_migrations
 where filename = '0494_restored_chats_and_removed_sources.sql';

commit;
