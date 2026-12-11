-- =============================================================================
-- Migration 0465: a desktop sign-in grant remembers when the session that made
-- it began
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a session lasts 30 days from its start, however often it is used.
--          The desktop grant and redeem pair (0334) mints a new session from
--          one in the browser, and the new session counted its 30 days from the
--          redemption, so a browser session that was about to end could be
--          handed on, again and again, and never end. The grant now records
--          when the session it was made from began, and the redemption starts
--          the new session's lifetime from that time (security finding S-F26).
--
-- Shape  : desktop_sign_in_grants gains origin_session_started_at, nullable.
--          Grants already waiting to be redeemed (they last a minute) and any
--          grant made by a build that does not yet record it stay null, and a
--          null is read as the grant's own created_at.
--
-- Access : unchanged. The row is still readable and writable only by its own
--          user through desktop_sign_in_grants_user_isolation (0334), which
--          covers every column; the new column holds a time, not a credential.
--          No grant or policy changes.
--
-- Depends: 0334_desktop_sign_in_grants
-- =============================================================================

begin;

alter table public.desktop_sign_in_grants
  add column if not exists origin_session_started_at timestamptz;

comment on column public.desktop_sign_in_grants.origin_session_started_at is
  'When the browser session that made this grant began. The session the desktop app receives ends at this time plus the absolute session lifetime, so handing a sign-in on never restarts it. Null reads as created_at.';

commit;
