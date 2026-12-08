-- Reversal of 0469: the ads pilot tables go.
--
-- WHAT THIS COSTS: every row in the six tables is lost. That is each person's ad facts, decisions
-- and events (kept only 30 days anyway), each person's hidden ads and hidden topics, the daily
-- totals, and the house-ad catalogue, which is operator-managed and is not rebuilt by anything:
-- its reviewed creatives and their review records must be copied out first if they are wanted
-- again. Nobody sees a difference while the master switch is off.
--
-- ROLLBACK ORDER matters. Deploy a build that does not name these tables first. Account erasure
-- deletes from ad_events, ad_decisions, ad_turn_facts and ad_preferences, and the data export
-- reads them; once the tables are gone both fail on them. The ads routes and the recorder are
-- already inert with the switch off, but they must not run against a missing table either.

begin;

drop policy if exists ad_events_owner on public.ad_events;
drop index if exists public.ad_events_created_idx;
drop index if exists public.ad_events_user_idx;
alter table public.ad_events disable row level security;
drop table if exists public.ad_events;

drop policy if exists ad_decisions_owner on public.ad_decisions;
drop index if exists public.ad_decisions_created_idx;
drop index if exists public.ad_decisions_conversation_idx;
drop index if exists public.ad_decisions_user_idx;
drop index if exists public.ad_decisions_message_idx;
alter table public.ad_decisions disable row level security;
drop table if exists public.ad_decisions;

drop policy if exists ad_turn_facts_owner on public.ad_turn_facts;
drop index if exists public.ad_turn_facts_created_idx;
drop index if exists public.ad_turn_facts_user_idx;
drop index if exists public.ad_turn_facts_conversation_idx;
alter table public.ad_turn_facts disable row level security;
drop table if exists public.ad_turn_facts;

drop policy if exists ad_preferences_owner on public.ad_preferences;
drop trigger if exists set_ad_preferences_updated_at on public.ad_preferences;
alter table public.ad_preferences disable row level security;
drop table if exists public.ad_preferences;

drop policy if exists ad_house_creatives_serve_approved on public.ad_house_creatives;
drop trigger if exists set_ad_house_creatives_updated_at on public.ad_house_creatives;
drop index if exists public.ad_house_creatives_approved_idx;
alter table public.ad_house_creatives disable row level security;
drop table if exists public.ad_house_creatives;

alter table public.ad_metrics_daily disable row level security;
drop table if exists public.ad_metrics_daily;

delete from public.schema_migrations
 where filename = '0469_ads_pilot.sql';

commit;
