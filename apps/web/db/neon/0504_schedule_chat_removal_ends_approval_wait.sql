-- =============================================================================
-- Migration 0504: removing a task's chat also pauses a task that waits for
--                 approval
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : 0428 pauses a task when its chat is deleted or archived, but only a
--          task that is active. A task whose run waits for approval is already
--          paused, for 'approval_required', and kept that reason. New events
--          still start runs while an approval waits, and an approval turns the
--          task back on, so a task whose chat the person removed went on
--          running and wrote its next answer into a new chat.
--
-- What   : pause_schedules_when_chat_removed also replaces 'approval_required'
--          with 'chat_removed'. The waiting run stays in the run history, where
--          it can still be approved or denied; answering it no longer resumes
--          the task. A task the person paused, or that its credit cap paused,
--          keeps its reason as before.
--
-- Rows   : tasks that wait for approval now and whose chat is already removed
--          get the reason they should have had.
--
-- Access : unchanged. The function stays security definer, touches only tasks
--          of the chat's own user, and nobody may call it directly.
--
-- Depends: 0428 (the function, its trigger and the 'chat_removed' reason)
-- Reverse: down/0504_schedule_chat_removal_ends_approval_wait.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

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
       and (status = 'active' or (status = 'paused' and paused_reason = 'approval_required'));
  end if;
  return new;
end;
$$;

revoke all on function public.pause_schedules_when_chat_removed() from public, app_rls;

update public.scheduled_tasks task
   set paused_reason = 'chat_removed',
       updated_at = now()
  from public.web_conversations chat
 where chat.id = task.answer_conversation_id
   and chat.user_id = task.user_id
   and (chat.deleted_at is not null or chat.archived)
   and task.status = 'paused'
   and task.paused_reason = 'approval_required';

commit;
