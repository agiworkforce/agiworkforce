---
id: "PLAN-chrome-009"
type: "test-plan"
title: "Chrome · 9. Compound interface components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "chrome"
area: "9"
---
# Chrome · 9. Compound interface components

16 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/chrome/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S9.01 Searchable resource picker.

- **Expected:** A picker lists selectable resources (files, projects, models, skills) and narrows the list as the user types a query.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:14350; apps/extension/src/side_panel.ts:14426; apps/extension/src/side_panel.ts:13209 (quoted code not found in the file now)
- **Where to find it:** Chat composer > type @ > the list under the heading "Projects" (open tabs are listed above it); type part of a project name to narrow the list (labels found in the code)
- **Needs:** a signed-in account with at least one project

## S9.02 Model picker.

- **Expected:** A control lists the available models and switches the conversation to the one the user picks.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:10967; apps/extension/src/side_panel.ts:6045 (quoted code not found in the file now)
- **Where to find it:** Chat, top of the composer > model button showing "AI Assistant" (or the current model name) > "All models (n)" > type in "Search models" > click a model row (labels found in the code)
- **Needs:** a signed-in account (without it the menu shows "Sign in for models")

## S9.06 Project picker.

- **Expected:** The user can pick one of their projects so the chat or task runs in that project.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:11596; apps/extension/src/side_panel.ts:6172 (quoted code not found in the file now); apps/extension/src/side_panel.ts:1300
- **Where to find it:** Recent chats (clock icon in the side panel header) > "More actions" on a chat > "Move to project" > pick a project in the list labelled "Project for this chat" (labels found in the code)
- **Needs:** a signed-in account with at least one project

## S9.10 Permission-scope picker.

- **Expected:** When granting access (an API key, tool approvals or site automation), the user chooses how far the permission reaches: which capabilities, or once versus always.
- **Code:** done. Evidence moved: apps/extension/src/features/options/site-permission-policy.ts:236 (quoted code not found in the file now); apps/extension/src/background.ts:4040 (quoted code not found in the file now); apps/extension/src/options.ts:1324
- **Where to find it:** More (button in the side panel header) > "Extension settings" (opens the Permissions page) > "Browser control" menu with Auto, Ask first, Full access, YOLO (labels found in the code)

## S9.12 Recurrence editor.

- **Expected:** When creating a scheduled task, the user sets how it repeats (once, daily, weekly, monthly or a custom rule) and the schedule runs on that cadence.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:9230 (quoted code not found in the file now); apps/extension/src/features/background/tasks.ts:190; apps/extension/src/side_panel.ts:9303 (quoted code not found in the file now)
- **Where to find it:** More > "Shortcuts" (opens the Shortcuts page) > "Schedules" section > "New schedule" > "Repeat" menu (labels found in the code)

## S9.19 Timeline.

- **Expected:** The steps of a run are shown in time order, each with its state and (where known) how long it took.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/bubbles.ts:1125; apps/extension/src/side_panel.ts:5934
- **Where to find it:** Chat, above an assistant reply that ran several steps: the summary line starting "Working for" or "Worked for" (click it to expand the step list) (labels found in the code)
- **Needs:** a request that runs several steps

## S9.21 Task board.

- **Expected:** Tasks are laid out as a board with a column per status so the user sees and manages work by stage.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** not found in the code. I searched apps/extension for board, kanban and column layouts and found none; the only task view is a list sheet opened from "Tasks".
- **Needs:** live-web

## S9.22 Stepper.

- **Expected:** A multi-step flow shows which step the user is on out of how many (e.g. dots or "Step 2 of 4") and advances or goes back with it.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:5714 (quoted code not found in the file now); apps/extension/src/side_panel.ts:5781 (quoted code not found in the file now); apps/extension/src/side_panel.ts:10147 (quoted code not found in the file now)
- **Where to find it:** Side panel on first open (before the tour is finished) > card "Getting started with AGI" > "Next" > "Let's go" (labels found in the code)
- **Needs:** a profile where the side panel tour is not done

