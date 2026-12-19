-- =============================================================================
-- Migration 0476: one support conversation, with the ticket as its case record
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database (applied to an isolated local
--                   clone for development).
--
-- Why    : support had three message stores that never met. The assistant's
--          turns lived only in the browser and vanished when the messenger
--          closed; a live handoff kept its own messages
--          (support_handoff_messages) behind a wait deadline; a ticket kept a
--          third thread (support_ticket_replies) that only the settings page
--          read. A reply a support specialist wrote on a ticket therefore never
--          reached the conversation the customer was having, and nothing
--          carried an assignee, a response deadline, an internal note or who
--          was answering. Decision and design:
--          docs/decisions/2026-12-13-support-conversation-spine.md and
--          docs/specs/support-ecosystem/README.md.
--
-- Shape  : support_handoff_sessions IS the support conversation. The table keeps
--          its name (renaming it would touch erasure, export, retention and
--          every reader for no behavioural gain); from this migration a row is
--          created when a customer first writes, not when they ask for a person.
--          support_handoff_messages is the one thread: customer ('user'),
--          assistant ('ai'), support specialist ('agent') and status events
--          ('system'), ordered by a per-conversation seq that the conversation
--          row allocates (message_seq), so two writers serialise on the row
--          instead of racing to max(seq) + 1.
--          `handler` says who answers now. The assistant may write only while it
--          is 'ai'; asking for a person moves it to 'human_requested', a
--          specialist taking the case to 'human', and only staff move it back.
--          support_tickets is the case: one per conversation (unique index),
--          with status, assignee, category, priority, response deadlines and an
--          optimistic-concurrency version. Its messages are the conversation's.
--          Internal notes, the case history, the assistant's investigation
--          record, feedback and outbound notifications are separate tables, so
--          a customer read of the thread cannot select a note by construction.
--
-- Legacy : every existing ticket without a conversation gets one, holding the
--          ticket's opening message and its replies in their original order.
--          support_ticket_replies is then no longer written; a later migration
--          drops it once nothing reads it. The live-wait statuses stay storable
--          for historical rows; new conversations use 'active' and 'closed'.
--
-- Access : every new table is service-context only, like 0089: no privilege for
--          app_rls, forced row-level security with no policy. Customer reads go
--          through lib/support/conversation with an explicit owner predicate;
--          staff reads go through the tickets.manage capability.
--
-- Retention: a conversation that a ticket references can no longer be purged
--          by the handoff retention sweep (the foreign key is now RESTRICT); the
--          sweep removes only conversations no ticket holds. Erasure deletes
--          tickets before conversations, so it is unaffected.
--
-- Depends: 0024 (support_tickets), 0089 (handoff tables), 0222 (ticket link),
--          0299 (billing_refund_requests), 0037 (profiles)
-- =============================================================================

begin;

-- -----------------------------------------------------------------------------
-- 1. The conversation
-- -----------------------------------------------------------------------------

alter table public.support_handoff_sessions
  alter column contact_email drop not null,
  alter column reason drop not null,
  alter column summary set default '',
  alter column transcript set default '[]'::jsonb;

alter table public.support_handoff_sessions
  drop constraint if exists support_handoff_sessions_status_check;
alter table public.support_handoff_sessions
  add constraint support_handoff_sessions_status_check
    check (status in ('active', 'waiting', 'connected', 'closed', 'emailed',
                      'timed_out_emailed', 'cancelled', 'undeliverable'));

alter table public.support_handoff_sessions
  add column if not exists handler text not null default 'ai',
  add column if not exists handler_changed_at timestamptz,
  add column if not exists handler_changed_by text,
  add column if not exists title text,
  add column if not exists message_seq bigint not null default 0,
  add column if not exists last_customer_message_at timestamptz,
  add column if not exists last_ai_message_at timestamptz,
  add column if not exists last_staff_message_at timestamptz,
  add column if not exists resolution text,
  add column if not exists resolution_at timestamptz;

alter table public.support_handoff_sessions
  drop constraint if exists support_conversations_handler_check;
alter table public.support_handoff_sessions
  add constraint support_conversations_handler_check
    check (handler in ('ai', 'human_requested', 'human'));

alter table public.support_handoff_sessions
  drop constraint if exists support_conversations_title_check;
alter table public.support_handoff_sessions
  add constraint support_conversations_title_check
    check (title is null or char_length(title) between 1 and 160);

