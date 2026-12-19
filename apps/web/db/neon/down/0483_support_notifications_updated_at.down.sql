-- Reversal of 0483: support notifications no longer record when they last changed.
--
-- WHAT THIS COSTS: the time each notification row last changed is lost. Status,
-- attempts, error, sent_at and the provider message id are unchanged. No
-- application statement writes updated_at, so the build can stay as it is.

begin;

drop trigger if exists set_support_notifications_updated_at on public.support_notifications;

alter table public.support_notifications
  drop column if exists updated_at;

delete from public.schema_migrations where filename = '0483_support_notifications_updated_at.sql';

commit;
