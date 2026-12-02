-- =============================================================================
-- Migration 0462: Free cloud usage is open to every account, limited per user
--
-- NOT YET APPLIED : draft only, pending explicit approval before running.
--
-- Why    : the owner decided on 2026-12-01 that Free matches ChatGPT Free: every
--          account gets the Free plan's allowance with no invitation and no end
--          date, and each account is limited on its own, not by a pool shared
--          by all Free users. Until now an account outside the early-access
--          cohort was refused ('waitlist') and the cohort ended on 2027-01-01.
--
-- Shape  : free_usage_controls switches the outside-cohort mode to
--          provisional_free and turns the cohort off, so every Free account
--          takes the same path. The provisional windows are the Free plan's
--          windows from packages/contracts/types/src/managed-usage-limits.ts
--          (1,500 / 1,800 / 2,000 credits per short window / week / month at
--          5,000 micro-USD a credit; Free's short window is 24 hours); change
--          them there and here together.
--          public_free_all_day stays as an emergency stop for the whole Free
--          plan, set high enough that per-user windows are what users meet.
--          provisional_ip_daily_microusd stays null: no per-network cap.
--
-- Access : unchanged. No grant or policy changes.
--
-- Depends: 0439 (early-access cohort), 0440 (free usage controls and lines)
-- =============================================================================

begin;

update public.free_usage_controls
   set outside_cohort_mode = 'provisional_free',
       cohort_enabled = false,
       provisional_five_hour_microusd = 7500000,
       provisional_weekly_microusd = 9000000,
       provisional_monthly_microusd = 10000000,
       updated_at = now()
 where id;

update public.free_usage_budget_lines
   set limit_microusd = 100000000,
       active = true,
       updated_at = now()
 where id = 'public_free_all_day';

commit;
