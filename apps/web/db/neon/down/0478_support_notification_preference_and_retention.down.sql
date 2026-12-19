-- Reversal of 0478.
--
-- WHAT THIS COSTS: the per-email record of the recipient's preference is
-- dropped; the retention sweeps lose their partial indexes and scan instead.

begin;

drop index if exists public.idx_support_tickets_signed_out_closed;
drop index if exists public.idx_support_conversations_signed_out_activity;

alter table public.support_notifications
  drop constraint if exists support_notifications_recipient_preference_check;
alter table public.support_notifications
  drop column if exists recipient_preference;

delete from public.schema_migrations
 where filename = '0478_support_notification_preference_and_retention.sql';

commit;
