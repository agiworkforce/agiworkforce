-- Reversal of 0490.
--
-- WHAT THIS COSTS: every issue, its history, the engineering tasks and their results,
-- the fixes with their release evidence, and every approval are dropped. The feedback and
-- the support cases they came from are untouched.

begin;

drop index if exists public.improvement_issues_number;
drop index if exists public.improvement_issues_by_status;
drop index if exists public.improvement_issues_search;
drop index if exists public.improvement_issues_duplicates;
drop index if exists public.improvement_reports_one_per_feedback;
drop index if exists public.improvement_reports_one_per_ticket;
drop index if exists public.improvement_reports_by_issue;
drop index if exists public.improvement_reports_by_state;
drop index if exists public.improvement_reports_by_text;
drop index if exists public.improvement_reports_being_read;
drop index if exists public.improvement_reports_waiting_for_person;
drop index if exists public.provider_cost_events_improvement;
drop index if exists public.improvement_issue_events_by_issue;
drop index if exists public.improvement_issue_events_by_record;
drop index if exists public.improvement_tasks_one_active_per_issue;
drop index if exists public.improvement_tasks_by_state;
drop index if exists public.improvement_tasks_by_issue;
drop index if exists public.improvement_task_steps_by_task;
drop index if exists public.improvement_fixes_one_per_pull_request;
drop index if exists public.improvement_fixes_by_issue;
drop index if exists public.improvement_fixes_open;
drop index if exists public.improvement_deployments_one_active;
drop index if exists public.improvement_deployments_recent;
drop index if exists public.improvement_approvals_one_pending;
drop index if exists public.improvement_approvals_by_issue;
drop index if exists public.improvement_area_pauses_one_open;
drop index if exists public.improvement_history_search;
drop trigger if exists set_improvement_issues_updated_at on public.improvement_issues;
drop trigger if exists set_improvement_reports_updated_at on public.improvement_reports;
drop trigger if exists set_improvement_tasks_updated_at on public.improvement_tasks;
drop trigger if exists set_improvement_fixes_updated_at on public.improvement_fixes;
drop trigger if exists set_improvement_fix_releases_updated_at on public.improvement_fix_releases;
drop trigger if exists set_improvement_deployments_updated_at on public.improvement_deployments;
drop trigger if exists set_improvement_approvals_updated_at on public.improvement_approvals;
drop trigger if exists set_improvement_area_pauses_updated_at on public.improvement_area_pauses;
drop trigger if exists set_improvement_history_updated_at on public.improvement_history;
drop trigger if exists set_improvement_agents_updated_at on public.improvement_agents;
drop trigger if exists set_improvement_runners_updated_at on public.improvement_runners;
alter table if exists public.improvement_issues no force row level security;
alter table if exists public.improvement_issues disable row level security;
alter table if exists public.improvement_reports no force row level security;
alter table if exists public.improvement_reports disable row level security;
alter table if exists public.improvement_issue_events no force row level security;
alter table if exists public.improvement_issue_events disable row level security;
alter table if exists public.improvement_tasks no force row level security;
alter table if exists public.improvement_tasks disable row level security;
alter table if exists public.improvement_task_steps no force row level security;
alter table if exists public.improvement_task_steps disable row level security;
alter table if exists public.improvement_fixes no force row level security;
alter table if exists public.improvement_fixes disable row level security;
alter table if exists public.improvement_fix_releases no force row level security;
alter table if exists public.improvement_fix_releases disable row level security;
alter table if exists public.improvement_deployments no force row level security;
alter table if exists public.improvement_deployments disable row level security;
alter table if exists public.improvement_approvals no force row level security;
alter table if exists public.improvement_approvals disable row level security;
alter table if exists public.improvement_area_pauses no force row level security;
alter table if exists public.improvement_area_pauses disable row level security;
alter table if exists public.improvement_history no force row level security;
alter table if exists public.improvement_history disable row level security;
alter table if exists public.improvement_agents no force row level security;
alter table if exists public.improvement_agents disable row level security;
alter table if exists public.improvement_runners no force row level security;
alter table if exists public.improvement_runners disable row level security;
drop table if exists public.improvement_approvals;
drop table if exists public.improvement_area_pauses;
drop table if exists public.improvement_deployments;
drop table if exists public.improvement_fix_releases;
drop table if exists public.improvement_fixes;
drop table if exists public.improvement_task_steps;
drop table if exists public.improvement_tasks;
drop table if exists public.improvement_issue_events;
drop table if exists public.improvement_reports;
drop table if exists public.improvement_issues;
drop table if exists public.improvement_history;
drop table if exists public.improvement_agents;
drop table if exists public.improvement_runners;

delete from public.schema_migrations where filename = '0490_product_improvement_engine.sql';

commit;
