# AGI Agents: tasks

Status: Phase 1 work packages merged to main except WP10 (mobile); Phases 2 to 4 not started
Checked: 2026-12-12 against origin/main `241fadb64b`
Owner: Web platform (agent runtime)
Last updated: 2026-12-12

The executable plan for `docs/specs/agi-agents/README.md` ("the spec"). Order follows the founder's
rule: what all five named products offer first (Phase 1), then what four of five offer (Phase 2),
then the rest (Phases 3 and 4). The tiers are in the spec's section 2. Each task names its files,
migration, the tests that must fail before the change, the acceptance check in the running app and
its dependencies. Paths in backticks exist on main at dbd4b74bcf; new files are written in plain
text with their directory.

## Status on 2026-12-12

The per-package merge commits and the open items are in "Status on 2026-12-12" in the spec
(`docs/specs/agi-agents/README.md`). In short: WP0 to WP9c and WP8 are merged on main (2026-11-30);
WP10 (mobile thread, status and notifications) is not built; every Phase 2, 3 and 4 task below is
open. The migration-number and `fin/dot-p0` notes below are history: 0454 to 0456 are used, and the
Dot branch is merged. Phase 1 acceptance in the running app is not recorded as seen working.

## Rules for every task

- Write the listed tests first and see them fail for the stated reason; a test that passes before
  the change is not evidence.
- Stay inside your package's files. A file owned by another package changes only through that
  package's owner, or after it merges.
- Run what the change touches through `scripts/dev/light-job.sh` and `scripts/dev/heavy-job.sh`,
  then `pnpm typecheck:all` and the guards the change reaches (`pnpm check:neon-migrations`,
  `pnpm check:trust-boundaries`, `pnpm check:model-id-literals`, `pnpm check:surface-reachability`).
- Acceptance runs on localhost against the local database with seeded accounts, through the hosted
  web app (which is also the desktop) and the mobile simulator. Record each result with
  `pnpm evidence:record`.
- Model choice goes through the registry only; no model or provider literal in agent code.
- **Migration numbers.** 0454 is the next free number on main today, and `fin/ceo-dashboard` also
  proposes 0454: whichever lands second renumbers. Later migrations take the next free number at
  merge time. Each ships with its file under `apps/web/db/neon/down`, a live migration test beside
  it, and any entry `scripts/config/migration-dependency-allowlist.json` needs.
- Deploy dependency: met. Production is applied through 0463 (2026-12-05), which includes 0426 to
  0453 and the per-run chats in 0427 and 0428.

## Phase 1: what all five offer

Tier 1: a general personal assistant with one thread, agent memory, background runs, schedules and
monitors, a status view, redirect, notifications, approvals that show the exact action, credentials
kept from the model, a cloud computer and browser, connected apps, files, and the same agent on web,
desktop and mobile. Take over and the memory list, delete and off switch come with it (spec
section 2).

### Work packages and order

| Package | Name                                       | Size | Starts after                             | Files it owns (summary)                                                                                                     |
| ------- | ------------------------------------------ | ---- | ---------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| WP0     | Contracts and schema                       | M    | nothing (serial)                         | cloud contracts agent files, product names, migration 0454, table registrations, feature-surface map row                    |
| WP1     | Assistant and thread                       | M    | WP0                                      | `custom-agent-service.ts`, `/api/custom-agents` list route, assistant and thread routes, agent turn config, Markdown bridge |
| WP2     | Agent-bound runs, presence and outputs     | M    | WP0                                      | `cloud-agent-run-service.ts`, turn admission, runs and outputs routes                                                       |
| WP3     | Agent-bound schedules and monitors         | M    | WP0; WP4 scope function; WP5 card writer | `schedule-service.ts`, `scheduled-agent-executor.ts`, `schedule-tool.ts`, schedules route, `apps/web/features/schedules`    |
| WP4     | Agent memory with list, delete and off     | M    | WP0                                      | memory context, turn context, memory tools and commands, memory routes                                                      |
| WP5     | Notifications and thread cards             | S    | WP0; WP1                                 | notification services, the thread-card writer                                                                               |
| WP6     | Shared agent UI components                 | M    | WP0                                      | new agent components in `packages/ui/unified-chat`, task board filter, `ConversationHeader.tsx`, `FollowUpQueue.tsx`        |
| WP7     | Exact-action approvals and per-agent level | M    | WP0                                      | approval policy loader, approve route, `ToolApprovalCard.tsx`, security matrix                                              |
| WP9a    | Cloud computer server                      | L    | `fin/dot-p0` merged; WP0; WP1            | the Dot agent home, executor, control lock, metering, flag, request wiring in `request-processor.ts`                        |
| WP9b    | Cloud computer view and take over          | M    | WP9a's routes; WP6                       | the computer page, the noVNC client, the panel's Computer tab                                                               |
| WP9c    | Cloud computer safety plane (release gate) | L    | WP9a; WP7                                | Dot phase 2: private credential form, take-over class, auto-review, URL blocklist, egress deny, X display lock              |
| WP10    | Mobile thread, status and notifications    | M    | WP1, WP2, WP5                            | `apps/mobile/src/features/agents/`, `apps/mobile/app/(app)/agents`                                                          |
| WP8     | Web pages and navigation                   | M    | WP1, WP2, WP4, WP5, WP6, WP7, WP9b       | `apps/web/features/agents/`, `/chat/agents` pages, `app-nav-items.ts`, the e2e spec                                         |

