-- Reversal of 0428: deleting or archiving a task's chat no longer pauses it.
--
-- WHAT THIS COSTS: a task whose chat is removed keeps running and starts a new
-- chat at its next run. A task already paused for this reason loses the reason,
-- so its card no longer says why it stopped; it stays paused until resumed.
-- Deploy the build that no longer writes or reads 'chat_removed' first.

begin;

drop trigger if exists trg_web_conversations_pause_schedules on public.web_conversations;

drop function if exists public.pause_schedules_when_chat_removed();

update public.scheduled_tasks
   set paused_reason = null
 where paused_reason = 'chat_removed';

alter table public.scheduled_tasks
  drop constraint if exists scheduled_tasks_paused_reason_known,
  add constraint scheduled_tasks_paused_reason_known
    check (paused_reason is null or paused_reason = any (array[
      'credit_cap_reached', 'approval_required'
    ]));

delete from public.schema_migrations
 where filename = '0428_schedule_pauses_when_chat_removed.sql';

commit;
