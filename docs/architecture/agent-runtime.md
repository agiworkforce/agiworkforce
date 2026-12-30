# Agent runtime

Status: Current
Owner: Agent runtime
Last updated: 2026-12-26

How a task runs after the model decides to act: which engine drives it, the states it passes
through, how it calls tools, when it stops, how it waits for a person, and how it survives a crash.
Everything here was read in the code on the date above. Nothing was run for this page, so
"Implemented on main" below means the code exists there, not that it was seen working.

This page does not own:

- who may do what, the approval ranks and the sandbox rules: [security.md](../security/security.md)
  section 1;
- the request before the loop starts (sign-in, plan, routing, usage holds) and settlement:
  [chat-turn-pipeline.md](chat-turn-pipeline.md);
- what the model is told: [memory-and-context.md](memory-and-context.md);
- MCP, plugins, skills and hooks: [extensions.md](extensions.md);
- queues, crons and domain events: [background-work-and-events.md](background-work-and-events.md);
- coding sessions: [agi-code.md](agi-code.md);
- the desktop process that carries out device steps:
  [desktop-local-runtime.md](desktop-local-runtime.md).

## The engines

An agent is a loop: call the model, run the tools it asks for, give it the results, and repeat until
it answers or something stops it. Five places run that loop or a part of it.

| Engine               | Runs where                                 | Loop owner                                                                                           | State store                                       | Reached from                                         |
| -------------------- | ------------------------------------------ | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------- | ---------------------------------------------------- |
| Hosted loop          | The web server, inside one request         | `runToolLoop` in `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts`                         | Postgres, `cloud_agent_*` tables                  | Web, Desktop, mobile and any hosted chat             |
| Durable hosted run   | The workflow library, across many requests | `cloudAgentWorkflow` in `apps/web/lib/workflows/cloud-agent-workflow.ts`, which calls the same loop  | The same tables, plus the library's own run       | The same surfaces; the server chooses this transport |
| Local engine         | The person's computer                      | `run_turn` in `crates/agiworkforce-agent-core/src/engine.rs`, driven by `apps/cli/src/agent/chat.rs` | Session files on the device                       | CLI, VS Code and Desktop coding sessions             |
| Browser agent        | The Chrome extension                       | `apps/extension/src/features/computer-use/agentLoop.ts`                                              | The extension; the model call is a hosted request | The Chrome side panel                                |
| Desktop computer use | The Electron app                           | None of its own: it carries out steps a hosted turn asks for                                         | The hosted run's device checkpoint                | A hosted chat shown in Desktop                       |

Two other hosted callers matter. Deep research has a loop of its own, `runResearchLoop` in
`apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts`, on the same two transports; this
page does not trace it. Schedules, Slack tasks and artifacts call `runToolLoop` with their own
storage.

The improvement runner (`tools/improvement-runner`) is not one of these engines. It works on our own
repository, never for a customer, and starts the `claude` program for each task (`createClaudeEngine`
in `tools/improvement-runner/src/engines/claude.ts`). It is implemented on main and switched off; see
[docs/specs/product-improvement-engine/README.md](../specs/product-improvement-engine/README.md).

The hosted and local engines are separate code with one shared vocabulary, defined in Rust and
generated into TypeScript (`crates/agiworkforce-protocol/src/task_state.rs`). `packages/ai/agent-core`
holds shared context and decision helpers, not a third loop. The Tauri desktop host in
`apps/desktop/src-tauri` is retained source, not the public Desktop.

## Task states

There are 14 states. For hosted runs the owner is
`apps/web/lib/services/cloud-agent-run-service.ts`, which sorts every open state by who must act
next. `pnpm check:agent-run-state-machine` fails when the database, the contract and that service
disagree.

