-- Reversal of 0476: support goes back to three separate stores (live handoff,
-- ticket replies, browser-only assistant turns).
--
-- WHAT THIS COSTS (read before running):
--   * Internal notes, case history, the assistant's tool-run record, customer
--     feedback and the support notification outbox are dropped with their
--     tables.
--   * Every assistant ('ai') message is deleted: the old author vocabulary has
--     no assistant, which is why the messenger kept those turns in the browser.
--   * Conversations started after 0476 that never collected a contact email or
--     an escalation reason (the old schema requires both) are deleted with
--     their messages. A ticket that referenced one keeps its own opening
--     message and loses the link (the restored foreign key sets it null).
--   * Cases opened by signed-out customers (support_tickets.user_id null) are
--     deleted with their replies and escalations: the old schema requires an
--     account on every ticket.
--   * Tickets in 'awaiting_customer' become 'in_progress'.
--   * The conversations 0476 created for legacy tickets, and the copies of
--     ticket replies it wrote into existing conversations, are removed; the
--     replies themselves were never deleted from support_ticket_replies.
--   * Specialist replies written after 0476 stay in support_handoff_messages
--     (author 'agent') but are no longer shown by the ticket pages, which read
--     support_ticket_replies.
--   * Refund requests lose their link to the support conversation and how they
--     were requested; the requests themselves are untouched.

begin;

-- 1. Staff-only tables -------------------------------------------------------

drop trigger if exists set_support_feedback_updated_at on public.support_feedback;

drop index if exists public.idx_support_notifications_pending;
drop index if exists public.support_feedback_one_per_target;
drop index if exists public.idx_support_tool_runs_session;
drop index if exists public.idx_support_tool_runs_tool;
drop index if exists public.support_tool_runs_one_per_idempotency_key;
drop index if exists public.idx_support_ticket_events_ticket;
drop index if exists public.idx_support_ticket_events_type;
drop index if exists public.idx_support_ticket_notes_ticket;
drop index if exists public.support_ticket_notes_one_per_client_id;

alter table if exists public.support_notifications no force row level security;
alter table if exists public.support_notifications disable row level security;
alter table if exists public.support_feedback no force row level security;
alter table if exists public.support_feedback disable row level security;
alter table if exists public.support_tool_runs no force row level security;
alter table if exists public.support_tool_runs disable row level security;
alter table if exists public.support_ticket_events no force row level security;
alter table if exists public.support_ticket_events disable row level security;
alter table if exists public.support_ticket_notes no force row level security;
alter table if exists public.support_ticket_notes disable row level security;

drop table if exists public.support_notifications;
drop table if exists public.support_feedback;
drop table if exists public.support_tool_runs;
drop table if exists public.support_ticket_events;
drop table if exists public.support_ticket_notes;

-- 2. Refund requests ---------------------------------------------------------

drop index if exists public.idx_billing_refund_requests_support_session;
alter table public.billing_refund_requests
  drop constraint if exists billing_refund_requests_requested_via_check;
alter table public.billing_refund_requests
  drop column if exists support_session_id,
  drop column if exists support_ticket_id,
  drop column if exists requested_via;

-- 3. Undo the legacy backfill while the links still say what 0476 wrote ------

-- Copies of ticket replies written into a conversation the ticket already had.
delete from public.support_handoff_messages m
 using public.support_tickets t, public.support_ticket_replies r
 where t.handoff_session_id = m.session_id
   and r.ticket_id = t.id
   and r.message = m.body
   and r.created_at = m.created_at
   and m.author = case when r.is_staff then 'agent' else 'user' end;

-- Conversations 0476 created for tickets that had none: their reference id is
-- derived from the ticket, so they are identified exactly.
create temporary table support_ticket_backfill_undo on commit drop as
  select t.id as ticket_id, s.id as session_id
    from public.support_tickets t
    join public.support_handoff_sessions s on s.id = t.handoff_session_id
   where s.reference_id = 'AGI-' || to_char(t.created_at at time zone 'UTC', 'YYYYMMDD') || '-'
                          || upper(substr(md5(t.id::text), 1, 8));

update public.support_tickets t
   set handoff_session_id = null
  from support_ticket_backfill_undo b
 where b.ticket_id = t.id;

delete from public.support_handoff_sessions s
 using support_ticket_backfill_undo b
 where b.session_id = s.id;

-- 4. The case ----------------------------------------------------------------

drop index if exists public.idx_support_tickets_inbox;
drop index if exists public.idx_support_tickets_assignee;
drop index if exists public.idx_support_tickets_category;

alter table public.support_tickets
  drop constraint if exists support_tickets_has_owner;

