-- Depends: 0001, 0002, 0037, 0061, 0076, 0110, 0195, 0272
-- 0489: Council, several models working on one request as a team.
--
-- A council is one row of cloud_agent_runs, so it has a state, a stop, a pause,
-- a legal hold, a reaper and an erasure already. These tables hold what a run
-- row cannot: the seats and who sits in them, the task board, what the agents
-- told each other, what they shared, and what each model call used. They all go
-- with the run. A key between two of them carries run_id, so a row can name an
-- agent or a task of its own council only, and removing a council finds its rows
-- by index.
--
-- Money: a task is one paid model call. Its charge is written in the same
-- statement as its answer, before the ledger settles, so a process that dies in
-- between is finished from the row and never pays for the answer twice.
--
-- Presets are a person's saved configurations and belong to the account and
-- workspace they were saved in, not to a run.
--
-- The provider cost ledger learns the workload name, so what councils cost is
-- its own line. Apply before the code that writes it.
begin;

create table public.councils (
  run_id uuid primary key,
  user_id text not null,
  launch_id uuid not null,
  -- The launch id a workflow has worked under. Another one in launch_id was handed over and lost,
  -- or is only on its way.
  driven_launch_id uuid,
  user_message_id uuid,
  assistant_message_id uuid,
  continued_from_run_id uuid,
  objective text not null check (char_length(objective) between 1 and 100000),
  -- What the person told this chat or its project to follow in every reply. It binds the agents, and
  -- the context beside it does not.
  instructions_text text not null default '' check (char_length(instructions_text) <= 100000),
  context_text text not null default '' check (char_length(context_text) <= 400000),
  -- The highest reasoning level the workspace allows, when it sets one.
  max_effort text check (max_effort is null or char_length(max_effort) between 1 and 20),
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  plan jsonb check (plan is null or jsonb_typeof(plan) = 'object'),
  estimate jsonb check (estimate is null or jsonb_typeof(estimate) = 'object'),
  stage text not null default 'plan' check (
    stage in ('plan', 'challenge', 'work', 'respond', 'review', 'revise', 'decide', 'verify', 'done')
  ),
  round integer not null default 0 check (round between 0 and 10),
  revision bigint not null default 0 check (revision >= 0),
  hold_reason text check (
    hold_reason is null
    or hold_reason in ('person', 'plan_approval', 'spend_limit', 'usage_limit', 'agent_paused')
  ),
  hold_message text check (hold_message is null or char_length(hold_message) <= 1000),
  wrap_up text check (
    wrap_up is null
    or wrap_up in ('person', 'spend_limit', 'usage_limit', 'time_limit', 'token_limit')
  ),
  plan_approved_at timestamptz,
  funding text not null default 'plan' check (funding in ('plan', 'credits')),
  spend_limit_microusd bigint not null check (spend_limit_microusd > 0),
  active_ms bigint not null default 0 check (active_ms >= 0),
  working_since timestamptz,
  disagreements jsonb not null default '[]'::jsonb check (jsonb_typeof(disagreements) = 'array'),
  checks jsonb not null default '[]'::jsonb check (jsonb_typeof(checks) = 'array'),
  limitations jsonb not null default '[]'::jsonb check (jsonb_typeof(limitations) = 'array'),
  answer text check (answer is null or char_length(answer) <= 400000),
  outcome text check (
    outcome is null or outcome in ('completed', 'partial', 'failed', 'cancelled')
  ),
  -- Set once the result is in the chat and on the run. An outcome without it is still to be told.
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint councils_run_owner unique (run_id, user_id),
  foreign key (run_id, user_id)
    references public.cloud_agent_runs(id, user_id) on delete cascade
);

