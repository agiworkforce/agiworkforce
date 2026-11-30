-- =============================================================================
-- Migration 0450: a live voice session keeps the provider's active and standby split
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : GPT-Live bills a session's active seconds and its standby seconds
--          at different rates and reports them apart when the session closes.
--          voice_sessions kept only the blended usage.seconds, so nothing
--          could compare what the provider billed in each state with the
--          seconds AGI meters and charges (E2E-92: a 76 s session reported
--          28 seconds, and active seconds that fell between reports).
--
-- Shape  : provider_active_seconds and provider_standby_seconds hold the
--          figures exactly as the provider's session.closed sideband event
--          reported them (fractional, not rounded), null when it reported none.
--          They are evidence only: nothing prices or charges from them.
--
-- Empty  : null on every existing row.
--
-- Depends: 0260 (voice_sessions), 0433 (provider_usage_seconds)
-- =============================================================================

begin;

alter table public.voice_sessions
  add column provider_active_seconds numeric(12, 3),
  add column provider_standby_seconds numeric(12, 3),
  add constraint voice_sessions_provider_split_non_negative
    check (
      (provider_active_seconds is null or provider_active_seconds >= 0)
      and (provider_standby_seconds is null or provider_standby_seconds >= 0)
    );

comment on column public.voice_sessions.provider_active_seconds is
  'Active seconds the provider reported for the session when it closed, as reported. Evidence for reconciling metered seconds; never a price input.';
comment on column public.voice_sessions.provider_standby_seconds is
  'Standby seconds the provider reported for the session when it closed, as reported. Evidence for reconciling metered seconds; never a price input.';

commit;
