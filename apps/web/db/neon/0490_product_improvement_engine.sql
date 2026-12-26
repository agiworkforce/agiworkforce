-- =============================================================================
-- Migration 0490: the product improvement engine
--
-- NOT YET APPLIED : draft only, pending explicit approval before running on any
--                   shared or production database.
--
-- Why    : feedback was a list a person read. Nothing recorded which reports
--          describe the same problem, whether that problem was already fixed, or
--          whether a fix had reached the people who reported it (founder,
--          2026-12-26; docs/specs/product-improvement-engine/README.md).
--
-- Shape  : improvement_issues          one row per real problem, whoever reported it
--          improvement_reports         what the engine made of one feedback row or
--                                      support case, and the issue it belongs to
--          improvement_issue_events    what happened to an issue, by whom
--          improvement_tasks           engineering work handed to a runner, leased
--          improvement_task_steps      what the runner ran and what came back
--          improvement_fixes           a pull request and what became of it
--          improvement_fix_releases    which surface serves a build with the fix
--          improvement_approvals       what a person must decide, for one commit
--          improvement_deployments     one attempt to put a merged commit live
--          improvement_area_pauses     areas where autonomous work is stopped
--          improvement_history         repository records a report is matched against
--          improvement_agents          what the founder set for each AI employee
--          improvement_runners         which runners asked for work, and when
--
-- Privacy: the person's words stay in public.feedback and the support thread. A
--          report row points at one of them and goes with it. Issues hold a
--          description written without personal data and outlive the reports.
--
-- Access : staff only, service context, like the support staff tables. app_rls holds
--          no grant on any of them.
--
-- Depends: 0016 (feedback), 0024 (support_tickets), 0076 (set_row_updated_at),
--          0101 (pg_trgm), 0127 (provider_cost_events)
-- =============================================================================

begin;

create table if not exists public.improvement_issues (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity,
  title text not null check (char_length(title) between 3 and 160),
  kind text not null check (kind in ('bug', 'regression', 'feature_request', 'user_experience',
    'performance', 'reliability', 'integration', 'documentation', 'account_billing', 'security',
    'unclear')),
  severity text not null check (severity in ('critical', 'high', 'medium', 'low')),
  status text not null default 'new' check (status in ('new', 'awaiting_investigation',
    'investigating', 'confirmed', 'duplicate', 'already_resolved', 'awaiting_reproduction',
    'ready_for_engineering', 'in_progress', 'awaiting_verification', 'pull_request_open',
    'awaiting_approval', 'merged', 'awaiting_deployment', 'deployed', 'monitoring', 'resolved',
    'reopened', 'not_planned')),
  problem text not null check (char_length(problem) between 1 and 6000),
  expected text check (expected is null or char_length(expected) between 1 and 4000),
  reproduction text check (reproduction is null or char_length(reproduction) between 1 and 4000),
  root_cause text check (root_cause is null or char_length(root_cause) between 1 and 6000),
  resolution text check (resolution is null or char_length(resolution) between 1 and 2000),
  surfaces text[] not null default '{}' check (cardinality(surfaces) <= 10),
  components text[] not null default '{}' check (cardinality(components) <= 20),
  observations text[] not null default '{}' check (cardinality(observations) <= 40),
  likely_files text[] not null default '{}' check (cardinality(likely_files) <= 40),
  risk_class text check (risk_class is null or risk_class in ('low', 'medium', 'high')),
  risk_reasons text[] not null default '{}' check (cardinality(risk_reasons) <= 20),
  assignee_user_id text check (assignee_user_id is null or char_length(assignee_user_id) between 1 and 255),
  assigned_agent text check (assigned_agent is null or assigned_agent ~ '^[a-z][a-z0-9_]{1,40}$'),
  -- Its text came from a report that tries to direct an agent, and nobody has read it since.
  agents_wait_for_person boolean not null default false,
  duplicate_of uuid references public.improvement_issues(id) on delete set null,
  reopened_count integer not null default 0 check (reopened_count >= 0),
  monitor_until timestamptz,
  resolved_at timestamptz,
  status_changed_at timestamptz not null default now(),
  version integer not null default 1 check (version >= 1),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('english', title), 'A') ||
    setweight(to_tsvector('english', problem), 'B') ||
    setweight(to_tsvector('english', coalesce(root_cause, '')), 'C')
  ) stored,
  constraint improvement_issues_not_its_own_duplicate check (duplicate_of is null or duplicate_of <> id),
  constraint improvement_issues_resolved_has_time check ((status = 'resolved') = (resolved_at is not null))
);
create unique index if not exists improvement_issues_number on public.improvement_issues (number);
create index if not exists improvement_issues_by_status on public.improvement_issues (status, updated_at desc);
create index if not exists improvement_issues_search on public.improvement_issues using gin (search);
create index if not exists improvement_issues_duplicates on public.improvement_issues (duplicate_of)
  where duplicate_of is not null;

