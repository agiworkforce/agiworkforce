-- =============================================================================
-- Migration 0477: idempotent conversation starts, one assistant turn at a time,
--                 and provider-verified refund state
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database (applied to an isolated local
--                   clone for development).
--
-- Why    : 0476 made the support conversation durable. Three things it left
--          open:
--          1. A customer's first message starts a conversation. A retried start
--             (a dropped response, two tabs) must return the same conversation,
--             so the client names it (client_conversation_id), unique per owner.
--          2. The assistant answers after the response returns (next/server
--             after()), so two quick customer messages could start two
--             overlapping turns, and a turn killed mid-flight would leave the
--             customer watching a typing indicator forever. The conversation row
--             now holds the in-flight turn: a lease token, when it started, and
--             the customer seq it answers. A turn is claimed and released by
--             compare-and-set on the token, its reply is inserted only while the
--             token is still its own and handler is 'ai', and a lease older
--             than the configured bound is expired by the next read, which posts
--             an assistant_unavailable event in the same statement.
--          3. A Stripe refund can stay pending or fail after it is created;
--             billing_refund_requests.status (pending, refunded, declined) left
--             no trace of that. The provider's own refund state is recorded
--             beside it.
--
-- Shape  : columns only, on existing tables. No new table, no backfill beyond
--          defaults. ai_answered_seq and last_customer_seq start at the
--          conversation's highest customer message so no historical message
--          looks unanswered.
--
-- Access : unchanged (service context only, as 0089 and 0476).
--
-- Depends: 0476 (support conversation spine), 0299 (billing_refund_requests)
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. Idempotent conversation start, and where it was started
-- -----------------------------------------------------------------------------

alter table public.support_handoff_sessions
  add column if not exists client_conversation_id text,
  add column if not exists product_surface text;

alter table public.support_handoff_sessions
  drop constraint if exists support_conversations_client_id_check;
alter table public.support_handoff_sessions
  add constraint support_conversations_client_id_check
    check (client_conversation_id is null or client_conversation_id ~ '^[A-Za-z0-9_-]{8,64}$');

alter table public.support_handoff_sessions
  drop constraint if exists support_conversations_product_surface_check;
alter table public.support_handoff_sessions
  add constraint support_conversations_product_surface_check
    check (product_surface is null
           or product_surface in ('web', 'ios', 'android', 'desktop', 'chrome', 'vscode', 'cli'));

-- Two tabs starting the same conversation at once: the unique index picks one.
create unique index if not exists support_conversations_one_per_client_id
  on public.support_handoff_sessions (owner_session_key, client_conversation_id)
  where client_conversation_id is not null;

comment on column public.support_handoff_sessions.client_conversation_id is
  'Client-generated id of the request that started the conversation, so a retried start returns the same row. Unique per owner; cleared when an anonymous conversation is claimed into an account.';

-- -----------------------------------------------------------------------------
-- 2. One assistant turn at a time
-- -----------------------------------------------------------------------------

alter table public.support_handoff_sessions
  add column if not exists last_customer_seq bigint not null default 0,
  add column if not exists ai_answered_seq bigint not null default 0,
  add column if not exists ai_turn_token uuid,
  add column if not exists ai_turn_started_at timestamptz,
  add column if not exists ai_turn_through_seq bigint;

alter table public.support_handoff_sessions
  drop constraint if exists support_conversations_ai_turn_check;
alter table public.support_handoff_sessions
  add constraint support_conversations_ai_turn_check
    check (
      (ai_turn_token is null) = (ai_turn_started_at is null)
      and (ai_turn_token is null) = (ai_turn_through_seq is null)
      and last_customer_seq >= 0
      and ai_answered_seq >= 0
    );

update public.support_handoff_sessions s
   set last_customer_seq = m.max_seq,
       ai_answered_seq = m.max_seq
  from (select session_id, max(seq) as max_seq
          from public.support_handoff_messages
         where author = 'user'
         group by session_id) m
 where m.session_id = s.id;

-- The read path finds leases past their bound without scanning idle rows.
create index if not exists idx_support_conversations_ai_turn
  on public.support_handoff_sessions (ai_turn_started_at)
  where ai_turn_token is not null;

comment on column public.support_handoff_sessions.ai_turn_token is
  'Lease of the assistant turn in flight, null when none. Claimed and released by compare-and-set; the assistant''s reply is inserted only while this is still the writer''s token and handler is ai.';
comment on column public.support_handoff_sessions.ai_turn_through_seq is
  'The highest customer seq the in-flight turn answers. A customer message with a higher seq is answered by the next turn.';
comment on column public.support_handoff_sessions.ai_answered_seq is
  'The highest customer seq the assistant has answered or given up on (assistant_unavailable).';

-- -----------------------------------------------------------------------------
-- 3. Provider-verified refund state
-- -----------------------------------------------------------------------------

alter table public.billing_refund_requests
  add column if not exists provider_refund_id text,
  add column if not exists provider_refund_status text,
  add column if not exists provider_refund_checked_at timestamptz,
  add column if not exists provider_failure_reason text;

alter table public.billing_refund_requests
  drop constraint if exists billing_refund_requests_provider_refund_id_check;
alter table public.billing_refund_requests
  add constraint billing_refund_requests_provider_refund_id_check
    check (provider_refund_id is null or char_length(provider_refund_id) between 3 and 255);

alter table public.billing_refund_requests
  drop constraint if exists billing_refund_requests_provider_refund_status_check;
alter table public.billing_refund_requests
  add constraint billing_refund_requests_provider_refund_status_check
    check (provider_refund_status is null
           or provider_refund_status in ('pending', 'requires_action', 'succeeded', 'failed', 'canceled'));

alter table public.billing_refund_requests
  drop constraint if exists billing_refund_requests_provider_failure_reason_check;
alter table public.billing_refund_requests
  add constraint billing_refund_requests_provider_failure_reason_check
    check (provider_failure_reason is null or char_length(provider_failure_reason) <= 64);

create index if not exists idx_billing_refund_requests_provider_refund
  on public.billing_refund_requests (provider_refund_id)
  where provider_refund_id is not null;

comment on column public.billing_refund_requests.provider_refund_status is
  'The payment provider''s own state of the refund, read from its webhook or a read-back. status stays pending, refunded or declined; a failed provider refund leaves status pending with this column failed, for Finance to retry or decline.';

commit;
