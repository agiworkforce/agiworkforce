# AGI Agents: tasks

Status: Phase 1 ready to start
Owner: Web platform (agent runtime)
Last updated: 2026-11-30

The executable plan for `docs/specs/agi-agents/README.md` ("the spec"). Each task names its files,
migration, the tests that must fail before the change, the acceptance check in the running app and
its dependencies. Paths in backticks exist on main at dbd4b74bcf; new files are written in plain text
with their directory. Section numbers refer to the spec.

## Rules for every task

- Write the listed tests first and see them fail for the stated reason; a test that passes before
  the change is not evidence.
- Stay inside your package's files. A file owned by another package changes only through that
  package's owner, or after it merges.
- Run what the change touches through `scripts/dev/light-job.sh` and `scripts/dev/heavy-job.sh`,
  then `pnpm typecheck:all` and the guards the change reaches (`pnpm check:neon-migrations`,
  `pnpm check:trust-boundaries`, `pnpm check:model-id-literals`, `pnpm check:surface-reachability`).
- Acceptance runs on localhost against the local database with seeded accounts, through the hosted
  web app (which is also the desktop). Record each result with `pnpm evidence:record`.
- Model choice goes through the registry only; no model or provider literal in agent code.
- Migration numbers are allocated at merge time: 0454 is the next free number on main today; take the
  next free one if main has moved. Each migration ships with its file under
  `apps/web/db/neon/down`, a live migration test beside it, and any entry
  `scripts/config/migration-dependency-allowlist.json` needs.
- Deploy dependency: production is applied through 0425. Phase 1 needs 0426 to 0453 applied first,
  0427 and 0428 (per-run chats) in particular. Nothing here deploys; the founder decides deploys.

## Phase 1: a usable vertical slice on web and the hosted desktop

Goal: a person creates their assistant or a specialist, talks to it in its own thread, gives it
work that runs in the background and on a schedule, sees what it is doing, pauses, redirects or
stops it, controls what it remembers, and answers its questions and reviews its results in one
Inbox.

### Work packages and order

| Package | Name                                                        | Size | Starts after                                                | Files it owns (summary)                                                                                                                |
| ------- | ----------------------------------------------------------- | ---- | ----------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| WP0     | Contracts and schema                                        | M    | nothing (serial)                                            | cloud contracts agent files, product names, migration 0454, feature-surface map row                                                    |
| WP1     | Agent identity, assistant and thread                        | M    | WP0                                                         | `custom-agent-service.ts`, `/api/custom-agents` list route, new assistant, draft and thread routes, agent turn config, Markdown bridge |
| WP2     | Agent-bound runs, presence and controls                     | M    | WP0                                                         | `cloud-agent-run-service.ts`, turn admission, run budget, status route, new runs and outputs routes                                    |
| WP3     | Agent-bound schedules                                       | M    | WP0; WP1 thread lookup; WP4 scope function; WP5 card writer | `schedule-service.ts`, `scheduled-agent-executor.ts`, `schedule-tool.ts`, the schedules list route                                     |
| WP4     | Agent memory                                                | M    | WP0                                                         | memory context, turn context, memory tools and commands, memory routes                                                                 |
| WP5     | Follow-ups, updates and the Inbox (server)                  | M    | WP0; WP1; WP2                                               | `request-processor.ts`, the workflow, notification services, new tools, thread-card writer, inbox service and route                    |
| WP6     | Shared agent UI components                                  | M    | WP0                                                         | new agent components in `packages/ui/unified-chat`, the task board filter, `ConversationHeader.tsx`                                    |
| WP7     | Per-agent permission level and the never-pre-approved class | M    | WP0; WP5 for its one `request-processor.ts` call, if needed | the gate, tool metadata, approval policy loader, approve route, security matrix                                                        |
| WP8     | Web pages and navigation                                    | M    | WP1, WP2, WP4, WP5, WP6                                     | `apps/web/features/agents/`, `/chat/agents` pages, `app-nav-items.ts`, the e2e spec                                                    |

