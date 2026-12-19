-- =============================================================================
-- Migration 0479: an emailed conversation link can be revoked
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database (applied to an isolated local
--                   clone for development).
--
-- Why    : the link a signed-out customer (or a locked-out account holder)
--          receives by email is a signed token. Signed tokens cannot be
--          revoked one by one, so each conversation carries an epoch the token
--          names: the server bumps it when the case is resolved or closed, the
--          contact address changes, the conversation is claimed into an
--          account, or an account recovery completes, and every link minted
--          before stops working at once (security audit F1, 2026-12-13).
--
-- Depends: 0476 (support conversation spine)
-- =============================================================================

begin;

alter table public.support_handoff_sessions
  add column if not exists access_epoch integer not null default 0;

alter table public.support_handoff_sessions
  drop constraint if exists support_conversations_access_epoch_check;
alter table public.support_handoff_sessions
  add constraint support_conversations_access_epoch_check check (access_epoch >= 0);

comment on column public.support_handoff_sessions.access_epoch is
  'Generation of the emailed access links to this conversation. A link names the epoch it was minted in; bumping it (case resolved or closed, contact changed, claimed into an account, recovery completed) revokes every earlier link.';

commit;
