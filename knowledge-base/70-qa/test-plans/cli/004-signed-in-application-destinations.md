---
id: "PLAN-cli-004"
type: "test-plan"
title: "CLI · 4. Signed-in application destinations"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "4"
---
# CLI · 4. Signed-in application destinations

22 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S4.01 New-chat home.

- **Expected:** Signed-in user lands on (or opens) an empty new-chat screen with a ready composer from which a new conversation starts.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:1447 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:5840
- **Where to find it:** agi (opens the app after sign-in), then type /new (labels found in the code)
- **Needs:** a signed-in account

## S4.02 Existing conversation.

- **Expected:** Opening a past conversation (from the list or a link) shows its transcript and lets the user continue it.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6002; apps/cli/src/tui/tui_app.rs:4345
- **Where to find it:** agi, then type /resume (or /sessions) and press Enter (labels found in the code)
- **Needs:** a signed-in account with at least one past conversation

## S4.03 Conversation search.

- **Expected:** A search destination where the user types a keyword, gets past conversations matching titles or message text, and opens one.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:260; apps/cli/src/lib.rs:7851; apps/cli/src/sessions.rs:918
- **Where to find it:** agi --search "<keyword>" (from a terminal), or in the app type /sessions search <keyword> (labels found in the code)
- **Needs:** a signed-in account with past conversations

## S4.04 Archived conversations.

- **Expected:** A destination lists the user's archived conversations and lets them open, restore or delete them.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:5588
- **Where to find it:** agi session list --archived (terminal); restore with agi session unarchive <id>; delete with agi session delete <id> (labels found in the code)
- **Needs:** a signed-in account with an archived conversation

## S4.06 Projects index.

- **Expected:** A Projects destination lists the user's projects and lets them open or create one.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1288; apps/cli/src/lib.rs:3673
- **Where to find it:** agi projects list (terminal); create with agi projects create <name> (labels found in the code)
- **Needs:** a signed-in account

## S4.07 Project overview.

- **Expected:** Opening a project shows its home: name, description/instructions summary, and entry points to its chats and files.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3687; apps/cli/src/cloud/mod.rs:525
- **Where to find it:** agi projects show <project name or id> (terminal) (labels found in the code)
- **Needs:** a signed-in account with a project

## S4.10 Project instructions.

- **Expected:** A place to view and edit a project's instructions, which then apply to chats in that project.
- **Code:** done. Evidence present: apps/cli/src/repl/registry.rs:1951; apps/cli/src/memory.rs:30; apps/cli/src/tui/tui_app.rs:6330
- **Where to find it:** agi projects edit <project name or id> --instructions "<text>" (terminal); view with agi projects show <project> (labels found in the code)
- **Needs:** a signed-in account with a project

## S4.12 Project Memory.

- **Expected:** A project memory view shows what has been remembered for that project, with scope controls, separately from account memory.
- **Code:** done. Evidence present: apps/cli/src/repl/registry.rs:1951; apps/cli/src/memory.rs:230; apps/cli/src/tui/tui_app.rs:6330
- **Where to find it:** agi memory add --project "<text>" (terminal); list account memories with agi memory list (labels found in the code)
- **Needs:** a signed-in account with a project

## S4.17 Scheduled-task manager.

- **Expected:** A scheduled-task manager lists the user's schedules with cadence/status and lets them create, edit, pause/resume, run now and delete.
- **Code:** done. Evidence present: apps/cli/src/schedules.rs:302; apps/cli/src/schedules.rs:316; apps/cli/src/schedules.rs:330; apps/cli/src/lib.rs:4436
- **Where to find it:** agi schedules list (terminal); create with agi schedules create, change with agi schedules edit, pause/resume/run/delete with the matching subcommands (labels found in the code)
- **Needs:** a signed-in account

## S4.18 Routine details.

- **Expected:** Opening one routine/schedule shows its configuration (prompt, cadence, next run) and its run history.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1592; apps/cli/src/lib.rs:4502
- **Where to find it:** agi schedules runs <id or name> (terminal) (labels found in the code)
- **Needs:** a signed-in account with a schedule that has run

## S4.19 Coding-session home.

- **Expected:** A coding home lists the user's coding sessions and starts a new one on a repository or runtime.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:1447 (quoted code not found in the file now); apps/cli/src/lib.rs:8321; apps/cli/src/tui/tui_app.rs:6002
- **Where to find it:** agi code list (terminal); start one with agi code start "<task>" inside a GitHub checkout (labels found in the code)
- **Needs:** a signed-in account and a GitHub checkout

## S4.20 Coding-session workspace.

- **Expected:** A coding-session workspace shows the session transcript, file changes/diffs and a composer to steer the next turn.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:1447 (quoted code not found in the file now); apps/cli/src/lib.rs:8321
- **Where to find it:** agi code show <session id> (terminal); open in browser with agi code open <session id> (labels found in the code)
- **Needs:** a signed-in account with a cloud Code session

## S4.23 Library.

- **Expected:** A Library destination lists everything the account produced or uploaded (files, images, videos, documents, artifacts) with filters and open/download actions.
- **Code:** done. Evidence present: apps/cli/src/cloud/library.rs:87; apps/cli/src/lib.rs:7296
- **Where to find it:** agi library (terminal); filter with agi library --kind image and agi library --search <text> (labels found in the code)
- **Needs:** a signed-in account with library items

