-- =============================================================================
-- Migration 0489: the support desk pages through reports
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database (applied to an isolated local
--                   clone for development).
--
-- Why    : The feedback inbox read the newest 100 rows of every kind, so a run
--          of ratings pushed a report out of sight. The list now pages through
--          every report, newest first, and a case reads the report it was
--          opened from.
--
-- Shape  : feedback_reports_recent serves the reports list, which leaves the
--          ratings out. feedback_support_ticket finds the report of a case, and
--          is what clearing the link needs when a case is deleted.
--
-- Access : unchanged. No column, grant or policy changes.
--
-- Apply  : these builds block new rows in public.feedback until the commit, for
--          up to two minutes an index (the runner's lock_timeout is 10 s and its
--          statement_timeout 120 s, and past either the file rolls back). The
--          first reads each report's metadata, logs included. Count the rows
--          first, and on a large table apply in a quiet window. CONCURRENTLY
--          cannot run in the runner's transaction. The conversations index is
--          0490, so neither build holds the other table's lock.
--
-- Depends: 0457 (feedback.support_ticket_id)
-- =============================================================================

begin;

create index if not exists feedback_reports_recent
  on public.feedback (created_at desc, id desc)
  where (metadata ->> 'rating') is null;

create index if not exists feedback_support_ticket
  on public.feedback (support_ticket_id)
  where support_ticket_id is not null;

commit;
