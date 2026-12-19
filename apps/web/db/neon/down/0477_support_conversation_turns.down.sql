-- Reversal of 0477: conversation starts are no longer idempotent, assistant
-- turns are no longer leased, and the provider's refund state is forgotten.
--
-- WHAT THIS COSTS: a retried conversation start can create a second
-- conversation; an assistant turn in flight when this runs loses its lease
-- (its reply is then written without the turn guard by a build that still has
-- it, or not at all by one that does not); the provider refund id, status,
-- failure reason and last check time are dropped. Refund requests themselves,
-- their status and their decisions are untouched.

begin;

drop index if exists public.idx_billing_refund_requests_provider_refund;
alter table public.billing_refund_requests
  drop constraint if exists billing_refund_requests_provider_refund_id_check,
  drop constraint if exists billing_refund_requests_provider_refund_status_check,
  drop constraint if exists billing_refund_requests_provider_failure_reason_check;
alter table public.billing_refund_requests
  drop column if exists provider_refund_id,
  drop column if exists provider_refund_status,
  drop column if exists provider_refund_checked_at,
  drop column if exists provider_failure_reason;

drop index if exists public.idx_support_conversations_ai_turn;
drop index if exists public.support_conversations_one_per_client_id;

alter table public.support_handoff_sessions
  drop constraint if exists support_conversations_ai_turn_check,
  drop constraint if exists support_conversations_client_id_check,
  drop constraint if exists support_conversations_product_surface_check;

alter table public.support_handoff_sessions
  drop column if exists client_conversation_id,
  drop column if exists product_surface,
  drop column if exists last_customer_seq,
  drop column if exists ai_answered_seq,
  drop column if exists ai_turn_token,
  drop column if exists ai_turn_started_at,
  drop column if exists ai_turn_through_seq;

delete from public.schema_migrations where filename = '0477_support_conversation_turns.sql';

commit;
