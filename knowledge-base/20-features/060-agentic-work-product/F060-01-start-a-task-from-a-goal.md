---
id: "F060-01"
type: "feature"
title: "Start a task from a goal"
aliases: ["Give a goal", "Start a task", "Multi-step task"]
area: "60 Agentic work product"
available_on: ["web", "desktop", "mobile", "cli", "vscode", "chrome"]
implementation: {web: "built", desktop: "built", mobile: "built", cli: "partial", vscode: "partial", chrome: "partial"}
verification: {web: "not seen by a person", desktop: "not seen by a person", mobile: "not seen by a person", cli: "not seen by a person", vscode: "not seen by a person", chrome: "n/a"}
requirement_items: ["S60.01", "S60.03", "S60.04"]
depends_on: ["SYS-chat-turn-pipeline", "SYS-agents-tools-and-automation", "SYS-subscriptions-entitlements-and-usage", "SYS-model-catalog-and-routing", "SYS-execution-boundaries", "SYS-authentication-and-identity", "SYS-api-and-contracts", "mode:cloud", "plan:pro", "table:cloud_agent_runs", "table:work_plans", "api:POST /api/llm/v1/chat/completions", "F060-04", "F060-05"]
basis: "code inspection"
second_reader: "not sampled: statements are code readings that nobody has re-checked"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
corrected_on: "2026-12-25"
---
# F060-01 Start a task from a goal

A person writes a goal as an ordinary Cloud message; when it needs several steps, or the person asks for a task in words, and the plan includes multi-step tasks, the server runs it as a durable task with tools. No app has a control that chooses a task.

