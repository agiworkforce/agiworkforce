-- =============================================================================
-- Migration 0447: a live voice session records the backend model it delegates to
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : a live voice session hands searches, tools and thinking to a
--          backend Responses model. That model was always the plan's voice
--          backend slot, so every route that priced a session (create, extend,
--          close, the schedule and the abandoned-session sweep) looked it up
--          from the plan. The voice composer's model picker now chooses it, at
--          the start and from the next turn of a running call, so a session's
--          backend is no longer implied by its plan. Priced from the plan, a
--          session on a costlier picked model would be billed at the plan
--          default's rate.
--
-- Shape  : voice_sessions.backend_model_id is the backend the session
--          delegates to now; the picker shows it. backend_price_model_id is the
--          costliest backend the session has delegated to, raised and never
--          lowered when the picker changes mid-call; extension blocks and the
--          backend tokens are priced at it, because the browser reports those
--          tokens and could not be trusted to attribute them between models.
--          Both are null on rows written before this migration, which the code
--          prices at the plan's voice backend slot as before.
--
-- Empty  : existing rows keep nulls.
--
-- Depends: 0260 (voice_sessions)
-- =============================================================================

begin;

alter table public.voice_sessions
  add column backend_model_id text,
  add column backend_price_model_id text;

alter table public.voice_sessions
  add constraint voice_sessions_backend_models_together
    check ((backend_model_id is null) = (backend_price_model_id is null)),
  add constraint voice_sessions_backend_model_id_bounded
    check (backend_model_id is null or length(backend_model_id) between 1 and 128),
  add constraint voice_sessions_backend_price_model_id_bounded
    check (backend_price_model_id is null or length(backend_price_model_id) between 1 and 128);

comment on column public.voice_sessions.backend_model_id is
  'The backend Responses model the live session delegates searches, tools and thinking to now, as the voice model picker chose it. Null on rows written before 0447, which are priced at the plan voice backend slot.';
comment on column public.voice_sessions.backend_price_model_id is
  'The costliest backend the session has delegated to. Extension blocks and backend tokens are priced at it; it is raised, never lowered, when the picker changes during the call.';

commit;
