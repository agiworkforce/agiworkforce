-- Reversal of 0482.
--
-- WHAT THIS COSTS: cases filed as accessibility become 'other', so the desk can
-- no longer tell them apart from the rest; their conversations and messages
-- are untouched.

begin;

update public.support_tickets set category = 'other' where category = 'accessibility';

alter table public.support_tickets
  drop constraint if exists support_tickets_category_check;
alter table public.support_tickets
  add constraint support_tickets_category_check
    check (category in ('account_access', 'billing', 'refund', 'subscription', 'usage_limits',
                        'technical', 'models', 'integrations', 'privacy', 'feedback', 'other'));

delete from public.schema_migrations where filename = '0482_support_accessibility_category.sql';

commit;