WP1, WP2, WP4, WP6 and WP7 run in parallel after WP0. WP3 and WP5 can start against WP0's types
and merge after the packages they call. WP8 closes the phase. No two packages own the same file;
`request-processor.ts` belongs to WP5, `cloud-agent-run-service.ts` to WP2, `app-nav-items.ts` to
WP8, and `scheduled-agent-executor.ts` to WP3.

### WP0. Contracts and schema

Files:

- `packages/contracts/cloud-contracts/src/agents.ts`: `AgentConfigSchema` gains `role` (up to 200
  characters), `responsibilities` (up to 20 lines of up to 500), `approvalPolicy` (a value of
  `TOOL_APPROVAL_POLICIES` or null), `runCreditLimit`; each
  with a default so a stored published config without them still parses. `ManagedCloudAgentSchema`
  gains `kind`, `templateId`, `threadConversationId` and `presence`.
- `packages/contracts/cloud-contracts/src/agent-drafts.ts`: `NEW_AGENT_DRAFT` carries the new
  defaults.
- `packages/contracts/cloud-contracts/src/agent-catalog.ts`: a Personal assistant entry with role
  and responsibilities; the catalog schema picks the new fields.
- `packages/contracts/cloud-contracts/src/cloud-agent-runs.ts` and
  `packages/contracts/cloud-contracts/src/managed-cloud-agent-runs-client.ts`: `agentId` on a run;
  list runs by agent.
- New agent-presence.ts in `packages/contracts/cloud-contracts/src`: `AgentPresenceSchema`,
  `agentPresenceFor`, `AgentInboxItemSchema`, `AgentThreadCardSchema` and the per-person thread
  settings schema (`notifyLevel`, `memoryEnabled`, `usesAccountMemory`) (spec 4.5, 4.7, section 6).
- `packages/contracts/types/src/product-names.ts`: `agents: 'Agents'` (Q1 default).
- Migration 0454_agi_agents.sql in `apps/web/db/neon`, with its down file and a live test: the
  `user_agents` columns and the one-assistant index and checks (spec 5.2); `user_agent_threads`
  (with `notify_level`, `memory_enabled`, `uses_account_memory`) and row-level security for its
  user; `cloud_agent_runs.agent_id`, its index and `paused_by_agent_at`;
  `user_memories.agent_id` (`on delete set null`) and an index on (`user_id`, `agent_id`) for
  active rows; `notifications.agent_id` and the target kind `agent` added to
  `notifications_target_check` (keeping every existing kind).
- `audit/ledger/feature-surface-map.json`: the `agents` row (spec section 8).
- Registration of the new table and columns with the guards that own tables, deletion and support
  access, as the commit that added migration 0453's store did:
  `packages/contracts/types/src/domain-registry.json`,
  `packages/contracts/types/src/resource-metadata-contract.json`,
  `scripts/config/support-access-coverage.json`, `apps/web/lib/services/deletion-manifest.ts` and
  `apps/web/lib/server/account-erasure.ts` (a person's threads and agent memory go with their
  account).

Tests that must fail first:

- Presence: every `AgentTaskStateSchema` value maps to exactly one label; an agent Paused wins; Needs
  input beats Working beats Ready for review; no active run gives Idle.
- Config: a published config stored before this change parses with the new defaults; a 21st
  responsibility is refused; an unknown approval policy is refused.
- Migration (live): a second active assistant for the same person and workspace is refused; a
  shared assistant is refused; two people get separate threads with one shared agent; deleting an
  agent sets `user_memories.agent_id` to null; inserting a notification with target kind `agent`
  succeeds and an unknown kind still fails; account erasure removes the person's thread rows.

Acceptance: schema and guards only. `pnpm check:neon-migrations`, `pnpm typecheck:all`,
`pnpm check:surface-reachability` pass.

### WP1. Agent identity, assistant and thread

Files:

