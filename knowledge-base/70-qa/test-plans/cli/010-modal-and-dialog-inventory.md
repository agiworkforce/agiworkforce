---
id: "PLAN-cli-010"
type: "test-plan"
title: "CLI · 10. Modal and dialog inventory"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "10"
---
# CLI · 10. Modal and dialog inventory

24 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S10.01 Create Project.

- **Expected:** A create-project dialog (or command) asks for a name and creates the project in the account.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3787; apps/cli/src/cloud/mod.rs:442
- **Where to find it:** Terminal: agi projects create <name> (labels found in the code)
- **Needs:** a signed-in account

## S10.02 Rename conversation.

- **Expected:** The user opens rename on a conversation, edits the title in a field or prompt, and the new title is saved.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6027; apps/cli/src/tui/tui_app.rs:6026
- **Where to find it:** Chat prompt: /rename <id> <new title> (labels found in the code)
- **Needs:** a saved conversation

## S10.04 Duplicate resource.

- **Expected:** A duplicate action creates an independent copy of a conversation or project and says where the copy is.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6014; apps/cli/src/tui/tui_app.rs:6015
- **Where to find it:** Chat prompt: /branch [name] (or /fork) (labels found in the code)
- **Needs:** a conversation with messages and session saving turned on

## S10.05 Archive confirmation.

- **Expected:** Archiving asks to confirm, or confirms afterwards with a way to undo, and says where archived items can be found.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:5769; apps/cli/src/lib.rs:5766
- **Where to find it:** Terminal: agi session archive <session id> (labels found in the code)
- **Needs:** a test session

## S10.06 Delete confirmation.

- **Expected:** Deleting asks for confirmation that names the item before anything is removed.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1963; apps/cli/src/lib.rs:5792
- **Where to find it:** Terminal: agi session delete <session id> (labels found in the code)
- **Needs:** a throwaway test session

## S10.07 Permanent-delete confirmation.

- **Expected:** An irreversible delete says plainly that it cannot be undone and needs an explicit second confirmation.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:5802; apps/cli/src/lib.rs:5792
- **Where to find it:** Terminal: agi session delete <session id> (labels found in the code)
- **Needs:** a throwaway test session

## S10.10 Share artifact.

- **Expected:** An artifact share dialog publishes it to a link, lets the user copy it and choose who can open it, and can take it down.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:2398 (quoted code not found in the file now); apps/cli/src/lib.rs:3888
- **Where to find it:** Terminal: agi artifacts publish <id> --audience workspace (labels found in the code)
- **Needs:** a signed-in account with a generated artifact

## S10.11 Publish generated application.

- **Expected:** A publish dialog puts a generated app or page on a live URL and hands back the link.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1399; apps/cli/src/cloud/artifacts.rs:451
- **Where to find it:** Terminal: agi artifacts publish <id> (labels found in the code)
- **Needs:** a signed-in account with a generated page or app

## S10.17 Upload from device.

- **Expected:** Choosing upload opens the device file chooser and the picked files attach to the message.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6215; apps/cli/src/tui/tui_app.rs:3278; apps/cli/src/claude_parity.rs:223; apps/cli/src/claude_parity.rs:395
- **Where to find it:** Chat prompt: /attach, then /attach <file> (labels found in the code)
- **Needs:** a test image or PDF file on this computer

## S10.18 Connect external account.

- **Expected:** A connect dialog starts the service's real authorization (OAuth or key) and ends with the account connected.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2126; apps/cli/src/lib.rs:5096
- **Where to find it:** Terminal: agi mcp add <name> --url <server address>, then agi mcp login <name> (labels found in the code)
- **Needs:** a remote MCP server that supports OAuth, and an account on that service

## S10.19 Reauthorize connection.

- **Expected:** An expired connection offers a reconnect dialog that re-runs authorization and keeps its settings.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2126; apps/cli/src/lib.rs:5359
- **Where to find it:** Terminal: agi mcp login <name> (or /mcp restart in chat) (labels found in the code)
- **Needs:** a remote MCP server whose login has expired

## S10.20 Select among connected accounts.

- **Expected:** When a service has several connected accounts, a dialog lets the user pick which one to use or make default.
- **Code:** done. Evidence none: the ledger gives no code location
- **Where to find it:** not found in the code. Searched apps/cli for default account, primary account, connected account and pick an account; no picker was found. agi connectors lists connectors but no selection was found.
- **Needs:** a service with two or more connected accounts

## S10.21 Install Plugin.