-- The old schema requires an account on every ticket.
delete from public.support_tickets where user_id is null;

alter table public.support_tickets
  drop constraint if exists support_tickets_handoff_session_id_fkey;
alter table public.support_tickets
  add constraint support_tickets_handoff_session_id_fkey
    foreign key (handoff_session_id) references public.support_handoff_sessions(id)
    on delete set null;

drop index if exists public.support_tickets_one_per_conversation;
create index if not exists idx_support_tickets_handoff
  on public.support_tickets (handoff_session_id)
  where handoff_session_id is not null;

update public.support_tickets set status = 'in_progress' where status = 'awaiting_customer';

alter table public.support_tickets
  drop constraint if exists support_tickets_status_check;
alter table public.support_tickets
  add constraint support_tickets_status_check
    check (status in ('open', 'in_progress', 'resolved', 'closed'));

alter table public.support_tickets
  drop constraint if exists support_tickets_category_check,
  drop constraint if exists support_tickets_product_surface_check,
  drop constraint if exists support_tickets_escalation_reason_check,
  drop constraint if exists support_tickets_handover_check,
  drop constraint if exists support_tickets_waiting_on_check,
  drop constraint if exists support_tickets_assignment_is_dated,
  drop constraint if exists support_tickets_counters_check;

alter table public.support_tickets
  drop column if exists assigned_to_user_id,
  drop column if exists assigned_at,
  drop column if exists category,
  drop column if exists product_surface,
  drop column if exists escalation_reason,
  drop column if exists handover,
  drop column if exists tags,
  drop column if exists waiting_on,
  drop column if exists first_response_due_at,
  drop column if exists response_due_at,
  drop column if exists first_response_at,
  drop column if exists last_customer_message_at,
  drop column if exists last_staff_message_at,
  drop column if exists reopened_count,
  drop column if exists reopened_at,
  drop column if exists closed_at,
  drop column if exists version;

alter table public.support_tickets
  alter column user_id set not null;

comment on table public.support_ticket_replies is null;

-- 5. The thread --------------------------------------------------------------

delete from public.support_handoff_messages where author = 'ai';

drop index if exists public.support_messages_one_per_client_id;

alter table public.support_handoff_messages
  drop constraint if exists support_messages_kind_check,
  drop constraint if exists support_messages_agent_attributed,
  drop constraint if exists support_messages_display_name_check,
  drop constraint if exists support_messages_client_id_check,
  drop constraint if exists support_messages_payload_check;

alter table public.support_handoff_messages
  drop column if exists kind,
  drop column if exists event_type,
  drop column if exists author_user_id,
  drop column if exists author_display_name,
  drop column if exists client_message_id,
  drop column if exists payload;

alter table public.support_handoff_messages
  drop constraint if exists support_handoff_messages_author_check;
alter table public.support_handoff_messages
  add constraint support_handoff_messages_author_check
    check (author in ('user', 'agent', 'system'));

comment on column public.support_handoff_messages.author is null;

-- 6. The conversation --------------------------------------------------------

drop index if exists public.idx_support_conversations_owner_recent;

-- Conversations the old schema cannot hold (no contact email or reason).
delete from public.support_handoff_sessions
 where contact_email is null or reason is null;

update public.support_handoff_sessions
   set status = 'closed',
       closed_at = coalesce(closed_at, last_activity_at)
 where status = 'active';

alter table public.support_handoff_sessions
  drop constraint if exists support_conversations_handler_check,
  drop constraint if exists support_conversations_title_check,
  drop constraint if exists support_conversations_message_seq_check,
  drop constraint if exists support_conversations_resolution_check;

alter table public.support_handoff_sessions
  drop column if exists handler,
  drop column if exists handler_changed_at,
  drop column if exists handler_changed_by,
  drop column if exists title,
  drop column if exists message_seq,
  drop column if exists last_customer_message_at,
  drop column if exists last_ai_message_at,
  drop column if exists last_staff_message_at,
  drop column if exists resolution,
  drop column if exists resolution_at;

alter table public.support_handoff_sessions
  drop constraint if exists support_handoff_sessions_status_check;
alter table public.support_handoff_sessions
  add constraint support_handoff_sessions_status_check
    check (status in ('waiting', 'connected', 'closed', 'emailed',
                      'timed_out_emailed', 'cancelled', 'undeliverable'));

alter table public.support_handoff_sessions
  alter column contact_email set not null,
  alter column reason set not null,
  alter column summary drop default,
  alter column transcript drop default;

comment on table public.support_handoff_sessions is null;

delete from public.schema_migrations where filename = '0476_support_conversation_spine.sql';

commit;
