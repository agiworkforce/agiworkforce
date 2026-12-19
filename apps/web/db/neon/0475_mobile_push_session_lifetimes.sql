-- =============================================================================
-- Migration 0475: a phone's push registration lives only as long as the
--                 sign-in session that made it
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : MOBILE-PUSH-REVOCATION-ORDER-01. A registration the server had
--          already admitted could commit after both sign-out releases had
--          deleted the phone's row, and put the signed-out account's push
--          token back: its notifications reached the lock screen until another
--          account registered on the phone. Nothing on the server recorded that
--          the session which made the registration had ended.
--
-- Shape  : mobile_push_session_lifetimes holds one row per phone, account and
--          sign-in session. A registration takes that row's lock and writes
--          only while it has not ended; a sign-out release ends it first and
--          then deletes the phone's row, so whichever commits second sees the
--          other. An ended row is never reopened: the same session can never
--          register this phone again, a new sign-in is a new session.
--          mobile_devices.registration_session_id records which session wrote the
--          row: a sign-out release deletes the row unless a session whose
--          lifetime opened after the releasing session's wrote it.
--
-- Access : app_rls reads and writes only the signed-in account's own rows.
--
-- Erasure: the profile foreign key cascades. A row is session state, not
--          subject content, so the export names it without its rows.
--
-- Depends: 0013 (mobile_devices), 0054 (current_app_user_id), 0076
--          (touch_row_updated_at)
-- =============================================================================

begin;

alter table public.mobile_devices
  add column if not exists registration_session_id text
    check (registration_session_id is null or char_length(registration_session_id) between 1 and 200);

create table if not exists public.mobile_push_session_lifetimes (
  id uuid primary key default gen_random_uuid(),
  device_id uuid not null,
  user_id text not null references public.profiles(id) on delete cascade,
  identity_session_id text not null
    check (char_length(identity_session_id) between 1 and 200),
  ended_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mobile_push_session_lifetimes_session_key
    unique (device_id, user_id, identity_session_id)
);

create index if not exists idx_mobile_push_session_lifetimes_user
  on public.mobile_push_session_lifetimes (user_id);

drop trigger if exists mobile_push_session_lifetimes_touch_updated_at
  on public.mobile_push_session_lifetimes;
create trigger mobile_push_session_lifetimes_touch_updated_at
  before update on public.mobile_push_session_lifetimes
  for each row execute function public.touch_row_updated_at();

grant select, insert, update, delete on public.mobile_push_session_lifetimes to app_rls;

alter table public.mobile_push_session_lifetimes enable row level security;
alter table public.mobile_push_session_lifetimes force row level security;

drop policy if exists mobile_push_session_lifetimes_user_isolation
  on public.mobile_push_session_lifetimes;
create policy mobile_push_session_lifetimes_user_isolation
  on public.mobile_push_session_lifetimes
  for all to app_rls
  using (user_id = (select public.current_app_user_id()))
  with check (user_id = (select public.current_app_user_id()));

comment on table public.mobile_push_session_lifetimes is
  'One row per phone, account and sign-in session that registered for push. A sign-out release ends it, and an ended row refuses every later registration from that session. app_rls sees only the signed-in account''s own rows.';
comment on column public.mobile_devices.registration_session_id is
  'The sign-in session whose registration wrote this row; a sign-out release keeps the row only when a newer session of the same account wrote it.';

commit;
