-- =============================================================================
-- Migration 0444: live voice sessions count against the plan's concurrency
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : the plan's concurrent-turn ceiling was taken only by chat. A live
--          voice session is the longest-running managed work there is, and an
--          account could open one per conversation from as many devices as it
--          liked, each billing the provider by the minute. The chat slot cannot
--          hold it: it ages out after six minutes and would stop the account
--          chatting while it talks.
--
-- Shape  : one row per session start, written before anything is reserved or
--          any provider session is opened, under a per-user advisory lock taken
--          by the caller (hashtextextended('agi:live-voice-admission:' || user,
--          0)), so starts from several devices are counted one after another.
--          A row counts while its voice_sessions row is active, or while it has
--          none yet and is younger than the start window the caller passes. A
--          start that failed sets released_at. Rows for sessions in the
--          conversation being started do not count: that start supersedes them.
--
-- Access : forced row level security with the owner policy voice_sessions
--          uses; app_rls may read, write and prune its own rows.
--
-- Empty  : no rows; nothing is backfilled. Sessions already running when this
--          applies are not counted until they end, which only admits more.
--
-- Depends: 0260 (voice_sessions), profiles, web_conversations
-- =============================================================================

begin;

create table public.live_voice_admissions (
  voice_session_id uuid primary key,
  user_id text not null references public.profiles(id) on delete cascade,
  conversation_id uuid not null references public.web_conversations(id) on delete cascade,
  admitted_at timestamptz not null default now(),
  released_at timestamptz,
  constraint live_voice_admissions_released_after_admitted
    check (released_at is null or released_at >= admitted_at)
);

create index idx_live_voice_admissions_user_open
  on public.live_voice_admissions (user_id, admitted_at)
  where released_at is null;

revoke all on public.live_voice_admissions from public, app_rls;
grant select, insert, update, delete on public.live_voice_admissions to app_rls;

alter table public.live_voice_admissions enable row level security;
alter table public.live_voice_admissions force row level security;

create policy live_voice_admissions_owner
  on public.live_voice_admissions for all to app_rls
  using (user_id = (select public.current_app_user_id()))
  with check (user_id = (select public.current_app_user_id()));

comment on table public.live_voice_admissions is
  'One row per live voice session start, counted against the plan''s concurrent-turn ceiling while its session runs or is still starting. Written under a per-user advisory lock before any spend.';
comment on column public.live_voice_admissions.released_at is
  'Set when a start failed before its session was recorded, so it stops counting at once rather than when its start window lapses.';

commit;