create table public.council_agents (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  user_id text not null,
  agent_key text not null check (agent_key ~ '^[a-z][a-z0-9-]{0,59}$'),
  seat_id text check (seat_id is null or char_length(seat_id) between 1 and 40),
  position integer not null check (position >= 0),
  function text not null check (
    function in (
      'architect', 'challenger', 'specialist', 'responder', 'reviewer', 'adjudicator', 'verifier'
    )
  ),
  role text not null check (char_length(role) between 1 and 40),
  name text not null check (char_length(name) between 1 and 80),
  instructions text not null default '' check (char_length(instructions) <= 4000),
  responsibility text not null default '' check (char_length(responsibility) <= 1000),
  model text not null check (char_length(model) between 1 and 255),
  replaced_model text check (replaced_model is null or char_length(replaced_model) between 1 and 255),
  effort text check (effort is null or char_length(effort) between 1 and 20),
  answer_label text check (answer_label is null or answer_label ~ '^[A-Z]$'),
  team text check (team is null or char_length(team) between 1 and 60),
  is_lead boolean not null default false,
  parent_id uuid,
  depth integer not null default 0 check (depth between 0 and 5),
  control text not null default 'active' check (control in ('active', 'paused', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint council_agents_key unique (run_id, agent_key),
  constraint council_agents_run_member unique (run_id, id),
  constraint council_agents_parent foreign key (run_id, parent_id)
    references public.council_agents(run_id, id) on delete cascade,
  foreign key (run_id, user_id)
    references public.councils(run_id, user_id) on delete cascade
);

create table public.council_tasks (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  user_id text not null,
  agent_id uuid not null,
  task_key text not null check (char_length(task_key) between 1 and 120),
  kind text not null check (
    kind in (
      'plan', 'challenge', 'finalize_plan', 'work', 'lead', 'replan', 'respond', 'review',
      'revise', 'decide', 'verify', 'correct', 'follow_up'
    )
  ),
  stage text not null check (
    stage in ('plan', 'challenge', 'work', 'respond', 'review', 'revise', 'decide', 'verify', 'done')
  ),
  round integer not null default 0 check (round between 0 and 10),
  title text not null check (char_length(title) between 1 and 300),
  assignment text not null default '' check (char_length(assignment) <= 20000),
  team text check (team is null or char_length(team) between 1 and 60),
  status text not null default 'pending' check (
    status in (
      'pending', 'assigned', 'in_progress', 'blocked', 'under_review', 'completed', 'failed',
      'cancelled', 'skipped'
    )
  ),
  -- Numbers the holds of a call, each of which needs its own key in the ledger. Tries that failed
  -- are counted apart, because waiting for usage to come back takes a new hold and is not one.
  attempt integer not null default 1 check (attempt between 1 and 1000),
  tries integer not null default 0 check (tries between 0 and 100),
  depends_on uuid[] not null default '{}',
  not_before timestamptz,
  allowance_microusd bigint check (allowance_microusd is null or allowance_microusd > 0),
  lease_token uuid,
  lease_expires_at timestamptz,
  input_hash text check (input_hash is null or input_hash ~ '^[a-f0-9]{64}$'),
  output text not null default '' check (char_length(output) <= 400000),
  cut boolean not null default false,
  structured jsonb,
  sources jsonb not null default '[]'::jsonb check (jsonb_typeof(sources) = 'array'),
  note text check (note is null or char_length(note) <= 1000),
  reused_from uuid,
  tools_used text[] not null default '{}',
  served_provider text check (served_provider is null or char_length(served_provider) <= 100),
  served_route text check (served_route is null or char_length(served_route) <= 255),
  usage jsonb not null default '{}'::jsonb check (jsonb_typeof(usage) = 'object'),
  input_tokens bigint not null default 0 check (input_tokens >= 0),
  output_tokens bigint not null default 0 check (output_tokens >= 0),
  cached_input_tokens bigint not null default 0 check (cached_input_tokens >= 0),
  held_microusd bigint not null default 0 check (held_microusd >= 0),
  charge_microusd bigint not null default 0 check (charge_microusd >= 0),
  credit_microusd bigint not null default 0 check (credit_microusd between 0 and charge_microusd),
  billing_state text not null default 'none' check (
    billing_state in ('none', 'reserved', 'started', 'answered', 'settled', 'released')
  ),
  started_at timestamptz,
  completed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint council_tasks_key unique (run_id, task_key),
  constraint council_tasks_run_member unique (run_id, id),
  foreign key (run_id, agent_id)
    references public.council_agents(run_id, id) on delete cascade,
  foreign key (run_id, user_id)
    references public.councils(run_id, user_id) on delete cascade
);

create index council_tasks_agent
  on public.council_tasks (agent_id);

-- An identical earlier result of the same person, looked up before a call.
create index council_tasks_reuse
  on public.council_tasks (user_id, input_hash, completed_at desc)
  where input_hash is not null and status = 'completed';

create table public.council_messages (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  user_id text not null,
  kind text not null check (
    kind in (
      'direct', 'team', 'announcement', 'assignment', 'review_request', 'escalation',
      'completion', 'instruction'
    )
  ),
  author text not null check (author in ('agent', 'person', 'council')),
  from_agent_id uuid,
  to_agent_id uuid,
  team text check (team is null or char_length(team) between 1 and 60),
  task_id uuid,
  body text not null check (char_length(body) between 1 and 4000),
  -- Set once the council has acted on a message that asks for something.
  handled_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default now(),
  constraint council_messages_author check ((author = 'agent') = (from_agent_id is not null)),
  foreign key (run_id, from_agent_id)
    references public.council_agents(run_id, id) on delete cascade,
  foreign key (run_id, to_agent_id)
    references public.council_agents(run_id, id) on delete cascade,
  foreign key (run_id, task_id)
    references public.council_tasks(run_id, id) on delete cascade,
  foreign key (run_id, user_id)
    references public.councils(run_id, user_id) on delete cascade
);

create index council_messages_run
  on public.council_messages (run_id, created_at);

create table public.council_artifacts (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null,
  user_id text not null,
  agent_id uuid not null,
  task_id uuid not null,
  name text not null check (char_length(name) between 1 and 200),
  version integer not null check (version between 1 and 1000),
  content text not null check (char_length(content) between 1 and 400000),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- Two agents cannot both write the next version: the second is refused, not merged.
  constraint council_artifacts_version unique (run_id, name, version),
  foreign key (run_id, agent_id)
    references public.council_agents(run_id, id) on delete cascade,
  foreign key (run_id, task_id)
    references public.council_tasks(run_id, id) on delete cascade,
  foreign key (run_id, user_id)
    references public.councils(run_id, user_id) on delete cascade
);

create table public.council_presets (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(id) on delete cascade,
  organization_id uuid default public.current_app_org_id()
    references public.organizations(id) on delete cascade,
  name text not null check (char_length(name) between 1 and 80),
  config jsonb not null check (jsonb_typeof(config) = 'object'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index council_presets_owner
  on public.council_presets (user_id, organization_id, updated_at desc);

create trigger councils_set_updated_at before update on public.councils
  for each row execute function public.set_row_updated_at();
create trigger council_agents_set_updated_at before update on public.council_agents
  for each row execute function public.set_row_updated_at();
create trigger council_tasks_set_updated_at before update on public.council_tasks
  for each row execute function public.set_row_updated_at();
create trigger council_messages_set_updated_at before update on public.council_messages
  for each row execute function public.set_row_updated_at();
create trigger council_artifacts_set_updated_at before update on public.council_artifacts
  for each row execute function public.set_row_updated_at();
create trigger council_presets_set_updated_at before update on public.council_presets
  for each row execute function public.set_row_updated_at();

revoke all on public.councils from public, app_rls;
revoke all on public.council_agents from public, app_rls;
revoke all on public.council_tasks from public, app_rls;
revoke all on public.council_messages from public, app_rls;
revoke all on public.council_artifacts from public, app_rls;
revoke all on public.council_presets from public, app_rls;
grant select, insert, update on public.councils to app_rls;
grant select, insert, update on public.council_agents to app_rls;
grant select, insert, update on public.council_tasks to app_rls;
grant select, insert, update on public.council_messages to app_rls;
grant select, insert on public.council_artifacts to app_rls;
grant select, insert, update, delete on public.council_presets to app_rls;

alter table public.councils enable row level security;
alter table public.councils force row level security;
alter table public.council_agents enable row level security;
alter table public.council_agents force row level security;
alter table public.council_tasks enable row level security;
alter table public.council_tasks force row level security;
alter table public.council_messages enable row level security;
alter table public.council_messages force row level security;
alter table public.council_artifacts enable row level security;
alter table public.council_artifacts force row level security;
alter table public.council_presets enable row level security;
alter table public.council_presets force row level security;

-- A reader sees a council only where they see its run, so the run's own rules
-- (the owner in the matching workspace, or a member who may govern content)
-- decide for every table here. Only the owner writes. A preset is its owner's
-- alone, while they are an active member of its workspace.
create policy councils_read on public.councils for select to app_rls
  using (exists (select 1 from public.cloud_agent_runs run where run.id = councils.run_id));
create policy councils_insert on public.councils for insert to app_rls
  with check (
    user_id = (select public.current_app_user_id())
    and exists (select 1 from public.cloud_agent_runs run where run.id = councils.run_id)
  );
create policy councils_update on public.councils for update to app_rls
  using (
    user_id = (select public.current_app_user_id())
    and exists (select 1 from public.cloud_agent_runs run where run.id = councils.run_id)
  )
  with check (user_id = (select public.current_app_user_id()));

create policy council_agents_read on public.council_agents for select to app_rls
  using (exists (select 1 from public.cloud_agent_runs run where run.id = council_agents.run_id));
create policy council_agents_insert on public.council_agents for insert to app_rls
  with check (
    user_id = (select public.current_app_user_id())
    and exists (select 1 from public.cloud_agent_runs run where run.id = council_agents.run_id)
  );
create policy council_agents_update on public.council_agents for update to app_rls
  using (
    user_id = (select public.current_app_user_id())
    and exists (select 1 from public.cloud_agent_runs run where run.id = council_agents.run_id)
  )
  with check (user_id = (select public.current_app_user_id()));

create policy council_tasks_read on public.council_tasks for select to app_rls
  using (exists (select 1 from public.cloud_agent_runs run where run.id = council_tasks.run_id));
create policy council_tasks_insert on public.council_tasks for insert to app_rls
  with check (
    user_id = (select public.current_app_user_id())
    and exists (select 1 from public.cloud_agent_runs run where run.id = council_tasks.run_id)
  );
create policy council_tasks_update on public.council_tasks for update to app_rls
  using (
    user_id = (select public.current_app_user_id())
    and exists (select 1 from public.cloud_agent_runs run where run.id = council_tasks.run_id)
  )
  with check (user_id = (select public.current_app_user_id()));

create policy council_messages_read on public.council_messages for select to app_rls
  using (exists (select 1 from public.cloud_agent_runs run where run.id = council_messages.run_id));
create policy council_messages_insert on public.council_messages for insert to app_rls
  with check (
    user_id = (select public.current_app_user_id())
    and exists (select 1 from public.cloud_agent_runs run where run.id = council_messages.run_id)
  );
create policy council_messages_update on public.council_messages for update to app_rls
  using (
    user_id = (select public.current_app_user_id())
    and exists (select 1 from public.cloud_agent_runs run where run.id = council_messages.run_id)
  )
  with check (user_id = (select public.current_app_user_id()));

create policy council_artifacts_read on public.council_artifacts for select to app_rls
  using (exists (select 1 from public.cloud_agent_runs run where run.id = council_artifacts.run_id));
create policy council_artifacts_insert on public.council_artifacts for insert to app_rls
  with check (
    user_id = (select public.current_app_user_id())
    and exists (select 1 from public.cloud_agent_runs run where run.id = council_artifacts.run_id)
  );

create policy council_presets_tenant_isolation on public.council_presets for all to app_rls
  using (public.app_row_is_writable(user_id, organization_id))
  with check (public.app_row_is_writable(user_id, organization_id));

alter table public.provider_cost_events
  drop constraint provider_cost_events_workload_check;
alter table public.provider_cost_events
  add constraint provider_cost_events_workload_check check (
    workload is null or workload = any (array['chat', 'work', 'research', 'code', 'browser', 'council'])
  );

comment on table public.councils is
  'One council per cloud_agent_runs row: the question, the configuration it runs under, its plan, stage, limits and final answer. The state of the run is on cloud_agent_runs.';
comment on column public.councils.launch_id is
  'The workflow that may drive this council. Resuming writes a new one, and a step of an older workflow stops when it no longer matches.';
comment on table public.council_agents is
  'Who takes part in a council and with which model. An agent added while the council works names the agent that asked for it.';
comment on table public.council_tasks is
  'The task board of a council. One row is one model call: its assignment, its answer and what the account pays for it.';
comment on column public.council_tasks.billing_state is
  'Where the paid call stands. answered means the answer and its charge are stored and only the ledger still has to settle.';
comment on table public.council_messages is
  'What the agents of a council, the person and the council told each other.';
comment on table public.council_artifacts is
  'Work the agents of a council share with each other, one row per version.';
comment on table public.council_presets is
  'Council configurations a person saved, in the workspace they saved them in.';

commit;
