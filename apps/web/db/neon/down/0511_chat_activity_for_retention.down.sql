-- Reversal of 0511: workspace retention counts from the last message alone.
--
-- WHAT THIS COSTS: the time a chat was last archived, starred, moved to a
-- project or given another model. A workspace that enforces retention can delete
-- such a chat, and a project only such chats keep, at its next sweep. Switch the
-- enforcement off first where that matters.
--
-- ROLLBACK ORDER: roll the web build back first. The current one writes the column.

begin;
set local lock_timeout = '5s';

alter table public.web_conversations drop column if exists last_activity_at;

delete from public.schema_migrations
 where filename = '0511_chat_activity_for_retention.sql';

commit;
