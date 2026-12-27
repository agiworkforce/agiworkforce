---
id: "SYS-agents-tools-and-automation"
type: "system"
title: "Agents, tools and automation"
basis: "code inspection and project documents"
second_reader: "not challenged"
last_reviewed: "2026-12-26"
revision: "2f6f18bcec"
---
# Agents, tools and automation

The assistant can act as well as answer: search the web, run code, write Office files, make images, carry out a task in many steps, run on a schedule, and use a browser or a computer. This page is the map: what each ability is, where its code is, which plan opens it and which document explains it. The rules themselves live in those documents.

Everything here was read in the code on 2026-12-26 and nothing was run for it. "Implemented on main" means that the code exists, not that a person saw it work.

## Which document owns what

| Question | Owner |
| --- | --- |
| How a task runs, its states, limits, pauses, recovery, scheduled and background work, sub-agents | [agent-runtime.md](../../docs/architecture/agent-runtime.md) |
| Whether a tool call runs, asks or is refused; sandbox limits; cloud computer safety | [security.md](../../docs/security/security.md), section 1 |
| MCP servers, connectors, plugins, skills and hooks | [extensions.md](../../docs/architecture/extensions.md) |
| Coding sessions on the computer and in the cloud | [agi-code.md](../../docs/architecture/agi-code.md) |
| Job queue, scheduled jobs, webhooks and retries | [background-work-and-events.md](../../docs/architecture/background-work-and-events.md) |
| The chat request before and after the loop | [chat-turn-pipeline.md](../../docs/architecture/chat-turn-pipeline.md) |
| Which plan includes an ability, and how much of it | `BILLING_PLAN_CAPABILITY_TIERS` and `BILLING_PLAN_PRODUCT_LIMITS` in `packages/contracts/types/src/billing-catalog.ts` |
| What each app offers | `docs/product/surface-feature-matrix.md` |

## The abilities

| Ability | What it does | Plan | Code | State |
| --- | --- | --- | --- | --- |
| Web search and page reading | The model searches, then opens a page. Each search spends credits and counts against a daily and a weekly number in the plan | Every Cloud plan | `apps/web/lib/web-search/` | Implemented on main |
| Code in a sandbox | Runs commands and edits files on a separate machine, one for each conversation | Every Cloud plan, with a limit on sandboxes | `apps/web/lib/e2b/` | Implemented on main; needs the deployment settings in `apps/web/lib/e2b/gate.ts` |
| Office files | Makes Word, PowerPoint, Excel, PDF and CSV files, and edits a Word or Excel file | Every Cloud plan | `apps/web/lib/services/managed-office-file-service.ts` | Implemented on main |
| Images | Makes or edits one image for each call, in chat on web, Desktop, mobile and Chrome | Premium and up | `apps/web/app/api/media/image/lib/image-chat-tools.ts` | Implemented on main; needs image storage and a default provider |
| Video | Makes a short video from text or an image | Ultra and Enterprise | `apps/web/app/api/media/video/` | Implemented on main. Auto has no video model (the `video_generation` slot in `packages/ai/model-registry/catalog/routing-policies.json` gives the reason); a person on a plan with video can pick one |
| Deep research | Searches in several rounds and writes a report with sources | Premium and up | `apps/web/app/api/llm/v1/chat/completions/lib/research-loop.ts` | Implemented on main |
| Artifacts | Shows a page, chart or document that the model wrote, on a separate address | Every Cloud plan; connected apps inside one need Premium | `infrastructure/sandbox/index.html`, `apps/web/lib/artifact-sandbox.ts` | Implemented on main |
| Multi-step tasks | Plans the work and carries on until it is done. The server decides which message needs it (D-2026-12-24-01) | Premium and up | `apps/web/app/api/llm/v1/chat/completions/lib/turn-work-mode.ts`, `apps/web/lib/services/work-plan-service.ts` | Implemented on main |
| Scheduled tasks | Runs a saved prompt at a time, with the same loop | Paid plans, up to `maxScheduledTasks` | `apps/web/lib/services/schedule-service.ts`, `apps/web/lib/services/scheduled-agent-executor.ts` | Implemented on main; offers no connector tools |
| Event triggers | Starts a scheduled task when something happens in another service | As its scheduled task | `apps/web/lib/triggers/` | Implemented on main; Gmail and Google Calendar are switched off |
| Cloud coding sessions | A coding agent in a sandbox | Premium and up (`planIncludesAgiCode`) | `apps/web/lib/services/cloud-code-session-service.ts` | Implemented on main |
| Browser actions | The Chrome extension clicks and types on a page | Decided by the hosted model request | `apps/extension/src/features/computer-use/` | Implemented on main |
| Computer use | Desktop looks at the screen and uses the mouse and keyboard | Decided by the hosted model request | `apps/desktop/electron/runtime/computerUseService.ts` | Implemented on main; macOS only |
| An agent's own cloud computer | A desktop in a sandbox that an agent drives | None today; Max and Ultra when it opens (`CLOUD_COMPUTER_PLAN_TIERS`) | `apps/web/lib/device-steps/cloud-host.ts` | Implemented on main, switched off for users |