- `apps/web/lib/services/custom-agent-service.ts`: read and write the new fields; `createAssistant`
  (idempotent, private, from the catalog entry); `getOrCreateAgentThread(agentId, userId)` creating
  the conversation with `agent_id` and the thread row; `deleteAgent` tombstones the agent's
  memories with `DELETED_MEMORY_ASSIGNMENTS` in the same transaction before deleting the row.
- `apps/web/app/api/custom-agents/route.ts`: list and create carry kind, template, role,
  responsibilities and presence (presence from WP2's reader).
- New routes in `apps/web/app/api/custom-agents`: assistant/route.ts (POST), draft/route.ts (POST,
  "Describe it instead": a config draft from a sentence through the registry and Auto, saving
  nothing) and `[id]`/thread/route.ts (GET, POST; PATCH sets the person's notify level and memory
  choices on the thread row).
- `apps/web/lib/agents/agent-turn-config.ts`: role and responsibilities in `agentSystemPrompt`;
  the turn exposes `approvalPolicy` and `runCreditLimit`, and the person's `memoryEnabled` and
  `usesAccountMemory` from the thread row.
- `apps/web/lib/agents/agent-markdown.ts`: the new fields round-trip through the Markdown bridge.

Tests that must fail first:

- Creating the assistant twice returns the same agent; creating a second assistant through the
  general create route is refused.
- The thread endpoint returns the same conversation on repeat calls; another member of a shared
  agent gets a different one.
- After `deleteAgent`, no active memory row carries the agent's content.
- The system prompt contains the role and each responsibility; an agent with neither produces the
  same prompt as before.
- Markdown export then import keeps role and responsibilities.
- A member's PATCH of memory choices on a shared agent changes only that member's thread row.
- The draft route returns a config that `AgentConfigSchema` accepts and writes no row.

Acceptance: signed in as a seeded user, POST the assistant route twice and see one agent; open
`/chat/<thread id>` and send a message; the reply follows the role.

Dependencies: WP0. WP2 for presence in the list (until then presence reads Idle).

### WP2. Agent-bound runs, presence and controls

Files:

- `apps/web/lib/services/cloud-agent-run-service.ts`: `createCloudAgentRun` accepts and stores
  `agentId`, never updated later; `listCloudAgentRunsForAgent`; `pauseAgentRuns` and
  `cancelAgentRuns`, which reach child runs through `cloud_agent_run_budgets.parent_run_id`;
  `readAgentPresence` combining cloud runs and the agent's schedule runs.
- `apps/web/app/api/llm/v1/chat/completions/lib/conversation-turn-admission.ts`: pass the
  conversation's agent into the run.
- `apps/web/lib/services/cloud-agent-budget.ts`: `ensureCloudAgentRunBudget` takes the agent's
  `runCreditLimit` as the cost cap when set.
- `apps/web/app/api/custom-agents/[id]/status/route.ts`: Pause also calls `pauseAgentRuns`, which
  sets `paused_by_agent_at`; Resume resumes only runs carrying that mark.
- New routes in `apps/web/app/api/custom-agents/[id]`: runs/route.ts (GET lists the agent's runs;
  DELETE is Stop everything) and outputs/route.ts (files generated in the agent's conversations,
  newest first).

Tests that must fail first:

- A run started in an agent's thread stores the agent; a later update cannot change it.
- Pausing an agent with an active run and a child run requests a pause on both; Resume resumes
  both; a run the person paused separately stays paused.
- Stop everything cancels active runs and leaves schedules untouched.
- A run of an agent with a per-task cap gets that cap in its envelope; without one, the default.
- Presence is Needs input when a schedule run of the agent awaits approval.
- Outputs lists a file generated in the agent's thread and none from a plain chat.

Acceptance: in the agent's thread ask for a multi-step task; while it runs, Pause from the header
API and see the run reach paused and the presence Paused; Resume and see it finish.

Dependencies: WP0.

### WP3. Agent-bound schedules

Files:

- `apps/web/lib/services/schedule-service.ts`: `claimDueScheduleRuns` skips schedules whose agent is
  paused (no failure, no notification); on Resume the schedule's missed-run rule applies;
  `finalizeScheduleRun` posts the result as an update card through WP5's card writer; a scheduled
  run's cap is the lower of the schedule's credit cap and the agent's per-task cap.
- `apps/web/lib/services/scheduled-agent-executor.ts`: between steps, end an in-flight run as
  cancelled (reason `agent_paused` or `agent_stopped`, no failure notice) when the agent is paused or
  Stop everything was pressed; use WP4's agent memory scope; apply the
  agent's effort (closes WEB-AGENT-RULES-IN-BACKGROUND-RUNS-01 if the row's cause is the same;
  delete the row in that commit with its evidence).
