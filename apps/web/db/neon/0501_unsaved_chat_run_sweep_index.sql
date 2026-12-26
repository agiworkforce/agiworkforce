-- =============================================================================
-- Migration 0501: the runs of chats outside the account are found by index
--
-- non-transactional: CREATE INDEX CONCURRENTLY, so that people can go on
-- chatting while the index is built.
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : an API call, or a chat kept only in the browser, has no row in
--          web_conversations, so no chat deletion reaches its run and the
--          answer stored with it. The hourly run sweep now deletes such a run
--          three days after it last changed. Without an index it would read
--          the whole of cloud_agent_runs, one row per turn, every hour.
--
-- What   : a partial index over exactly the runs that sweep may delete.
--
-- Locks  : none that stop a read or a write. If the build fails the runner
--          records nothing, and the next run drops what is left and starts over.
--
-- Access : an index only; grants and row policies are unchanged.
--
-- Depends: 0061 (cloud_agent_runs), 0454 (cloud_agent_runs.agent_id)
-- =============================================================================

drop index concurrently if exists public.cloud_agent_runs_unsaved_chat_idx;
create index concurrently cloud_agent_runs_unsaved_chat_idx
  on public.cloud_agent_runs (updated_at)
  where conversation_id is null and agent_id is null and work_mode <> 'agiwork';
