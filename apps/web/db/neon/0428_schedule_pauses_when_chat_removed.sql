-- =============================================================================
-- Migration 0428: deleting or archiving a task's chat pauses the task
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : ChatGPT pauses a scheduled task when its associated chat is deleted
--          or archived (help.openai.com/en/articles/10291617, read 2026-11-27),
--          and the owner chose that behaviour on 2026-11-27. Since 0427 a task
--          writes its answers into one chat, scheduled_tasks.answer_conversation_id.
--          Chats are deleted and archived by the conversation routes, the bulk
--          route and sync from every surface, so the pause lives on the table
--          they all write rather than in each of them.
--
-- What   : paused_reason gains 'chat_removed'. An after-update trigger on
--          web_conversations pauses every active task whose chat this is, when
--          the chat moves to deleted or to archived. Restoring the chat from
--          Recently deleted or unarchiving it does not resume the task; the
--          person resumes it, which clears paused_reason as it does today.
--
--          The function is security definer so a chat removed from a shared
--          workspace still pauses its owner's task; it only ever touches tasks
--          of the chat's own user that name this chat.
--
-- Existing rows: none change. No task named a chat before 0427.
--
-- Depends: 0009 (scheduled_tasks), 0059 (web_conversations.archived),
--          0308 (scheduled_tasks_paused_reason_known), 0427
--          (scheduled_tasks.answer_conversation_id)
--
-- Reverse: down/0428_schedule_pauses_when_chat_removed.down.sql
-- =============================================================================

alter table public.scheduled_tasks
  drop constraint if exists scheduled_tasks_paused_reason_known,
  add constraint scheduled_tasks_paused_reason_known
    check (paused_reason is null or paused_reason = any (array[
      'credit_cap_reached', 'approval_required', 'chat_removed'
    ]));

create or replace function public.pause_schedules_when_chat_removed()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  if (old.deleted_at is null and new.deleted_at is not null)
     or (old.archived = false and new.archived = true) then
    update public.scheduled_tasks
       set status = 'paused',
           is_enabled = false,
           next_execution_at = null,
           paused_reason = 'chat_removed',
           updated_at = now()
     where answer_conversation_id = new.id
       and user_id = new.user_id
       and status = 'active';
  end if;
  return new;
end;
$$;

revoke all on function public.pause_schedules_when_chat_removed() from public, app_rls;

drop trigger if exists trg_web_conversations_pause_schedules on public.web_conversations;
create trigger trg_web_conversations_pause_schedules
  after update of deleted_at, archived on public.web_conversations
  for each row
  execute function public.pause_schedules_when_chat_removed();
