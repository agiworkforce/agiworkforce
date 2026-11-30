-- =============================================================================
-- Migration 0455: feedback carries a triage status the founder console sets
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : feedback had no status, so the console could not tell what had been
--          read, what was dealt with, or which ticket a report turned into.
--          The founder console marks an item read or resolved and can open a
--          support ticket from it (docs/specs/ceo-dashboard).
--
-- Shape  : public.feedback gains triage_status ('new', 'read', 'resolved'),
--          when and by which platform operator it last changed, and the
--          support ticket opened from it. Every change is also an audit event
--          carrying the old and new status.
--
-- Access : unchanged. feedback stays service context only for these columns;
--          no app_rls grant is added.
--
-- Empty  : existing rows read 'new'.
--
-- Depends: 0016 (feedback), 0024 (support_tickets)
-- =============================================================================

begin;

alter table public.feedback
  add column if not exists triage_status text not null default 'new',
  add column if not exists triaged_at timestamptz,
  add column if not exists triaged_by text,
  add column if not exists support_ticket_id uuid references public.support_tickets (id) on delete set null;

alter table public.feedback
  add constraint feedback_triage_status_known
    check (triage_status in ('new', 'read', 'resolved'));

alter table public.feedback
  add constraint feedback_triaged_by_shape
    check (triaged_by is null or char_length(triaged_by) between 1 and 255);

create index if not exists feedback_triage_status_created
  on public.feedback (triage_status, created_at desc);

comment on column public.feedback.triage_status is
  'new, read or resolved, set by a platform operator in the founder console. Each change is an audit event with the old and new value.';
comment on column public.feedback.support_ticket_id is
  'The support ticket the founder console opened from this feedback, if any.';

commit;