create table if not exists public.improvement_reports (
  id uuid primary key default gen_random_uuid(),
  origin text not null check (origin in ('feedback', 'support_case')),
  feedback_id uuid references public.feedback(id) on delete cascade,
  ticket_id uuid references public.support_tickets(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending', 'analyzed', 'needs_information',
    'failed', 'skipped')),
  surface text not null default 'other' check (surface in ('desktop', 'web', 'vscode', 'cli', 'chrome',
    'mobile', 'other')),
  app_version text check (app_version is null or char_length(app_version) between 1 and 100),
  release_sha text check (release_sha is null or release_sha ~ '^[0-9a-f]{7,40}$'),
  text_fingerprint text check (text_fingerprint is null or text_fingerprint ~ '^[0-9a-f]{64}$'),
  kind text check (kind is null or kind in ('bug', 'regression', 'feature_request', 'user_experience',
    'performance', 'reliability', 'integration', 'documentation', 'account_billing', 'security',
    'unclear')),
  severity text check (severity is null or severity in ('critical', 'high', 'medium', 'low')),
  confidence numeric(4, 3) check (confidence is null or confidence between 0 and 1),
  observed text check (observed is null or char_length(observed) between 1 and 4000),
  expected text check (expected is null or char_length(expected) between 1 and 4000),
  proposed_by_customer text check (proposed_by_customer is null or char_length(proposed_by_customer) between 1 and 2000),
  verdict text check (verdict is null or verdict in ('new_problem', 'duplicate_open',
    'fixed_and_deployed', 'fix_not_deployed', 'regression', 'other_surface', 'feature_request',
    'unclassified')),
  verdict_reason text check (verdict_reason is null or char_length(verdict_reason) between 1 and 1000),
  issue_id uuid references public.improvement_issues(id) on delete set null,
  suspicious boolean not null default false,
  -- It would reopen its problem or make it a security one, and it cannot decide that by itself.
  waits_for_person boolean not null default false,
  attempts integer not null default 0 check (attempts >= 0),
  failure_reason text check (failure_reason is null or char_length(failure_reason) between 1 and 600),
  model_key text check (model_key is null or char_length(model_key) between 1 and 120),
  prompt_stamp text check (prompt_stamp is null or char_length(prompt_stamp) between 1 and 200),
  reserved_microusd bigint not null default 0 check (reserved_microusd >= 0),
  cost_microusd bigint not null default 0 check (cost_microusd >= 0),
  corrected_by text check (corrected_by is null or char_length(corrected_by) between 1 and 255),
  corrected_at timestamptz,
  customer_notified_at timestamptz,
  analyzed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint improvement_reports_one_source check (num_nonnulls(feedback_id, ticket_id) = 1),
  constraint improvement_reports_correction_is_complete check ((corrected_by is null) = (corrected_at is null))
);
create unique index if not exists improvement_reports_one_per_feedback
  on public.improvement_reports (feedback_id) where feedback_id is not null;
create unique index if not exists improvement_reports_one_per_ticket
  on public.improvement_reports (ticket_id) where ticket_id is not null;
create index if not exists improvement_reports_by_issue on public.improvement_reports (issue_id, created_at desc);
create index if not exists improvement_reports_by_state on public.improvement_reports (state, created_at desc);
create index if not exists improvement_reports_by_text on public.improvement_reports (text_fingerprint, analyzed_at desc)
  where text_fingerprint is not null;
create index if not exists improvement_reports_being_read on public.improvement_reports (id)
  where reserved_microusd > 0;
create index if not exists improvement_reports_waiting_for_person on public.improvement_reports (issue_id)
  where waits_for_person;

