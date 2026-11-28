-- Reversal of 0427: stop linking scheduled tasks and runs to their chats.
--
-- WHAT THIS COSTS: every link between a task, its runs and the chat they wrote
-- into is lost. The chats and their messages stay, listed like any other chat,
-- but "Open chat" on a run no longer finds its chat and the task's next run
-- starts a new one. Deploy the build that no longer reads these columns before
-- running this.

begin;

drop index if exists public.idx_scheduled_task_runs_answer_conversation_id;

drop index if exists public.idx_scheduled_tasks_answer_conversation_id;

alter table public.scheduled_task_runs
  drop column if exists answer_conversation_id;

alter table public.scheduled_tasks
  drop column if exists answer_conversation_id;

delete from public.schema_migrations
 where filename = '0427_scheduled_task_run_chats.sql';

commit;