## S4.25 Artifact gallery.

- **Expected:** An artifact gallery lists the user's generated artifacts and opens any of them.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1360; apps/cli/src/lib.rs:3861; apps/cli/src/tui/tui_app.rs:5615
- **Where to find it:** agi artifacts list (terminal); also the in-app /artifacts (labels found in the code)
- **Needs:** a signed-in account with artifacts

## S4.27 Image studio.

- **Expected:** A dedicated image studio where the user writes a prompt, picks style/size options, generates images and sees results/history in one place.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:938 (quoted code not found in the file now); apps/cli/src/lib.rs:3467; apps/cli/src/tui/tui_app.rs:5576
- **Where to find it:** In the app, type /image <prompt> (flags such as --aspect 16:9 come before the prompt); also agi image "<prompt>" in a terminal (labels found in the code)
- **Needs:** a signed-in paid or allowed account

## S4.33 Custom-assistant manager.

- **Expected:** A signed-in destination lists the user's custom assistants (GPT/Gem-style) and lets them open, create, edit and delete them.
- **Code:** done. Evidence present: apps/cli/src/agents.rs:635; apps/cli/src/agents.rs:1147; apps/cli/src/agents.rs:1165; apps/cli/src/agents.rs:1188
- **Where to find it:** In the app, type /agents (then /agents show <name>, /agents new <name>, /agents delete <name> --yes) (labels found in the code)

## S4.35 Skills manager.

- **Expected:** A skills manager lists installed and available skills and lets the user install, enable/disable, author and remove them.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:6199; apps/cli/src/tui/tui_app.rs:6540; apps/cli/src/tui/tui_app.rs:731 (quoted code not found in the file now)
- **Where to find it:** In the app, type /skills (list), /skills import <path>, /skills-toggle; author with /create-skill (labels found in the code)
- **Needs:** a folder with a SKILL.md file to import

## S4.36 Plugins manager.

- **Expected:** A plugins manager lists installed and available plugins and lets the user install, configure, update and remove them.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:7645; apps/cli/src/tui/tui_app.rs:6292
- **Where to find it:** In the app, type /plugins; also agi plugin list and agi marketplace browse in a terminal (labels found in the code)
- **Needs:** a signed-in account

## S4.38 Model catalog.

- **Expected:** A model catalog lists the models the user can reach with capabilities/context/price and lets them pick one or set a default.
- **Code:** done. Evidence present: apps/cli/src/repl/slash_commands.rs:214; apps/cli/src/provider.rs:184; apps/cli/src/lib.rs:6764
- **Where to find it:** In the app, type /models (list) or /model (picker); in a terminal run agi models list and agi models set <model> (labels found in the code)
- **Needs:** a signed-in account

## S4.39 Usage dashboard.

- **Expected:** Judged by the account's plan. Paid plan: the usage destination shows each plan usage window as the percentage used with its reset time, plus recent usage history; purchased and bonus credits appear only as their own balance, and plan usage is never shown in credits or as an allowance (D-2026-12-01-09). Free plan: the usage screen or widget shows only the Upgrade action (or the paid-plan waitlist while checkout is closed), with no meters, balances, allowances or limit lines (R-05, D-2026-12-02-06); a limit notice still names when usage resets (D-2026-12-01-06). A Free build that sells nothing (Mobile v1) is judged against audit/decisions/open-questions.md item 14 once the founder settles it.
- **Code:** partial. Evidence moved: apps/cli/src/lib.rs:4049 (quoted code not found in the file now); apps/cli/src/usage_summary.rs:398
- **Known to be unfinished:** CLI-FREE-ACCOUNT-CREDIT-METERS-01: `agi usage` shows a Free account the 5-hour, weekly and monthly meters, purchased credits and an Add credits link; the Free branch should show only the Upgrade action (or the waitlist while checkout is closed) and the reset time on a limit notice. Paid accounts unchanged. Seen on the 0.0.11 release build, 2026-12-05 (S72.18 cli partial).
- **Where to find it:** In the app, type /usage; in a terminal run agi usage and agi plans (labels found in the code)
- **Needs:** a seeded Free account and a seeded paid account; run the steps once with each

## S4.41 Personal settings.

- **Expected:** A personal settings destination lets the signed-in user view and change their own preferences (profile, appearance, personalization, notifications) and saves them.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5887; apps/cli/src/repl/registry.rs:2304
- **Where to find it:** In the app, type /personalize, /config, or /memories (labels found in the code)
- **Needs:** a signed-in account

## S4.44 Help and feedback.

- **Expected:** A help-and-feedback destination links to help/docs/status and lets the user send product feedback or a bug report from inside the product.
- **Code:** done. Evidence present: apps/cli/src/cloud/feedback.rs:65; apps/cli/src/claude_parity.rs:202; apps/cli/src/tui/tui_app.rs:7800
- **Where to find it:** In the app, type /help; to send feedback type /feedback <text> or /bug <text> (labels found in the code)
- **Needs:** a signed-in account and network access