-- The analyst's day is added up for every report it reads, from the ledger every model call of
-- the company is written to.
create index if not exists provider_cost_events_improvement on public.provider_cost_events (occurred_at)
  where starts_with(source_ref, 'improvement-');

create table if not exists public.improvement_issue_events (
  id bigint generated always as identity primary key,
  issue_id uuid not null references public.improvement_issues(id) on delete cascade,
  kind text not null check (kind ~ '^[a-z][a-z0-9_]{1,60}$'),
  actor_kind text not null check (actor_kind in ('engine', 'agent', 'runner', 'staff')),
  actor_id text check (actor_id is null or char_length(actor_id) between 1 and 255),
  from_status text,
  to_status text,
  note text check (note is null or char_length(note) between 1 and 2000),
  detail jsonb not null default '{}'::jsonb check (jsonb_typeof(detail) = 'object' and pg_column_size(detail) <= 8192),
  created_at timestamptz not null default now()
);
create index if not exists improvement_issue_events_by_issue
  on public.improvement_issue_events (issue_id, id desc);
create index if not exists improvement_issue_events_by_record
  on public.improvement_issue_events ((detail->>'recordRef'), (detail->>'recordKind'), id desc)
  where kind = 'history_matched';

create table if not exists public.improvement_tasks (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.improvement_issues(id) on delete cascade,
  kind text not null check (kind in ('investigate', 'fix')),
  state text not null default 'queued' check (state in ('queued', 'running', 'succeeded', 'failed',
    'blocked', 'cancelled')),
  agent text not null check (agent ~ '^[a-z][a-z0-9_]{1,40}$'),
  attempt integer not null default 1 check (attempt between 1 and 20),
  branch text not null check (char_length(branch) between 3 and 200),
  runner_id text check (runner_id is null or char_length(runner_id) between 1 and 64),
  lease_token uuid,
  lease_expires_at timestamptz,
  budget_microusd bigint not null check (budget_microusd > 0),
  spent_microusd bigint not null default 0 check (spent_microusd >= 0),
  cancel_requested_at timestamptz,
  cancel_requested_by text check (cancel_requested_by is null or char_length(cancel_requested_by) between 1 and 255),
  result jsonb check (result is null or (jsonb_typeof(result) = 'object' and pg_column_size(result) <= 65536)),
  failure_reason text check (failure_reason is null or char_length(failure_reason) between 1 and 600),
  created_by text check (created_by is null or char_length(created_by) between 1 and 255),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  -- The token stays when the lease ends: it is how a late result is known to come from its runner.
  constraint improvement_tasks_running_is_leased check (
    (state = 'running') = (lease_expires_at is not null) and (state <> 'running' or lease_token is not null)),
  constraint improvement_tasks_finished_has_time check (
    (state in ('succeeded', 'failed', 'blocked', 'cancelled')) = (finished_at is not null))
);
create unique index if not exists improvement_tasks_one_active_per_issue
  on public.improvement_tasks (issue_id) where state in ('queued', 'running');
create index if not exists improvement_tasks_by_state on public.improvement_tasks (state, created_at);
create index if not exists improvement_tasks_by_issue on public.improvement_tasks (issue_id, created_at desc);

create table if not exists public.improvement_task_steps (
  id bigint generated always as identity primary key,
  task_id uuid not null references public.improvement_tasks(id) on delete cascade,
  step text not null check (step ~ '^[a-z][a-z0-9_]{1,40}$'),
  state text not null check (state in ('passed', 'failed', 'skipped')),
  summary text not null check (char_length(summary) between 1 and 600),
  command text check (command is null or char_length(command) between 1 and 1000),
  exit_code integer,
  duration_ms integer not null default 0 check (duration_ms >= 0),
  cost_microusd bigint not null default 0 check (cost_microusd >= 0),
  output_tail text check (output_tail is null or char_length(output_tail) <= 4000),
  created_at timestamptz not null default now()
);
create index if not exists improvement_task_steps_by_task on public.improvement_task_steps (task_id, id);

