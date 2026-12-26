-- Reversal of 0489: drops the three list indexes.
--
-- WHAT THIS COSTS: no data. The feedback inbox and the conversation list still
-- work and read their tables in full.

begin;

drop index if exists public.support_conversations_recent;
drop index if exists public.feedback_support_ticket;
drop index if exists public.feedback_reports_recent;

delete from public.schema_migrations where filename = '0489_support_desk_list_indexes.sql';

commit;
