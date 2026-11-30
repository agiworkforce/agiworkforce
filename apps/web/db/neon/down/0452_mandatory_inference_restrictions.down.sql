-- Reversal of 0452: the mandatory inference restriction store goes away.
--
-- WHAT THIS COSTS: every restriction an operator imposed and every catalog
-- hold the store remembered is lost, so a later rollback to an older catalog
-- can reopen a held route again (finding W16). Deploy a build that does not read
-- the store first: a build that reads it refuses all managed traffic on a cold
-- instance once the table is gone.

begin;

drop trigger if exists mandatory_inference_restrictions_lift_only
  on public.mandatory_inference_restrictions;
drop function if exists public.mandatory_inference_restrictions_lift_only();
drop index if exists public.mandatory_inference_restrictions_subject;
drop index if exists public.mandatory_inference_restrictions_one_active;
drop table if exists public.mandatory_inference_restrictions;
drop sequence if exists public.mandatory_inference_restriction_revision;

delete from public.schema_migrations
 where filename = '0452_mandatory_inference_restrictions.sql';

commit;
