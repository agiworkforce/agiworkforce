-- Reverses 0502: removing a chat again pauses only a task that is active, as
-- 0428 made it. Tasks already paused for 'chat_removed' stay paused.

begin;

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

delete from public.schema_migrations
 where filename = '0502_schedule_chat_removal_ends_approval_wait.sql';

commit;