- **Expected:** An install dialog shows the plugin and installs it into the account or workspace.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:2017; apps/cli/src/lib.rs:3655 (quoted code not found in the file now); apps/cli/src/lib.rs:7642
- **Where to find it:** Terminal: agi plugin install <local path or git URL> (labels found in the code)
- **Needs:** a test plugin folder or git URL

## S10.23 Update Plugin.

- **Expected:** An update dialog offers a newer plugin version, shows what changes, and applies it.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2340; apps/cli/src/lib.rs:7654
- **Where to find it:** Terminal: agi plugin update <name> (labels found in the code)
- **Needs:** a plugin installed from git that has a newer commit

## S10.24 Skill import.

- **Expected:** An import dialog takes a skill file or package and adds a usable skill.
- **Code:** done. Evidence present: apps/cli/src/skills.rs:1498
- **Where to find it:** Chat prompt: /skills import <path to SKILL.md or its folder> (labels found in the code)
- **Needs:** a skill folder with a SKILL.md file

## S10.27 Context-limit warning.

- **Expected:** As a conversation nears or passes the model's context limit, the user gets a clear warning with what to do (trim, compact, new chat).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:8682
- **Where to find it:** Chat, in a long conversation that nears the context limit (labels found in the code)
- **Needs:** a long conversation near the model's context limit

## S10.28 Usage-limit notice.

- **Expected:** When a usage limit is reached, the user sees which limit, when it resets, and what they can do.
- **Code:** done. Evidence present: apps/cli/src/errors.rs:687; apps/cli/src/models/streaming.rs:280
- **Where to find it:** Chat: send a message after the account reaches a usage limit (labels found in the code)
- **Needs:** an account at a usage limit

## S10.37 Folder-access permission.

- **Expected:** Before the assistant reads or writes a local folder, the user is asked to grant access to that folder.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:7945; apps/cli/src/features/exec/tools/mod.rs:879; apps/cli/src/features/exec/tools/mod.rs:1965
- **Where to find it:** Terminal: run agi in a new folder that is not trusted yet (labels found in the code)
- **Needs:** a new folder that has not been trusted

## S10.38 Tool-action approval.

- **Expected:** When a tool action needs approval, a prompt shows the action and the user approves or denies that one call.
- **Code:** done. Evidence moved: apps/cli/src/tui/widgets/approval_overlay.rs:81 (quoted code not found in the file now); apps/cli/src/tui/tui_app.rs:1596
- **Where to find it:** Chat: ask for a tool action, such as running a shell command (labels found in the code)
- **Needs:** a test folder in a trusted workspace

## S10.42 Edit-conflict resolution.

- **Expected:** When the same item was changed elsewhere, the user sees both versions and chooses which to keep (or merges).
- **Code:** done. Evidence moved: apps/cli/src/sync.rs:169 (quoted code not found in the file now)
- **Where to find it:** not found in the code. Only a warning was found in apps/cli/src/cloud/mod.rs ('cloud sync has unresolved conflicts', pointing to /export). No side-by-side chooser or merge dialog was found.
- **Needs:** a cloud conversation changed in two places at once

## S10.43 Export options.

- **Expected:** An export dialog lets the user pick a format and exports the conversation or item to a file.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6037; apps/cli/src/tui/tui_app.rs:6033
- **Where to find it:** Chat prompt: /export markdown <path> or /export json <path> (labels found in the code)
- **Needs:** a conversation with messages and a writable workspace folder

## S10.45 Feedback submission.

- **Expected:** A feedback dialog, reachable product-wide, sends the user's message to the team's feedback store.
- **Code:** done. Evidence present: apps/cli/src/cloud/feedback.rs:65; apps/cli/src/claude_parity.rs:202; apps/cli/src/tui/tui_app.rs:7800
- **Where to find it:** Chat prompt: /feedback <message> (or /bug <message>) (labels found in the code)
- **Needs:** a signed-in account

## S10.46 Diagnostic-sharing consent.

- **Expected:** Before diagnostics or crash reports leave the device, the user is told what is included and chooses (or sets a preference that is honoured).
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5887; apps/cli/src/config.rs:1473
- **Where to find it:** Chat prompt: /config show, then /config set crash-reports true (labels found in the code)

## S10.47 Data-export request.

- **Expected:** A data-export dialog requests a copy of the account's data and delivers it as a download.
- **Code:** done. Evidence present: apps/cli/src/cloud/data_export.rs:45; apps/cli/src/cloud/data_export.rs:52; apps/cli/src/lib.rs:7410
- **Where to find it:** Terminal: agi export-data (labels found in the code)
- **Needs:** a signed-in account and time for the export to finish