create table if not exists public.improvement_fixes (
  id uuid primary key default gen_random_uuid(),
  issue_id uuid not null references public.improvement_issues(id) on delete cascade,
  task_id uuid references public.improvement_tasks(id) on delete set null,
  branch text not null check (char_length(branch) between 3 and 200),
  pull_request_number integer not null check (pull_request_number > 0),
  pull_request_url text not null
    check (char_length(pull_request_url) <= 400 and pull_request_url ~ '^https://[^[:space:]]+$'),
  state text not null default 'open' check (state in ('open', 'merged', 'closed')),
  checks text not null default 'none' check (checks in ('none', 'pending', 'passing', 'failing')),
  base_sha text not null check (base_sha ~ '^[0-9a-f]{40}$'),
  head_sha text not null check (head_sha ~ '^[0-9a-f]{40}$'),
  merge_sha text check (merge_sha is null or merge_sha ~ '^[0-9a-f]{40}$'),
  merged_at timestamptz,
  risk_class text not null check (risk_class in ('low', 'medium', 'high')),
  risk_reasons text[] not null default '{}' check (cardinality(risk_reasons) <= 20),
  -- What the task handed in, and what GitHub lists for the head commit once it was read.
  reported_files text[] not null default '{}' check (cardinality(reported_files) <= 200),
  changed_files text[] not null check (cardinality(changed_files) between 1 and 200),
  not_as_recorded text check (not_as_recorded is null or char_length(not_as_recorded) between 1 and 600),
  regression_tests text[] not null default '{}' check (cardinality(regression_tests) <= 40),
  tests_fail_without_fix boolean not null default false,
  lines_changed integer not null default 0 check (lines_changed >= 0),
  summary text not null check (char_length(summary) between 1 and 6000),
  merged_outside boolean not null default false,
  watched_at timestamptz,
  merge_requested_at timestamptz,
  merge_stuck_at timestamptz,
  observed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint improvement_fixes_merged_has_commit check (state <> 'merged' or (merge_sha is not null and merged_at is not null))
);
create unique index if not exists improvement_fixes_one_per_pull_request
  on public.improvement_fixes (pull_request_number);
create index if not exists improvement_fixes_by_issue on public.improvement_fixes (issue_id, created_at desc);
create index if not exists improvement_fixes_open on public.improvement_fixes (state, updated_at)
  where state <> 'closed';

create table if not exists public.improvement_fix_releases (
  fix_id uuid not null references public.improvement_fixes(id) on delete cascade,
  surface text not null check (surface in ('desktop', 'web', 'vscode', 'cli', 'chrome', 'mobile', 'other')),
  state text not null default 'waiting' check (state in ('waiting', 'released', 'rolled_back')),
  version text check (version is null or char_length(version) between 1 and 100),
  commit_sha text check (commit_sha is null or commit_sha ~ '^[0-9a-f]{40}$'),
  evidence text check (evidence is null or char_length(evidence) between 1 and 600),
  released_at timestamptz,
  observed_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (fix_id, surface),
  constraint improvement_fix_releases_released_has_evidence check (
    state <> 'released' or (evidence is not null and released_at is not null))
);

create table if not exists public.improvement_deployments (
  id uuid primary key default gen_random_uuid(),
  commit_sha text not null check (commit_sha ~ '^[0-9a-f]{40}$'),
  previous_sha text check (previous_sha is null or previous_sha ~ '^[0-9a-f]{40}$'),
  serving_sha text check (serving_sha is null or serving_sha ~ '^[0-9a-f]{40}$'),
  state text not null default 'awaiting_approval' check (state in ('awaiting_approval', 'approved',
    'running', 'verified', 'failed', 'rolled_back', 'rollback_failed', 'cancelled')),
  runner_id text check (runner_id is null or char_length(runner_id) between 1 and 64),
  lease_token uuid,
  lease_expires_at timestamptz,
  evidence text check (evidence is null or char_length(evidence) between 1 and 600),
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  updated_at timestamptz not null default now(),
  constraint improvement_deployments_running_is_leased check (
    (state = 'running') = (lease_token is not null and lease_expires_at is not null))
);
create unique index if not exists improvement_deployments_one_active
  on public.improvement_deployments ((true)) where state in ('awaiting_approval', 'approved', 'running');
create index if not exists improvement_deployments_recent on public.improvement_deployments (created_at desc);