Credits bought on Free will open deep research, images and multi-step tasks while a balance is left (`CREDIT_OPEN_CAPABILITIES`), once pay per use is switched on. It is off by default (`PAY_PER_USE_LEVER` in `apps/web/lib/feature-flags/platform-levers.ts`).

## How a tool call is decided

Every hosted call passes `resolveToolCallGate` in `apps/web/app/api/llm/v1/chat/completions/lib/tool-call-gate.ts`. It walks one ordered table, `TOOL_CALL_GATE_RANKS`, and the first rule that matches decides: run, ask a person, or refuse. The table with its reasons is in security.md, section 1.1. The points people get wrong:

- **A saved Never is absolute.** It is the first rule.
- **A saved Always allow can still ask.** It asks when outside text, private data and a way to send data out meet in one run.
- **Autonomous is the default for a signed-in Cloud account.** It runs our own tools, sandbox commands and file edits included. It asks before a delete that cannot be undone, a payment, anything that sends or posts, any change through a connector, and any tool we have no description for. A workspace can forbid it, and then the member is asked every time.
- **Device steps have a second gate.** The hosted gate lets a paired device decide, and the device keeps its own grant and stop control.
- **An unattended run cannot ask in the moment.** The call waits in a saved checkpoint or is refused.

The three account policies are in `packages/contracts/types/src/tool-approval-policy.ts`. What each tool is allowed to do by itself is `policyAutoApprovesTool` in `tool-metadata.ts`, beside the gate.

The Chrome extension has its own gate for browser tasks. It stores three modes, `ask`, `auto` and `yolo`, with Auto as the default (`apps/extension/src/features/computer-use/askBeforeActing.ts`). The menu offers Auto and Ask first and hides `yolo`. An older stored value for Full access is read as Auto. Payments, publishing and other crucial steps are in `apps/extension/src/features/computer-use/crucialActions.ts`.

A browser task pauses after 100 steps (`BROWSER_TASK_STEPS_BEFORE_PAUSE` in `agentLoop.ts`), keeps what it did and goes on when the person chooses Continue. When the cloud is busy or cannot be reached, it asks again with growing waits (`modelRequestRetry.ts`, both in the same folder).

## Where the work happens

All hosted abilities belong to the Cloud trust boundary: our servers, a sandbox we rent, or a model provider we pay. Two cases surprise people:

- If our sandbox is not configured, a model that has its own code tool may run the code **at the model provider** (`apps/web/lib/e2b/execution-tools.ts`).
- Browser actions and Desktop computer use happen on the person's device, but the model that decides the next step is in our cloud, so it receives the page or screen contents.

Local tools of the CLI, VS Code and Desktop coding sessions run on the computer under the CLI's own rules; see agi-code.md and agent-runtime.md.

## Office files

- A file is built in the server process, checked, and stored. `MAX_GENERATED_FILE_BYTES` in `apps/web/lib/server/generated-file-persist.ts` is the size limit.
- An edit names text or cells. If the file does not hold them, nothing is written and the model is told so.
- The server works out simple formulas itself. For the others it uses LibreOffice in the sandbox. If the sandbox is not available, a **new** workbook is still delivered: its formulas are calculated when it is opened, and the answer names those cells. An **edited** workbook with formulas needs the sandbox and fails without it.
- A formula that the server can prove gives an error is refused.
- A file that code saved in the sandbox is attached to the answer too. One answer carries at most `MAX_ATTACHED_SANDBOX_FILES` of them (`apps/web/lib/e2b/types.ts`) and names the rest, so a larger set belongs in one zip file.
- Text in a CSV cell that a spreadsheet could run as a formula is written as plain text (`toCsv` in `packages/ui/unified-chat/src/lib/tabular.ts`).

