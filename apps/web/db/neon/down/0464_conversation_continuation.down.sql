-- Reversal of 0464: chats no longer record what they continue.
--
-- WHAT THIS COSTS: every continued chat loses its "Continued from" link and the
-- summary it started from, so its next turns no longer carry the original's
-- context. Its own messages are unchanged. The release code that reads these
-- columns asks conversationContinuationSchemaReady first, but roll that release
-- back before running this, or the continuation route keeps answering 503 and
-- a probe cached as ready fails its next read.

begin;

drop index if exists public.web_conversations_continued_from_idx;

alter table public.web_conversations
  drop constraint if exists web_conversations_continuation_not_self,
  drop constraint if exists web_conversations_continuation_summary_length;

alter table public.web_conversations
  drop column if exists continuation_summary_untrusted,
  drop column if exists continuation_summary,
  drop column if exists continued_from_conversation_id;

delete from public.schema_migrations where filename = '0464_conversation_continuation.sql';

commit;
