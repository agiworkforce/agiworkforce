-- =============================================================================
-- Migration 0445: a live voice session outlives its conversation until finished,
--                and voice spend is costed as voice
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : voice_sessions.conversation_id cascaded on delete. Purging a
--          conversation (retention, temporary-chat purge, any hard delete) while
--          its call was open deleted the session row, so nothing on our side
--          could end the provider session or settle its reservation: the tab
--          kept talking on the company's account and the reservation sweep later
--          refunded the hold. live_voice_admissions cascaded the same way, so a
--          call whose conversation was purged stopped counting against the plan.
--
-- Shape  : both conversation_id columns become nullable and their foreign keys
--          set null on delete, so the rows stay. A BEFORE DELETE trigger on
--          web_conversations first closes the conversation's open sessions with
--          close_reason 'conversation_deleted' at the moment of deletion. A
--          closed row without a provider end or settlement is what the voice
--          reconcile finishes: the funded-time check each open session already
--          has queued ends it at the provider and settles it, and the
--          reservation sweep is the backstop. The admission count compares
--          conversations with IS DISTINCT FROM, so a session whose conversation
--          is gone still counts while it runs.
--
--          Voice spend also gets its own cost capability: provider_cost_events
--          had no 'voice' value, so live voice and speech rows fell to 'chat'
--          and the founder economics view counted them as model spend. The
--          check constraint is rewritten with 'voice' added and nothing removed.
--
-- Empty  : no rows change; open sessions keep their conversation, and cost
--          rows already written keep the capability they were written with.
--
-- Depends: 0260 (voice_sessions), 0443 (provider end and settlement marks),
--          0444 (live_voice_admissions), 0303 (the capability list rewritten)
-- =============================================================================

begin;

alter table public.voice_sessions
  alter column conversation_id drop not null,
  drop constraint voice_sessions_conversation_id_fkey,
  add constraint voice_sessions_conversation_id_fkey
    foreign key (conversation_id) references public.web_conversations(id) on delete set null,
  add constraint voice_sessions_open_has_a_conversation
    check (status = 'closed' or conversation_id is not null);

alter table public.live_voice_admissions
  alter column conversation_id drop not null,
  drop constraint live_voice_admissions_conversation_id_fkey,
  add constraint live_voice_admissions_conversation_id_fkey
    foreign key (conversation_id) references public.web_conversations(id) on delete set null;

create function public.close_voice_sessions_for_deleted_conversation()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $$
begin
  update public.voice_sessions
     set status = 'closed',
         close_reason = 'conversation_deleted',
         closed_at = greatest(now(), started_at),
         last_seen_at = now()
   where conversation_id = old.id
     and status = 'active';
  return old;
end;
$$;

revoke all on function public.close_voice_sessions_for_deleted_conversation() from public, app_rls;

create trigger trg_web_conversations_close_voice_sessions
  before delete on public.web_conversations
  for each row
  execute function public.close_voice_sessions_for_deleted_conversation();

alter table public.provider_cost_events
  drop constraint if exists provider_cost_events_capability_check;

alter table public.provider_cost_events
  add constraint provider_cost_events_capability_check check (capability = any (array[
    'chat', 'image', 'video', 'transcription', 'voice', 'embedding', 'computer_use', 'sandbox',
    'tool', 'storage', 'database', 'vector', 'notification', 'email', 'egress', 'browser',
    'work_compute', 'code_compute', 'connector', 'artifact', 'visual', 'decision',
    'hosting', 'auth', 'cache', 'observability'
  ]));

comment on function public.close_voice_sessions_for_deleted_conversation() is
  'Closes a conversation''s open live voice sessions before the conversation is deleted, so the rows survive (conversation_id set null) for the voice reconcile to end at the provider and settle.';

commit;
