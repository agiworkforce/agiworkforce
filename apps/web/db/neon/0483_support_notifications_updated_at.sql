-- =============================================================================
-- Migration 0483: a support notification records when it last changed
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database (applied to an isolated local
--                   clone for development).
--
-- Why    : the notification dispatcher rewrites a row in place several times
--          (claiming it raises attempts, a failure writes status and error, the
--          recipient's email preference is recorded), but the row had no update
--          time (check:resource-metadata). sent_at is not that time: it moves
--          only when a send succeeds.
--
-- Shape  : support_notifications gains updated_at, kept by the
--          set_row_updated_at trigger on every update.
--
-- Access : unchanged. No grant or policy changes.
--
-- Empty  : existing rows read their send time, else their creation time.
--
-- Depends: 0076 (set_row_updated_at), 0476 (support_notifications)
-- =============================================================================

begin;

alter table public.support_notifications
  add column if not exists updated_at timestamptz;

update public.support_notifications
   set updated_at = coalesce(sent_at, created_at)
 where updated_at is null;

alter table public.support_notifications
  alter column updated_at set default now();

drop trigger if exists set_support_notifications_updated_at on public.support_notifications;
create trigger set_support_notifications_updated_at
  before update on public.support_notifications
  for each row execute function public.set_row_updated_at();

comment on column public.support_notifications.updated_at is
  'When the row last changed: a claim for sending, a send outcome, or the recipient''s recorded email preference.';

commit;