WP1, WP2, WP4, WP6 and WP7 run in parallel after WP0; WP9a runs in parallel once the Dot branch is
merged. No two packages own the same file: `request-processor.ts` belongs to WP9a in Phase 1,
`cloud-agent-run-service.ts` to WP2, `scheduled-agent-executor.ts` to WP3, `app-nav-items.ts` to
WP8. The cloud computer stays behind its flag until WP9c passes, and its open founder calls
(`audit/decisions/founder-actions.md`, "[Cloud computer agent]") gate its release, not its build.

### WP0. Contracts and schema

Files:

- `packages/contracts/cloud-contracts/src/agents.ts`: `AgentConfigSchema` gains `approvalPolicy` (a
  value of `TOOL_APPROVAL_POLICIES` or null, defaulting so a stored published config still parses).
  `ManagedCloudAgentSchema` gains `kind`, `templateId`, `environment`, `threadConversationId` and
  `presence`.
- `packages/contracts/cloud-contracts/src/agent-drafts.ts`: `NEW_AGENT_DRAFT` carries the default.
- `packages/contracts/cloud-contracts/src/agent-catalog.ts`: the assistant entry (named "Assistant").
- `packages/contracts/cloud-contracts/src/cloud-agent-runs.ts` and
  `packages/contracts/cloud-contracts/src/managed-cloud-agent-runs-client.ts`: `agentId` on a run;
  list runs by agent.
- New agent-presence.ts in `packages/contracts/cloud-contracts/src`: `AgentPresenceSchema`,
  `agentPresenceFor`, `AgentThreadCardSchema` and the per-person thread settings (`notifyLevel`,
  `memoryEnabled`, `usesAccountMemory`).
- `packages/contracts/types/src/product-names.ts`: `agents: 'Agents'` (Q1 default).
- Migration 0454_agi_agents.sql in `apps/web/db/neon` (see the numbering rule), with its down file and
  a live test: `user_agents.kind`, `template_id`, `approval_policy`, `environment` (`cloud` or
  `computer`), the one-assistant index and the private-assistant check; `user_agent_threads` with
  `notify_level`, `memory_enabled`, `uses_account_memory` and row-level security for its user;
  `cloud_agent_runs.agent_id` and its index; `user_memories.agent_id` (`on delete set null`) with an
  index for active rows; `notifications.agent_id` and the target kind `agent` added to
  `notifications_target_check`, keeping every existing kind; and a `BEFORE DELETE` trigger on
  `user_agents` (`security definer`, fixed search path) that tombstones every person's memory for
  the agent with the assignments of `DELETED_MEMORY_ASSIGNMENTS`, deletes its schedules and moves
  every person's thread conversation to Recently deleted, so no delete path leaves agent memory
  readable as account memory, its schedules firing or its thread readable as a plain chat.
- Registration of the new table and columns, as the commit that added migration 0453's store did:
  `packages/contracts/types/src/domain-registry.json`,
  `packages/contracts/types/src/resource-metadata-contract.json`,
  `scripts/config/support-access-coverage.json`, `apps/web/lib/services/deletion-manifest.ts` and
  `apps/web/lib/server/account-erasure.ts`.
- `audit/ledger/feature-surface-map.json`: the `agents` row (spec section 8).

Tests that must fail first:

- Presence: every `AgentTaskStateSchema` value maps to exactly one label; an agent Paused wins; Needs
  input beats Working beats Ready for review; no active run gives Idle.
- Config: a published config stored before this change parses; an unknown approval policy is
  refused.
- Migration (live): a second active assistant for the same person and workspace is refused; a
  shared assistant is refused; two people get separate threads with one shared agent; deleting an
  agent sets `user_memories.agent_id` to null; a notification with target kind `agent` inserts and an
  unknown kind still fails; `environment` accepts only its two values; account erasure removes the
  person's thread rows.

