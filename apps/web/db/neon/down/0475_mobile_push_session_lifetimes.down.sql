-- Reversal of 0475: push registrations are no longer tied to the session that
-- made them.
--
-- WHAT THIS COSTS: a registration the server admitted before a sign-out can
-- again commit after it and restore the signed-out account's notifications on
-- the phone (MOBILE-PUSH-REVOCATION-ORDER-01). Roll the web build back first:
-- a build that still writes the table or the column fails its push
-- registrations until it is replaced.

begin;

drop policy if exists mobile_push_session_lifetimes_user_isolation
  on public.mobile_push_session_lifetimes;
alter table public.mobile_push_session_lifetimes disable row level security;
drop trigger if exists mobile_push_session_lifetimes_touch_updated_at
  on public.mobile_push_session_lifetimes;
drop index if exists public.idx_mobile_push_session_lifetimes_user;
alter table public.mobile_push_session_lifetimes
  drop constraint if exists mobile_push_session_lifetimes_session_key;
drop table if exists public.mobile_push_session_lifetimes;

alter table public.mobile_devices drop column if exists registration_session_id;

delete from public.schema_migrations
 where filename = '0475_mobile_push_session_lifetimes.sql';

commit;