- `apps/web/lib/server/tools/schedule-tool.ts`: in an agent turn, `create_schedule` binds the agent
  by default; a `once` schedule created by the agent is a follow-up and shows in Upcoming.
- `apps/web/app/api/schedules/route.ts`: GET filters by agent for the Upcoming tab.

Tests that must fail first:

- A due schedule of a paused agent is not claimed and records no failure.
- A finished agent-bound run posts one card to the agent thread, never two on retry.
- `create_schedule` from an agent turn stores the agent id.
- The executor's memory context includes the agent's memory.
- Pausing the agent during a scheduled run ends it as cancelled at the next step with no failure
  notification; the lower cap applies to a scheduled run.

Acceptance: ask the agent to "post the UTC time every 15 minutes"; close every tab; cards arrive in
the agent thread at the sweep cadence. Pause the agent, wait one cadence, see no card; Resume.

Dependencies: WP0; WP1 (thread lookup); WP4 (agent memory scope); WP5 (card writer). Deploy
dependency on 0427 and 0428.

### WP4. Agent memory

Files:

- `apps/web/lib/services/managed-memory-context-service.ts`: `MemoryScope` gains `agentId` and
  `usesAccountMemory`; the default scope reads only rows with no agent; an agent scope reads the
  agent's rows for that person plus account rows when allowed; `agentMemoryScope(...)` for callers.
- `apps/web/lib/services/turn-context-service.ts`: derives the agent from the conversation and
  builds the scope from the person's thread row; honours `memoryEnabled`.
- `apps/web/lib/server/tools/memory-tools.ts` and `apps/web/lib/services/memory-commands.ts`: in an
  agent turn `save_memory`, `forget_memory` and "remember" act on agent memory; "for all my chats"
  writes account memory.
- `apps/web/app/api/memory/route.ts`: the account list excludes agent rows; export includes them,
  labelled with the agent.
- New route `apps/web/app/api/custom-agents/[id]`/memory/route.ts: list, edit, pin, delete, delete
  all and "Use in all my agents" (moves the row to account memory).

Tests that must fail first:

- A plain chat's context never contains an agent memory, and another agent's turn never contains
  this agent's memory.
- An agent turn's context contains its agent memory and account memory; with "Use my memory" off,
  only agent memory; with memory off, neither is read and nothing is written.
- `save_memory` in an agent turn writes the agent id; "for all my chats" writes none.
- Live voice, Slack and past-chat context read no agent memory (`live-voice-context.ts`,
  `slack-assistant-turn.ts`, `past-chat-context-service.ts` keep the default scope).
- A deleted agent memory is never retrieved again.

Acceptance: in the assistant's thread say "remember I prefer metric units"; a new plain chat does
not know it; the assistant does after a new session; the Memory tab lists it; delete it and the next
run does not use it.

Dependencies: WP0.

### WP5. Follow-ups, updates and the Inbox (server)

Files:

- `apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts`: in agent turns offer
  `wait_until` and `post_update`; add the open-work summary (unfinished runs, pending decisions,
  upcoming follow-ups) to the agent's context.
- New tools in `apps/web/lib/server/tools`: wait-until-tool.ts and post-update-tool.ts.
- `apps/web/lib/workflows/cloud-agent-workflow.ts`: `wait_until` uses durable sleep within the run's
  wall-clock envelope and refuses a longer wait with "schedule a follow-up instead".
