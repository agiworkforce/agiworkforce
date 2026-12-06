-- =============================================================================
-- Migration 0464: a chat can continue a full one, with a summary and a link
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a Free chat that reaches its plan's context cap is refused before
--          any provider call (docs/specs/plan-context-window/spec.md R2). New
--          chat opens a conversation headed "Continued from <title>" that
--          carries a summary of the original as context. The link and the
--          summary belong to the new conversation's own row: a branch would
--          copy every message, and a summary stored as a first message would
--          render as a bubble on clients that predate it.
--
-- Shape  : web_conversations gains
--          - continued_from_conversation_id: the chat this one continues, set
--            only by the server at creation and never changed. Conversations
--            are soft-deleted, so the foreign key acts only at a hard purge;
--            readers resolve the link live and hide a deleted original.
--          - continuation_summary: the summary written from the original, read
--            into the first turns' prompt inside the summarised-history fence
--            and shown to the owner under the header's Summary disclosure.
--          - continuation_summary_untrusted: the summarised span may have held
--            tool output from outside the trust boundary, so the summary is
--            fenced with the untrusted tag the tool gate reads.
--
-- Access : unchanged. The row-level security policies on web_conversations
--          cover the new columns; no grant or policy changes.
--
-- Empty  : no backfill. Every existing row reads null, null and false.
--
-- Depends: 0001 (web_conversations)
-- =============================================================================

begin;

alter table public.web_conversations
  add column if not exists continued_from_conversation_id uuid
    references public.web_conversations(id) on delete set null,
  add column if not exists continuation_summary text,
  add column if not exists continuation_summary_untrusted boolean not null default false;

alter table public.web_conversations
  drop constraint if exists web_conversations_continuation_summary_length;
alter table public.web_conversations
  add constraint web_conversations_continuation_summary_length
    check (continuation_summary is null or char_length(continuation_summary) <= 4000);

alter table public.web_conversations
  drop constraint if exists web_conversations_continuation_not_self;
alter table public.web_conversations
  add constraint web_conversations_continuation_not_self
    check (continued_from_conversation_id is distinct from id);

-- Keeps the set-null at a hard purge from scanning the table.
create index if not exists web_conversations_continued_from_idx
  on public.web_conversations (continued_from_conversation_id)
  where continued_from_conversation_id is not null;

comment on column public.web_conversations.continued_from_conversation_id is
  'The conversation this one continues, set by the server when New chat follows a full chat. Never changed after creation; readers resolve it live and hide an original that is deleted or unreadable.';
comment on column public.web_conversations.continuation_summary is
  'A summary of the original conversation, written by the compaction summariser when this one was created. The owner''s own content: exported, readable in the chat, and removed with the row.';
comment on column public.web_conversations.continuation_summary_untrusted is
  'The summarised span may have held tool output from outside the trust boundary, so the summary is fenced as untrusted history when injected.';

commit;

-- =============================================================================
-- VERIFICATION - run MANUALLY on a local database before any other target.
-- (Commented so it never runs during apply.)
-- =============================================================================
-- -- 1. Every existing row is untouched:
-- --    SELECT count(*) FROM public.web_conversations
-- --     WHERE continued_from_conversation_id IS NOT NULL
-- --        OR continuation_summary IS NOT NULL
-- --        OR continuation_summary_untrusted;                    -- EXPECT: 0