| Group                                         | States                                                                                     | Who ends it                                       |
| --------------------------------------------- | ------------------------------------------------------------------------------------------ | ------------------------------------------------- |
| Worker holds it (`EXECUTOR_HELD_TASK_STATES`) | `queued`, `planning`, `running`, `resuming`                                                | The worker, or the reaper when the worker is gone |
| Person holds it (`HUMAN_HELD_TASK_STATES`)    | `awaiting_input`, `awaiting_approval`, `paused`                                            | The person. The reaper never touches these        |
| Stopped (`TERMINAL_AGENT_TASK_STATES`)        | `ready_for_review`, `completed`, `partial`, `timed_out`, `failed`, `cancelled`, `archived` | Nobody. A late write cannot reopen a stopped run  |

```mermaid
stateDiagram-v2
    [*] --> running: run row created
    running --> planning: multi-step task with a goal
    planning --> running
    planning --> ready_for_review: plan shown for approval
    running --> awaiting_input: approval, question, device or client tool
    awaiting_input --> running: answered in time
    running --> paused: person pauses, at a step boundary
    paused --> resuming: person resumes
    resuming --> running
    running --> ready_for_review: finished
    running --> partial: part of the work done
    running --> timed_out: request time limit
    running --> failed: error, or reaped
    running --> cancelled: person stops it
    awaiting_input --> cancelled
    paused --> cancelled
    ready_for_review --> archived
    archived --> ready_for_review: restored
```

Details that surprise people:

- A hosted run is inserted as `running`. The loop then records `queued` and `running` events in its
  journal.
- A successful hosted run ends as `ready_for_review`. No hosted run writer of `completed` was found;
  that word is how a successful scheduled run is shown.
- A chat run waiting for approval is stored as `awaiting_input`. `workStateOf` shows it as
  `awaiting_approval` while a live approval request exists. Only a Slack task stores
  `awaiting_approval` itself.
- Any stopped state can be archived and restored; the diagram shows one.
- The TypeScript contract counts `ready_for_review` as stopped and Rust's `is_terminal` does not.
  Rust callers check both (`crates/agiworkforce-protocol/src/account_cloud.rs`).
- Clients built before the last five states get an older equivalent (`LEGACY_AGENT_TASK_STATES` in
  `packages/contracts/types/src/cross-device.ts`).

## One hosted task

```mermaid
sequenceDiagram
    participant P as Person
    participant R as Chat route
    participant W as Durable workflow
    participant L as Tool loop
    participant G as Tool gate
    participant D as Postgres
    P->>R: message
    R->>R: admit, route, hold usage
    R->>D: create run
    R->>W: start, wait for first event
    W->>L: run one invocation
    L->>D: claim model call
    L->>G: check each tool call
    G-->>L: allow, ask or deny
    L->>D: claim tool call, store result
    L->>D: save approval checkpoint
    L-->>P: approval card, stream ends
    P->>R: approve
    R->>D: claim checkpoint
    R->>W: continue from checkpoint
    W->>L: run the approved call
    L-->>P: answer
    W->>D: settle usage, ready_for_review
```

1. **Choose the mode.** A client sends `auto`. `resolveTurnWorkMode` in
   `apps/web/app/api/llm/v1/chat/completions/lib/turn-work-mode.ts` decides whether the message is a
   multi-step task. A plan without that capability gets a chat answer and a header that says so
   (D-2026-12-24-01).
2. **Create the run.** `apps/web/app/api/llm/v1/chat/completions/lib/conversation-turn-admission.ts`
   calls `createCloudAgentRun`. Repeating the same request returns the same run.
3. **Choose the transport.** The route starts the durable workflow unless the switch in
   `apps/web/lib/workflows/durable-initial-turns.ts` is off or the transport is cooling down. If no
   first event arrives in time, the server withdraws the durable run and runs the turn inside the
   request. If it cannot withdraw it, it follows the durable run. One turn is never run twice on
   purpose.
4. **Loop.** At each step boundary the loop checks, in this order: stop, pause, new messages from
   the person, finished background results, the time limit, the step limit, then it trims old tool
   results and calls the model. A durable run that reaches its invocation limit saves its place and
   carries on in a fresh invocation.
5. **Settle.** `apps/web/lib/workflows/steps/settle-workflow-invocation.ts` settles usage, stores the
   answer, closes the plan and sets the final state. If some steps failed or their outcome is
   unknown, the state is `partial` and the answer says what did not finish.

