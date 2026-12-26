---
id: "F062-12"
type: "feature"
title: "Council"
aliases: ["Council", "Default Council", "Customize Council", "Multi-model council", "agi council", "AGI Code: Ask a Council"]
area: "62 Multi-agent and multi-model interfaces"
available_on: ["web", "desktop", "mobile", "cli", "vscode", "chrome"]
implementation: {web: "built", desktop: "built", mobile: "partial", cli: "partial", vscode: "partial", chrome: "partial"}
verification: {web: "not seen by a person", desktop: "not seen by a person", mobile: "not seen by a person", cli: "not seen by a person", vscode: "not seen by a person", chrome: "not seen by a person"}
requirement_items: ["S62.20", "S62.21", "S62.24", "S62.25", "S62.26", "S62.28"]
depends_on: ["surface:web", "surface:desktop", "surface:mobile", "surface:cli", "surface:vscode", "surface:chrome", "mode:cloud", "SYS-model-catalog-and-routing", "SYS-subscriptions-entitlements-and-usage", "SYS-data-model-and-migrations", "SYS-execution-boundaries", "SYS-inference-providers"]
basis: "code inspection"
second_reader: "not sampled: statements are code readings that nobody has re-checked"
last_reviewed: "2026-12-26"
revision: "b8608bdec4"
---
# F062-12 Council

Several models work on one request: one plans, others answer without seeing each other, critics judge the answers without knowing who wrote them, and one model decides and writes the answer in the same chat. It is a separate choice marked Very high cost, in every paid plan. The web and the desktop app, which shows it, have all of it. The phone, the CLI, VS Code and Chrome start, follow and control a council; roles, models and limits are changed on the web. On 2026-12-26 the web journey was seen working in a local app with stand-in model providers. That covered English and Spanish, a wide window and a phone's width in dark. No real model provider was called, the other four have automated tests only and were not run on a phone, in Chrome, in VS Code or in a terminal against a server, and nothing runs in production: migration 0491 is not applied there.

