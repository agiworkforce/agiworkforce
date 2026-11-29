-- Reversal of 0440: the early-access cohort, its codes and the Free usage
-- controls row are removed.
--
-- WHAT THIS COSTS: every cohort membership, its source and end date, every
-- cohort invite code and every operator value in the controls row (cohort
-- switch, cap, end date, outside-cohort mode, provisional windows, kill
-- switches) is lost. Reverse 0441 first: its admission function reads these
-- tables. Code that calls early_access_redeem_code or free_usage_admit must be
-- rolled back before this runs.

begin;

drop function public.early_access_redeem_code(text, text);
drop function public.early_access_enroll(text, text, uuid, boolean);

alter table public.early_access_cohort_members disable row level security;
drop table public.early_access_cohort_members;
alter table public.early_access_codes disable row level security;
drop table public.early_access_codes;
alter table public.free_usage_controls disable row level security;
drop table public.free_usage_controls;

delete from public.schema_migrations
where filename = '0440_early_access_cohort.sql';

commit;