create table if not exists public.improvement_approvals (
  id uuid primary key default gen_random_uuid(),
  action text not null check (action in ('start_fix', 'merge', 'deploy')),
  issue_id uuid references public.improvement_issues(id) on delete cascade,
  fix_id uuid references public.improvement_fixes(id) on delete cascade,
  deployment_id uuid references public.improvement_deployments(id) on delete cascade,
  state text not null default 'pending' check (state in ('pending', 'approved', 'rejected', 'superseded')),
  risk_class text not null check (risk_class in ('low', 'medium', 'high')),
  reasons text[] not null default '{}' check (cardinality(reasons) <= 20),
  head_sha text check (head_sha is null or head_sha ~ '^[0-9a-f]{40}$'),
  note text check (note is null or char_length(note) between 1 and 1000),
  decided_by text check (decided_by is null or char_length(decided_by) between 1 and 255),
  decided_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint improvement_approvals_subject check (
    (action = 'start_fix' and issue_id is not null and fix_id is null and deployment_id is null) or
    (action = 'merge' and issue_id is not null and fix_id is not null and deployment_id is null and head_sha is not null) or
    (action = 'deploy' and deployment_id is not null and fix_id is null and head_sha is not null)),
  constraint improvement_approvals_decision_is_complete check (
    (state in ('approved', 'rejected')) = (decided_by is not null and decided_at is not null))
);
create unique index if not exists improvement_approvals_one_pending
  on public.improvement_approvals (action, coalesce(deployment_id, fix_id, issue_id)) where state = 'pending';
create index if not exists improvement_approvals_by_issue on public.improvement_approvals (issue_id, created_at desc);

create table if not exists public.improvement_area_pauses (
  id uuid primary key default gen_random_uuid(),
  area text not null check (char_length(area) between 1 and 80),
  reason text not null check (char_length(reason) between 1 and 600),
  issue_id uuid references public.improvement_issues(id) on delete set null,
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by text check (closed_by is null or char_length(closed_by) between 1 and 255),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint improvement_area_pauses_close_is_complete check ((closed_at is null) = (closed_by is null))
);
create unique index if not exists improvement_area_pauses_one_open
  on public.improvement_area_pauses (area) where closed_at is null;

create table if not exists public.improvement_history (
  kind text not null check (kind in ('known_flaw', 'github_issue', 'pull_request', 'commit', 'release_note')),
  ref text not null check (char_length(ref) between 1 and 120),
  title text not null check (char_length(title) between 1 and 300),
  body text not null default '' check (char_length(body) <= 2000),
  state text not null check (state in ('open', 'closed', 'merged', 'released')),
  commit_sha text check (commit_sha is null or commit_sha ~ '^[0-9a-f]{40}$'),
  dated_at timestamptz,
  released_on text[] not null default '{}' check (cardinality(released_on) <= 10),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  search tsvector generated always as (
    setweight(to_tsvector('english', title), 'A') || setweight(to_tsvector('english', body), 'B')
  ) stored,
  primary key (kind, ref)
);
create index if not exists improvement_history_search on public.improvement_history using gin (search);