alter table public.support_handoff_sessions
  drop constraint if exists support_conversations_message_seq_check;
alter table public.support_handoff_sessions
  add constraint support_conversations_message_seq_check check (message_seq >= 0);

alter table public.support_handoff_sessions
  drop constraint if exists support_conversations_resolution_check;
alter table public.support_handoff_sessions
  add constraint support_conversations_resolution_check
    check (
      (resolution is null and resolution_at is null)
      or (resolution in ('ai_confirmed', 'ai_unconfirmed', 'human', 'abandoned', 'duplicate')
          and resolution_at is not null)
    );

comment on table public.support_handoff_sessions is
  'One support conversation (named for its origin as a live handoff). Created when a customer first writes. Its messages are the single thread the customer, the assistant and support staff share; the ticket that references it is the case record.';
comment on column public.support_handoff_sessions.handler is
  'Who answers now: ai, human_requested (a ticket is waiting for staff) or human (a specialist holds it). The assistant may write only while this is ai; only staff return a conversation to ai.';
comment on column public.support_handoff_sessions.message_seq is
  'The last seq allocated in support_handoff_messages for this conversation. Writers increment it in the statement that inserts the message, so concurrent writers serialise on this row.';
comment on column public.support_handoff_sessions.resolution is
  'How the conversation ended, from evidence: ai_confirmed (the customer said the answer resolved it), ai_unconfirmed (closed with no ticket and no confirmation), human (a ticket was resolved), abandoned, duplicate. Analytics count only ai_confirmed as resolved by the assistant.';

-- Existing rows: who was answering, and where the cursor stands.
update public.support_handoff_sessions
   set handler = case status
                   when 'waiting' then 'human_requested'
                   when 'connected' then 'human'
                   else 'ai'
                 end
 where handler = 'ai';

update public.support_handoff_sessions s
   set message_seq = coalesce(m.max_seq, 0)
  from (select session_id, max(seq) as max_seq
          from public.support_handoff_messages
         group by session_id) m
 where m.session_id = s.id;

create index if not exists idx_support_conversations_owner_recent
  on public.support_handoff_sessions (owner_session_key, last_activity_at desc);

-- -----------------------------------------------------------------------------
-- 2. The thread
-- -----------------------------------------------------------------------------

alter table public.support_handoff_messages
  drop constraint if exists support_handoff_messages_author_check;
alter table public.support_handoff_messages
  add constraint support_handoff_messages_author_check
    check (author in ('user', 'ai', 'agent', 'system'));

alter table public.support_handoff_messages
  add column if not exists kind text not null default 'message',
  add column if not exists event_type text,
  add column if not exists author_user_id text,
  add column if not exists author_display_name text,
  add column if not exists client_message_id text,
  add column if not exists payload jsonb not null default '{}'::jsonb;

-- Historical specialist messages: attribute them to the specialist the
-- conversation was connected to, so the attribution rule below holds for them.
update public.support_handoff_messages m
   set author_user_id = coalesce(s.agent_user_id, 'legacy-support-agent')
  from public.support_handoff_sessions s
 where m.session_id = s.id
   and m.author = 'agent'
   and m.author_user_id is null;

alter table public.support_handoff_messages
  drop constraint if exists support_messages_kind_check;
alter table public.support_handoff_messages
  add constraint support_messages_kind_check
    check (
      (kind = 'message' and event_type is null)
      or (kind = 'event' and author = 'system' and event_type ~ '^[a-z][a-z0-9_]{0,63}$')
    );

alter table public.support_handoff_messages
  drop constraint if exists support_messages_agent_attributed;
alter table public.support_handoff_messages
  add constraint support_messages_agent_attributed
    check (author <> 'agent' or author_user_id is not null);

alter table public.support_handoff_messages
  drop constraint if exists support_messages_display_name_check;
alter table public.support_handoff_messages
  add constraint support_messages_display_name_check
    check (author_display_name is null or char_length(author_display_name) between 1 and 80);

alter table public.support_handoff_messages
  drop constraint if exists support_messages_client_id_check;
alter table public.support_handoff_messages
  add constraint support_messages_client_id_check
    check (client_message_id is null or client_message_id ~ '^[A-Za-z0-9_-]{8,64}$');

alter table public.support_handoff_messages
  drop constraint if exists support_messages_payload_check;
alter table public.support_handoff_messages
  add constraint support_messages_payload_check check (jsonb_typeof(payload) = 'object');

