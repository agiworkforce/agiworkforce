---
id: "PLAN-desktop-066"
type: "test-plan"
title: "Desktop · 66. Coding-workspace frontend"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "desktop"
area: "66"
---
# Desktop · 66. Coding-workspace frontend

20 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/desktop/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S66.01 Repository picker.

- **Expected:** The user chooses which repository or folder a coding session works on before it starts.
- **Code:** done. Evidence present: apps/web/features/code/components/CodeComposer.tsx:431; apps/desktop/electron/runtime/dispatcher.ts:2312
- **Where to find it:** Sidebar > Code > New > folder chip (local folder menu, "Change the folder") (labels found in the code)
- **Needs:** the Desktop app with at least one local folder added

## S66.02 Branch picker.

- **Expected:** The user chooses the git branch a coding session starts from or works on.
- **Code:** done. Evidence present: apps/web/features/code/components/CodeComposer.tsx:1182; apps/web/features/code/components/CodeComposer.tsx:2088; apps/desktop/electron/runtime/dispatcher.ts:3066; apps/desktop/electron/runtime/gitService.ts:712
- **Where to find it:** Sidebar > Code > New > branch chip under the folder chip ("Change the branch") (labels found in the code)
- **Needs:** a local git folder with more than one branch

## S66.04 Local/cloud execution selector.

- **Expected:** Before starting, the user chooses whether the coding session runs locally or in a cloud sandbox.
- **Code:** partial. Evidence present: apps/web/lib/e2b/gate.ts:16
- **Known to be unfinished:** switch-on: set AGI_E2B_EXECUTION=1 and E2B_API_KEY in Vercel Production and redeploy (read by e2bProvisioningReady, apps/web/lib/e2b/gate.ts:16-30; the sandbox rate card is already priceable, compute-metering.ts:73; AGI_MANAGED_COMPUTE_PRIVATE_BETA is on when unset, do not set it to 0); then live-check the feature in /code
- **Where to find it:** Sidebar > Code > New > environment selector ("Local" or "Cloud") (labels found in the code)
- **Needs:** a paid account for the Cloud option

## S66.05 Coding-session list.

- **Expected:** The user sees a list of their coding sessions and can open one.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionsSection.tsx:419; apps/desktop/electron/runtime/dispatcher.ts:2695; apps/desktop/electron/runtime/developerSessionService.ts:885 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Code > Your computer (session list) (labels found in the code)
- **Needs:** the Desktop app with a folder allowed to run commands

## S66.06 Coding-session title.

- **Expected:** Each coding session shows a readable title, and the user can rename it where the surface offers renaming.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:177 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2723
- **Where to find it:** Sidebar > Code > Your computer > session row > More actions > Rename (labels found in the code)
- **Needs:** a Desktop app session

## S66.07 Session status.

- **Expected:** Each coding session shows whether it is running, waiting for approval, idle, failed or closed.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionsSection.tsx:100 (quoted code not found in the file now); apps/web/features/code/local-code.ts:381; apps/web/features/code/components/LocalSessionsSection.tsx:124 (quoted code not found in the file now)
- **Where to find it:** Sidebar > Code > Your computer (status words on each session row) (labels found in the code)
- **Needs:** a Desktop app session with a task that asks for approval

## S66.11 Code editor.

- **Expected:** The user can open and edit a source file inside the coding surface.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalChangesPanel.tsx:97; apps/web/features/code/components/LocalFileEditor.tsx:105; apps/web/features/code/components/LocalFileEditor.tsx:52 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:2343
- **Where to find it:** Sidebar > Code > Your computer > session > Files > open a file > Edit > Save (labels found in the code)
- **Needs:** a Desktop app session with a text file in its folder

## S66.15 Integrated terminal.

- **Expected:** The user runs shell commands in a terminal attached to the coding session and sees their output.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalChangesPanel.tsx:240 (quoted code not found in the file now); apps/web/features/code/components/LocalTerminal.tsx:102; apps/desktop/electron/runtime/dispatcher.ts:2378
- **Where to find it:** Code > local session > Terminal (also Session actions > Open in > Terminal) (labels found in the code)
- **Needs:** a Desktop app session with a local folder

## S66.17 Command-history view.

- **Expected:** The user can review the commands run in the session with their output and exit status.
- **Code:** done. Evidence present: apps/web/features/code/components/LocalTerminal.tsx:202; apps/web/features/code/components/LocalTerminal.tsx:215; apps/web/features/code/components/LocalTerminal.tsx:102
- **Where to find it:** Code > local session > Terminal (empty text "No commands have run in this session.") (labels found in the code)
- **Needs:** a Desktop app session with a local folder

## S66.18 Diff viewer.

- **Expected:** The user views a line-level diff of the changes the agent made.
- **Code:** done. Evidence present: apps/web/features/code/components/LocalChangesPanel.tsx:120; apps/desktop/electron/runtime/dispatcher.ts:3101; apps/desktop/electron/runtime/gitService.ts:575
- **Where to find it:** Code > local session > Changes (the Changes panel, then pick a changed file) (labels found in the code)
- **Needs:** a git folder with a changed file