Area: [60. Agentic work product](README.md). Requirement items: [S60.01](../../10-requirements/capabilities/060-agentic-work-product.md#s6001), [S60.03](../../10-requirements/capabilities/060-agentic-work-product.md#s6003), [S60.04](../../10-requirements/capabilities/060-agentic-work-product.md#s6004).

## Status

Two separate questions: is the code there, and has a person seen it work. "Seen working" comes only from results of real runs recorded in the project's ledger.

| App | In the code: this page's reading, 2026-11-24 | In the code: ledger audit, 2026-09-26 and later updates | Seen working by a person |
|---|---|---|---|
| Web | built | built | not seen by a person |
| Desktop | built | built | not seen by a person |
| Mobile | partly built (this page lists unfinished parts) | built | not seen by a person |
| CLI | partly built | partly built | not seen by a person |
| VS Code | not built | partly built | not seen by a person |
| Chrome | partly built **(disagrees with the ledger on whether it exists)** | not built | n/a |

The first column was derived from this page's text by a second, cheaper pass and has not been validated item by item; the ledger column is the project's own record. Neither is a test result.
Where the two disagree on whether the feature exists on an app, the case is listed in [ledger corrections](../../90-meta/ledger-corrections.md).

## 1. Purpose and user value

**What it does.** Turns a message into a multi-step task when it reads as one. The client sends work_mode auto; the server resolves it from the words, the plan, the workspace and whether the message asks for research or media (apps/web/app/api/llm/v1/chat/completions/lib/turn-work-mode.ts). A task plans its steps, runs tools (web search, fetch, code execution, file creation) as a durable Cloud run and is listed in Tasks.

**Why it exists.** A plain chat turn answers once. Multi-step work (research a topic, build a report or file) needs a stated objective, scope and expected output so the agent can plan and the person can check the result. (doc: docs/product/experience-contract.md:635 lists task run as composer-mode dispatch on web, desktop and mobile.)

**Who uses it.** People on Premium and above, in web, desktop (which shows the hosted web app), mobile and Chrome. On other plans the same message is answered in the chat, with a notice that names the plans.

**Problems it solves**

- The person can state the outcome they want and the boundaries once, instead of steering through many chat turns.
- The run is a recorded, resumable task that survives closing the tab (a task is the only mode that expects to outlive the tab, apps/web/lib/hooks/useChatStream.ts:4730-4738).
- The wanted deliverable and constraints are passed to the planning step and the agent, so the plan targets them.

**Use cases**

- Research three competitors and write a one-page comparison.
- Build a spreadsheet or report file from public sources.
- Run a past task again from its detail in Tasks: web loads its goal, constraints and deliverable for one send; mobile opens a sheet with them (apps/web/features/tasks/components/TasksPage.tsx; apps/mobile/src/features/tasks/components/StartWorkSheet.tsx).
- Write the goal in a project chat so the task has that project's sources.

## 2. User experience

**Where to find it**

- Web, Desktop, Mobile and Chrome: the ordinary message box in a Cloud chat. Every Cloud message carries work_mode auto and the server decides whether it runs as a multi-step task (apps/web/app/api/llm/v1/chat/completions/lib/turn-work-mode.ts). No app has a control that chooses it (D-2026-12-24-01, docs/decisions/2026-12-13-chat-and-work-are-one.md).
- CLI and VS Code: their own agents do multi-step work on the computer; no Cloud task start was found in apps/extension-vscode/src or in the CLI terminal UI.

**Before you start**

- Signed in with a managed (Cloud) account on a plan in the agi_work list: pro, max, max_15x, team, team_premium, enterprise (packages/contracts/types/src/billing-catalog.ts:341,354).
- The Work capability kill switch is on (apps/web/lib/feature-flags/kill-switches.ts:31; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:5217-5219).

**Screens and controls**

- Message box: no toggle, row or button for a task.
- Reply on a plan without multi-step tasks: notice 'This reply was a single answer. Longer multi-step tasks are included in <plans>.' (packages/contracts/types/src/work-usage.ts singleAnswerPlanNotice; WorkWithheldNotice.tsx; MessageBubble.tsx on mobile).
- Run again from Tasks: web shows the past task's limits under the message box for one send, with Cancel; mobile shows a sheet with goal, constraints, deliverable and project and the button 'Run again'.

**Journey**

1. Write the goal as an ordinary Cloud message. To ask for a task outright, say so in words, for example 'Run this as a task'.
2. Send. The client posts work_mode auto; no goal object is needed.
3. The server reads the request in every product language and answers with the mode it used (header set by addWorkModeHeaders).
4. When it runs as a task, the chat shows the plan and progress and the task starts at once; it does not stop for the plan. Actions that change things outside the chat still ask (apps/web/lib/hooks/useChatStream.ts:5347-5350).
5. The run appears in the Tasks list with its title, state, model and age.

**What the person sees and gets**

- Web progress card text 'Starting the task' while the turn begins (useChatStream.ts:5005).
- Goal card in the task detail shows 'Goal' with the goal text and the constraints/deliverable lines (packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:550-570).
- An older client or API caller that asks for a task outright on a plan without it gets 403 agi_work_plan_required, 'Multi-step tasks require Premium or higher.' (request-processor.ts, getWorkModeEntitlementError).

**Settings**

- No setting chooses tasks. The approvals policy (account default) decides which actions ask first.

## 3. Current implementation

From reading the code. Not a test result.

**Working in the code**

- The server resolves work_mode auto per message: not for research, media requests or a workspace that switched tasks off; not on a plan without the capability, where it reports the task as withheld (apps/web/app/api/llm/v1/chat/completions/lib/turn-work-mode.ts).
- The explicit request for a task is read in every product language, with its negations (packages/ai/routing/src/work-task-requests.ts).
- Server validates the goal: goal 1 to 2000 characters, constraints and deliverable up to 1000, drops empty optional fields, de-duplicates excluded tools (apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.ts:27-46; packages/contracts/cloud-contracts/src/cloud-agent-runs.ts:83).
- Server forces streaming and adds a system note that tools must be called (request-processor.ts:1463-1479, called at 4423).
- The goal is recorded as a journal event with progress id agiwork:goal (agiwork-plan.ts:258-274, emitted at tool-loop.ts:6183-6185) and as the objective, constraints and deliverable of a durable work_plans row (apps/web/lib/workflows/steps/work-plan-steps.ts:18-40). The run row itself has no goal column (apps/web/lib/services/cloud-agent-run-service.ts:755-790).
- Four sends still ask for a task by name because the person already did: approving or retrying a plan, a task asked for by voice, regenerating an older task reply, and running a past task again (docs/decisions/2026-12-13-chat-and-work-are-one.md).

**Incomplete**

- CLI: the app-server host can send work_mode with goal, constraints, deliverable and excluded tools (apps/cli/src/app_server/cloud_turns.rs:833-840; crates/agiworkforce-protocol/src/account_cloud.rs:10-21, 69-73), but nothing in the CLI terminal UI sets that request. Which clients call it is unknown.

**Present but disconnected or switched off**

- work_plans table (migration 0237) opens a plan row per Work run with objective, constraints, deliverable, but nothing reads it back for the UI (grep: only work-plan-steps.ts and the service use it). Its header says 'NOT YET APPLIED' while scripts/config/applied-migration-checksums.json:238 lists it, so applied status is unknown (apps/web/db/neon/0237_work_plans.sql:1-12).

**Not available**

- A choice of a task on any app, by decision D-2026-12-24-01.
- Constraints, a deliverable or tool exclusions for a new task: they are written in the message. Only Run again carries them as fields.
- VS Code and the CLI terminal UI: no Cloud task start.
- Local mode on every app: tasks are Cloud only (see access_and_usage).

## 4. Required behaviour

**Established requirements**

- The user can open a dedicated entry to describe and start an agentic work task (not a plain chat turn) and it starts a real agent run. Status in brief: web, desktop, mobile, CLI, VS Code done; Chrome missing. (source: capability ledger `audit/ledger/ecosystem-capability-ledger.jsonl`, item S60.01)
- The user states the objective of the task; it is stored with the run and shown back. (source: capability ledger `audit/ledger/ecosystem-capability-ledger.jsonl`, item S60.03)
- The user can specify what deliverable the task should produce and the run receives it. Brief: web, desktop, mobile done; CLI, VS Code, Chrome missing. (source: capability ledger `audit/ledger/ecosystem-capability-ledger.jsonl`, item S60.04)
- Each work task shows a readable title in the task list. (source: capability ledger `audit/ledger/ecosystem-capability-ledger.jsonl`, item S60.02)
- Work (and the other Cloud destinations) is Cloud only on mobile; Local shows only what works on the phone with no account. (source: doc: docs/decisions/2026-11-13-founder-decisions.md:91-96)
- No surface offers a choice of a task; every Cloud message a person writes carries work_mode auto and the server decides. (source: docs/decisions/2026-12-13-chat-and-work-are-one.md, D-2026-12-24-01)

**Acceptance criteria**

1. A Premium account sends a multi-step goal from the ordinary message box: a task run appears in Tasks and the request carried work_mode auto.
2. The same message on Free is answered in the chat, with the notice that names the plans, and no run starts.
3. 'Run this as a task' starts a task in every product language; its negation does not.
4. Running a past task again shows its limits for one send, and Cancel turns the draft back into an ordinary message.

**Inferred requirements** (not stated anywhere; reasoned from the code or from competitor parity)

- The brief says the run record stores the objective; in code the objective is stored in the goal journal event and the work_plans row, not in the run row. [inferred from cloud-agent-run-service.ts:755-790 and work-plan-steps.ts:29-36]

**Proposed improvements** (suggestions, not requirements)

- [proposed] Store a short readable title on the run itself so every surface shows the same title.

## 5. Implementation map

| Kind | Name | Path | Role |
|---|---|---|---|
| schema | AgiWorkGoalSchema | `apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.ts` | Validates and normalises the goal, constraints, deliverable and excluded tools (lines 27-46). |
| config | MAX_AGIWORK_GOAL_CHARS / AGIWORK_PLAN_MAX_STEPS | `packages/contracts/cloud-contracts/src/cloud-agent-runs.ts` | Shared limits: goal 2000, plan steps 6, step 300 characters (lines 83-85). |
| service | applyWorkMode and getWorkModeEntitlementError | `apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts` | Forces streaming and tools, sets tool switches from excluded tools, refuses non-entitled plans (lines 1463-1503). |
| endpoint | POST /api/llm/v1/chat/completions | `apps/web/app/api/llm/v1/chat/completions/route.ts` | Entry that accepts work_mode, agi_work_goal, agi_work_plan, agi_work_plan_approval (schema at request-processor.ts:795-797). |
| service | runToolLoop plan phase | `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.ts` | Emits the goal event, runs the planning turn and starts the work (lines 6183-6310). |
| service | ensureWorkPlanForRun | `apps/web/lib/workflows/steps/work-plan-steps.ts` | Opens a durable work_plans row with objective, constraints, deliverable for an agiwork run. |
| table | cloud_agent_runs | `apps/web/lib/services/cloud-agent-run-service.ts` | One row per run: work_mode, state, provider, model; no goal or effort column (lines 98-125, 755-790). |
| table | work_plans | `apps/web/db/neon/0237_work_plans.sql` | Durable objective, constraints, deliverable per run. |
| component | ChatComposerNew | `apps/web/features/chat/components/Composer/ChatComposerNew.tsx` | Sends work_mode auto; the task mode only for a past task that runs again (line 3132). |
| component | ComposerPlusMenu | `apps/web/features/chat/components/Composer/ComposerPlusMenu.tsx` | 'Add scope (optional)' row and the approval-mode control (lines 1564-1572, 1904-1960). |
| hook | useChatStream | `apps/web/lib/hooks/useChatStream.ts` | Sends the Cloud request with work_mode and goal fields (lines 4663-4671). |
| service | buildAgiWorkGoalInput (web) | `apps/web/features/chat/utils/agiwork-plan.ts` | Trims the message and optional fields into the goal object (lines 21-39). |
| component | StartWorkSheet | `apps/mobile/src/features/tasks/components/StartWorkSheet.tsx` | Mobile sheet that runs a past task again. |
| service | startCloudWorkRun | `apps/mobile/src/features/tasks/startWork.ts` | Creates the conversation, picks the cloud model, sends the Work turn, 60-character title (lines 33-81). |
| screen | CloudTasksScreen | `apps/mobile/src/features/tasks/CloudTasksScreen.tsx` | Tasks screen with 'New chat'; hosts the run-again sheet. |
| store | chatExecutionStore sendMessage | `apps/mobile/stores/chat/chatExecutionStore.ts` | Builds the mobile Cloud request including work_mode and agi_work_goal (lines 3289-3296, 3446-3451). |
| component | Side panel send | `apps/extension/src/side_panel.ts` | Sends the message; no control for a task. |
| service | freeTrialClient chat request | `apps/extension/src/features/cloud-bridge/freeTrialClient.ts` | Chrome request body with work_mode and goal-only agi_work_goal (lines 1591-1598). |
| service | cloud_turns work request | `apps/cli/src/app_server/cloud_turns.rs` | CLI app-server host builds work_mode, agi_work_goal and plan fields (lines 833-840). |
| config | Multi-step task plan tiers | `packages/contracts/types/src/billing-catalog.ts` | agi_work capability maps to PRO_TIERS (lines 341, 354). |
| config | WORK_CAPABILITY kill switch | `apps/web/lib/feature-flags/kill-switches.ts` | Names canUseAgiWork as the Work kill-switch capability (line 31). |
| component | TaskDetailPanel goal card | `packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx` | Shows the goal, constraints and deliverable back (lines 450-570). |

## 6. Execution and data flow

| Step | Runs on | Source |
|---|---|---|
| Person types the goal as an ordinary message. The client sends it with work_mode auto. | device | apps/web/features/chat/components/Composer/ChatComposerNew.tsx:3132; apps/web/lib/hooks/useChatStream.ts:5341 |
| Client posts to the Cloud chat completions endpoint with work_mode agiwork, the goal, and a plan-approval flag (web, Chrome) or none (mobile sheet). | device and our servers | apps/web/lib/hooks/useChatStream.ts:4663-4671; apps/mobile/stores/chat/chatExecutionStore.ts:3446-3451 |
| Server validates the schema, checks the plan tier (403 if not Pro or above), the free-add-on block, and the Work kill switch. | our servers | request-processor.ts:795-797, 3538-3556, 4405-4419, 5217-5219 |
| When the message runs as a task the server turns the stream on and sets the tool switches, creates a run row, opens the work_plans row and starts the tool loop, which emits the goal event first. | our servers | request-processor.ts:1463-1479, 4423; cloud-agent-run-service.ts:755-790; work-plan-steps.ts:18-40; tool-loop.ts:6183-6185 |
| The planning model call and the work model calls run on the routed provider. | outside service | tool-loop.ts:6195-6204 (planning call through the provider failover ladder) |
| Client lists the run in Tasks and shows the goal card from the journal. | device and our servers | packages/ui/unified-chat/src/components/tasks/TaskDetailPanel.tsx:450-570; apps/web/app/api/llm/v1/chat/completions/runs/route.ts (GET list) |

**Data**

| What | Stored in | Synced | Kept or deleted |
|---|---|---|---|
| Goal, constraints, deliverable, excluded tools | journal event agiwork:goal in cloud_agent_events; table work_plans (objective, constraints, deliverable) | Yes, read by every surface that opens the run from the Cloud list | Follows the run and conversation; retention rules not traced (unknown) |
| Run record (work_mode, state, provider, model) | table cloud_agent_runs | Yes, listed by GET runs on all signed-in surfaces | Archive supported by runs/[runId]/archive route; hard deletion rules not traced |
| The goal as the first user message and the conversation title | tables web_messages and web_conversations | Yes through conversation sync | Conversation deletion removes it from the Tasks list (cloud-agent-run-service.ts:1306-1318) |

**Models and providers.** The model is the one the person picked (web footer picker, mobile selected cloud model or the tier default). Routing treats Work turns as the 'agentic' task type (request-processor.ts:1040). The server calls the routed provider for the planning turn and every work step, with failover. No model identifiers are written here; they come from the model catalog (doc: AGENTS.md section 4).

## 7. Access and usage rules

| Rule | What the code does |
|---|---|
| Account | A signed-in Cloud account. |
| Permissions | Workspace feature gate 'work' is applied to Work requests (request-processor.ts:3181 workspaceFeaturesForChatRequest); tool approvals follow the account policy (see F060-06). Role rules inside a workspace: not traced. |
| Subscription | agi_work belongs to premium, max, ultra, team, team_premium and enterprise (packages/contracts/types/src/billing-catalog.ts). On other plans an auto message is answered in the chat and the task is reported as withheld. |
| Limits and metering | Runs are metered in managed usage credits; a Work turn takes a 86,400 second usage lease instead of 900 (request-processor.ts:1526-1536). When credits are used up the composer shows a WorkUsageCard (ChatComposerNew.tsx:5080-5110). Exact credit price per run: unknown. |
| Feature flags | Capability kill switch canUseAgiWork (apps/web/lib/feature-flags/kill-switches.ts). When it is closed, the message is answered in the chat (demoteAutoPromotedWork). |
| Model compatibility | Work needs a model that can call tools; the server decides tool capability per model (request-processor.ts, clarify offer uses resolvedModelCaps.tools at 5598-5602). Which catalog models are excluded: unknown. |
| Provider restrictions | Work runs use the managed Cloud route. Whether an own-key provider can run Work on web: not traced (unknown). Web plan-decision code refuses to resend for Local or own-key conversations (apps/web/features/chat/pages/WebChatPage.tsx:6322-6334), which suggests Work is Cloud only there. [inferred] |
| Local mode | Mode:local cannot start multi-step tasks. Mobile forces a Cloud model for the run (startWork.ts:38-42), and Work is listed as Cloud only on mobile (doc: docs/decisions/2026-11-13-founder-decisions.md:91-96). Local inference on mobile and desktop stays free of any subscription; Work is a Cloud feature behind a paid plan. Web own-key and desktop local routes: unknown. |

## 8. States and edge cases

| State | Behaviour | Source |
|---|---|---|
| Empty goal | Mobile Start button disabled and startCloudWorkRun throws before creating a conversation; server rejects an empty goal. | StartWorkSheet.tsx:65-68, 243-248; startWork.ts:52; agiwork-plan.test.ts:24 |
| Over-long goal | Server refuses rather than truncates; the first validation issue is returned. | agiwork-plan.test.ts:31; request-processor.ts:1456-1461 |
| Sheet closed while sending | Close is ignored while submitting. | StartWorkSheet.tsx:60-63 |
| Send not accepted | Mobile shows the server message if present, else 'This task could not be started'. | startWork.ts:74-78 |
| Scheduled (unattended) run | Unattended runs skip plan review and connector input prompts. | tool-loop.ts:3841, 6226-6247 |
| Desktop shell | Same composer as web; the request carries surface desktop. | apps/web/lib/hooks/useChatStream.ts:4546; doc: AGENTS.md section 5 |

## 9. Verification

What has actually been seen by a person is in the Status table above. This section lists what exists to check with.

**Existing tests**

- `apps/web/app/api/llm/v1/chat/completions/lib/agiwork-plan.test.ts`: Goal schema accepts and trims optional fields, rejects empty and over-long goals, plan parsing, goal progress event shape.
- `apps/web/lib/hooks/useChatStream.agiwork.test.tsx`: A Work send carries agi_work_goal; a non-Work send never does; plan delta populates the message.
- `apps/mobile/__tests__/start-cloud-work-run.test.ts`: Mobile start: conversation title and project, task mode and goal fields, cloud model choice, empty goal refused before any conversation, rejected send reported.
- `apps/mobile/src/features/tasks/components/__tests__/StartWorkSheet.test.tsx`: Mobile sheet (file exists; contents not opened).
- `apps/mobile/src/features/tasks/__tests__/CloudTasksScreen.test.tsx`: Mobile Cloud tasks screen (file exists; contents not opened).
- `apps/web/app/api/llm/v1/chat/completions/lib/request-processor.web-search.test.ts`: References getWorkModeEntitlementError and agi_work_plan_required (matched by search; assertions not read).
- `apps/web/app/api/chat/conversations/route.work-mode.test.ts`: Conversation route and work mode (file exists; contents not opened).
- `apps/web/lib/workflows/__tests__/agiwork-plan.test.ts`: Work plan service: one plan per run opened with the objective, closed on the run outcome.

**Test scenarios**

- **Task from an ordinary message**
  1. On a plan with multi-step tasks, write a goal that needs several steps and send it.
  2. Open Tasks.
  - Expected: The chat shows a plan and progress; the run is listed in Tasks.
- **Plan without tasks**
  1. On Free, send the same goal.
  - Expected: One answer in the chat and the notice that names the plans.

**Where to look when it fails**

- Server log 'AGI Work planning turn produced no parseable steps' (tool-loop.ts:6208-6213).
- Error codes agi_work_plan_required and free_trial_feature_unavailable in the 403 body.
- Tables cloud_agent_runs, cloud_agent_events (event agiwork:goal), work_plans.

**Hands-on test plans**

- Web: [70-qa/test-plans/web/060-agentic-work-product.md](../../70-qa/test-plans/web/060-agentic-work-product.md)
- Desktop: [70-qa/test-plans/desktop/060-agentic-work-product.md](../../70-qa/test-plans/desktop/060-agentic-work-product.md)
- Mobile: [70-qa/test-plans/mobile/060-agentic-work-product.md](../../70-qa/test-plans/mobile/060-agentic-work-product.md)
- CLI: [70-qa/test-plans/cli/060-agentic-work-product.md](../../70-qa/test-plans/cli/060-agentic-work-product.md)
- VS Code: [70-qa/test-plans/vscode/060-agentic-work-product.md](../../70-qa/test-plans/vscode/060-agentic-work-product.md)
- Chrome: [70-qa/test-plans/chrome/060-agentic-work-product.md](../../70-qa/test-plans/chrome/060-agentic-work-product.md)

## 10. Gaps and dependencies

- **No Cloud task start from the CLI terminal UI or VS Code.** Affects: CLI and VS Code users. Evidence: No work_mode use in apps/extension-vscode/src or the TUI; doc: docs/product/experience-contract.md:635 says N/A. Work needed: Product decision: keep N/A or add; the brief marks them done, which the code does not support.
- **Run title rule not shared: mobile cuts the goal to 60 characters, web title source not traced, run row has no title.** Affects: All surfaces. Evidence: startWork.ts:33-36; cloud-agent-run-service.ts:1295-1300. Work needed: Trace the web title source; store one title with the run.

**Depends on**

- SYS-chat-turn-pipeline
- SYS-agents-tools-and-automation
- SYS-subscriptions-entitlements-and-usage
- SYS-model-catalog-and-routing
- SYS-execution-boundaries
- SYS-authentication-and-identity
- SYS-api-and-contracts
- mode:cloud
- plan:pro
- table:cloud_agent_runs
- table:work_plans
- api:POST /api/llm/v1/chat/completions
- F060-04
- F060-05

## Unknown

- How web derives the conversation title for a Work run.
- Whether the work_plans migration 0237 is applied in production (header says not applied; checksum file lists it).
- Credit price per Work run.
- Whether own-key (BYOK) models can run Work on web.
- Whether any client other than tests calls the CLI app-server Work request.
- Offline text of the mobile start sheet.