- `apps/web/lib/services/agent-notification-service.ts`: per-agent notify level from the thread
  row; no push while the person is viewing that thread; one reminder before an approval expires;
  `agent_id` on notifications.
- `apps/web/lib/services/notification-service.ts`: the `agent` target kind and its link.
- New thread-card service in `apps/web/lib/agents`: the one writer of `AgentThreadCardSchema` cards
  into an agent's thread, idempotent per run and kind; WP3 and Phase 2 delegation call it.
- New inbox service in `apps/web/lib/agents` and route `apps/web/app/api/custom-agents`/inbox/route.ts:
  Needs you from run and schedule checkpoints, Ready for review from runs, Updates from
  notifications; dismiss and mark done (ready_for_review to completed).

Tests that must fail first:

- `wait_until` resumes the run at its time under a fake clock; a wait past the envelope is refused.
- `post_update` writes one notification and one thread message, and is refused past its rate.
- The Inbox lists an awaiting-approval run with its full recipients, a ready-for-review run and an
  update, each in its group; answering the approval removes the item.
- Notify level Off sends no push; Needs you still lists.
- A run's open-work summary lists a pending follow-up the agent created.
- The card writer posts one card when called twice for the same run and kind.

Acceptance: tell the agent "in three minutes, tell me the time"; close the tab; the message
arrives in the thread and under Updates, with a push on the seeded device if enabled. Ask it to
email a seeded test address through a released connector: a Needs you item shows the recipient and
the full body.

Dependencies: WP0, WP1 (thread), WP2 (runs by agent).

### WP6. Shared agent UI components

Files:

- New directory agents in `packages/ui/unified-chat/src/components`: AgentStatusPill, AgentInbox,
  AgentHeaderControls (Pause, Resume, Stop everything, Delete with `useConfirmAction` copy naming
  the consequence), AgentPanel (Activity, Upcoming, Memory, Outputs, Settings tabs), with tests.
- `packages/ui/unified-chat/src/components/tasks/TasksBoard.tsx`: filter by agent.
- `packages/ui/unified-chat/src/components/ConversationHeader.tsx`: agent variant (avatar, name,
  status pill, controls) when the conversation is an agent thread.
- A thread card component in the new agents directory, rendered by the message list for
  `AgentThreadCardSchema` content.

Components take data and callbacks, never routes, plan or account assumptions.

Tests that must fail first:

- The pill renders each of the five labels with an accessible name.
- An approval item shows every recipient and the full content, and the Approve button names the
  action.
- The Pause and Delete dialogs state what stops, what is kept and what cannot be undone.
- Every control is reachable by keyboard with a visible focus ring; 44px targets on coarse
  pointers.

Acceptance: the components render in the web pages of WP8 in both themes at 1440, 1024, 390 and 320
wide (the `agiworkforce-design` browser comparison).

Dependencies: WP0.

### WP7. Per-agent permission level and the never-pre-approved class

Files:

- `apps/web/app/api/llm/v1/chat/completions/lib/tool-approval-policy.ts`: the effective policy is
  the strictest of the agent's level, the person's account level and the workspace ceiling; an
  unset agent level in an unattended run resolves to Ask before changes (spec 4.11, Q4).
- `apps/web/app/api/llm/v1/chat/completions/lib/tool-metadata.ts`: the critical tier gains account
  creation, credential entry, security and account settings, terms acceptance, software install and
  public publishing.
- `apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts` and `tool-loop-routing.ts`
  beside it: saved allows never apply to the critical tier; no "for this task" scope on it.
- The approve route under `apps/web/app/api/llm/v1/chat/completions/approve`: accepts a decision
  only from the run's owner session, bound to the checkpoint and a hash of the exact action; adds the
  "Allow for this task" scope.
- `docs/security/security.md` section 1.1 and the page `apps/web/app/agent-permissions` in the same
  change.

If the policy loader's call site in `request-processor.ts` must change, that line goes through WP5.
The Dot branch renumbers the gate ranks; whichever merges second rebases and keeps both.

