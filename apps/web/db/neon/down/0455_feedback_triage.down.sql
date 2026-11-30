-- Reversal of 0455: feedback no longer carries a triage status.
--
-- WHAT THIS COSTS: which feedback was read or resolved, who did it and which
-- ticket each item became is lost; the audit events that recorded each change
-- remain. Deploy a build that does not read triage_status first, or the
-- founder console's feedback inbox fails to load.

begin;

drop index if exists public.feedback_triage_status_created;

alter table public.feedback
  drop constraint if exists feedback_triaged_by_shape;

alter table public.feedback
  drop constraint if exists feedback_triage_status_known;

alter table public.feedback
  drop column if exists support_ticket_id,
  drop column if exists triaged_by,
  drop column if exists triaged_at,
  drop column if exists triage_status;

delete from public.schema_migrations where filename = '0455_feedback_triage.sql';

commit;