### Planning

A multi-step task starts with a separate model call that must return a short list of steps
(`agiWorkPlanningDirective` in
`apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.ts`). If the plan cannot be read, the
task continues without one, unless the person asked to approve the plan first; then it stops with an
error. An approved plan arrives with the next request and is not planned again.

A durable run also opens a row in `work_plans` with the goal, and closes it when the run ends
(`apps/web/lib/workflows/steps/work-plan-steps.ts`). The steps themselves are kept only as events in
the run journal: `apps/web/lib/services/work-plan-service.ts` can store steps, but nothing in the
product passes it any.

### Tool discovery and calls

- `classifyToolLoopInputs` in
  `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop-routing.ts` decides whether a turn needs
  the loop at all.
- Connector tools can be many, so
  `apps/web/app/api/llm/v1/chat/completions/lib/tool-schema-loader.ts` sends the schemas that fit a
  size budget and lists the rest in a directory tool the model can load from.
- Every call passes `resolveToolCallGate`. The ranks and their meaning are in
  [security.md](../security/security.md), section 1.1.
- Reads may run in parallel. Writes run one at a time.
- A tool error goes back to the model as a result, so it can try something else.

## One local task

```mermaid
sequenceDiagram
    participant U as Person
    participant S as CLI session
    participant E as Engine
    participant M as Model route
    participant T as Tool executor
    U->>S: prompt
    S->>S: check privacy mode, take writer lease
    S->>S: save checkpoint and session
    S->>E: run_turn
    E->>M: model call
    M-->>E: tool calls
    E->>S: prepare tool, run hooks and rules
    S->>T: execute with policy
    T->>U: ask when policy says so
    U-->>T: allow
    T-->>E: result from the sandbox
    E->>M: continue
    M-->>E: final answer
    E-->>S: usage and answer
    S->>S: record cost, save session
```

1. **Enter.** Every caller uses `AgentSession::send` in `apps/cli/src/agent/chat.rs`: the terminal
   interface, `agi exec`, and the app server that VS Code and Desktop start. It checks the privacy
   boundary, claims the session's writer lease, and compacts a long history. The lease warns; it does
   not block. If another process is writing the same session, the person is told, and a save that
   replaces the other version keeps a copy of it.
