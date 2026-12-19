-- Reversal of 0476: the read-only Free admission preview is removed.
--
-- WHAT THIS COSTS: the usage summary can no longer tell a Free account that a
-- Free program stop (the shared daily budget) refuses its turns, so a build
-- that calls the preview fails that read until it is replaced. Roll the web
-- build back first.

begin;

drop function if exists public.free_usage_admission_preview(text, text, text, text);

delete from public.schema_migrations where filename = '0476_free_usage_admission_preview.sql';

commit;
