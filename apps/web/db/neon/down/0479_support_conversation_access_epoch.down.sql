-- Reversal of 0479.
--
-- WHAT THIS COSTS: emailed conversation links can no longer be revoked by
-- epoch; a build that still reads the column fails to verify every link, so
-- signed-out customers must reopen support from the same browser.

begin;

alter table public.support_handoff_sessions
  drop constraint if exists support_conversations_access_epoch_check;
alter table public.support_handoff_sessions
  drop column if exists access_epoch;

delete from public.schema_migrations
 where filename = '0479_support_conversation_access_epoch.sql';

commit;