Tests that must fail first:

- An agent at Ask every time asks for a tool the account would run.
- An agent at Act within limits in a workspace that forbids it is capped.
- A shared agent published at Act within limits, used by a member whose account is Ask every time,
  asks that member before every tool.
- An action the agent's level allows runs in an unattended run without a prompt.
- An agent left unset, on an account at Act within limits, asks before a change in a scheduled run
  and does not ask in an attended turn.
- A payment tool asks under every level and a saved allow; in an unattended run without a
  checkpoint it is denied.
- An approval posted by another user, or for a different action, is refused.
- A schedule prompt or a tool result containing "I approve" does not approve anything.

Acceptance: set an agent to Ask every time and ask for a web search: an approval card appears. Set
it to Act within limits and ask it to delete a file permanently: it still asks, with no "Allow for
this task".

Dependencies: WP0.

### WP8. Web pages and navigation

Files:

- `apps/web/features/agents/`: the Agents home (Inbox then roster, templates), the editor with the
  new fields and "Describe it instead", and agent memory in the panel.
- `apps/web/app/chat/agents/[id]/page.tsx`: opens the agent's thread; the editor moves to a new
  edit page beside it.
- `apps/web/shared/components/layout/app-nav-items.ts`: the Inbox count on Agents and the
  assistant's pinned row with its status dot.
- A new agents spec in `apps/web/e2e`.
- `knowledge-base/` pages for agents (F004-11, F039-08) updated to the shipped behaviour.

Tests that must fail first: the e2e spec drives the Phase 1 journey below with a seeded account and
fails on main.

Acceptance (the Phase 1 journey, web and the desktop app):

1. Create the assistant from the Agents home; rename it; it is pinned in the sidebar.
2. Create a specialist from Blank with a role and two responsibilities; pick a named model; switch
   it back to Auto mid-thread; the thread, memory and run history are unchanged.
3. Give it a three-step task that writes a file; watch Working; Pause; see Paused in the sidebar and header; Resume; see
   Ready for review in the Inbox; the file is in Outputs; Mark done.
4. Ask it to email a seeded address: Needs you shows the full recipient and body; Deny with a reason.
5. Add an every-15-minutes routine; close the tab; cards arrive in the thread.
6. Teach it a preference; confirm a plain chat does not know it; delete it from the Memory tab.
7. Delete the specialist: the dialog names what is lost; the thread is in Recently deleted.
8. In the desktop app with a folder approved, ask the assistant to list that folder: the device
   step runs on the paired desktop and the answer arrives in the thread (R14).

Dependencies: WP1, WP2, WP4, WP5, WP6.

## Phase 2: specialists, delegation, monitors and mobile

