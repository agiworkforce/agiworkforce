-- =============================================================================
-- Migration 0478: record the recipient's email preference on each support
--                 notification, and index the support retention sweeps
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database (applied to an isolated local
--                   clone for development).
--
-- Why    : support update emails are transactional replies to the customer's
--          own request, so they are sent even when the address has
--          unsubscribed from other mail (lead decision 2026-12-13); the outbox
--          row records the preference the dispatcher saw, so the decision can
--          be audited per email.
--          The retention rule (D-2026-12-13-11): a signed-out conversation with
--          no case is purged a configured number of days after its last
--          activity, and a closed case whose conversation has no owner account
--          a configured number of days after it closed. Both sweeps select only
--          signed-out rows, so partial indexes keep them off the full tables.
--
-- Depends: 0476 (support_notifications, support_tickets.closed_at), 0089
-- =============================================================================

begin;

alter table public.support_notifications
  add column if not exists recipient_preference text;

alter table public.support_notifications
  drop constraint if exists support_notifications_recipient_preference_check;
alter table public.support_notifications
  add constraint support_notifications_recipient_preference_check
    check (recipient_preference is null
           or recipient_preference in ('subscribed', 'unsubscribed', 'no_record'));

comment on column public.support_notifications.recipient_preference is
  'The recipient''s email preference when the dispatcher sent this notification: subscribed, unsubscribed (sent anyway: a transactional reply to the customer''s own case) or no_record.';

create index if not exists idx_support_conversations_signed_out_activity
  on public.support_handoff_sessions (last_activity_at)
  where owner_user_id is null;

create index if not exists idx_support_tickets_signed_out_closed
  on public.support_tickets (closed_at)
  where user_id is null and closed_at is not null;

commit;