2. **Save first.** The prompt, a file checkpoint and the session are written before the first model
   call, so a crash loses the answer, not the request. A Cloud chat in an account project is also saved
   to the account first, unless the account is known to keep it in that project, because the server adds
   the project only to a chat it knows
   ([memory-and-context.md](memory-and-context.md#an-account-project-in-a-coding-chat)).
3. **Loop.** `run_turn` does no input or output of its own; the host does. It runs sub-agent calls as
   a batch, eligible reads in parallel and everything else in order.
4. **Prepare a tool.** The host checks that the tool is offered and its arguments parse, that plan
   mode allows it, and that hooks and path rules agree. A change under a rule the model had not yet
   seen fails once, shows the rule, and must be tried again.
5. **Approve and run.** `execute_tool_with_opts` in `apps/cli/src/features/exec/tools/mod.rs` applies
   the command policy, asks when needed, and runs commands in the mode set in
   `apps/cli/src/sandbox.rs`: read-only, contained (the default) or unrestricted. Sandbox rules and
   system support are in security.md, section 1.6b.
   What each mode does, read in `apps/cli/src/features/exec/tools/mod.rs`,
   `apps/cli/src/features/exec/tools/bash/mod.rs` and `apps/cli/src/permissions.rs`. A saved rule or a workspace
   policy can make any of it stricter, and a saved refusal holds in every mode. Reading files in the project folder
   never asks. The file tools refuse a path outside the project folder, also after an approval.

   | Mode                            | Change a file                             | Run a command                                      | Fetch a web page                                              |
   | ------------------------------- | ----------------------------------------- | -------------------------------------------------- | ------------------------------------------------------------- |
   | Plan                            | Refused until the person accepts the plan | Refused until the person accepts the plan          | Asks, unless a saved or session `domain:` rule names the site |
   | Ask first (the default)         | Asks                                      | Runs when it is classed as safe; otherwise asks    | Asks, unless a saved or session `domain:` rule names the site |
   | Edit and run                    | Runs                                      | The same as Ask first                              | Asks, unless a saved or session `domain:` rule names the site |
   | Bypass permissions              | Runs                                      | Runs                                               | Runs                                                          |
   | Headless, with no person to ask | Refused                                   | Runs when it is classed as safe; otherwise refused | Refused, unless a saved `domain:` rule names the site         |

   No rule can allow an address on this computer, its private network or a cloud metadata service ahead of
   time (`website_allow_error` in `apps/cli/src/permissions.rs`), so each such
   fetch asks, except in Bypass permissions.

   In Ask first and Edit and run, two things ask even where the table says "Runs": a change to a protected
   file, such as a git hook or an MCP server file, and a command that names a path outside the project or a
   file that may hold secrets, also when the command is classed as safe (`is_protected_path` in
   `apps/cli/src/path_security.rs`; `docs/security/security.md`, section 1.6b).

   The names people see are in [agi-code.md](agi-code.md). VS Code uses the same modes through the CLI.

6. **Undo.** `apps/cli/src/agent/checkpoints.rs` keeps earlier file versions for rewind. In a Cloud
   session the messages a person takes back also leave the account copy; how that works is in
   [agi-code.md](agi-code.md#where-sessions-live-and-who-can-see-them). It needs the first CLI release after 0.0.1.
   In VS Code a person can also undo what the newest reply changed (`agi-code.md`, Permissions).

Model fallback never leaves the session's privacy mode.
See [trust-boundaries.md](trust-boundaries.md).

## Limits and stop conditions

The numbers stay in code. Read them at the symbol named here.

| Limit                              | Hosted                                                                                                                                                         | Local                                                                                                |
| ---------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| Steps in a turn                    | `packages/contracts/cloud-contracts/src/tool-call-limits.ts`; more for higher effort and for multi-step tasks                                                  | `MAX_AGENTIC_ITERATIONS` in `crates/agiworkforce-agent-core/src/runaway.rs`, or the turn limit given |
| Time in one request or invocation  | `apps/web/lib/deadline-policy.ts`                                                                                                                              | None overall; single tools have their own                                                            |
| Whole run: time, tool calls, spend | Durable runs only: `CLOUD_AGENT_RUN_BUDGET_DEFAULTS` in `apps/web/lib/services/cloud-agent-budget.ts`                                                          | Optional spend cap                                                                                   |
| Same call repeated                 | Every turn withdraws a tool that repeats a search or a failed call (`createToolTurnGovernor`); a durable run also stops at `CLOUD_AGENT_LOOP_REPEAT_THRESHOLD` | `LOOP_DETECTION_THRESHOLD`; asks at the first strike, stops at the second                            |
| Repeated text                      | Not implemented                                                                                                                                                | `detect_content_loop`                                                                                |

`apps/web/lib/services/cloud-agent-budget.test.ts` fails if the two repeat thresholds drift apart.
On its last allowed step a hosted run is told to answer from what it has. The loop also supports
pausing for more steps (`onStepBudgetCheckpoint`), but no caller connects it.

## Waiting for a person

A pause is saved before the client hears about it. Each is a row in
`cloud_agent_approval_checkpoints` that holds the conversation, the waiting calls and the next event
number.

| Kind       | Why the run waits                                      | Continues through (under `apps/web/app/api/llm/v1/chat/completions/`) | Valid for                       |
| ---------- | ------------------------------------------------------ | --------------------------------------------------------------------- | ------------------------------- |
| `approval` | The gate said ask                                      | `approve/route.ts`                                                    | `APPROVAL_CHECKPOINT_TTL_HOURS` |
| `input`    | An MCP server asked the person a question              | `resume-input/route.ts`                                               | The same                        |
| `device`   | A step must run on the person's computer               | `resume-device/route.ts`                                              | `DEVICE_CHECKPOINT_TTL_MINUTES` |
| `caller`   | The client that sent the request runs this tool itself | `resume-caller/route.ts`                                              | `APPROVAL_CHECKPOINT_TTL_HOURS` |
| `pause`    | The person pressed Pause                               | `runs/[runId]/resume/route.ts`                                        | No limit found                  |

To continue, a route claims the checkpoint under a lease, so two answers cannot both run it, and
gives the claim back if the run cannot start. An answer after the time limit is refused. Nothing
closes a waiting run of a saved chat by itself: it stays open as `awaiting_input` until the person stops
it. A chat run that belongs to no chat in the account, such as an API call, is deleted
`UNSAVED_CHAT_RUN_DAYS` after its last change (`deleteUnsavedChatRuns` in
`apps/web/lib/services/cloud-agent-run-reaper.ts`; implemented on main, not deployed). A scheduled run is
different: when the time limit passes, the schedule sweep ends it and tells the person that nobody answered
(`apps/web/lib/services/schedule-service.ts`).

An approval is tied to the exact waiting action by a hash, where the client sends one
(WEB-AGENT-APPROVAL-LEVEL-WIRING-01 records who does not).
"Allow for this task" is stored by `apps/web/lib/services/cloud-agent-run-task-grants.ts` and ends
with the task.

While a run works, a person can also send a message (`runs/[runId]/steer/route.ts`), which the loop
reads at its next step, or stop it. `CLOUD_AGENT_RUN_CANCELLATION` states what a stop can do. It ends
every later step. It cannot take back a model call already paid for, or a change a connector has
already made.

## Recovery

| What fails                                        | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| The browser closes                                | A durable run continues. A run inside the request may end with the connection                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| A provider fails                                  | On the first step the loop tries another admitted route. From the second step a run with tools stays with its provider (`toolStateBindsProvider` in `managed-failover.ts`), so only another route on that provider can help. A Free turn left to Auto can move to the same model's other route, then to the family in `tierFallbackSlots`, inside the usage already held for it; a model picked on Free stays. A phone or browser that kept the Free default's id from an earlier fallback is read as having picked it. See [provider-routing.md](provider-routing.md) |
| The worker dies during a call                     | Each model and tool call in a durable run is claimed in `cloud_agent_execution_operations`. A finished call returns its stored result. A safe one is tried again, up to a limit. An unsafe one becomes `outcome_unknown` and is never repeated                                                                                                                                                                                                                                                                                                                         |
| The worker dies and nothing restarts it           | The `reap-agent-runs` cron (timing in `vercel.json`) ends worker-held runs that stopped reporting, through `apps/web/lib/services/cloud-agent-run-reaper.ts`                                                                                                                                                                                                                                                                                                                                                                                                           |
| Usage stays on hold                               | The `recover-reservations` cron releases it                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Our own server restarts (self-host only)          | `apps/web/lib/server/local-workflow-recovery.ts` queues unfinished runs again. Prepared; not used by today's production                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| The account refuses a coding chat, or its project | The CLI sends the request again without naming the chat, with the project's instructions and without its files (`run_managed_cloud` in `apps/cli/src/models/streaming.rs`). Implemented on main, not released: the published 0.0.1 does it only for a chat the account does not show, and adds no instructions, so a refused project fails the turn. The turn also fails, with the server's reason, when a client sends a refused project without its instructions                                                                                                     |
| The CLI process dies                              | The session file holds the prompt. The next turn closes tool calls that never got an answer before it continues                                                                                                                                                                                                                                                                                                                                                                                                                                                        |

Events are stored in order in `cloud_agent_events`
(`apps/web/lib/services/cloud-agent-event-journal.ts`). Streamed words are written in small groups;
state changes, tool results and approvals are written at once. A client that reconnects reads from
the last number it saw. `FINISHED_RUN_EVENT_DAYS` after a run ended, the `reap-agent-runs` cron joins its
streamed pieces into longer passages. The text and the numbering do not change; there are fewer rows
(`compactFinishedRunEvents`; implemented on main, not deployed, needs migration 0495).

## Background and scheduled work

| Work                           | Starts from                            | Runs in                                                                                                                                 | Can it ask a person?                                                                   |
| ------------------------------ | -------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------- |
| Hosted task                    | Chat                                   | The hosted engines above                                                                                                                | Yes                                                                                    |
| Slack task                     | A message in Slack                     | `apps/web/lib/slack/slack-assistant-turn.ts`, same loop inside its own request, with a run row from `apps/web/lib/slack/slack-tasks.ts` | Yes, but the answer is given in Slack settings in the web or Desktop app, not in Slack |
| Schedule                       | The `run-schedules` cron or "Run now"  | `apps/web/lib/services/scheduled-agent-executor.ts`, same loop, own tables                                                              | Yes, by saving an approval request                                                     |
| Event trigger                  | A signed webhook, then the job queue   | `apps/web/lib/triggers/trigger-fire.ts`                                                                                                 | As its schedule does                                                                   |
| Connector call that takes long | An MCP server that answers with a task | The job queue; see [extensions.md](extensions.md#background-tasks)                                                                      | Not yet                                                                                |
| CLI background run             | `agi` in the terminal                  | `apps/cli/src/background.rs`, a child process                                                                                           | No: it runs unattended with the permission mode it was given                           |
| CLI daemon                     | Cron times, webhooks, file changes     | `apps/cli/src/daemon.rs`                                                                                                                | No: only work allowed in advance runs                                                  |
| Desktop routine                | A saved local routine                  | `apps/desktop/electron/runtime/localRoutineService.ts`, a coding session                                                                | Only as the coding session allows                                                      |

Three rules keep a started run from being lost or repeated. They are implemented on main, not deployed or
released.

- **Run now** goes on when the page closes. While it runs, a second Run now is refused
  (`createOnDemandScheduleRun` in `apps/web/lib/services/schedule-service.ts`).
- **One event starts a task once.** A run that was interrupted may already have acted, so the queue does not
  start it again (`fireEventTriggerJob` in `apps/web/lib/triggers/trigger-fire.ts`).
- **A Desktop routine survives a restart of the app, but the folder's permission does not.** The routine
  waits until the person allows the agent in that folder again, and a run that came due then starts, unless
  the routine skips missed runs (`apps/desktop/electron/runtime/localRoutineEngine.ts`). A run cut off by
  quitting is not repeated. After a crash the routine of the run it cut off is also switched off, until the
  person resumes it.

An unattended hosted run uses `apps/web/lib/services/unattended-tool-gate.ts` to work out in advance
which tools would run without asking. A call that needs approval either waits in a checkpoint or is
refused. Scheduled runs are offered no connector tools today, because `connectorsAllowedWithoutRequest`
in `apps/web/lib/connectors/connector-capability.ts` waits for the general connector release. Gmail
and Google Calendar triggers are switched off (`triggerSourceAvailable` in
`apps/web/lib/triggers/trigger-types.ts`). Durable coding turns are switched off by default
(`AGI_DURABLE_CODE_TURNS`; see WEB-CODE-DURABLE-START-DOUBLE-RUN-01).

## Where actions happen

| Place                                     | Isolation                                                                      | Who approves                                             | Status                                                                                |
| ----------------------------------------- | ------------------------------------------------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Hosted sandbox                            | A separate machine per conversation, `apps/web/lib/e2b/`                       | The hosted gate                                          | Implemented on main                                                                   |
| The person's computer, from a hosted chat | Device steps defined in `packages/contracts/local-runtime/src/device-steps.ts` | The device itself                                        | Implemented on main; mouse and keyboard control on macOS only                         |
| The person's computer, local engine       | Operating system sandbox                                                       | The CLI, or the app that started it                      | Implemented on main; Windows is limited (CLI-WINDOWS-COMMAND-APPROVAL-UNAVAILABLE-01) |
| The person's browser                      | Extension site and action rules                                                | The extension; see `apps/extension/docs/threat-model.md` | Implemented on main                                                                   |
| An agent's own cloud computer             | A sandbox with a desktop, `apps/web/lib/device-steps/cloud-host.ts`            | The hosted gate and per-agent rules                      | Implemented on main, switched off for users                                           |

## Sub-agents and teams

Hosted runs have **no sub-agents**. The budget table has columns for a parent run and depth, but
`apps/web/lib/services/cloud-agent-budget.ts` never fills them.

The local engine has two forms:

- **Sub-agents** (`apps/cli/src/subagent.rs`). The model's `task` tool starts a child session with
  its own history. Depth, children at once and turns are bounded by constants there. A child takes
  the parent's route, privacy mode, tools and permission mode, and an even share of the remaining
  spend cap. A named agent file (`apps/cli/src/agents.rs`) may narrow that. `/workflow` is a prompt
  that uses the same tool, not a separate workflow engine.
- **Teams** (`apps/cli/src/teams.rs`). A lead and teammates share a task list and mailboxes. This
  lives in memory only and is lost when the process ends.

A teammate runs under the stricter of its own mode and the lead's, and a mode the lead lowers reaches
running teammates at once.

## Watching a run

- **Run journal:** `cloud_agent_events`, the first place to look for one hosted task.
- **Spans and metrics:** `apps/web/lib/observability/span.ts` has `task`, `tool`, `approval`, `queue`
  and `sandbox` domains. `METRIC_NAME` in `apps/web/lib/observability/metrics.ts` lists tool, turn,
  queue and plan metrics.
- **Audit log:** `recordToolCallAudit` in the tool loop records each tool call, its outcome and the
  surface.
- **On the device:** the CLI writes approvals (`apps/cli/src/approval_audit.rs`) and finished
  sub-agents (`apps/cli/src/subagent_audit.rs`) to local
  files.

## Tests and evaluations

| Question                                  | Where                                                                                                                                                                                         |
| ----------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Does the gate decide as documented?       | `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.permission-matrix.test.ts`, `apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.test.ts`                                     |
| Does a run settle, resume and stay alive? | `apps/web/lib/workflows/cloud-agent-workflow.settle.test.ts`, `apps/web/lib/workflows/cloud-agent-workflow.liveness.test.ts`, `apps/web/lib/workflows/cloud-agent-operation-executor.test.ts` |
| Do states and checkpoints hold?           | `apps/web/lib/services/cloud-agent-run-service.test.ts`, `apps/web/lib/services/cloud-agent-run-reaper.test.ts`                                                                               |
| Does the local engine behave?             | Unit tests in `crates/agiworkforce-agent-core`, `apps/cli/tests/developer_session_host.rs`                                                                                                    |
| Does the model choose well?               | [tools/evals/README.md](../../tools/evals/README.md): the `tools`, `browser` and `computer-use` suites                                                                                        |

The evaluation suites grade one action or one assembled context. No suite runs a whole task from
request to result, so a passing score does not show that an agent finishes work.

Guards for this area: `pnpm check:tool-registry`, `pnpm check:tool-gate-approval-mode`,
`pnpm check:tool-gate-result-containment`, `pnpm check:agent-run-state-machine`,
`pnpm check:durable-directives`, `pnpm check:stream-protocol` and `pnpm check:trust-boundaries`.

## Using this for specialised AI employees

The building blocks for a persistent, named agent exist. A team of specialised agents that hand work
to each other does not. The design and its open phases are in
[docs/specs/agi-agents/README.md](../specs/agi-agents/README.md); this table is only the honest
summary. Phase 1 is in the build production serves (pull request 732, migrations through 0486). Whether it was seen
working there is not recorded. What is on `main` only is in [release-architecture.md](release-architecture.md).

| Building block                                                                         | Status                                                                                                   | Where                                                                                       |
| -------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Named agent with instructions, files, tools, model choice and an approval level        | Implemented on main; the approval level has gaps, and connector tools are not offered                    | `apps/web/lib/services/custom-agent-service.ts`, `apps/web/lib/agents/agent-turn-config.ts` |
| One lasting thread with each person, and agent-only memory                             | Implemented on main; the memory works only when the person has turned Memory on, which is off by default | `apps/web/app/api/custom-agents/`, `apps/web/lib/services/agent-memory-service.ts`          |
| Work on a schedule as that agent                                                       | Implemented on main                                                                                      | `apps/web/lib/services/schedule-service.ts`                                                 |
| Daily turn limit and monthly credit limit for each agent                               | Implemented on main                                                                                      | `apps/web/lib/agents/agent-turn-config.ts`                                                  |
| Sharing an agent inside a workspace                                                    | Implemented on main; team memory and admin controls are Planned                                          | `apps/web/app/api/custom-agents/[id]/share/route.ts`                                        |
| Agent pages                                                                            | Implemented on main for web and Desktop; the mobile thread is Not implemented                            | `apps/web/app/chat/agents/`                                                                 |
| Its own cloud computer                                                                 | Implemented on main, switched off                                                                        | [cloud computer spec](../specs/cloud-computer-agent/README.md)                              |
| Standing responsibilities, follow-ups the agent sets itself, event triggers, one inbox | Planned (Phase 2)                                                                                        | The spec                                                                                    |
| Ready-made research, coding, operations and sales specialists                          | Planned (Phase 3); general starting templates exist                                                      | `packages/contracts/cloud-contracts/src/agent-catalog.ts`                                   |
| One agent delegating to another, with child runs and narrower permission               | Planned (Phase 3)                                                                                        | The spec, section 5.7                                                                       |
| A measured quality bar for a role                                                      | Not implemented                                                                                          | No role suite in `tools/evals/`; its `improvement` suite grades our own feedback analyst    |

The product improvement engine calls its six fixed roles AI employees too (`IMPROVEMENT_AGENTS` in
`apps/web/lib/improvement/agents/catalog.ts`). They serve our own support and engineering, and no
customer can create or change one.

An agent can be given connectors in its settings, but its turns are not offered their tools yet. A
turn that belongs to an agent asks for the general connector release (`allowSelective` in
`apps/web/app/api/llm/v1/chat/completions/route.ts`), and `CONNECTOR_RELEASE_STATE` is still
`coming_soon`. A plain chat can use the connectors that are released by name.

What follows from this today: do not plan a role that needs a connected app; give one
agent one job, a narrow tool list and a limit; keep a person in charge of approvals; and do not
describe the agents as working together. No complete "seen working" record exists for Phase 1 as a
whole.

## Known gaps

- WEB-DURABLE-FIRST-EVENT-MISS-LATENCY-01: chat turns often miss the durable first-event budget and
  run inside the request after a delay.
- No register row yet, read in code: the request-scoped first turn passes no pause callback to the
  loop (`apps/web/app/api/llm/v1/chat/completions/route.ts`), so a pause request is accepted and the
  run does not pause. Confirm it in the running app with the durable transport switched off.
- WEB-AGENT-RULES-IN-BACKGROUND-RUNS-01: unattended work.
- A scheduled run without tools, or one resumed from an approval, has no failover.
- WEB-AGENT-APPROVAL-LEVEL-WIRING-01: the retained native desktop app cannot approve an agent's
  step, and approval cards cut long arguments.
- WEB-RUN-DETACHED-FRAME-UNREADABLE-SURFACES-01: some surfaces cannot follow a detached run.
- WEB-PLACES-CONTENT-IN-AGENT-RUN-STORES-01: handling of tool results.
- WEB-WORKFLOW-CALLBACK-PLATFORM-TRUST-01: matters when we host the workflow callbacks ourselves.
- OBS-TOOL-RETRY-RATE-EMPTY-01: the tool retry rate never shows a number. The tool-execution service
  objective is not affected: it counts finished calls in the audit log (`TOOL_AUDIT_EVENT_TYPES` in
  `apps/web/lib/server/slo/tool-audit-events.ts`).

## Related documents

- [threat-model.md](../security/threat-model.md)
- [execution-plan-contract.md](execution-plan-contract.md), how a route is chosen
- [Agentic work in the knowledge base](../../knowledge-base/40-systems/agents-tools-and-automation.md)
- [Building effective agents](https://www.anthropic.com/engineering/building-effective-agents),
  Anthropic (read 2026-12-26): when a loop is worth its cost, and when a fixed sequence is better