| Task | What                                                      | Files                                                                                                                                                             | Migration                                                                            | Tests that must fail first                                                                                                                                                                                                                                                                        | Acceptance                                                                                                                                    | Depends on |
| ---- | --------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------- | ---------- |
| 2.1  | Research, Coding, Operations and Sales templates          | `packages/contracts/cloud-contracts/src/agent-catalog.ts`                                                                                                         | none                                                                                 | Each template parses and creates a working agent with role, responsibilities and suggested routines                                                                                                                                                                                               | Create each from the Agents home and complete one of its starter tasks                                                                        | Phase 1    |
| 2.2  | Delegation (spec 5.7)                                     | `cloud-agent-run-service.ts`, `cloud-agent-budget.ts`, a new delegate tool in `apps/web/lib/server/tools`, `agents.ts` (`delegates`), WP6's panel and thread card | `user_agents.delegates`                                                              | One owning agent per child run; child authority is the lower of the two; a child's approval reaches the person, not the parent; the parent's agent memory is absent from the child's context; a repeated delegation key creates no second run; depth and fan-out refusals; Pause reaches children | The assistant delegates a research brief to the Research specialist; both threads show it; the result returns                                 | 2.1        |
| 2.3  | Monitors and agent event triggers                         | `schedule-service.ts`, `apps/web/lib/triggers`, `apps/web/features/schedules`, the catalog                                                                        | none                                                                                 | A monitor run that does not meet its condition sends nothing; a GitHub trigger bound to an agent starts that agent's run                                                                                                                                                                          | A monitor on a seeded repository notifies only when its condition holds (CAP-007)                                                             | Phase 1    |
| 2.4  | Per-agent saved approval rules                            | the gate, the approve route, a new rules service beside `connector-tool-permissions.ts`                                                                           | a table of agent, tool and user rules                                                | "Allow for this agent" applies only to that agent; a saved deny still wins; the workspace ceiling caps it                                                                                                                                                                                         | Allow a search for one agent; another agent still asks                                                                                        | WP7        |
| 2.5  | Refusal reasons as lessons                                | the approve route, `memory-tools.ts`                                                                                                                              | none                                                                                 | A deny reason saves one agent memory when the person ticks "Remember this"; never otherwise                                                                                                                                                                                                       | Deny with a reason; the next similar request cites it                                                                                         | 2.4        |
| 2.6  | Mobile parity                                             | `apps/mobile/src/features/agents/`, `apps/mobile/src/features/tasks/service.ts`, `apps/mobile/app/(app)/agents`                                                   | none                                                                                 | Screen tests for the thread, status, Inbox answers and controls; push actions answer an approval                                                                                                                                                                                                  | On the simulator: the Phase 1 journey steps 1, 3, 4 and 6                                                                                     | Phase 1    |
| 2.7  | Feature-surface map                                       | `audit/ledger/feature-surface-map.json`                                                                                                                           | none                                                                                 | `pnpm check:surface-reachability` fails until mobile reach is recorded                                                                                                                                                                                                                            | The row matches the shipped apps                                                                                                              | 2.6        |
| 2.8  | Proactive work under consent (spec 5.8, CAP-026, CAP-107) | `schedule-service.ts`, the agent memory route, `apps/web/lib/connectors`, WP6's Settings tab                                                                      | a consent table keyed by agent, person and connector, with granted and revoked times | No proactive run starts without both consents; revoking either stops the next run and cancels a running one; proactive runs offer read tools only; their spend counts against the agent's budget                                                                                                  | Grant Research consent for a seeded GitHub connector; a suggestion arrives in Updates within its cadence; revoke it and no further run starts | 2.3, WP7   |

## Phase 3: team agents

| Task | What                                 | Files                                                           | Migration                                                       | Tests that must fail first                                                                                                                                                                                                                                      | Acceptance                                                                                                    | Depends on   |
| ---- | ------------------------------------ | --------------------------------------------------------------- | --------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------ |
| 3.0  | Fix sharing grants first             | the agent share route and service                               | none                                                            | WEB-AGENT-SHARE-PAGE-DROPS-GRANTS-01's reproduction                                                                                                                                                                                                             | Saving one person keeps the others                                                                            | Phase 1      |
| 3.1  | Per-member threads and act-as-member | `custom-agent-service.ts`, the turn config, connector selection | none                                                            | A shared agent uses only the asking member's connectors and that member approves; the owner cannot read a member's thread                                                                                                                                       | Two seeded members use one workspace agent; each sees only their own thread                                   | 3.0          |
| 3.2  | Team memory and promotion            | the memory services, the agent memory route                     | `user_memories.share_scope` (`member` or `agent`)               | A member's memory is invisible to another member until promoted; promotion needs edit rights and records who and when                                                                                                                                           | Promote one fact; the other member's next turn uses it                                                        | 3.1          |
| 3.3  | Admin inventory and admin pause      | `apps/web/app/api/settings/organization` and its console page   | admin pause columns on `user_agents`                            | An admin pause blocks the member's Resume; the inventory lists status and owner                                                                                                                                                                                 | An admin pauses a workspace agent; the member sees it held and cannot resume                                  | 3.1          |
| 3.4  | Recipe export                        | the agent export route                                          | none                                                            | Export carries instructions, responsibilities and routines, never memory, files, threads or secrets                                                                                                                                                             | Export and import into another seeded account                                                                 | Phase 1      |
| 3.5  | Agent-owned workspace connections    | the connector services                                          | a connection-ownership column on workspace connectors (CAP-103) | A connector marked agent-owned runs on the agent's service credential, never on the owner's personal credential; a member's personal connector is used only for that member's request; an action on an agent-owned connection asks the agent's person in charge | A member's request writes through the agent-owned connection and the audit log names the agent and the member | CAP-103, 3.1 |

