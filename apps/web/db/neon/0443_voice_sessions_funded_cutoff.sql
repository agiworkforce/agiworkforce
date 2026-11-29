-- =============================================================================
-- Migration 0443: a live voice session ends at the time it was funded for
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : live voice is reserved one minute at a time, and only the browser
--          stopped the call when the next minute was refused. A tab that kept
--          its WebRTC connection open without asking for the next minute kept
--          the provider session running and billing the company: the lease
--          sweep closed the row at the last check-in, but nothing told the
--          provider, and the provider's own duration limit is not documented.
--          A session closed by its tab, superseded by another device or swept
--          as abandoned was likewise never ended at the provider.
--
--          Settlement had no durable mark either: a closed row whose
--          settlement threw was never retried, and the reservation sweep later
--          refunded it as an unknown outcome while the provider had been paid.
--
-- Shape  : voice_sessions.funded_seconds is how much of the session, counted
--          from started_at, has been reserved or granted. The session create
--          writes one block and each extension raises it. Null on rows written
--          before this migration, which the code reads as one block.
--
--          provider_ended_at and provider_end_result record that the server
--          ended the provider session itself (closed, not_found, unconfirmed,
--          unreachable or not_attempted), provider_usage_seconds the duration
--          the provider reported when it closed, and provider_end_attempts how
--          many times the server tried. A closed row with no provider end is
--          still to be ended at the provider.
--
--          settled_at is when the session's reservation, or its monthly voice
--          allowance, was settled, and billed_seconds what the account was
--          billed for. A closed row with no settled_at is still to be settled,
--          and the sweep retries it. Provider seconds past billed_seconds are
--          recorded as cost the company absorbed, never billed.
--
-- Empty  : rows already closed are marked settled and their provider end
--          not_attempted at their closed_at, so the sweep does not reach back
--          into sessions that ended before this migration. Active rows keep
--          nulls and are ended and settled by the new code.
--
-- Depends: 0260 (voice_sessions)
-- =============================================================================

begin;

alter table public.voice_sessions
  add column funded_seconds integer,
  add column provider_ended_at timestamptz,
  add column provider_end_result text,
  add column provider_usage_seconds integer,
  add column provider_end_attempts smallint not null default 0,
  add column billed_seconds integer,
  add column settled_at timestamptz;

alter table public.voice_sessions
  add constraint voice_sessions_funded_seconds_positive
    check (funded_seconds is null or funded_seconds > 0),
  add constraint voice_sessions_provider_end_result_known
    check (
      provider_end_result is null
      or provider_end_result in ('closed', 'not_found', 'unconfirmed', 'unreachable', 'not_attempted')
    ),
  add constraint voice_sessions_provider_end_has_a_result
    check ((provider_ended_at is null) = (provider_end_result is null)),
  add constraint voice_sessions_provider_usage_non_negative
    check (provider_usage_seconds is null or provider_usage_seconds >= 0),
  add constraint voice_sessions_provider_end_attempts_non_negative
    check (provider_end_attempts >= 0),
  add constraint voice_sessions_billed_seconds_non_negative
    check (billed_seconds is null or billed_seconds >= 0),
  add constraint voice_sessions_settled_only_when_closed
    check (settled_at is null or status = 'closed');

update public.voice_sessions
   set settled_at = closed_at,
       provider_ended_at = closed_at,
       provider_end_result = 'not_attempted'
 where status = 'closed';

create index idx_voice_sessions_active_started
  on public.voice_sessions (started_at)
  where status = 'active';

create index idx_voice_sessions_closed_unfinished
  on public.voice_sessions (closed_at)
  where status = 'closed' and (provider_ended_at is null or settled_at is null);

comment on column public.voice_sessions.funded_seconds is
  'Seconds of the session, from started_at, that its reservation or voice allowance covers. Past it, plus a short grace, the server ends the session at the provider. Null on rows written before 0443, read as one block.';
comment on column public.voice_sessions.provider_ended_at is
  'When the server finished ending the provider session, or gave up. Null on a closed row means the provider session is still to be ended.';
comment on column public.voice_sessions.provider_end_result is
  'closed (the provider confirmed), not_found (the provider had no such session), unconfirmed (the close was sent, no confirmation arrived), unreachable (every attempt failed within the retry horizon) or not_attempted (closed before 0443).';
comment on column public.voice_sessions.provider_usage_seconds is
  'The session duration the provider reported when the server closed it: what the company pays for, which can exceed what the account is billed.';
comment on column public.voice_sessions.billed_seconds is
  'Seconds of the session the account was billed for at settlement, at most its funded time.';
comment on column public.voice_sessions.settled_at is
  'When the session was settled against its reservation or voice allowance. Null on a closed row means settlement is still to be retried.';

commit;
