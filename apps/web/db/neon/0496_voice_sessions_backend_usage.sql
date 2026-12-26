-- =============================================================================
-- Migration 0496: a live voice session keeps what the server metered of its backend
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : a live voice session's delegated backend is billed to the company
--          by the token and by the search, and the only record of it was the
--          report the browser sent when it closed the call. A tab that sent no
--          report, or a false one, left the spend out of the charge, the Free
--          budget and the cost ledger.
--
-- Shape  : voice_sessions.backend_usage holds what the server read from the
--          provider's own events while the call ran, one entry per provider
--          response id and per search id, so the overlapping readers of one
--          call and a replayed event merge into the same entry and nothing is
--          counted twice:
--          {"<response id>": {"m": model, "i": input, "o": output, "c": cached},
--           "<search id>": {"m": model, "s": 1}}
--          "m" is the model that ran it, so switching the model mid-call never
--          changes the price of an earlier reply. A reply heard to start and
--          not yet to end is {"m": model, "p": 1}; settlement waits for it.
--
-- Empty  : '{}' on every existing row: nothing was metered. A constant default
--          does not rewrite the table.
--
-- Access : the table's own grants, row policy and account deletion cover it.
--
-- Depends: 0260 (voice_sessions)
-- =============================================================================

begin;

alter table public.voice_sessions
  add column backend_usage jsonb not null default '{}'::jsonb,
  add constraint voice_sessions_backend_usage_is_an_object
    check (jsonb_typeof(backend_usage) = 'object') not valid;

comment on column public.voice_sessions.backend_usage is
  'Tokens and searches of the delegated backend as the server read them from the provider, keyed by the provider''s response or search id, each with the model that ran it. Settlement prices each at that model; the tab''s report only adds what is missing here.';

commit;