-- A retried send with the same client id is the same message, not a second one.
create unique index if not exists support_messages_one_per_client_id
  on public.support_handoff_messages (session_id, client_message_id)
  where client_message_id is not null;

comment on column public.support_handoff_messages.author is
  'user (the customer), ai (the support assistant), agent (a support specialist, named by author_user_id) or system (a status event). Every row is customer-visible; internal notes live in support_ticket_notes.';
comment on column public.support_handoff_messages.payload is
  'Customer-safe structure for rendering: an assistant answer''s citations, abstention and offered actions, or an event''s details. Never model reasoning, tool input, internal notes or staff-only findings.';
comment on column public.support_handoff_messages.author_display_name is
  'The first name shown to the customer for a specialist message, captured when it was written. Never an email address or user id.';

-- -----------------------------------------------------------------------------
-- 3. The case
-- -----------------------------------------------------------------------------

alter table public.support_tickets
  alter column user_id drop not null;

alter table public.support_tickets
  drop constraint if exists support_tickets_status_check;
alter table public.support_tickets
  add constraint support_tickets_status_check
    check (status in ('open', 'in_progress', 'awaiting_customer', 'resolved', 'closed'));

alter table public.support_tickets
  add column if not exists assigned_to_user_id text
    references public.profiles(id) on delete set null,
  add column if not exists assigned_at timestamptz,
  add column if not exists category text not null default 'other',
  add column if not exists product_surface text,
  add column if not exists escalation_reason text,
  add column if not exists handover jsonb not null default '{}'::jsonb,
  add column if not exists tags text[] not null default '{}'::text[],
  add column if not exists waiting_on text not null default 'support',
  add column if not exists first_response_due_at timestamptz,
  add column if not exists response_due_at timestamptz,
  add column if not exists first_response_at timestamptz,
  add column if not exists last_customer_message_at timestamptz,
  add column if not exists last_staff_message_at timestamptz,
  add column if not exists reopened_count integer not null default 0,
  add column if not exists reopened_at timestamptz,
  add column if not exists closed_at timestamptz,
  add column if not exists version integer not null default 1;

alter table public.support_tickets
  drop constraint if exists support_tickets_category_check;
alter table public.support_tickets
  add constraint support_tickets_category_check
    check (category in ('account_access', 'billing', 'refund', 'subscription', 'usage_limits',
                        'technical', 'models', 'integrations', 'privacy', 'feedback', 'other'));

alter table public.support_tickets
  drop constraint if exists support_tickets_product_surface_check;
alter table public.support_tickets
  add constraint support_tickets_product_surface_check
    check (product_surface is null
           or product_surface in ('web', 'ios', 'android', 'desktop', 'chrome', 'vscode', 'cli'));

alter table public.support_tickets
  drop constraint if exists support_tickets_escalation_reason_check;
alter table public.support_tickets
  add constraint support_tickets_escalation_reason_check
    check (escalation_reason is null
           or escalation_reason in ('user_requested', 'ai_recommended', 'ai_unable', 'refund_review',
                                    'account_access', 'policy_exception', 'staff_initiated',
                                    'form', 'appeal', 'recovery'));

alter table public.support_tickets
  drop constraint if exists support_tickets_handover_check;
alter table public.support_tickets
  add constraint support_tickets_handover_check check (jsonb_typeof(handover) = 'object');

alter table public.support_tickets
  drop constraint if exists support_tickets_waiting_on_check;
alter table public.support_tickets
  add constraint support_tickets_waiting_on_check
    check (waiting_on in ('support', 'customer', 'none'));

alter table public.support_tickets
  drop constraint if exists support_tickets_assignment_is_dated;
alter table public.support_tickets
  add constraint support_tickets_assignment_is_dated
    check ((assigned_to_user_id is null) = (assigned_at is null));

alter table public.support_tickets
  drop constraint if exists support_tickets_counters_check;
alter table public.support_tickets
  add constraint support_tickets_counters_check
    check (reopened_count >= 0 and version >= 1);

comment on column public.support_tickets.handover is
  'Staff-only structured handover written when the case opens: the issue in one line, verified findings from the assistant''s tool runs, steps already tried, actions taken and references. Never model reasoning or the system prompt.';
comment on column public.support_tickets.response_due_at is
  'When support owes the customer its next reply, from the configured business calendar and the ticket priority. Null while waiting on the customer or once resolved.';