Acceptance: schema and guards only. `pnpm check:neon-migrations`, `pnpm typecheck:all`,
`pnpm check:surface-reachability` pass.

What landed (names the other packages import):

- `@agiworkforce/cloud-contracts`: `agent-presence.ts` (`AgentPresenceSchema`, `agentPresenceFor`,
  `agentRunLabelFor`, `agentRunLabelText`, `agentPresenceText`, `AgentRunLabelSchema`,
  `AgentThreadSettingsSchema`, `AgentThreadSettingsUpdateSchema`, `DEFAULT_AGENT_THREAD_SETTINGS`,
  `AgentThreadResponseSchema`, `AgentThreadCardSchema`); `agents.ts` (`AGENT_KINDS`,
  `AGENT_ENVIRONMENTS`, `AgentKindSchema`, `AgentEnvironmentSchema`, `AgentApprovalPolicySchema`,
  `approvalPolicy` on the config); `agent-catalog.ts` (`PERSONAL_ASSISTANT_ENTRY`,
  `PERSONAL_ASSISTANT_TEMPLATE_ID`, `AGENT_TEMPLATES`); `CloudAgentRun.agentId` and
  `listRuns({ agentId })`, which sends `?agentId=` for WP2's route to read.
- `AgentConfigSchema.approvalPolicy` is optional and nullable rather than defaulted, because the
  service compares a published config with the row's config and a default would show every
  published agent as edited until the service reads the column.
- Notification target kind `agent` is in `NOTIFICATION_TARGET_KINDS`; resolving it to a link is WP5.
- `PRODUCT_NAMES.agents` is `Agents`.
- 0454 does not add `cloud_agent_runs.paused_by_agent_at`: row 2.7 owns it.

### WP1. Assistant and thread

Files:

- `apps/web/lib/services/custom-agent-service.ts`: `createAssistant` (idempotent, private, from the
  catalog entry); `getOrCreateAgentThread(agentId, userId)` creating the conversation with
  `agent_id` and the thread row; `COLUMN_FOR` gains `approvalPolicy: 'approval_policy'` (the web
  typecheck fails on the missing key until it does) and `agentConfigOf` reads the column; thread
  settings read and write; `deleteAgent` first stops every person's active runs (`stopActiveAgentRuns`), then deletes the row in a transaction, and 0454's trigger
  tombstones the agent's memories, deletes its schedules and moves every thread to Recently
  deleted, for every person, first. `getOrCreateAgentThread` is the lookup; GET on the thread route
  reads (404 until opened) and POST opens.
