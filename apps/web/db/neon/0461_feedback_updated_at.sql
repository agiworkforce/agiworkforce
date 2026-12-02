-- =============================================================================
-- Migration 0461: feedback records when it last changed
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : 0457 made feedback a row the founder console rewrites in place
--          (triage status, the support ticket opened from it), but the row had
--          no update time (check:resource-metadata). triaged_at is not that
--          time: it moves only with the console's own statements, while the
--          support_ticket_id foreign key (on delete set null) also rewrites the
--          row when its ticket goes.
--
-- Shape  : feedback gains updated_at, kept by the set_row_updated_at trigger on
--          every update, including one the foreign key makes.
--
-- Access : unchanged. No grant or policy changes.
--
-- Empty  : existing rows read their triage time, else their creation time,
--          which is when each last changed.
--
-- Depends: 0016 (feedback), 0076 (set_row_updated_at), 0457 (triaged_at)
-- =============================================================================

begin;

alter table public.feedback
  add column if not exists updated_at timestamptz;

update public.feedback
   set updated_at = coalesce(triaged_at, created_at)
 where updated_at is null;

alter table public.feedback
  alter column updated_at set default now();

drop trigger if exists set_feedback_updated_at on public.feedback;
create trigger set_feedback_updated_at
  before update on public.feedback
  for each row execute function public.set_row_updated_at();

comment on column public.feedback.updated_at is
  'When the row last changed: a triage change, a support ticket opened from it, or that ticket''s removal clearing support_ticket_id.';

commit;