comment on column public.support_tickets.version is
  'Optimistic concurrency: every staff change names the version it read and increments it, so two specialists cannot overwrite each other''s change unseen.';

-- Legacy tickets get a conversation holding their opening message and replies.
create temporary table support_ticket_backfill on commit drop as
  select t.id as ticket_id, gen_random_uuid() as session_id
    from public.support_tickets t
   where t.handoff_session_id is null;

insert into public.support_handoff_sessions
  (id, reference_id, owner_user_id, owner_session_key, surface, status, handler,
   contact_email, summary, transcript, title, created_at, updated_at, last_activity_at,
   closed_at)
select b.session_id,
       'AGI-' || to_char(t.created_at at time zone 'UTC', 'YYYYMMDD') || '-'
         || upper(substr(md5(t.id::text), 1, 8)),
       t.user_id,
       t.user_id,
       'web-app',
       case when t.status = 'closed' then 'closed' else 'active' end,
       'human',
       t.email,
       '',
       '[]'::jsonb,
       left(t.subject, 160),
       t.created_at,
       t.updated_at,
       t.updated_at,
       case when t.status = 'closed' then t.updated_at end
  from support_ticket_backfill b
  join public.support_tickets t on t.id = b.ticket_id;

insert into public.support_handoff_messages (session_id, seq, author, body, created_at)
select b.session_id, 1, 'user', t.message, t.created_at
  from support_ticket_backfill b
  join public.support_tickets t on t.id = b.ticket_id;

insert into public.support_handoff_messages
  (session_id, seq, author, author_user_id, body, created_at)
select coalesce(b.session_id, t.handoff_session_id),
       case when b.session_id is not null then 1 else s.message_seq end
         + row_number() over (partition by r.ticket_id order by r.created_at, r.id),
       case when r.is_staff then 'agent' else 'user' end,
       case when r.is_staff then r.user_id end,
       r.message,
       r.created_at
  from public.support_ticket_replies r
  join public.support_tickets t on t.id = r.ticket_id
  left join support_ticket_backfill b on b.ticket_id = t.id
  left join public.support_handoff_sessions s on s.id = t.handoff_session_id;

update public.support_tickets t
   set handoff_session_id = b.session_id
  from support_ticket_backfill b
 where b.ticket_id = t.id;

update public.support_handoff_sessions s
   set message_seq = m.max_seq
  from (select session_id, max(seq) as max_seq
          from public.support_handoff_messages
         group by session_id) m
 where m.session_id = s.id
   and s.message_seq < m.max_seq;

update public.support_tickets
   set escalation_reason = 'form'
 where escalation_reason is null;

-- One case per conversation; a reopened case is the same ticket.
-- destructive: the non-unique lookup index is replaced by the unique one below, which serves the same reads; no row is lost.
drop index if exists public.idx_support_tickets_handoff;
create unique index if not exists support_tickets_one_per_conversation
  on public.support_tickets (handoff_session_id)
  where handoff_session_id is not null;

-- The case keeps its conversation: the retention sweep may no longer delete it.
alter table public.support_tickets
  drop constraint if exists support_tickets_handoff_session_id_fkey;
alter table public.support_tickets
  add constraint support_tickets_handoff_session_id_fkey
    foreign key (handoff_session_id) references public.support_handoff_sessions(id)
    on delete restrict;

alter table public.support_tickets
  drop constraint if exists support_tickets_has_owner;
alter table public.support_tickets
  add constraint support_tickets_has_owner
    check (user_id is not null or handoff_session_id is not null);

create index if not exists idx_support_tickets_inbox
  on public.support_tickets (status, waiting_on, response_due_at);
create index if not exists idx_support_tickets_assignee
  on public.support_tickets (assigned_to_user_id, updated_at desc)
  where assigned_to_user_id is not null;
create index if not exists idx_support_tickets_category
  on public.support_tickets (category, created_at desc);

comment on table public.support_ticket_replies is
  'Superseded by 0476: replies are messages in the ticket''s conversation. Copied there by 0476 and no longer written; dropped by a later migration.';

-- -----------------------------------------------------------------------------
-- 4. Internal notes (staff only, never in the thread)
-- -----------------------------------------------------------------------------

create table if not exists public.support_ticket_notes (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_user_id text not null check (char_length(author_user_id) between 1 and 255),
  body text not null check (char_length(body) between 1 and 8000),
  client_note_id text check (client_note_id is null or client_note_id ~ '^[A-Za-z0-9_-]{8,64}$'),
  created_at timestamptz not null default now()
);

