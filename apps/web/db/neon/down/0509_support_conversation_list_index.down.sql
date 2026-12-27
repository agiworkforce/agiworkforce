-- Reversal of 0509: drops the conversation list index.
--
-- WHAT THIS COSTS: no data. The conversation list still works and reads its table
-- in full.

begin;

drop index if exists public.support_conversations_recent;

delete from public.schema_migrations where filename = '0509_support_conversation_list_index.sql';

commit;
