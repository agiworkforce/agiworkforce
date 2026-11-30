-- Reversal of 0447: voice sessions no longer record their backend model.
--
-- WHAT THIS COSTS: the voice model picker can no longer choose the backend a
-- live session delegates to, and every session is priced at its plan's voice
-- backend slot again. Deploy the build that does not read or write these
-- columns first.

begin;

alter table public.voice_sessions
  drop constraint if exists voice_sessions_backend_price_model_id_bounded,
  drop constraint if exists voice_sessions_backend_model_id_bounded,
  drop constraint if exists voice_sessions_backend_models_together;

alter table public.voice_sessions
  drop column if exists backend_price_model_id,
  drop column if exists backend_model_id;

delete from public.schema_migrations
 where filename = '0447_voice_sessions_backend_model.sql';

commit;
