---
id: "PLAN-cli-005"
type: "test-plan"
title: "CLI · 5. Application shell and navigation components"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "5"
---
# CLI · 5. Application shell and navigation components

19 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S5.01 Application header.

- **Expected:** A persistent top header shows where the user is (brand/conversation title) and the primary actions for the current view.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:2620; apps/cli/src/tui/tui_app.rs:2014
- **Where to find it:** Run agi in a terminal, then look at the top two rows of the screen (labels found in the code)

## S5.07 Sidebar search input.

- **Expected:** The navigation sidebar has a search entry that filters or searches conversations.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4323
- **Where to find it:** not found in the code. The terminal app has no navigation sidebar and no search box in the shell. Closest found: /history search <text> filters the Sessions list to entries containing the text (apps/cli/src/tui/tui_app.rs). Searched apps/cli/src for sidebar, search and recent wording.

## S5.08 New-chat action.

- **Expected:** A persistent New chat action starts a fresh conversation from anywhere in the shell.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5840; apps/cli/src/tui/tui_app.rs:5842
- **Where to find it:** /new (type it at the prompt and press Enter) (labels found in the code)

## S5.10 Recent-item section.

- **Expected:** Navigation shows a list of recent conversations that open on selection.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3545 (quoted code not found in the file now); apps/cli/src/tui/widgets/session_picker.rs:1
- **Where to find it:** /resume (type it at the prompt and press Enter) (labels found in the code)
- **Needs:** an earlier saved conversation in the same folder

## S5.12 Date-grouped recents.

- **Expected:** Recent conversations are grouped by date buckets (Today, Yesterday, This week, Older).
- **Code:** done. Evidence moved: apps/cli/src/sessions.rs:1180; apps/cli/src/lib.rs:3864 (quoted code not found in the file now)
- **Where to find it:** agi session list (run in Terminal, outside agi) (labels found in the code)
- **Needs:** saved conversations from several days; a date heading only appears for chats older than a week

## S5.13 Conversation row.

- **Expected:** Each conversation row shows its title, indicates the active one, and opens the conversation.
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/session_picker.rs:70; apps/cli/src/tui/tui_app.rs:6006
- **Where to find it:** /resume (type it at the prompt and press Enter) (labels found in the code)
- **Needs:** at least one saved conversation in this folder

## S5.14 Project row.

- **Expected:** Navigation shows project rows that open the project (and expose its actions).
- **Code:** done. Evidence present: apps/cli/src/lib.rs:7762; apps/cli/src/lib.rs:3673
- **Where to find it:** not found in the code. The terminal app shows no project rows. Only shell commands were found: agi projects list (prints No projects in your AGI account. when empty, apps/cli/src/lib.rs) and agi -C <folder> to start a session in a folder. No project actions were found.

## S5.15 Task row.

- **Expected:** Background work/tasks appear as rows marked as tasks (distinct from chats) with their state, and open on selection.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7551; apps/cli/src/repl/registry.rs:484
- **Where to find it:** /tasks (type it at the prompt and press Enter) (labels found in the code)
- **Needs:** a running or finished background task

## S5.17 Running-task indicator.

- **Expected:** Navigation marks items whose task or response is still running, visually and for screen readers.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3017; apps/cli/src/tui/tui_app.rs:3023
- **Where to find it:** Send a prompt in agi, then look at the spinner line above the input and the header second row (labels found in the code)

## S5.18 Needs-input indicator.

- **Expected:** Navigation marks items that are blocked waiting for the user (approval or input).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:3013; apps/cli/src/tui/tui_app.rs:8305
- **Where to find it:** Shift+Tab to a permission mode that asks before tools, then send a prompt that uses a tool (labels found in the code)
- **Needs:** a permission mode that asks before tools run

## S5.20 Item overflow menu.

- **Expected:** Each row has an overflow (⋯) menu with its actions (share, rename, pin, archive, move, delete).
- **Code:** done. Evidence present: apps/cli/src/tui/widgets/session_picker.rs:100
- **Where to find it:** not found in the code. No overflow menu was found. The /resume Sessions list has only Enter (resume) and r (rename). No /pin, /archive, /move, /delete or /share command was found in apps/cli/src/tui/tui_app.rs, apps/cli/src/command_registry.rs or apps/cli/src/claude_parity.rs. /rename and /fork exist as typed commands.

## S5.21 Inline rename field.

- **Expected:** A row can be renamed in place (inline field, Enter to save, Escape to cancel) and the new title persists.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6026; apps/cli/src/tui/tui_app.rs:6027
- **Where to find it:** /resume, then press r on a row (Sessions list) (labels found in the code)
- **Needs:** a saved conversation in this folder

## S5.26 Global command palette.

- **Expected:** A global command palette (keyboard-invoked) searches and runs app commands and destinations.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:4038; apps/cli/src/tui/widgets/command_popup.rs:1
- **Where to find it:** / (press / on an empty prompt line to open the Commands list) (labels found in the code)

## S5.27 Keyboard-shortcut help.

- **Expected:** A keyboard-shortcut help view lists the available shortcuts and is reachable from the app.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6704; apps/cli/src/keybindings.rs:157
- **Where to find it:** /keybindings (or /keys), and /help (labels found in the code)

## S5.29 User/profile menu.

- **Expected:** A user/profile menu shows who is signed in and offers account actions (settings, plan, sign out).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5792
- **Where to find it:** not found in the code. No profile menu was found. /status prints Account: signed in, <tier> plan, or not signed in (agi login) (apps/cli/src/tui/tui_app.rs). Sign-out is the typed /logout. No settings or plan menu was found.

## S5.30 Help menu.

- **Expected:** A help menu gathers help centre, support contact, feedback and shortcuts in one place.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3531 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:5987
- **Where to find it:** /help (also /h or /?) (labels found in the code)

## S5.31 Upgrade entry.

- **Expected:** A visible Upgrade entry in the shell takes an eligible user into the plan upgrade flow.
- **Code:** done. Evidence present: apps/cli/src/claude_parity.rs:789
- **Where to find it:** /upgrade (type it at the prompt and press Enter) (labels found in the code)
- **Needs:** a browser on this computer; eligibility was not checked in the code

## S5.32 Connection-status indicator.

- **Expected:** A status indicator shows whether the app is connected to its backend/runtime and offers reconnect when not.
- **Code:** done. Evidence present: apps/cli/src/cloud/client.rs:1143; apps/cli/src/repl/slash_commands.rs:285; apps/cli/src/tui/tui_app.rs:7767
- **Where to find it:** /status (in a Managed Cloud session) (labels found in the code)
- **Needs:** a Managed Cloud session and a way to turn the network off

## S5.34 Release/update indicator.

- **Expected:** The app tells the user when a new release is available (or just installed) and how to get it.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:4615 (quoted code not found in the file now)
- **Where to find it:** agi update --check (run in Terminal, outside agi); the startup notice appears on its own when a newer release is found (labels found in the code)
- **Needs:** an older build than the published one, an internet connection, and a privacy mode other than Local