comment on table public.support_ticket_notes is
  'Internal notes on a support case. Staff only: no customer route selects this table, and it is a separate table so a thread query cannot return a note.';

create index if not exists idx_support_ticket_notes_ticket
  on public.support_ticket_notes (ticket_id, created_at);
create unique index if not exists support_ticket_notes_one_per_client_id
  on public.support_ticket_notes (ticket_id, client_note_id)
  where client_note_id is not null;

-- -----------------------------------------------------------------------------
-- 5. Case history
-- -----------------------------------------------------------------------------

create table if not exists public.support_ticket_events (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  actor_kind text not null check (actor_kind in ('customer', 'ai', 'staff', 'system')),
  actor_user_id text,
  event_type text not null check (event_type ~ '^[a-z][a-z0-9_]{0,63}$'),
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object'),
  created_at timestamptz not null default now(),
  constraint support_ticket_events_staff_attributed
    check (actor_kind <> 'staff' or actor_user_id is not null)
);

comment on table public.support_ticket_events is
  'Every change to a support case (created, assigned, status, priority, category, handler, reply, note, refund) with actor, before and after. Staff only. Sensitive staff actions are also written to security_audit_logs.';

create index if not exists idx_support_ticket_events_ticket
  on public.support_ticket_events (ticket_id, created_at);
create index if not exists idx_support_ticket_events_type
  on public.support_ticket_events (event_type, created_at);

-- -----------------------------------------------------------------------------
-- 6. The assistant's investigation and action record
-- -----------------------------------------------------------------------------

create table if not exists public.support_tool_runs (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.support_handoff_sessions(id) on delete cascade,
  ticket_id uuid references public.support_tickets(id) on delete set null,
  actor_kind text not null check (actor_kind in ('ai', 'staff', 'customer')),
  actor_user_id text,
  tool text not null check (tool ~ '^[a-z][a-z0-9_.]{0,63}$'),
  kind text not null check (kind in ('read', 'action')),
  status text not null check (status in ('pending', 'succeeded', 'failed', 'refused')),
  summary text not null check (char_length(summary) between 1 and 2000),
  findings jsonb not null default '{}'::jsonb check (jsonb_typeof(findings) = 'object'),
  error_code text check (error_code is null or error_code ~ '^[a-z][a-z0-9_]{0,63}$'),
  idempotency_key text check (idempotency_key is null or char_length(idempotency_key) between 8 and 200),
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  constraint support_tool_runs_settled_is_dated
    check ((status = 'pending') = (finished_at is null)),
  constraint support_tool_runs_staff_attributed
    check (actor_kind <> 'staff' or actor_user_id is not null)
);

comment on table public.support_tool_runs is
  'What the support assistant (or a specialist) checked or did in a conversation: tool, outcome and a verified, redacted finding. Staff see it as the investigation record; it never holds model reasoning, prompts or raw provider payloads.';

create index if not exists idx_support_tool_runs_session
  on public.support_tool_runs (session_id, started_at);
create index if not exists idx_support_tool_runs_tool
  on public.support_tool_runs (tool, status, started_at);
create unique index if not exists support_tool_runs_one_per_idempotency_key
  on public.support_tool_runs (tool, idempotency_key)
  where idempotency_key is not null;

-- -----------------------------------------------------------------------------
-- 7. Customer feedback
-- -----------------------------------------------------------------------------