Area: [62. Multi-agent and multi-model interfaces](README.md). Requirement items: [S62.20](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6220), [S62.21](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6221), [S62.24](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6224), [S62.25](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6225), [S62.26](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6226), [S62.28](../../10-requirements/capabilities/062-multi-agent-and-multi-model-interfaces.md#s6228); each belongs to another feature of this area.

## Status

Two separate questions: is the code there, and has a person seen it work. "Seen working" comes only from results of real runs recorded in the project's ledger.

| App | In the code: this page's reading, 2026-12-26 | In the code: ledger audit, 2026-09-26 and later updates | Seen working by a person |
|---|---|---|---|
| Web | built | built | not seen by a person |
| Desktop | built | built | not seen by a person |
| Mobile | partly built (this page lists unfinished parts) | built | not seen by a person |
| CLI | partly built | partly built | not seen by a person |
| VS Code | partly built | partly built | not seen by a person |
| Chrome | partly built | partly built | not seen by a person |

The first column was read from the code when this page was written; the ledger column rolls up the items named above. Neither is a test result.

## 1. Purpose and user value

**What it does.** Gives one question to a team of models from different makers and returns one answer, with what they disagreed on, what was checked and what stays open.

**Why it exists.** The founder asked for a configurable collaboration of several models on 2026-12-26 (doc: docs/decisions/2026-12-26-council.md).

**Who uses it.** People on Premium, Max, Ultra, Team or Enterprise with a question worth a much higher cost than one reply.

**Problems it solves**

- One model's blind spots go unnoticed.
- Agreement between models is mistaken for proof.
- Asking several models by hand gives several answers and no decision.

**Use cases**

- Ask the Default Council a hard question and read one answer with its report.
- Build a council with your own roles, models and limit, save it and use it again.
- Approve the plan before any work starts.

## 2. User experience

**Where to find it**

- Web and desktop: Council in the + menu of the message box. It applies to the next message only (apps/web/features/chat/components/Composer/ChatComposerNew.tsx).
- Mobile: Council in the Add to Chat sheet (apps/mobile/src/features/council/components/CouncilMenuRow.tsx).
- Chrome: Council in the + menu of the side panel (apps/extension/src/features/side-panel/councilSheet.ts).
- VS Code: the commands AGI Code: Ask a Council and AGI Code: Follow the Last Council (apps/extension-vscode/src/features/council/askCouncil.ts).
- CLI: agi council with follow, approve, resume, finish and stop. There is no /council in the REPL or the full-screen view (apps/cli/src/cloud/council/command.rs).

**Before you start**

- Signed in on a paid plan.
- A saved chat. A temporary chat is refused, and so is a chat with an on-device model.

**Screens and controls**

- Setup on the web: Default Council, or Customize Council with seats, models, limits, saved councils and ready-made ones (apps/web/features/council/components/CouncilSetup.tsx).
- Setup elsewhere: the default, a ready-made or a saved council, who sits in it and what it may use.
- Panel on the web: Progress, Agents, Findings and Usage (apps/web/features/council/components/CouncilPanel.tsx).
- Controls: pause, resume, finish now, stop, raise the limit, approve the plan. One agent can be messaged, paused or stopped on the web only. The phone can message everyone. VS Code and the CLI have no pause; Chrome sends the person to the web to write to agents.
- Going on from a council that ended early: web, phone and CLI (agi council resume). Where there is an answer they ask first, because a new answer replaces it; the CLI needs --yes when it cannot ask.

**Journey**

1. Choose Council and, if wanted, open its setup.
2. Read what it usually uses and where it stops.
3. Send the message.
4. Follow the stages; approve the plan or raise the limit when it waits.
5. Read the answer in the chat and open the report.

**What the person sees and gets**

- The final answer is the reply itself, in the same chat.
- A council that lost an agent, a review or a check says Finished with gaps and why.
- Usage as a share of the week, or credits where bought credits pay, plus tokens and each agent's share.
- The estimate says when a part of the plan would not last, and whether the council would wait or bought credits would pay.

**Settings**

- Per council: seats, models, cost priority, one model per maker, web research, code execution, added specialists, plan approval and limits.
- For staff: the settings area Council, the flag council.release and the capability can_use_council (docs/runbooks/admin-surfaces.md).

## 3. Current implementation

From reading the code. Not a test result.

**Working in the code**

- The server plans, runs, prices and limits every council; the apps ask, show and control (apps/web/lib/council, packages/client/client-runtime/src/council.ts).
- A responder's prompt is built without access to other answers, and critics see answers under letters (apps/web/lib/council/prompts.ts).
- One function moves a council, under a lock, and a finished task is never paid for twice (apps/web/lib/council/advance.ts, apps/web/lib/council/run-task.ts).
- A wave of calls starts only when its highest cost and the final decision still fit the limit (apps/web/lib/council/planner.ts, apps/web/lib/council/pricing.ts).
- Checks recalculate sums, compare cited sources with what was read, or use tools, and say which (apps/web/lib/council/checks.ts).
- A council that ended early goes on as a new run that keeps the finished results nothing missing would change (apps/web/lib/council/carry.ts).
- A council that goes on from another leaves the answer that is there until it has decided; stopped or failed before that, it leaves it for good (keepsEarlierAnswer in packages/contracts/cloud-contracts/src/council.ts; apps/web/lib/council/finish.ts).
- A start without an answer is no refusal: the same request id is asked for again, so one council comes of it. The web repeats by itself for about two minutes, then gives the words back, and the same words sent again ask for the same council (apps/web/features/council/lib/start-council-turn.ts), the phone keeps the chat and offers Retry (apps/mobile/src/features/council/startCouncilTurn.ts), Chrome offers Retry (apps/extension/src/side_panel.ts), VS Code and the CLI point to the chat.
- The start is held to the limit the person was shown. When the text outgrew it, the server refuses with council_limit_outdated (apps/web/lib/council/prepare.ts); phone, Chrome and VS Code show a new estimate and ask again.
- A council follows the account's, the project's and the chat's instructions (apps/web/lib/council/context.ts), and a chat with connected account or health data gets only models that do not train on it (apps/web/lib/council/resources.ts).

**Incomplete**

- Mobile, CLI, VS Code and Chrome cannot change roles, models or limits, or save a council.
- Following one agent's own conversation is on the web only.
- The CLI report lists no sources and only the disagreements still open; VS Code and Chrome also list only the open ones.
- Sentences in a report about what is missing or was not checked come from the server in English, so a reader in another language sees them in English (apps/web/lib/council/planner.ts).
- VS Code and Chrome cannot continue a council that ended early.
- On the web a start whose limit was outgrown gives the words back with the reason; the new figures stand above the box, without a question of their own.

**Present but disconnected or switched off**

- Every app says Council is not available yet until the tables of migration 0491 exist (apps/web/lib/feature-flags/council-gate.ts). Production does not have them; whether this code is deployed there was not checked.

**Not available**

- A list of where the models agree, and of what only one of them found (F062-10).
- Running one participant again (F062-11).
- Attached files: a council reads the text of the chat and what is sent beside the question: a page in Chrome, the selection in VS Code, standard input with --stdin in the CLI.
- Local and own-key councils.

## 4. Required behaviour

**Established requirements**

- Council is a separate choice marked Very high cost; an ordinary chat never turns into one. (source: doc: docs/decisions/2026-12-26-council.md, D-2026-12-26-01)
- The adjudicator does not count votes; a stronger minority answer wins, and what stays unsettled is said. (source: doc: docs/decisions/2026-12-26-council.md, D-2026-12-26-02)
- No new prices or allowances: a council draws on the plan's own usage. (source: doc: docs/decisions/2026-12-26-council.md, D-2026-12-26-03)
- Every paid plan has Council, and Free does not. (source: doc: docs/decisions/2026-12-26-council.md, D-2026-12-26-04)
- Agents read and calculate, and change nothing outside. (source: doc: docs/decisions/2026-12-26-council.md, D-2026-12-26-09)
- Several models answer in parallel, one answer is written, the estimate comes first and the result can be opened again. (source: doc: docs/decisions/2026-12-26-council.md, ledger items S62.20, S62.21, S62.25, S62.28)

**Acceptance criteria**

1. One send starts one council, also when it is pressed twice.
2. The usual use and the limit are shown before anything starts, and the limit is not passed.
3. No responder sees another answer.
4. Reloading or leaving does not stop a council.
5. A lost agent or check is named in the result.
6. Stop and finish now ask first and say what is lost.
7. An answer the person has is replaced only by a new decision, and only after they said yes.
8. A stop pressed while a council starts reaches it.

**Inferred requirements** (not stated anywhere; reasoned from the code or from competitor parity)

- none

**Proposed improvements** (suggestions, not requirements)

- none

## 5. Implementation map

| Kind | Name | Path | Role |
|---|---|---|---|
| contract | Council shapes and bounds | `packages/contracts/cloud-contracts/src/council.ts` | What every app and the server exchange. |
| service | Client calls and following | `packages/client/client-runtime/src/council.ts` | Shared by every app but the CLI. |
| endpoint | /api/council | `apps/web/app/api/council/route.ts` | What is available, roles, bounds, saved and ready-made councils. |
| endpoint | /api/council/runs | `apps/web/app/api/council/runs/route.ts` | Starts a council. |
| service | Planner | `apps/web/lib/council/planner.ts` | Decides the next step; no database, clock or model. |
| service | Advance | `apps/web/lib/council/advance.ts` | The only writer of stages and tasks. |
| service | Run a task | `apps/web/lib/council/run-task.ts` | One paid call and its charge. |
| service | Access | `apps/web/lib/council/access.ts` | Release, plan, workspace and switches. |
| service | Defaults and staff limits | `apps/web/lib/council/settings.ts` | Default line-up and bounds, read from the settings registry. |
| service | Prepare | `apps/web/lib/council/prepare.ts` | Estimate, funds, Lockdown mode and what refuses a start. |
| service | Continue | `apps/web/lib/council/carry.ts` | What a council that goes on keeps. |
| service | Sweep | `apps/web/lib/council/sweep.ts` | Closes councils nobody read. |
| workflow | Council workflow | `apps/web/lib/workflows/council-workflow.ts` | Drives a council in the background. |
| migration | 0491_council | `apps/web/db/neon/0491_council.sql` | Council tables. |
| component | CouncilPanel | `apps/web/features/council/components/CouncilPanel.tsx` | Panel beside the chat, web and desktop. |
| component | CouncilSetup | `apps/web/features/council/components/CouncilSetup.tsx` | Setup, web and desktop. |
| screen | Mobile council | `apps/mobile/src/features/council/index.ts` | Setup, card and report on the phone. |
| command | agi council | `apps/cli/src/cloud/council/command.rs` | The CLI command. |
| command | Ask a Council | `apps/extension-vscode/src/features/council/askCouncil.ts` | The VS Code commands. |
| component | Council in the side panel | `apps/extension/src/features/side-panel/councilBlock.ts` | Chrome progress, controls and report. |

## 6. Execution and data flow

| Step | Runs on | Source |
|---|---|---|
| The app sends the question and the chosen council; the text is screened, priced and stored as a run in the chat. | our servers | apps/web/lib/council/start.ts; apps/web/lib/council/screen.ts |
| Plan, then a second architect's objections when one sits. | outside service | apps/web/lib/council/planner.ts |
| Research and preparation, only when the plan needs it. | outside service | apps/web/lib/council/planner.ts |
| Responders answer alone and at the same time; critics review; authors revise only what was objected to. | outside service | apps/web/lib/council/prompts.ts |
| The adjudicator writes the answer, and what can be checked is checked. | our servers | apps/web/lib/council/checks.ts; apps/web/lib/council/finish.ts |
| Each app reads the run until it ends or waits. | device | packages/client/client-runtime/src/council.ts |

**Data**

| What | Stored in | Synced | Kept or deleted |
|---|---|---|---|
| Council, agents, tasks, messages, documents | councils, council_agents, council_tasks, council_messages, council_artifacts | server | deleted with the run |
| Saved councils | council_presets | server | kept until the owner deletes them |
| Question and final answer | the chat | with the chat | with the chat |

**Models and providers.** Each role asks for a tier and gets the least expensive usable model of it, one per maker, unless the person or staff chose one (apps/web/lib/council/lineup.ts). Models come from the catalog; no default names one.

## 7. Access and usage rules

| Rule | What the code does |
|---|---|
| Account | Signed in, Cloud. |
| Permissions | Agents search and run code under the person's own tool settings; tools that ask for permission are not offered. In Lockdown mode nobody searches the web or runs code, and the estimate and the report say so (apps/web/lib/council/prepare.ts). Workspace rules, age, terms, country and app are judged as for a chat (apps/web/lib/council/access.ts, apps/web/lib/council/route.ts). |
| Subscription | Premium, Max, Ultra, Team and Enterprise. Free sees Upgrade, and bought credits on Free do not open it (packages/contracts/types/src/billing-catalog.ts). |
| Limits and metering | No count of councils. Each stops at the limit that was shown before the start, never above the week, or when the plan's usage window is full; only the final decision and its check may finish past a full window. Bounds on agents, rounds and time are in COUNCIL_LIMITS (packages/contracts/cloud-contracts/src/council.ts) and can be tightened by staff. |
| Feature flags | council.release narrows it, can_use_council closes it, and it stays closed while the tables are missing (apps/web/lib/feature-flags/council-gate.ts). |
| Model compatibility | A seat whose model is retired, not in the plan, blocked, too small or trains on this chat's data is named, with another offered. |
| Provider restrictions | A model without a price gives no estimate. |
| Local mode | None. A council never runs on Local or own-key routes. |

## 8. States and edge cases

| State | Behaviour | Source |
|---|---|---|
| Not released, not in the plan, turned off | The reason is said; on Free the plans open. | apps/web/lib/council/access.ts |
| Waiting for plan approval | Nothing starts until the person approves or stops. | apps/web/features/council/components/CouncilHoldActions.tsx; apps/web/lib/council/actions.ts |
| Limit reached | The council waits; raise the limit or finish with what is there. | apps/web/features/council/components/CouncilRaiseLimit.tsx |
| Paused | Takes effect when the running calls are done. | apps/web/lib/council/actions.ts |
| Ended with gaps | The answer stands with its limits. Continue from here asks first and makes again what is missing; the old answer stays until there is a new one. | apps/web/lib/council/carry.ts; apps/web/features/council/hooks/use-council-actions.ts |
| Stopped or failed | The web says Council stopped. An answer from before stays; without one the chat says there is none. What was used stays used. | apps/web/lib/council/finish.ts; apps/web/features/council/components/CouncilActivity.tsx |
| The start gets no answer | The question stays with "No answer came back, so it is not known yet whether the council started. Asking again…" on the web, for about two minutes; other apps keep or name the chat. | apps/web/features/council/components/CouncilStarting.tsx; apps/web/features/council/lib/start-council-turn.ts |
| Stop while it starts | Passed on once there is a council. The web asks nothing then, and after the stop it only looks for a council that began and never begins one. The phone asks first. | apps/web/features/council/hooks/use-council-turns.ts; apps/mobile/src/features/council/useCouncilChat.ts |
| A message queued behind a council | Waits until that council has ended, also while it is paused and something else is sent (web). | apps/web/features/council/hooks/use-council-run.ts |
| A branch of the chat | Keeps the report without controls; an open council stays in the chat it was asked in (web). | apps/web/features/council/hooks/use-council-run.ts |
| An agent paused while it works | Says it pauses once the running work is done, with Keep going (web). | apps/web/features/council/components/CouncilAgentsView.tsx |
| The project is archived or cannot be read | Refused like a message. | apps/web/lib/council/context.ts |
| Reload, connection lost, app in the background | The council goes on; the app reads it again. | apps/web/features/council/stores/council-run-store.ts; apps/mobile/src/features/council/runStore.ts |
| A second council in the same chat | Refused until the first is done or paused. | apps/web/lib/council/launch.ts |
| The deciding model keeps failing | Another takes its place and is named; elsewhere the council goes on without the agent. | apps/web/lib/council/planner.ts |

## 9. Verification

What has actually been seen by a person is in the Status table above. This section lists what exists to check with.

**Existing tests**

- `apps/web/lib/council/__tests__/planner.test.ts`: Stages, limits, gaps.
- `apps/web/lib/council/__tests__/council.live.test.ts`: Whole councils on a local database with stand-in models.
- `apps/web/lib/council/__tests__/council-faults.live.test.ts`: Lost workers, repeated steps and failures.
- `apps/web/lib/council/__tests__/council-promises.live.test.ts`: Stops, refusals, lost councils and earlier answers.
- `apps/web/lib/council/__tests__/council-rules.live.test.ts`: Lockdown mode, projects, instructions and limits.
- `apps/web/features/council/__tests__/CouncilSetup.test.tsx`: Setup on the web.
- `apps/web/features/chat/pages/__tests__/WebChatPage.council.test.tsx`: Council in the chat page.
- `apps/mobile/src/features/council/__tests__/CouncilRun.test.tsx`: Following and controls on the phone.
- `apps/cli/tests/council.rs`: The command against a stand-in server.
- `apps/extension-vscode/src/__tests__/council.test.ts`: The VS Code commands.
- `apps/extension/__tests__/side-panel-council.test.ts`: Council in the side panel.

**Test scenarios**

- **Web, seen working on 2026-12-26 in a local app with stand-in model providers, in English and Spanish, wide and at 390 px in dark**
  1. Default and custom council, plan approval, pause, stop, limit; the limit shown is the limit held.
  2. A failed critic, then continue over an answer; stop of that; stop in the first second.
  3. Lost replies, which made one council; stop while lost; a held council with a queued message and another question between.
  4. Pausing an agent, a branch, reload, phone width, a Free account.
  - Expected: One answer in the chat with its report; Free is offered a plan.
- **Web test steps**
  1. docs/qa/chat/council-setup.md
  2. docs/qa/chat/council-run.md
  - Expected: As the files say. No first run is recorded yet.
- **Other apps, not run yet**
  1. docs/qa/mobile/council.md
  2. CHROME-COUNCIL-01 in docs/qa/chrome/answers-artifacts-and-files.md
  3. docs/qa/vscode/council.md
  4. CLI-CMD-COUNCIL-01 in docs/qa/cli/commands-schedules-marketplaces-and-code.md
  - Expected: As the files say.

**Where to look when it fails**

- Staff: how Council is doing, and stuck councils, on /admin#operations (docs/runbooks/admin-surfaces.md).
- Server log lines that start with [council].

**Hands-on test plans**

- Web: [70-qa/test-plans/web/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/web/062-multi-agent-and-multi-model-interfaces.md)
- Desktop: [70-qa/test-plans/desktop/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/desktop/062-multi-agent-and-multi-model-interfaces.md)
- Mobile: [70-qa/test-plans/mobile/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/mobile/062-multi-agent-and-multi-model-interfaces.md)
- CLI: [70-qa/test-plans/cli/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/cli/062-multi-agent-and-multi-model-interfaces.md)
- VS Code: [70-qa/test-plans/vscode/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/vscode/062-multi-agent-and-multi-model-interfaces.md)
- Chrome: [70-qa/test-plans/chrome/062-multi-agent-and-multi-model-interfaces.md](../../70-qa/test-plans/chrome/062-multi-agent-and-multi-model-interfaces.md)

## 10. Gaps and dependencies

- **Not in production.** Affects: All apps. Evidence: Migration 0491 is not applied there, and without its tables Council stays closed. Work needed: Apply the migration when the owner asks for it, then run the web journey there
- **No run with a real model provider.** Affects: All apps. Evidence: Every run so far used stand-in providers. Work needed: One paid run of the Default Council, reading plan, review and decision quality and the real use against the estimate
- **Not run on a phone, in Chrome, in VS Code or in a terminal against a server.** Affects: Mobile, Chrome, VS Code, CLI. Evidence: Automated tests only. Work needed: Run the flows in docs/qa
- **Report sentences about what is missing are in English only.** Affects: Readers in another language, all apps. Evidence: apps/web/lib/council/planner.ts writes them as text. Work needed: Send a code with each sentence and translate it in the apps
- **Roles, models and limits can be changed on the web only.** Affects: Mobile, CLI, VS Code, Chrome. Evidence: audit/ledger/feature-surface-map.json, feature council. Work needed: None decided; a saved council made on the web can be used everywhere
- **No agreement, no unique findings, no rerun of one participant.** Affects: All apps. Evidence: Ledger items S62.22, S62.23 and S62.27. Work needed: See F062-10 and F062-11

**Depends on**

- surface:web
- surface:desktop
- surface:mobile
- surface:cli
- surface:vscode
- surface:chrome
- mode:cloud
- SYS-model-catalog-and-routing
- SYS-subscriptions-entitlements-and-usage
- SYS-data-model-and-migrations
- SYS-execution-boundaries
- SYS-inference-providers

## Unknown

- Answer quality, time and use with real models.
- How well models of different makers follow the reply shapes a council reads; with stand-ins that write none, a council ends with gaps.