## S9.23 Multi-step setup wizard.

- **Expected:** A guided setup runs as ordered steps that collect the user's choices (name, model, sign-in) and saves them when it finishes.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:8402 (quoted code not found in the file now); apps/extension/src/side_panel.ts:8490 (quoted code not found in the file now); apps/extension/src/side_panel.ts:8565 (quoted code not found in the file now); apps/extension/src/features/cloud-bridge/capabilityDocument.ts:56 (quoted code not found in the file now)
- **Where to find it:** not found in the code. I searched the onboarding and side panel code for an ordered setup flow; the only setup screen is a welcome page with a sign-in button and a start button, with no name or model step.

## S9.28 Source inspector.

- **Expected:** The user can open an answer's sources and see each one's title, origin and the excerpt it contributed, then open it.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/sources.ts:42
- **Where to find it:** Chat, an answer that used web sources: the source chip under the answer (shows a site name, or "$SITE$ +$COUNT$" when there are several) > hover or focus it to open the source card (labels found in the code)
- **Needs:** a question that returns web sources (live web)

## S9.29 Usage meter.

- **Expected:** A meter shows how much of the plan allowance is used (per window) with the reset time, readable by assistive tech.
- **Code:** done. Evidence moved: apps/extension/src/side_panel.ts:678 (quoted code not found in the file now); apps/extension/src/side_panel.ts:688 (quoted code not found in the file now)
- **Where to find it:** More (button in the side panel header) > "Usage" row with a thin bar and a percent (labels found in the code)
- **Needs:** a paid account

## S9.31 Permission summary.

- **Expected:** One view states in plain language what the assistant or a connected app is allowed to do (scopes, autonomy, allowed sites or tools).
- **Code:** done. Evidence moved: apps/extension/src/options.ts:1405; apps/extension/src/features/options/site-permission-policy.ts:330 (quoted code not found in the file now); apps/extension/src/options.ts:1324
- **Where to find it:** More > "Extension settings" (opens the Permissions page) > "Browser access" text, then "Browser control" and the approved-sites list (labels found in the code)

## S9.32 Approval card.

- **Expected:** When an action needs consent, an inline card names the action and offers approve and deny, and the choice resumes or stops the run.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat, an activity summary that needs approval (it opens by itself): click the step row that says "Your approval is required before this tool can run." > "Approve" or "Decline" (labels found in the code)
- **Needs:** a signed-in account and a run that asks for approval

## S9.35 Task-progress card.

- **Expected:** A running task shows a card with its current state and progress (steps done, latest action) that updates while it runs.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** live-web
- **Where to find it:** Chat, the activity summary above the reply that starts "Working for" and shows the step count; it updates while the run is active (labels found in the code)
- **Needs:** a request that runs a multi-step task

## S9.36 Interactive result widget.

- **Expected:** An answer can embed a widget the user operates in place (choices, map, app card), and the choice or state feeds back into the conversation.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/interactiveCards.ts:394; apps/extension/src/side_panel.ts:5813; apps/extension/src/features/side-panel/bubbles.ts:161
- **Where to find it:** Chat, a reply that shows a choice card (clarifying question with choices): pick answers in the card > "Send answers" (labels found in the code)
- **Needs:** a signed-in account and a question that makes AGI show a choice card

## S9.38 Keyboard-command palette.

- **Expected:** A keyboard shortcut opens a searchable list of commands and destinations; typing filters it and Enter runs the choice.
- **Code:** done. Evidence present: apps/extension/src/features/side-panel/commandPalette.ts:116; apps/extension/src/features/side-panel/commandPalette.ts:278; apps/extension/src/side_panel.ts:13635
- **Where to find it:** Side panel, with focus inside it: press Command+K > type in "Search commands and chats" > Enter on a result (labels found in the code)
