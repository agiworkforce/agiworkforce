-- =============================================================================
-- Migration 0482: an accessibility barrier is its own support case category
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database (applied to an isolated local
--                   clone for development).
--
-- Why    : the accessibility statement promises a dedicated channel for
--          reporting a barrier, handled at top priority. The retired ticket
--          panel carried it as a subject line; the conversation spine needs it
--          as a case category the messenger can open and the desk can filter
--          (known flaw WEB-SUPPORT-ACCESSIBILITY-CHANNEL-01).
--
-- Depends: 0476 (support_tickets_category_check)
-- =============================================================================

begin;

alter table public.support_tickets
  drop constraint if exists support_tickets_category_check;
alter table public.support_tickets
  add constraint support_tickets_category_check
    check (category in ('account_access', 'billing', 'refund', 'subscription', 'usage_limits',
                        'technical', 'models', 'integrations', 'privacy', 'accessibility',
                        'feedback', 'other'));

commit;