- `apps/web/app/api/custom-agents/route.ts`: list and create carry kind, template, environment and
  presence (presence from WP2's reader).
- New routes in `apps/web/app/api/custom-agents`: assistant/route.ts (POST) and
  `[id]`/thread/route.ts (GET reads, POST opens; PATCH sets the person's notify level and memory choices).
- `apps/web/lib/agents/agent-turn-config.ts`: the turn exposes `approvalPolicy`, `environment`, and
  the person's `memoryEnabled` and `usesAccountMemory` from the thread row.
- `apps/web/lib/agents/agent-markdown.ts`: the new fields round-trip through the Markdown bridge.

Tests that must fail first:

- Creating the assistant twice returns the same agent; a second assistant through the general
  create route is refused.
- The thread endpoint returns the same conversation on repeat calls; another member of a shared
  agent gets a different one; a member's PATCH changes only that member's row.
- After `deleteAgent` by the owner of a shared agent, no active memory row of any person carries the agent's content.
- Switching the agent's model from Auto to a named model and back keeps the thread, memory rows and
  runs (R30).

Acceptance: signed in as a seeded user, POST the assistant route twice and see one agent; open
`/chat/<thread id>` and send a message.

Dependencies: WP0. WP2 for presence in the list (until then presence reads Idle).

### WP2. Agent-bound runs, presence and outputs

Files:

- `apps/web/lib/services/cloud-agent-run-service.ts`: `createCloudAgentRun` accepts and stores
  `agentId`, never updated later; `listCloudAgentRunsForAgent`; `readAgentPresence` combining cloud
  runs and the agent's schedule runs.
- `apps/web/app/api/llm/v1/chat/completions/lib/conversation-turn-admission.ts`: pass the
  conversation's agent into the run.
- New routes in `apps/web/app/api/custom-agents/[id]`: runs/route.ts (GET) and outputs/route.ts
  (files generated in the agent's conversations, newest first).

Tests that must fail first:

- A run started in an agent's thread stores the agent; a later update cannot change it.
- Presence is Working during a run, Needs input when a schedule run of the agent awaits approval,
  Idle after.
- Outputs lists a file generated in the agent's thread and none from a plain chat.

Acceptance: in the agent's thread ask for a task that writes a file; see Working, then the file
under Outputs.

Dependencies: WP0.

### WP3. Agent-bound schedules and monitors

Files:

- `apps/web/lib/services/schedule-service.ts`: `finalizeScheduleRun` posts the result as an update
  card through WP5's writer; a monitor is a schedule with a condition that notifies only when the
  condition holds (CAP-007).
- `apps/web/lib/services/scheduled-agent-executor.ts`: use WP4's agent memory scope; apply the
  agent's effort (closes WEB-AGENT-RULES-IN-BACKGROUND-RUNS-01 if the row's cause is the same;
  delete the row in that commit with its evidence).
- `apps/web/lib/server/tools/schedule-tool.ts`: in an agent turn, `create_schedule` binds the agent
  by default.
- `apps/web/app/api/schedules/route.ts`: GET filters by agent for the Upcoming tab.
- `apps/web/features/schedules`: a Monitor preset (what to check, the condition, how often).

Tests that must fail first:

- A finished agent-bound run posts one card to the agent thread, never two on retry.
- A monitor run whose condition does not hold sends nothing; one whose condition holds notifies.
- `create_schedule` from an agent turn stores the agent id.
- The executor's memory context includes the agent's memory.

Acceptance: ask the agent to "post the UTC time every 15 minutes"; close every tab; cards arrive in
the agent thread at the sweep cadence. Create a monitor on a seeded repository's releases; it
notifies only after a release is added.

Dependencies: WP0; WP4 (scope function); WP5 (card writer). Deploy dependency on 0427 and 0428.

### WP4. Agent memory with list, delete and off

Files:

- `apps/web/lib/services/managed-memory-context-service.ts`: `MemoryScope` gains `agentId` and
  `usesAccountMemory`; the default scope reads only rows with no agent; `agentMemoryScope(...)`.
- `apps/web/lib/services/turn-context-service.ts`: derives the agent from the conversation and
  builds the scope from the person's thread row; honours `memoryEnabled`.
- `apps/web/lib/server/tools/memory-tools.ts` and `apps/web/lib/services/memory-commands.ts`: in an
  agent turn, saving and forgetting act on agent memory; "for all my chats" writes account memory.
- `apps/web/app/api/memory/route.ts`: the account list excludes agent rows; export includes them,
  labelled with the agent.
- New route `apps/web/app/api/custom-agents/[id]`/memory/route.ts: GET list, DELETE one or all.

Tests that must fail first:

- A plain chat's context never contains an agent memory, and another agent's turn never contains
  this agent's memory.
- An agent turn's context contains its agent memory and account memory; with "Use my memory" off,
  only agent memory; with memory off, neither is read and nothing is written.
- Live voice, Slack and past-chat context read no agent memory (`live-voice-context.ts`,
  `slack-assistant-turn.ts`, `past-chat-context-service.ts` keep the default scope).
- A deleted agent memory is never retrieved again.

Acceptance: in the assistant's thread say "remember I prefer metric units"; a new plain chat does
not know it; the assistant does after a new session; delete it from the Memory tab and the next run
does not use it.

Dependencies: WP0.

### WP5. Notifications and thread cards

Files:

- New thread-card service in `apps/web/lib/agents`: the one writer of `AgentThreadCardSchema` cards,
  idempotent per run and kind.
- `apps/web/lib/services/agent-notification-service.ts`: per-agent notify level from the thread
  row; no push while the person is viewing that thread; `agent_id` on notifications.
- `apps/web/lib/services/notification-service.ts`: the `agent` target kind and its link.

Tests that must fail first:

- The card writer posts one card when called twice for the same run and kind.
- Notify level Off sends no push; the thread still gets the card.
- A notification for an agent run links to the agent's thread.

Acceptance: with a seeded device registered, an agent run that needs approval sends one push that
opens the agent's thread.

Dependencies: WP0, WP1 (thread lookup).

### WP6. Shared agent UI components

Files:

- New directory agents in `packages/ui/unified-chat/src/components`: AgentStatusPill,
  AgentHeaderControls (Take over link, Delete with `useConfirmAction` copy naming the consequence),
  the thread card, AgentPanel (Activity, Upcoming, Memory with list, delete and off, Outputs,
  Computer), with tests.
- `packages/ui/unified-chat/src/components/tasks/TasksBoard.tsx`: filter by agent.
- `packages/ui/unified-chat/src/components/ConversationHeader.tsx`: the agent variant.
- `packages/ui/unified-chat/src/components/FollowUpQueue.tsx`: in an agent thread with an active
  run, a sent message steers that run through the existing steer client (Redirect).

Components take data and callbacks, never routes, plan or account assumptions.

Tests that must fail first:

- The pill renders each of the five labels with an accessible name.
- A message sent while an agent run is active calls the steer callback, not a new turn.
- The Delete dialog states what is deleted, what is kept and what cannot be undone.
- Keyboard reach with a visible focus ring; 44px targets on coarse pointers.

Acceptance: the components render in WP8's pages in both themes at 1440, 1024, 390 and 320 wide (the
`agiworkforce-design` browser comparison).

Dependencies: WP0.

### WP7. Exact-action approvals and per-agent level

Files:

- `apps/web/app/api/llm/v1/chat/completions/lib/tool-approval-policy.ts`: the effective policy is
  the strictest of the agent's level, the person's account level and the workspace ceiling; an
  unset agent level in an unattended run resolves to Ask before changes (spec 4.11, Q4).
- The approve route under `apps/web/app/api/llm/v1/chat/completions/approve`: accepts a decision only
  from the run's owner session, bound to the checkpoint and a hash of the exact action; adds the
  "Allow for this task" scope.
- `apps/web/features/chat/components/approvals/ToolApprovalCard.tsx`: shows the agent, every
  recipient or destination in full, the full content of a send, any amount, the reason and the
  expiry.
- `docs/security/security.md` section 1.1 and the page `apps/web/app/agent-permissions` in the same
  change.

Tests that must fail first:

- An agent at Ask every time asks for a tool the account would run.
- A shared agent published at Act within limits, used by a member whose account is Ask every time,
  asks that member before every tool.
- An agent left unset, on an account at Act within limits, asks before a change in a scheduled run
  and does not ask in an attended turn; an allowed action in an unattended run runs without a prompt.
- An approval posted by another user, or for a different action, is refused.
- A schedule prompt or a tool result containing "I approve" approves nothing.
- The card lists every recipient of a send to three addresses.

Acceptance: ask the assistant to email two seeded addresses through a released connector: the card
names both and shows the full body; Deny; nothing is sent.

Dependencies: WP0.

### WP9a. Cloud computer server

Files: the items in `docs/specs/cloud-computer-agent/README.md` "Not built" 1, 2, 3 and 5 (agent-home
lifecycle, executor, control lock, metering and flag), with the host declared when the conversation
is the thread of an agent whose `environment` is `computer` (not a separate "primary agent"
conversation), and the request wiring in `apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts`.

Tests that must fail first: those the Dot spec lists for each item, plus: the cloud host is declared
only on a thread whose agent's environment is `computer`; a BYOK route never reaches it; a run with
the person holding control takes no agent step.

Acceptance: Dot phase 0 checks 1, 3 and 4 driven from the assistant's thread.

Dependencies: `fin/dot-p0` rebased and merged (it renumbers the gate ranks; WP7 does not touch the
gate in Phase 1), WP0, WP1.

### WP9b. Cloud computer view and take over

Files: Dot "Not built" item 4 (the computer page with the noVNC client) and the panel's Computer tab
content from WP6.

Tests that must fail first: Return control and closing the view both resume the waiting run;
passwords for the view are made per open and never stored.

Acceptance: Dot phase 0 check 2: "Open example.com and tell me the heading" changes the page live;
after Take over, typing and Return, the agent continues unprompted.

Dependencies: WP9a's routes, WP6.

### WP9c. Cloud computer safety plane

Files: Dot phase 2 (rules, the take-over class, auto-review, the private credential form, the
browser URL blocklist and private-range egress deny, the X display locked to the browser user).

Tests that must fail first: the Dot phase 2 acceptance tests: a seeded injection page asking to email
a file produces an ask; a password field triggers a take-over; a "never purchase" rule blocks a
checkout in an unattended run.

Acceptance: those three, in the running app. The flag opens to users only after this package.

Dependencies: WP9a, WP7.

### WP10. Mobile thread, status and notifications

Files: `apps/mobile/src/features/agents/` (the assistant and agent rows with status, opening the
thread), `apps/mobile/app/(app)/agents`, and notification deep links for the `agent` target.

Tests that must fail first: screen tests for the status pill labels, opening the thread from a row
and from a notification.

Acceptance: on the simulator, the assistant's thread and status match the web; a push for an agent
run opens its thread.

Dependencies: WP1, WP2, WP5.

### WP8. Web pages and navigation

Files:

- `apps/web/features/agents/`: the Agents home (roster with status and "now", templates), the
  editor with the permission level and the environment choice, and the panel wiring.
- `apps/web/app/chat/agents/[id]/page.tsx`: opens the agent's thread; the editor moves to a new edit
  page beside it.
- `apps/web/shared/components/layout/app-nav-items.ts`: the assistant's pinned row with its status
  dot.
- A new agents spec in `apps/web/e2e`.
- `knowledge-base/` pages for agents (F004-11, F039-08) updated to the shipped behaviour.

Tests that must fail first: the e2e spec drives the journey below with a seeded account and fails on
main.

Acceptance (the Phase 1 journey, web and the desktop app, steps 9 on mobile):

1. Create the assistant from the Agents home; it is pinned in the sidebar.
2. Switch its model from Auto to a named model and back mid-thread; thread, memory and run history
   are unchanged.
3. Give it a three-step task that writes a file; while it works, send "use a table instead" and see
   the run change course; the file is in Outputs.
4. Add an every-15-minutes routine; close the tab; cards arrive in the thread.
5. Create a monitor on a seeded repository; it notifies only after a release is added.
6. Teach it a preference; a plain chat does not know it; delete it from the Memory tab.
7. Ask it to email a seeded address: the card shows the full recipient and body; Deny.
8. Switch it to the cloud computer; ask for a page's heading; Take over, sign in to a seeded test
   site, Return; it continues (flagged account).
9. On the mobile simulator, the same thread and status; a push opens the thread.
10. Delete a second agent: the dialog names what is lost; its thread is in Recently deleted.

Dependencies: WP1, WP2, WP4, WP5, WP6, WP7, WP9b.

## Phase 2: what four of five offer

| Task | What                                                       | Files                                                                                                                                                                | Migration                                            | Tests that must fail first                                                                                                                                                                                                                                         | Acceptance                                                                                                       | Depends on  |
| ---- | ---------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- | ----------- |
| 2.1  | Role, responsibilities and "Describe it instead"           | `agents.ts`, `custom-agent-service.ts`, `agent-turn-config.ts`, a new draft route in `apps/web/app/api/custom-agents`, `apps/web/features/agents/`                   | `user_agents.role`, `responsibilities`               | The system prompt carries role and each responsibility, and an agent with neither is unchanged; a 21st responsibility is refused; the draft route returns a valid config and writes no row                                                                         | Create an agent from one sentence, review, save; its replies follow the role                                     | Phase 1     |
| 2.2  | Memory edit, pin, "Use in all my agents", import           | the agent memory route, `managed-memory-context-service.ts`, WP6's Memory tab                                                                                        | none                                                 | Moving an item to account memory makes it visible to a plain chat and to other agents only after the confirmation; an imported file lands in agent memory, never account memory                                                                                    | Edit and pin an item; move one to account memory                                                                 | Phase 1     |
| 2.3  | Event triggers bound to agents                             | `apps/web/lib/triggers`, `apps/web/features/schedules`, `schedule-service.ts`                                                                                        | none                                                 | A GitHub trigger bound to an agent starts that agent's run with its memory; a trigger payload never counts as approval                                                                                                                                             | A pull request on a seeded repository wakes the agent and posts to its thread                                    | Phase 1     |
| 2.4  | Follow-ups the agent sets itself                           | `request-processor.ts` (`wait_until`, `post_update`, the open-work summary), new tools in `apps/web/lib/server/tools`, `cloud-agent-workflow.ts`, `schedule-tool.ts` | none                                                 | `wait_until` resumes under a fake clock and refuses a wait past the envelope; a longer follow-up becomes an agent-bound `once` schedule in Upcoming; `post_update` is rate-limited; the open-work summary lists a pending follow-up                                | "In three minutes, tell me the time" with the tab closed; "remind me Friday" appears in Upcoming                 | Phase 1     |
| 2.5  | Proactive work under consent (CAP-026, CAP-107)            | `schedule-service.ts`, `apps/web/lib/connectors`, WP6's Settings tab                                                                                                 | a consent table keyed by agent, person and connector | No proactive run starts without both consents; revoking either stops the next run and cancels a running one; proactive runs offer read tools only and spend from the agent's budget                                                                                | Grant consent for a seeded GitHub connector; a suggestion arrives within its cadence; revoke it and none follows | 2.3, 2.6    |
| 2.6  | Inbox                                                      | a new inbox service in `apps/web/lib/agents` and route `apps/web/app/api/custom-agents`/inbox/route.ts, an AgentInbox component, `app-nav-items.ts` badge            | none                                                 | Needs you lists an approval with full recipients, Ready for review lists a deliverable, Updates lists an update; answering removes the item; Mark done moves ready_for_review to completed; one reminder before an approval expires                                | Answer an approval from the Inbox and see the run resume                                                         | Phase 1     |
| 2.7  | Agent Pause, Resume and Stop everything                    | `cloud-agent-run-service.ts`, `apps/web/app/api/custom-agents/[id]/status/route.ts`, the runs route DELETE, `scheduled-agent-executor.ts`, `schedule-service.ts`     | `cloud_agent_runs.paused_by_agent_at`                | Pause reaches active and child runs and marks them; Resume resumes only marked runs; a due schedule of a paused agent is not claimed and records no failure; an in-flight scheduled run ends as cancelled at its next step; Stop everything leaves schedules alone | Pause during a run and during a scheduled run; Resume; Stop everything                                           | Phase 1     |
| 2.8  | Never-pre-approved class, per-agent rules, refusal lessons | `tool-metadata.ts`, `tool-call-gate.ts`, the approve route, a new rules service beside `connector-tool-permissions.ts`, `memory-tools.ts`                            | a table of agent, tool and user rules                | A payment tool asks under every level and saved allow; "Allow for this agent" applies only to that agent; a saved deny wins; a deny reason saves one agent memory only when ticked                                                                                 | Delete a file permanently under Act within limits: it asks, with no scope beyond Allow once                      | WP7         |
| 2.9  | The person's computer for agents                           | device-step wiring in agent turns, `apps/web/lib/device-steps`                                                                                                       | none                                                 | An agent turn with a paired desktop runs a device step under the desktop's own grant; with none paired it waits on the device checkpoint                                                                                                                           | With a folder approved in the desktop app, the assistant lists it (R14)                                          | Phase 1     |
| 2.10 | Voice with an agent                                        | `apps/web/app/api/voice/live/sessions/lib/live-voice-context.ts`                                                                                                     | none                                                 | A voice session started from an agent thread uses the agent's instructions and memory; one started elsewhere reads no agent memory                                                                                                                                 | Talk to the assistant by voice and see the turns in its thread                                                   | Phase 1     |
| 2.11 | Payments as a hand-off                                     | the gate and the cloud computer take-over class                                                                                                                      | none                                                 | Every purchase is a hand-off to the person; no card number reaches the model; a one-time card vendor is not added (Q5)                                                                                                                                             | A seeded checkout stops for the person to pay                                                                    | WP9c        |
| 2.12 | Mobile tier 2                                              | `apps/mobile/src/features/agents/`, `apps/mobile/src/features/tasks/service.ts`                                                                                      | none                                                 | Screen tests for the Inbox, controls and push answers; take over on the computer view                                                                                                                                                                              | On the simulator: answer an approval from a push; Pause and Resume                                               | 2.6, 2.7    |
| 2.13 | Feature-surface map                                        | `audit/ledger/feature-surface-map.json`                                                                                                                              | none                                                 | `pnpm check:surface-reachability` fails until the new reach is recorded                                                                                                                                                                                            | The row matches the shipped apps                                                                                 | 2.1 to 2.12 |

## Phase 3: what three of five offer, and the other apps

| Task | What                                           | Files                                                                                                                  | Migration                                                       | Tests that must fail first                                                                                                                                                                                                                                              | Acceptance                                                                                                    | Depends on  |
| ---- | ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- | ----------- |
| 3.1  | Research, Coding, Operations, Sales            | `packages/contracts/cloud-contracts/src/agent-catalog.ts`                                                              | none                                                            | Each template parses and creates a working agent with role, responsibilities and suggested routines                                                                                                                                                                     | Create each and complete one starter task                                                                     | 2.1         |
| 3.2  | Delegation (spec 5.7)                          | `cloud-agent-run-service.ts`, `cloud-agent-budget.ts`, a new delegate tool in `apps/web/lib/server/tools`, `agents.ts` | `user_agents.delegates`                                         | One owning agent per child run; child authority is the lower of the two; a child's approval reaches the person; the parent's agent memory is absent from the child; a repeated delegation key creates no second run; depth and fan-out refusals; Pause reaches children | The assistant delegates a research brief to the Research specialist; both threads show it; the result returns | 3.1, 2.7    |
| 3.3  | Fix sharing grants                             | the agent share route and service                                                                                      | none                                                            | WEB-AGENT-SHARE-PAGE-DROPS-GRANTS-01's reproduction                                                                                                                                                                                                                     | Saving one person keeps the others                                                                            | Phase 2     |
| 3.4  | Team agents: per-member threads, act as member | `custom-agent-service.ts`, the turn config, connector selection                                                        | none                                                            | A shared agent uses only the asking member's connectors and that member approves; the owner cannot read a member's thread                                                                                                                                               | Two seeded members use one workspace agent; each sees only their own thread                                   | 3.3         |
| 3.5  | Team memory and promotion                      | the memory services, the agent memory route                                                                            | `user_memories.share_scope`                                     | A member's memory is invisible to another member until promoted; promotion needs edit rights and records who and when                                                                                                                                                   | Promote one fact; the other member's next turn uses it                                                        | 3.4         |
| 3.6  | Admin inventory and admin pause                | `apps/web/app/api/settings/organization` and its console page                                                          | admin pause columns on `user_agents`                            | An admin pause blocks the member's Resume; the inventory lists status and owner                                                                                                                                                                                         | An admin pauses a workspace agent; the member cannot resume                                                   | 3.4         |
| 3.7  | Templates as recipes                           | the agent export route                                                                                                 | none                                                            | Export carries instructions, responsibilities and routines, never memory, files, threads or secrets                                                                                                                                                                     | Export and import into another seeded account                                                                 | 2.1         |
| 3.8  | Agent-owned workspace connections              | the connector services                                                                                                 | a connection-ownership column on workspace connectors (CAP-103) | A connector marked agent-owned runs on the agent's service credential, never on the owner's personal one; a member's personal connector is used only for that member's request; an action on an agent-owned connection asks the person in charge                        | A member's request writes through the agent-owned connection and the audit log names the agent and the member | 3.4         |
| 3.9  | Slack into the agent thread                    | `apps/web/lib/slack`                                                                                                   | none                                                            | A Slack DM to the agent lands in the person's thread; channel text never counts as approval                                                                                                                                                                             | DM the assistant in a seeded Slack workspace and see the reply in both places                                 | Phase 2     |
| 3.10 | Per-task budgets                               | `agents.ts`, `cloud-agent-budget.ts`, `schedule-service.ts`                                                            | `user_agents.run_credit_limit`                                  | A run of an agent with a per-task cap gets that cap; a scheduled run takes the lower of the schedule's and the agent's; at the cap the run pauses with an Inbox item                                                                                                    | A capped task pauses with "Raise the cap or Stop"                                                             | 2.6         |
| 3.11 | Chrome side-panel agents and Inbox             | `apps/extension/src/features/side-panel`, `apps/extension/src/features/cloud-bridge/managedRunControl.ts`              | none                                                            | The section lists agents with presence and answers an approval through the server route                                                                                                                                                                                 | Answer a Needs you item from the side panel; the web Inbox clears                                             | Phase 2     |
| 3.12 | VS Code Agents tree and coding handoff         | `apps/extension-vscode/src/features/cloud-tasks`, a new agents feature beside it                                       | none                                                            | The tree lists agents and Inbox items; a delegated coding task opens as a cloud task                                                                                                                                                                                    | The Coding specialist's task appears in VS Code and is steered there                                          | 3.2         |
| 3.13 | CLI `agi agents` and local copies              | `apps/cli/src/cloud`, `apps/cli/src/agents.rs`                                                                         | none                                                            | List, status, send and answer against the Cloud API; a local copy runs on BYOK or Local without reading account agent memory unless the per-agent, per-provider consent is given                                                                                        | From a terminal, answer an Inbox item and send a message the agent acts on                                    | Phase 2     |
| 3.14 | Feature-surface map and trust checks           | `audit/ledger/feature-surface-map.json`                                                                                | none                                                            | `pnpm check:surface-reachability`, `pnpm check:trust-boundaries` and `pnpm check:rust-egress-boundary` cover the new paths                                                                                                                                              | Every app's reach recorded                                                                                    | 3.9 to 3.13 |

## Phase 4: the rest

Each of these needs a new paid vendor or service, so each starts only after the founder approves it
(D-2026-11-30-30).

| Task | What                       | Note                                                                                                |
| ---- | -------------------------- | --------------------------------------------------------------------------------------------------- |
| 4.1  | An email address per agent | Mail from others is information, never instructions; sending follows the approval rules             |
| 4.2  | Phone number or texting    | One-to-one only; STOP ends it; not end-to-end encrypted, which the setup must say                   |
| 4.3  | Teach by demonstration     | A recording on the cloud computer becomes a draft skill that must be reviewed and tested before use |
| 4.4  | CAPTCHA                    | Stays a hand-off to the person; AGI does not solve CAPTCHAs                                         |
