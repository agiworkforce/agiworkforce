---
id: "PLAN-cli-085"
type: "test-plan"
title: "CLI · 85. Personalization and data settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "85"
---
# CLI · 85. Personalization and data settings

10 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S85.02 Custom instructions.

- **Expected:** The user can write custom instructions on the surface and they are applied to that surface's chats until changed or switched off.
- **Code:** done. Evidence present: apps/cli/src/compaction.rs:241; apps/cli/src/init.rs:86
- **Where to find it:** Terminal: run "agi init", then open ~/.agiworkforce/instructions.md in a text editor. Account-level custom instructions are not in the CLI: "/personalize show" prints a web link to Settings > General. (labels found in the code)

## S85.03 Communication style.

- **Expected:** The user can choose how the assistant communicates (tone, length, formatting) on the surface and replies follow it.
- **Code:** done. Evidence moved: apps/cli/src/tui/tui_app.rs:3334 (quoted code not found in the file now); apps/cli/src/agent/mod.rs:1828
- **Where to find it:** In an agi session, type "/personalize show", then "/personalize set style concise" (other fields: length, formatting, warmth, enthusiasm, headings, emoji). (labels found in the code)
- **Needs:** a signed-in AGI account (Managed Cloud mode)

## S85.05 Saved Memory.

- **Expected:** The user can see, add, edit and delete saved memories on the surface and turn memory on or off, and saved memories are used in that surface's chats.
- **Code:** done. Evidence moved: apps/cli/src/cloud/personalization.rs:274 (quoted code not found in the file now); apps/cli/src/lib.rs:2943
- **Where to find it:** Terminal: "agi memory" with the subcommands list, add, edit, forget, on, off, status ("agi memory list" shows saved memories). (labels found in the code)
- **Needs:** a signed-in AGI account (Managed Cloud mode)

## S85.11 Activity-history preference.

- **Expected:** The user can choose whether their chats are kept in history (and synced to the account) or not saved.
- **Code:** done. Evidence present: apps/cli/src/config.rs:1528; apps/cli/src/lib.rs:6073
- **Where to find it:** In an agi session, type "/config set history false" (alias: "/config set keep-history false"). Check with "/config get history" and "agi --config". (labels found in the code)

## S85.14 Diagnostic-sharing choice.

- **Expected:** The user can choose whether crash reports and diagnostics are sent, and the choice is honoured.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5887; apps/cli/src/config.rs:1473
- **Where to find it:** In an agi session, type "/config set crash-reports true" (or false) and "/config set product-analytics false". Read back with "/config get crash-reports". (labels found in the code)
- **Needs:** none to change the setting; a Managed Cloud account for reports to be sent

## S85.16 Temporary-chat preferences.

- **Expected:** The user can make new chats temporary by default (not saved, not used for memory) and the preference is honoured.
- **Code:** done. Evidence present: apps/cli/src/config.rs:1528; apps/cli/src/lib.rs:6073
- **Where to find it:** not found in the code. Searched apps/cli/src for temporary, incognito and temp-chat controls: found only help text about temporary chats in apps/cli/src/claude_parity.rs and the per-run --no-session-persistence flag, with no by-default setting; the nearest control is "/config set history false" (S85.11), which does not mention memory.

## S85.17 Archived-chat management.

- **Expected:** The user can list archived chats, restore them, and delete them.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:5588
- **Where to find it:** Terminal: "agi session list", "agi session list --archived", "agi session archive <id>", "agi session unarchive <id>", "agi session delete <id>". (labels found in the code)
- **Needs:** a saved session on this computer

## S85.19 Shared-link management.

- **Expected:** The user can list the chat links (and published pages) they have shared and revoke any of them.
- **Code:** done. Evidence moved: apps/cli/src/cloud/shares.rs:29 (quoted code not found in the file now); apps/cli/src/cloud/shares.rs:35; apps/cli/src/lib.rs:7349
- **Where to find it:** Terminal: "agi shares" to list links and "agi shares revoke <token>" to turn one off. (labels found in the code)
- **Needs:** a signed-in AGI account with at least one shared chat link

## S85.20 Data export.

- **Expected:** The user can download a copy of their account data (chats, memory, files, settings) from the surface.
- **Code:** done. Evidence present: apps/cli/src/cloud/data_export.rs
- **Where to find it:** Terminal: "agi export-data" requests the export, reports its state and links to Settings > Privacy on the web, where it is downloaded. (labels found in the code)
- **Needs:** a signed-in AGI account; the export can take a while to prepare

## S85.22 Import Memory.

- **Expected:** The user can import memories exported from another assistant and they become saved memories.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:4269; apps/cli/src/cloud/mod.rs:810
- **Where to find it:** Terminal: "agi memory import <file>" with an optional "--source <name>" (the default source is Other). (labels found in the code)
- **Needs:** a signed-in AGI account and a text or markdown file with memories