The rules are in `apps/web/lib/services/managed-workbook-cells.ts` and `apps/web/lib/services/managed-office-preservation.ts`.

## Schedules in practice

`/api/cron/run-schedules` in `vercel.json` starts the sweep. It claims due tasks in groups and runs them inside the same request, for as long as `apps/web/lib/deadline-policy.ts` allows. Tasks that are still due wait for the next sweep. In low-power mode (`AGI_DB_LOW_POWER=1`) only the sweep at the start of each hour does work. A task whose owner left the workspace or may not run unattended work is skipped. A run whose worker died is closed by `/api/cron/reap-agent-runs`, which runs once an hour until launch day (`docs/runbooks/pre-launch-cost-posture.md`). Three days after a run ends, the same job joins the streamed text pieces in its event log into whole passages (`apps/web/lib/services/cloud-agent-run-reaper.ts`, migration 0495). Nothing that the run said or did is removed.

## When something goes wrong

| What a person sees | Likely cause | Where to look |
| --- | --- | --- |
| Code cannot run in this chat | The sandbox is off, full, forbidden by policy or over the plan's limit, or its provider failed | `apps/web/lib/e2b/unavailability.ts` names the cause |
| A search is refused | The daily or weekly number is used, or the counter cannot be read | `apps/web/lib/web-search/search-budget.ts` |
| A scheduled task waits and then stops | Nobody answered the approval in time | agent-runtime.md, Waiting for a person |
| A schedule did not run | The sweep was late, low-power mode is on, the plan's cap was passed, the owner may not run unattended work, or a one-time task was more than a day late | `scheduled_task_runs`; background-work-and-events.md, When something did not run |
| A Chrome task will not start | The chosen model lacks tools, image input or streaming | `apps/extension/src/features/computer-use/cloudAgentClient.ts` |
| A Chrome task stopped to ask whether to go on | It reached its 100 steps | `apps/extension/src/features/computer-use/agentLoop.ts` |
| A connector tool is missing | The connector is not released, or the run is a scheduled one | extensions.md, Connectors |

## Known gaps

Rows in `audit/registers/known-flaws.md`, which holds the current state of each:

- WEB-E2B-UNSCOPED-COMPUTE-01 and WEB-CODE-WILDCARD-EGRESS-APEX-ONLY-01: sandbox limits and network rules.
- WEB-TRIGGER-WORKSPACE-POLICY-BYPASS-01 and WEB-DEPARTED-MEMBER-SCHEDULES-01: triggers and schedules in a workspace.
- SCHEDULE-POLICY-REFUSAL-AS-SUCCESS-01 and WEB-AGENT-RULES-IN-BACKGROUND-RUNS-01: unattended runs.
- WEB-TOOL-RISK-TIER-MISMATCH-01: two functions rate the same connector tool differently.

agent-runtime.md and security.md list the rest.

## How it is tested

- The gate and the policies: `apps/web/app/api/llm/v1/chat/completions/lib/tool-loop.permission-matrix.test.ts`.
- Search: `apps/web/lib/web-search/search-budget.test.ts`, `apps/web/lib/web-search/web-search-tool.test.ts`.
- Office files: `apps/web/lib/services/managed-office-file-service.test.ts`, `apps/web/lib/services/managed-office-preservation.test.ts`.
- Schedules: `apps/web/lib/services/schedule-service.test.ts`, `apps/web/lib/services/scheduled-agent-executor.test.ts`.
- Triggers: `apps/web/lib/triggers/__tests__/`.
- Test steps for a person: `docs/qa/README.md`. Results: `knowledge-base/70-qa/results/` and `audit/ledger/verification-records.jsonl`.

## Open questions

- Is the sandbox configured in production, and with what price setting? The deployment's settings answer it; they were not read.
- What approvals does the mobile app keep of its own (`apps/mobile/app/(app)/settings/auto-approve.tsx`)? Nobody has traced it here.