create table if not exists public.improvement_agents (
  key text primary key check (key ~ '^[a-z][a-z0-9_]{1,40}$'),
  enabled boolean not null default true,
  model_tier text not null check (char_length(model_tier) between 1 and 40),
  instructions text not null default '' check (char_length(instructions) <= 4000),
  daily_budget_microusd bigint not null check (daily_budget_microusd >= 0),
  version integer not null default 1 check (version >= 1),
  updated_by text not null check (char_length(updated_by) between 1 and 255),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.improvement_runners (
  runner_id text primary key check (char_length(runner_id) between 1 and 64),
  engine text not null check (char_length(engine) between 1 and 40),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists set_improvement_issues_updated_at on public.improvement_issues;
create trigger set_improvement_issues_updated_at
  before update on public.improvement_issues
  for each row execute function public.set_row_updated_at();
drop trigger if exists set_improvement_reports_updated_at on public.improvement_reports;
create trigger set_improvement_reports_updated_at
  before update on public.improvement_reports
  for each row execute function public.set_row_updated_at();
drop trigger if exists set_improvement_tasks_updated_at on public.improvement_tasks;
create trigger set_improvement_tasks_updated_at
  before update on public.improvement_tasks
  for each row execute function public.set_row_updated_at();
drop trigger if exists set_improvement_fixes_updated_at on public.improvement_fixes;
create trigger set_improvement_fixes_updated_at
  before update on public.improvement_fixes
  for each row execute function public.set_row_updated_at();
drop trigger if exists set_improvement_fix_releases_updated_at on public.improvement_fix_releases;
create trigger set_improvement_fix_releases_updated_at
  before update on public.improvement_fix_releases
  for each row execute function public.set_row_updated_at();
drop trigger if exists set_improvement_deployments_updated_at on public.improvement_deployments;
create trigger set_improvement_deployments_updated_at
  before update on public.improvement_deployments
  for each row execute function public.set_row_updated_at();
drop trigger if exists set_improvement_approvals_updated_at on public.improvement_approvals;
create trigger set_improvement_approvals_updated_at
  before update on public.improvement_approvals
  for each row execute function public.set_row_updated_at();
drop trigger if exists set_improvement_area_pauses_updated_at on public.improvement_area_pauses;
create trigger set_improvement_area_pauses_updated_at
  before update on public.improvement_area_pauses
  for each row execute function public.set_row_updated_at();
drop trigger if exists set_improvement_history_updated_at on public.improvement_history;
create trigger set_improvement_history_updated_at
  before update on public.improvement_history
  for each row execute function public.set_row_updated_at();
drop trigger if exists set_improvement_agents_updated_at on public.improvement_agents;
create trigger set_improvement_agents_updated_at
  before update on public.improvement_agents
  for each row execute function public.set_row_updated_at();
drop trigger if exists set_improvement_runners_updated_at on public.improvement_runners;
create trigger set_improvement_runners_updated_at
  before update on public.improvement_runners
  for each row execute function public.set_row_updated_at();

comment on table public.improvement_issues is
  'One row per real product problem or request, whoever reported it. Written without personal data; it outlives the reports that led to it.';
comment on table public.improvement_reports is
  'What the engine made of one feedback row or support case, and the issue it belongs to. The persons own words stay in the source row and this row goes with it.';
comment on table public.improvement_approvals is
  'A decision only a person may make: start a high-risk fix, merge one exact commit, or put one exact commit live.';
comment on table public.improvement_area_pauses is
  'Areas of the product where autonomous work is stopped, because a fix there failed or came back.';

revoke all on public.improvement_issues from public, app_rls;
revoke all on public.improvement_reports from public, app_rls;
revoke all on public.improvement_issue_events from public, app_rls;
revoke all on public.improvement_tasks from public, app_rls;
revoke all on public.improvement_task_steps from public, app_rls;
revoke all on public.improvement_fixes from public, app_rls;
revoke all on public.improvement_fix_releases from public, app_rls;
revoke all on public.improvement_deployments from public, app_rls;
revoke all on public.improvement_approvals from public, app_rls;
revoke all on public.improvement_area_pauses from public, app_rls;
revoke all on public.improvement_history from public, app_rls;
revoke all on public.improvement_agents from public, app_rls;
revoke all on public.improvement_runners from public, app_rls;

alter table public.improvement_issues enable row level security;
alter table public.improvement_issues force row level security;
alter table public.improvement_reports enable row level security;
alter table public.improvement_reports force row level security;
alter table public.improvement_issue_events enable row level security;
alter table public.improvement_issue_events force row level security;
alter table public.improvement_tasks enable row level security;
alter table public.improvement_tasks force row level security;
alter table public.improvement_task_steps enable row level security;
alter table public.improvement_task_steps force row level security;
alter table public.improvement_fixes enable row level security;
alter table public.improvement_fixes force row level security;
alter table public.improvement_fix_releases enable row level security;
alter table public.improvement_fix_releases force row level security;
alter table public.improvement_deployments enable row level security;
alter table public.improvement_deployments force row level security;
alter table public.improvement_approvals enable row level security;
alter table public.improvement_approvals force row level security;
alter table public.improvement_area_pauses enable row level security;
alter table public.improvement_area_pauses force row level security;
alter table public.improvement_history enable row level security;
alter table public.improvement_history force row level security;
alter table public.improvement_agents enable row level security;
alter table public.improvement_agents force row level security;
alter table public.improvement_runners enable row level security;
alter table public.improvement_runners force row level security;

commit;
