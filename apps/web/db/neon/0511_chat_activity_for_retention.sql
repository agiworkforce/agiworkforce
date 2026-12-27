-- =============================================================================
-- Migration 0511: a chat keeps when it was last taken part in, beside its place in the list
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : updated_at orders every list of chats, so since the lists stopped
--          jumping only a message moves it. Enforced workspace retention read
--          the same column: a chat that was archived, starred, given another
--          model or put into a project was deleted earlier than before, and so
--          was the project it was put into.
--
-- Shape  : web_conversations.last_activity_at, null until such a change. Rows
--          changed before this file carry that time in updated_at, so there is
--          nothing to backfill. Retention reads the later of the two.
--
-- Order  : before the build that writes the column.
-- Reverse: down/0511_chat_activity_for_retention.down.sql
-- =============================================================================

begin;
set local lock_timeout = '5s';

alter table public.web_conversations
  add column if not exists last_activity_at timestamptz;

comment on column public.web_conversations.last_activity_at is
  'Last change other than a message, a new name or a pin. Workspace retention counts from the later of this and updated_at; no list is ordered by it.';

commit;
