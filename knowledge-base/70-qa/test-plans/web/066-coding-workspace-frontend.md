---
id: "PLAN-web-066"
type: "test-plan"
title: "Web · 66. Coding-workspace frontend"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "web"
area: "66"
---
# Web · 66. Coding-workspace frontend

16 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/web/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S66.01 Repository picker.

- **Expected:** The user chooses which repository or folder a coding session works on before it starts.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Earlier check in the running app:** UI_ONLY: E055 [UI_ONLY; coding home and repository form]: AGI Code opens cloud isolated task composer, repository picker, branch field, approvals/model controls. No repository connected and no coding runtime executed; cannot infer execution works from shell.
- **Where to find it:** Code > new session composer > "Select repository" chip > "Repository URL" or the list, then "Use this repository" (labels found in the code)
- **Needs:** a GitHub App installation or a public GitHub repository URL; a cloud sandbox may not start until the deployment gate in the plan is switched on

## S66.02 Branch picker.

- **Expected:** The user chooses the git branch a coding session starts from or works on.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Earlier check in the running app:** UI_ONLY: E055 [UI_ONLY; coding home and repository form]: AGI Code opens cloud isolated task composer, repository picker, branch field, approvals/model controls. No repository connected and no coding runtime executed; cannot infer execution works from shell.
- **Where to find it:** Code > new session composer > "Select repository" > "Branch" field, or "Change the branch" > "Use this branch" (labels found in the code)
- **Needs:** a repository already chosen (see S66.01)

## S66.04 Local/cloud execution selector.

- **Expected:** Before starting, the user chooses whether the coding session runs locally or in a cloud sandbox.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > new session composer > environment chip > "Local" or "Cloud" (labels found in the code)
- **Needs:** a Desktop folder for the Local option; a signed-in account for Cloud

## S66.05 Coding-session list.

- **Expected:** The user sees a list of their coding sessions and can open one.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > left list "Cloud sessions" (sessions group) > click a session title (some labels not found in the code; trust the screen)
- **Needs:** at least one earlier cloud session (empty state shows "No cloud sessions yet.")

## S66.06 Coding-session title.

- **Expected:** Each coding session shows a readable title, and the user can rename it where the surface offers renaming.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > open a session > "Session actions" icon menu > "Rename" > type title > "Rename the session" (labels found in the code)
- **Needs:** a cloud session you can open

## S66.07 Session status.

- **Expected:** Each coding session shows whether it is running, waiting for approval, idle, failed or closed.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > left list ("Cloud sessions") > group headings "Running", "Ready", "Idle", and the "Open" badge; closed sessions show the banner "This session is closed." (labels found in the code)
- **Needs:** sessions in different states (a running one is hard to set up on demand)

## S66.15 Integrated terminal.

- **Expected:** The user runs shell commands in a terminal attached to the coding session and sees their output.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > open a cloud session > "Changes" panel > "Terminal" section > "Command" field > "Run" (labels found in the code)
- **Needs:** a cloud session with its environment running

## S66.17 Command-history view.

- **Expected:** The user can review the commands run in the session with their output and exit status.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > open a cloud session > "Changes" panel > "Terminal" section (list of commands) and the "Show exit codes" toggle (labels found in the code)
- **Needs:** a session where commands have already run

## S66.18 Diff viewer.

- **Expected:** The user views a line-level diff of the changes the agent made.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > open a cloud session > "Changes" panel > click a changed file (labels found in the code)
- **Needs:** a session where the agent changed files

## S66.19 File-change summary.

- **Expected:** The user sees a summary of which files the session created, modified or deleted.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > open a cloud session > "Changes" panel (heading "Changes", count "N added, M removed", then a row per file with its state) (labels found in the code)
- **Needs:** a session where files were created, modified and deleted

## S66.25 Edit/agent mode.

- **Expected:** The user chooses a mode in which the agent may edit files and run tools on its own (edit/agent mode) versus asking first.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > new session or open session > composer "Mode" control (the approval control, labelled "Approval mode") > choose one of "Ask before every action", "Run read-only actions without asking", "Run actions without asking" or "Plan" (labels found in the code)
- **Needs:** none for reading the options; a running session is needed to see the effect

## S66.26 Permission-mode control.

- **Expected:** The user sets how much the agent must ask before acting (ask every time / auto-approve safe / autonomous), and the running session honours it.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Earlier check in the running app:** UI_ONLY: E056 [UI_ONLY; Approval and network mode controls; runtime enforcement not exercised]: Isolated, Trusted hosts and Full internet choices visible. Kept Isolated; no security setting changed and no network isolation enforcement claim.
- **Where to find it:** Code > composer "Approval mode" control > "Ask before every action" / "Run read-only actions without asking" / "Run actions without asking"; network choice "Isolated", "Trusted hosts", "Full internet" in the environment settings (labels found in the code)
- **Needs:** a running cloud or local session; a task that uses tools

## S66.27 Context-usage indicator.

- **Expected:** The workspace shows how much of the model's context window the session has used.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > composer > the small usage ring (button named "Usage") > popover "Context window" (labels found in the code)
- **Needs:** a session with some messages so a context figure exists

## S66.28 Usage/cost indicator.

- **Expected:** The coding surface shows how much plan usage or money the user has spent.
- **Code:** done. Evidence present: apps/web/features/code/components/CodeComposer.tsx:1521; apps/web/lib/hooks/useManagedUsageSummary.ts:73
- **Where to find it:** Code > composer "Usage" button > popover "Plan usage limits" ("Five hour limit", "Weekly, all models", "Weekly, top model"); also the Usage settings page (some labels not found in the code; trust the screen)
- **Needs:** a signed-in account on a paid plan (the popover hides plan usage heading for free plans)

## S66.36 Pull-request panel.

- **Expected:** The workspace shows the session's pull request (open one, see its number/link and state).
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Code > open a cloud session > "Changes" panel > "Create pull request"; then the pull-request area shows status (labels found in the code)
- **Needs:** a repository, a working branch and a GitHub connection; the feature is gated by the deployment (see the plan's switch-on note)

## S66.40 Share session.

- **Expected:** The user shares a coding session with someone else, who can open it.
- **Code:** done. Evidence present: apps/web/features/code/SharedCodeSessionPage.tsx:136; apps/web/lib/services/cloud-code-session-sharing.ts:108
- **Where to find it:** Code > open a cloud session > "Session actions" icon menu > "Share" > dialog "Share session" > "Who can open this session" (Private, Team, Public) > "Done" (labels found in the code)
- **Needs:** a second account in the same workspace for Team, or any second signed-in account for Public
