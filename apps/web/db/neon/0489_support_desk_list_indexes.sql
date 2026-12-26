-- =============================================================================
-- Migration 0489: the support desk pages through reports and conversations
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database (applied to an isolated local
--                   clone for development).
--
-- Why    : The feedback inbox read the newest 100 rows of every kind, so a run
--          of ratings pushed a report out of sight, and finished conversations
--          could not be listed at all. Both lists now page through everything,
--          newest first, and a case reads the report it was opened from.
--
-- Shape  : feedback_reports_recent serves the reports list, which leaves the
--          ratings out. feedback_support_ticket finds the report of a case, and
--          is what clearing the link needs when a case is deleted.
--          support_conversations_recent serves the list of all conversations.
--
-- Access : unchanged. No column, grant or policy changes.
--
-- Depends: 0457 (feedback.support_ticket_id), 0477 (conversation activity time)
-- =============================================================================

begin;

create index if not exists feedback_reports_recent
  on public.feedback (created_at desc, id desc)
  where (metadata ->> 'rating') is null;

create index if not exists feedback_support_ticket
  on public.feedback (support_ticket_id)
  where support_ticket_id is not null;

create index if not exists support_conversations_recent
  on public.support_handoff_sessions (last_activity_at desc, id desc);

commit;
