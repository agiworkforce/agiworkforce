-- Reversal of 0462: Free cloud usage goes back to the early-access cohort only.
--
-- WHAT THIS COSTS: every Free account outside the cohort is refused cloud usage
-- again ("open by invitation"), and the public Free emergency line returns to 0.
-- Usage already recorded is unchanged.

begin;

update public.free_usage_controls
   set outside_cohort_mode = null,
       cohort_enabled = true,
       provisional_five_hour_microusd = null,
       provisional_weekly_microusd = null,
       provisional_monthly_microusd = null,
       updated_at = now()
 where id;

update public.free_usage_budget_lines
   set limit_microusd = 0,
       updated_at = now()
 where id = 'public_free_all_day';

delete from public.schema_migrations where filename = '0462_free_plan_open_to_every_account.sql';

commit;