## Phase 4: the cloud computer as an environment

Depends on Dot phase 0 merging (`docs/specs/cloud-computer-agent/README.md`) and its open founder
calls.

| Task | What                                       | Files                                                        | Migration                                         | Tests that must fail first                                                                           | Acceptance                                                               | Depends on  |
| ---- | ------------------------------------------ | ------------------------------------------------------------ | ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | ----------- |
| 4.1  | Environment per agent                      | `agents.ts`, `custom-agent-service.ts`                       | `user_agents.environment` (`cloud` or `computer`) | `computer` is refused unless the flag and plan allow it; a BYOK route can never drive it             | Switch the assistant to Computer in Settings                             | Dot phase 0 |
| 4.2  | Host declaration from the agent thread     | the Dot executor and request wiring (Dot "Not built" item 2) | none                                              | The cloud host is declared only on a thread whose agent's environment is `computer`                  | Dot phase 0 acceptance checks 1 to 4, driven from the assistant's thread | 4.1         |
| 4.3  | Computer tab, Take over and Return         | WP6's panel, the Dot page                                    | none                                              | Return and closing the view both resume the waiting run                                              | Take over, type, Return: the agent continues unprompted                  | 4.2         |
| 4.4  | Hand-off class and private credential form | the gate, the Dot safety plane (Dot phase 2)                 | none                                              | A password field triggers a hand-off; a "never purchase" rule blocks a checkout in an unattended run | Dot phase 2 acceptance                                                   | 4.3, WP7    |

## Phase 5: Chrome, VS Code, CLI and channels

| Task | What                                   | Files                                                                                                     | Migration | Tests that must fail first                                                                                                                                                                | Acceptance                                                                    | Depends on |
| ---- | -------------------------------------- | --------------------------------------------------------------------------------------------------------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | ---------- |
| 5.1  | Chrome side-panel agents and Inbox     | `apps/extension/src/features/side-panel`, `apps/extension/src/features/cloud-bridge/managedRunControl.ts` | none      | The section lists agents with presence and answers an approval through the server route                                                                                                   | Answer a Needs you item from the side panel; the web Inbox clears             | Phase 1    |
| 5.2  | VS Code Agents tree and coding handoff | `apps/extension-vscode/src/features/cloud-tasks`, a new agents feature beside it                          | none      | The tree lists agents and inbox items; a delegated coding task opens as a cloud task                                                                                                      | The Coding specialist's task appears in VS Code and is steered there          | 2.2        |
| 5.3  | CLI `agi agents` and local copies      | `apps/cli/src/cloud`, `apps/cli/src/agents.rs`                                                            | none      | List, status, send and answer against the Cloud API; a local copy runs on BYOK or Local without reading account agent memory; using that memory needs the per-agent, per-provider consent | From a terminal, answer an Inbox item and send a message the agent acts on    | Phase 1    |
| 5.4  | Slack into the agent thread            | `apps/web/lib/slack`                                                                                      | none      | A Slack DM to the agent lands in the person's thread; channel text never counts as approval                                                                                               | DM the assistant in a seeded Slack workspace and see the reply in both places | Phase 1    |
| 5.5  | Feature-surface map and trust checks   | `audit/ledger/feature-surface-map.json`                                                                   | none      | `pnpm check:surface-reachability`, `pnpm check:trust-boundaries` and `pnpm check:rust-egress-boundary` cover the new paths                                                                | Every app's reach recorded                                                    | 5.1 to 5.4 |
