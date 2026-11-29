-- Reversal of 0445: voice sessions and admissions cascade with their
-- conversation again.
--
-- WHAT THIS COSTS: purging a conversation during a live call deletes the
-- session row, so the provider session is never ended by the server and its
-- reservation is refunded while the provider is paid. Rows that already lost
-- their conversation are deleted, because the restored NOT NULL cannot hold
-- them; finish them first (the voice reconcile settles closed rows). Voice
-- cost rows are relabelled 'chat', which the economics view counts as model
-- spend again.

begin;

update public.provider_cost_events set capability = 'chat' where capability = 'voice';

alter table public.provider_cost_events
  drop constraint if exists provider_cost_events_capability_check;

alter table public.provider_cost_events
  add constraint provider_cost_events_capability_check check (capability = any (array[
    'chat', 'image', 'video', 'transcription', 'embedding', 'computer_use', 'sandbox', 'tool',
    'storage', 'database', 'vector', 'notification', 'email', 'egress', 'browser',
    'work_compute', 'code_compute', 'connector', 'artifact', 'visual', 'decision',
    'hosting', 'auth', 'cache', 'observability'
  ]));

drop trigger if exists trg_web_conversations_close_voice_sessions on public.web_conversations;
drop function if exists public.close_voice_sessions_for_deleted_conversation();

delete from public.live_voice_admissions where conversation_id is null;
alter table public.live_voice_admissions
  drop constraint if exists live_voice_admissions_conversation_id_fkey,
  add constraint live_voice_admissions_conversation_id_fkey
    foreign key (conversation_id) references public.web_conversations(id) on delete cascade,
  alter column conversation_id set not null;

delete from public.voice_sessions where conversation_id is null;
alter table public.voice_sessions
  drop constraint if exists voice_sessions_open_has_a_conversation,
  drop constraint if exists voice_sessions_conversation_id_fkey,
  add constraint voice_sessions_conversation_id_fkey
    foreign key (conversation_id) references public.web_conversations(id) on delete cascade,
  alter column conversation_id set not null;

delete from public.schema_migrations
 where filename = '0445_voice_sessions_outlive_their_conversation.sql';

commit;
