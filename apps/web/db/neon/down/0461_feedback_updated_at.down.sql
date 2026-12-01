-- Reversal of 0461: feedback no longer records when it last changed.
--
-- WHAT THIS COSTS: the time each feedback row last changed is lost. Triage
-- status, triaged_at, triaged_by and the support ticket link are unchanged.
-- No application statement writes updated_at, so the build can stay as it is.

begin;

drop trigger if exists set_feedback_updated_at on public.feedback;

alter table public.feedback
  drop column if exists updated_at;

delete from public.schema_migrations where filename = '0461_feedback_updated_at.sql';

commit;
