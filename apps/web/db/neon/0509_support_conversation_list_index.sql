-- =============================================================================
-- Migration 0509: the support desk pages through conversations
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database (applied to an isolated local
--                   clone for development).
--
-- Why    : Finished support conversations could not be listed at all. The desk now
--          pages through every conversation, newest activity first.
--
-- Shape  : support_conversations_recent serves that list.
--
-- Access : unchanged. No column, grant or policy changes.
--
-- Apply  : the build blocks writes to public.support_handoff_sessions, which every
--          support message updates, for up to two minutes (the runner's
--          lock_timeout is 10 s and its statement_timeout 120 s, and past either
--          the file rolls back). Count the rows first, and on a large table apply
--          in a quiet window. CONCURRENTLY cannot run in the runner's transaction.
--
-- Depends: 0477 (conversation activity time)
-- =============================================================================

begin;

create index if not exists support_conversations_recent
  on public.support_handoff_sessions (last_activity_at desc, id desc);

commit;