create table if not exists public.support_feedback (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.support_handoff_sessions(id) on delete cascade,
  ticket_id uuid references public.support_tickets(id) on delete set null,
  kind text not null check (kind in ('answer', 'csat', 'resolution')),
  message_seq bigint,
  helpful boolean,
  rating smallint check (rating is null or rating between 1 and 5),
  comment text check (comment is null or char_length(comment) <= 2000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint support_feedback_shape
    check (
      (kind = 'answer' and message_seq is not null and helpful is not null and rating is null)
      or (kind = 'csat' and message_seq is null and rating is not null and helpful is null)
      or (kind = 'resolution' and message_seq is null and helpful is not null and rating is null)
    )
);

comment on table public.support_feedback is
  'Customer feedback: answer (was this assistant reply helpful), resolution (did this resolve your issue, the evidence for an assistant resolution) and csat (1 to 5 after a case closes). One row per kind and message; a change updates it.';

create unique index if not exists support_feedback_one_per_target
  on public.support_feedback (session_id, kind, coalesce(message_seq, -1));

-- -----------------------------------------------------------------------------
-- 8. Outbound notifications
-- -----------------------------------------------------------------------------

create table if not exists public.support_notifications (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.support_handoff_sessions(id) on delete cascade,
  ticket_id uuid references public.support_tickets(id) on delete set null,
  channel text not null check (channel in ('email')),
  event_type text not null check (event_type ~ '^[a-z][a-z0-9_]{0,63}$'),
  dedupe_key text not null unique check (char_length(dedupe_key) between 8 and 200),
  status text not null default 'pending'
    check (status in ('pending', 'sent', 'failed', 'blocked', 'suppressed')),
  provider_message_id text,
  error text check (error is null or char_length(error) <= 500),
  attempts integer not null default 0 check (attempts >= 0),
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  constraint support_notifications_sent_is_dated
    check ((status = 'sent') = (sent_at is not null))
);

comment on table public.support_notifications is
  'One outbound support notification (an email that a specialist replied, a case changed state, a refund decision). dedupe_key makes a retry or a double event send once. The recipient is resolved from the case at send time and not stored here.';

create index if not exists idx_support_notifications_pending
  on public.support_notifications (created_at)
  where status in ('pending', 'failed');

-- -----------------------------------------------------------------------------
-- 9. Refund requests know which conversation asked for them
-- -----------------------------------------------------------------------------

alter table public.billing_refund_requests
  add column if not exists support_session_id uuid
    references public.support_handoff_sessions(id) on delete set null,
  add column if not exists support_ticket_id uuid
    references public.support_tickets(id) on delete set null,
  add column if not exists requested_via text not null default 'form';

alter table public.billing_refund_requests
  drop constraint if exists billing_refund_requests_requested_via_check;
alter table public.billing_refund_requests
  add constraint billing_refund_requests_requested_via_check
    check (requested_via in ('form', 'support_assistant', 'staff'));

create index if not exists idx_billing_refund_requests_support_session
  on public.billing_refund_requests (support_session_id)
  where support_session_id is not null;

-- -----------------------------------------------------------------------------
-- 10. Deny by default for the user-context role
-- -----------------------------------------------------------------------------

revoke all on public.support_ticket_notes from public, app_rls;
revoke all on public.support_ticket_events from public, app_rls;
revoke all on public.support_tool_runs from public, app_rls;
revoke all on public.support_feedback from public, app_rls;
revoke all on public.support_notifications from public, app_rls;

alter table public.support_ticket_notes enable row level security;
alter table public.support_ticket_notes force row level security;
alter table public.support_ticket_events enable row level security;
alter table public.support_ticket_events force row level security;
alter table public.support_tool_runs enable row level security;
alter table public.support_tool_runs force row level security;
alter table public.support_feedback enable row level security;
alter table public.support_feedback force row level security;
alter table public.support_notifications enable row level security;
alter table public.support_notifications force row level security;

drop trigger if exists set_support_feedback_updated_at on public.support_feedback;
create trigger set_support_feedback_updated_at
  before update on public.support_feedback
  for each row execute function public.set_row_updated_at();

commit;

-- =============================================================================
-- VERIFICATION, run MANUALLY on a throwaway branch before production.
-- (Commented so it never runs during apply.)
-- =============================================================================
-- -- 1. An internal note is not reachable from the thread:
-- --    select * from public.support_handoff_messages where body = '<a note body>';
-- --    EXPECT: no row; notes exist only in support_ticket_notes.
--
-- -- 2. A conversation can hold only one case:
-- --    insert two support_tickets rows with the same handoff_session_id.
-- --    EXPECT: unique violation (support_tickets_one_per_conversation).
--
-- -- 3. A specialist message must name its author:
-- --    insert into support_handoff_messages (session_id, seq, author, body)
-- --      values ('<id>', 99, 'agent', 'x');
-- --    EXPECT: check violation (support_messages_agent_attributed).
--
-- -- 4. A conversation a case holds cannot be purged:
-- --    delete from support_handoff_sessions where id = '<id with a ticket>';
-- --    EXPECT: foreign key violation.
--
-- -- 5. A retried send is one message:
-- --    insert the same (session_id, client_message_id) twice.
-- --    EXPECT: unique violation on the second.
-- =============================================================================
