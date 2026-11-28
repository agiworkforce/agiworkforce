-- =============================================================================
-- Migration 0427: a scheduled task writes its answers into one chat
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a scheduled run kept its answer only in scheduled_task_runs.result,
--          so "Open chat" on a run opened a new empty chat with the task's
--          instructions typed in, and the answer was in no chat at all. ChatGPT
--          ties each task to one associated chat that its runs post into
--          (help.openai.com/en/articles/10291617, read 2026-11-27), and the
--          owner chose that behaviour on 2026-11-27.
--
-- What   : scheduled_tasks.answer_conversation_id is the chat the task's runs
--          append to. The server creates it on the first successful run, so a task
--          never writes into a chat the person started, and a chat that holds
--          answers from a model on the person's device is never written by the
--          cloud. scheduled_task_runs.answer_conversation_id is the chat a run's
--          answer was written into, which is what "Open chat" on that run
--          opens.
--
--          Both are nullable and point at public.web_conversations with
--          on delete set null: purging the chat leaves the task and its runs,
--          and the next successful run starts a new chat. Deleting a task
--          deletes its runs, as before, and never deletes the chat.
--
-- Existing rows: every column is NULL after this migration, which is the truth
--          about them. A task's chat starts at its next successful run; a run
--          that finished before this migration has no chat.
--
-- Depends: 0001 (web_conversations), 0009 (scheduled_tasks,
--          scheduled_task_runs), 0057 (forced row level security on both
--          schedule tables)
--
-- Reverse: down/0427_scheduled_task_run_chats.down.sql
-- =============================================================================

alter table public.scheduled_tasks
  add column if not exists answer_conversation_id uuid
    references public.web_conversations(id) on delete set null;

alter table public.scheduled_task_runs
  add column if not exists answer_conversation_id uuid
    references public.web_conversations(id) on delete set null;

comment on column public.scheduled_tasks.answer_conversation_id is
  'The chat this task''s runs append their answers to. Created by the server on the first successful run; null until then or after the chat is purged.';

comment on column public.scheduled_task_runs.answer_conversation_id is
  'The chat this run''s answer was written into. Null for a run that wrote no answer, finished before 0427, or whose chat was purged.';

create index if not exists idx_scheduled_tasks_answer_conversation_id
  on public.scheduled_tasks(answer_conversation_id)
  where answer_conversation_id is not null;

create index if not exists idx_scheduled_task_runs_answer_conversation_id
  on public.scheduled_task_runs(answer_conversation_id)
  where answer_conversation_id is not null;
