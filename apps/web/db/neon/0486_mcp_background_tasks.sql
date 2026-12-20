-- Depends: 0001, 0002, 0037, 0050, 0147, 0208
-- 0486: connector tool calls that a remote MCP server runs as a task
-- (extension io.modelcontextprotocol/tasks, specification 2026-07-28).
--
-- The server owns the task and its result. This table is the host's durable
-- record of a task it started on a person's behalf: which turn asked for it,
-- when to poll next (the server's pollIntervalMs, floored by the host), what it
-- answered, and whether the result has reached a model turn yet. A task id is
-- a bearer handle at the server, so it never leaves the owning account's rows.
begin;

create table public.mcp_background_tasks (
  id uuid primary key default gen_random_uuid(),
  user_id text not null references public.profiles(id) on delete cascade,
  organization_id uuid,
  conversation_id uuid references public.web_conversations(id) on delete cascade,
  run_id uuid,
  turn_id text not null check (char_length(turn_id) between 1 and 200),
  tool_call_id text not null check (char_length(tool_call_id) between 1 and 200),
  connector_id text not null check (char_length(connector_id) between 1 and 200),
  tool_name text not null check (char_length(tool_name) between 1 and 200),
  task_id text not null check (char_length(task_id) between 1 and 512),
  status text not null check (
    status in ('working', 'input_required', 'completed', 'failed', 'cancelled', 'expired', 'lost')
  ),
  status_message text check (status_message is null or char_length(status_message) <= 2000),
  google_user_data boolean not null default false,
  poll_interval_ms integer check (poll_interval_ms is null or poll_interval_ms >= 0),
  ttl_ms bigint check (ttl_ms is null or ttl_ms >= 0),
  poll_seq integer not null default 0 check (poll_seq >= 0),
  poll_failures integer not null default 0 check (poll_failures >= 0),
  next_poll_at timestamptz not null default now(),
  last_polled_at timestamptz,
  result_text text check (result_text is null or char_length(result_text) <= 200000),
  result_is_error boolean not null default false,
  error_text text check (error_text is null or char_length(error_text) <= 2000),
  cancel_requested_at timestamptz,
  -- Claimed by a model turn; the claim is confirmed once that turn commits,
  -- and released (delivered_at back to null) if it fails, so a result is never
  -- lost to a turn that did not finish.
  delivered_at timestamptz,
  delivery_confirmed_at timestamptz,
  server_created_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint mcp_background_tasks_task_key unique (user_id, connector_id, task_id)
);

create index mcp_background_tasks_due
  on public.mcp_background_tasks (next_poll_at)
  where status in ('working', 'input_required');

create index mcp_background_tasks_undelivered
  on public.mcp_background_tasks (user_id, conversation_id)
  where delivered_at is null;

create index mcp_background_tasks_run
  on public.mcp_background_tasks (user_id, run_id)
  where run_id is not null;

create index mcp_background_tasks_created
  on public.mcp_background_tasks (created_at);

revoke all on public.mcp_background_tasks from public, app_rls;
grant select, insert, update on public.mcp_background_tasks to app_rls;
alter table public.mcp_background_tasks enable row level security;
alter table public.mcp_background_tasks force row level security;

create policy mcp_background_tasks_read
  on public.mcp_background_tasks for select to app_rls
  using (
    user_id = (select public.current_app_user_id())
    and organization_id is not distinct from (select public.current_app_org_id())
  );

-- A task row names a conversation only of the account that writes it.
create policy mcp_background_tasks_insert
  on public.mcp_background_tasks for insert to app_rls
  with check (
    user_id = (select public.current_app_user_id())
    and organization_id is not distinct from (select public.current_app_org_id())
    and (
      conversation_id is null
      or exists (
        select 1
          from public.web_conversations conversation
         where conversation.id = mcp_background_tasks.conversation_id
           and conversation.user_id = (select public.current_app_user_id())
      )
    )
  );

create policy mcp_background_tasks_update
  on public.mcp_background_tasks for update to app_rls
  using (
    user_id = (select public.current_app_user_id())
    and organization_id is not distinct from (select public.current_app_org_id())
  )
  with check (
    user_id = (select public.current_app_user_id())
    and organization_id is not distinct from (select public.current_app_org_id())
    and (
      conversation_id is null
      or exists (
        select 1
          from public.web_conversations conversation
         where conversation.id = mcp_background_tasks.conversation_id
           and conversation.user_id = (select public.current_app_user_id())
      )
    )
  );

comment on table public.mcp_background_tasks is
  'Connector tool calls a remote MCP server runs as a task: the host polls them on the background job queue, cancels them on stop, disconnect or chat deletion, and hands each result to the next model turn of its conversation exactly once. Results are untrusted tool output.';

commit;
