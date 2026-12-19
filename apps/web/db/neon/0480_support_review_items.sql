-- =============================================================================
-- Migration 0480: a queue of unsuccessful support conversations for staff review
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database (applied to an isolated local
--                   clone for development).
--
-- Why    : administrators must be able to review the conversations the
--          assistant did not resolve and correct the knowledge gaps behind them
--          (founder, 2026-12-13). The server records one item per signal: an
--          assistant reply that abstained, an answer the customer marked
--          unhelpful, a hand-over because the assistant was unable, a help
--          article contradicting a specialist's statement, or a tool that
--          failed. Staff mark an item reviewed with a note.
--
-- Access : staff only, service context, like the other support staff tables.
--
-- Depends: 0476 (support conversation spine)
-- =============================================================================

begin;

create table if not exists public.support_review_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.support_handoff_sessions(id) on delete cascade,
  ticket_id uuid references public.support_tickets(id) on delete set null,
  message_seq bigint check (message_seq is null or message_seq >= 1),
  kind text not null check (kind in ('abstention', 'negative_feedback', 'ai_unable_escalation',
                                     'knowledge_conflict', 'tool_failure')),
  reason text not null check (reason ~ '^[a-z][a-z0-9_.]{0,63}$'),
  created_at timestamptz not null default now(),
  reviewed_at timestamptz,
  reviewed_by text check (reviewed_by is null or char_length(reviewed_by) between 1 and 255),
  note text check (note is null or char_length(note) between 1 and 2000),
  constraint support_review_items_review_is_complete
    check ((reviewed_at is null) = (reviewed_by is null)),
  constraint support_review_items_note_needs_review
    check (note is null or reviewed_at is not null)
);

comment on table public.support_review_items is
  'Unsuccessful support conversations queued for staff review: an abstention, a negative answer rating, an escalation because the assistant was unable, a knowledge conflict or a failed tool. Staff only; one row per signal and message.';

-- One item per signal, message and reason: a retried turn or a changed rating does not queue twice.
create unique index if not exists support_review_items_one_per_signal
  on public.support_review_items (session_id, kind, coalesce(message_seq, -1), reason);
create index if not exists idx_support_review_items_open
  on public.support_review_items (created_at desc)
  where reviewed_at is null;
create index if not exists idx_support_review_items_kind
  on public.support_review_items (kind, created_at desc);

revoke all on public.support_review_items from public, app_rls;
alter table public.support_review_items enable row level security;
alter table public.support_review_items force row level security;

commit;