## S66.19 File-change summary.

- **Expected:** The user sees a summary of which files the session created, modified or deleted.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalChangesPanel.tsx:208 (quoted code not found in the file now); apps/web/features/code/components/LocalChangesPanel.tsx:54; apps/desktop/electron/runtime/gitService.ts:575
- **Where to find it:** Code > local session > Changes (file list with commit choices) (labels found in the code)
- **Needs:** a git folder with several changed files

## S66.24 Plan mode.

- **Expected:** The user switches the agent into a plan mode where it proposes a plan and makes no edits until approved.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:83 (quoted code not found in the file now); apps/web/features/code/local-code.ts:143 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:231 (quoted code not found in the file now); apps/cli/src/agent/chat.rs:2361
- **Where to find it:** Code > local session > the Permissions chip > Plan (cloud: Approval mode > Mode > Plan) (labels found in the code)
- **Needs:** a Desktop app session with a local folder

## S66.25 Edit/agent mode.

- **Expected:** The user chooses a mode in which the agent may edit files and run tools on its own (edit/agent mode) versus asking first.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:111 (quoted code not found in the file now); apps/web/features/code/local-code.ts:145 (quoted code not found in the file now); apps/cli/src/app_server/developer_host.rs:7742
- **Where to find it:** Code > local session > the Permissions chip > Auto (or Ask) (labels found in the code)
- **Needs:** a Desktop app session with a local folder

## S66.26 Permission-mode control.

- **Expected:** The user sets how much the agent must ask before acting (ask every time / auto-approve safe / autonomous), and the running session honours it.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:234 (quoted code not found in the file now); apps/desktop/electron/runtime/dispatcher.ts:1055 (quoted code not found in the file now); apps/cli/src/app_server/developer_host.rs:7724
- **Where to find it:** Code > local session > Permissions chip (Ask / Auto / Plan / Bypass permissions); cloud: Approval mode chip (labels found in the code)
- **Needs:** a Desktop app session with a local folder

## S66.27 Context-usage indicator.

- **Expected:** The workspace shows how much of the model's context window the session has used.
- **Code:** done. Evidence moved: apps/web/features/code/components/LocalSessionPanel.tsx:1885; apps/web/features/code/hooks/use-local-session.ts:212 (quoted code not found in the file now); apps/desktop/electron/runtime/developerSessionService.ts:1091; apps/cli/src/app_server/developer_host.rs:4820
- **Where to find it:** Code > composer > Usage ring button (popover shows "Context window") (labels found in the code)
- **Needs:** a signed-in account with an open session

## S66.28 Usage/cost indicator.

- **Expected:** The coding surface shows how much plan usage or money the user has spent.
- **Code:** done. Evidence present: apps/web/features/code/components/CodeComposer.tsx:1521; apps/web/lib/hooks/useManagedUsageSummary.ts:73
- **Where to find it:** Code > composer > Usage ring button > "Plan usage limits" (some labels not found in the code; trust the screen)
- **Needs:** a signed-in account

## S66.36 Pull-request panel.

- **Expected:** The workspace shows the session's pull request (open one, see its number/link and state).
- **Code:** done. Evidence present: apps/web/features/code/components/LocalPullRequest.tsx:150; apps/web/features/code/local-code.ts:404; apps/web/features/code/services/local-pull-request-api.ts:9
- **Where to find it:** Code > local session > "Push and open a pull request" (on a branch other than the default) (labels found in the code)
- **Needs:** a GitHub-connected repository, a non-default branch, and a linked GitHub account

## S66.38 Test-results panel.

- **Expected:** The workspace shows the results of test runs (pass/fail, counts, failing output).
- **Code:** done. Evidence present: apps/web/features/code/components/LocalSessionPanel.tsx:1135; apps/web/features/code/components/LocalSessionPanel.tsx:1704; apps/desktop/electron/runtime/dispatcher.ts:2378
- **Where to find it:** Code > local session > Run tests (results under "Test output") (labels found in the code)
- **Needs:** a Desktop app session in a folder with a test command

## S66.40 Share session.

- **Expected:** The user shares a coding session with someone else, who can open it.
- **Code:** done. Evidence present: docs/decisions/2026-09-27-founder-decisions.md:334; apps/web/features/code/components/CodeSessionMenu.tsx:133
- **Where to find it:** Code > session > Session actions > Share (dialog "Share session") (labels found in the code)
- **Needs:** a second account

## S66.41 Continue in another client.

- **Expected:** The user moves an ongoing coding session to another client (terminal, editor, desktop, phone) and continues it there.
- **Code:** done. Evidence present: apps/desktop/electron/runtime/dispatcher.ts:2659; apps/web/features/desktop-host/components/RemoteControlSection.tsx:67
- **Where to find it:** Code > session > Session actions > Open in > Desktop app (or Open in > Terminal) (some labels not found in the code; trust the screen)
- **Needs:** a paired desktop app signed into the same account
