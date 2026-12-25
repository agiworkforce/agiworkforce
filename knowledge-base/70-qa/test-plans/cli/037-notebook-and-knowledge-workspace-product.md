---
id: "PLAN-cli-037"
type: "test-plan"
title: "CLI · 37. Notebook and knowledge-workspace product"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "37"
---
# CLI · 37. Notebook and knowledge-workspace product

6 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S37.01 Notebook index.

- **Expected:** The user sees a list of their notebooks (knowledge workspaces) and can open one.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3673; apps/cli/src/cloud/mod.rs:442
- **Where to find it:** agi projects list (then agi projects show <project>) (labels found in the code)
- **Needs:** a signed-in AGI account (a Free account is fine if it has at least one project; create one with S37.02 first otherwise)

## S37.02 Notebook creation.

- **Expected:** The user can create a new notebook that is saved to the account.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3787; apps/cli/src/cloud/mod.rs:442
- **Where to find it:** agi projects create <name> (labels found in the code)
- **Needs:** a signed-in AGI account

## S37.03 Notebook title and description.

- **Expected:** A notebook has a title and description the user can set and later edit.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3750; apps/cli/src/cloud/mod.rs:548
- **Where to find it:** agi projects edit <project> --name <new name> --description <text> (labels found in the code)
- **Needs:** a signed-in AGI account

## S37.15 Notebook instructions.

- **Expected:** The notebook has instructions that apply to every chat in it.
- **Code:** done. Evidence present: apps/cli/src/cloud/mod.rs:963; apps/cli/src/agent/mod.rs:240
- **Where to find it:** agi projects edit <project> --instructions <text>, then agi projects link <project> in a folder, then agi (labels found in the code)
- **Needs:** a signed-in AGI account; the chat only uses instructions on a signed-in (Managed) turn, not in Local mode

## S37.37 Notebook-to-main-chat context handoff.

- **Expected:** From the main chat the user can bring a notebook's context into the conversation.
- **Code:** done. Evidence moved: apps/cli/src/agent/chat.rs:875; apps/cli/src/agent/chat.rs:992 (quoted code not found in the file now); apps/cli/src/cloud/mod.rs:195; apps/cli/src/models/streaming.rs:521; crates/agiworkforce-llm/src/stream.rs:808; apps/web/app/api/llm/v1/chat/completions/lib/request-processor.ts:3797
- **Where to find it:** agi projects link <project> in a folder, then agi (labels found in the code)
- **Needs:** a signed-in AGI account and a small text file to add as knowledge

## S37.38 Cross-application notebook synchronization.

- **Expected:** A notebook and its sources and notes are available in every app the user signs into.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3687; apps/cli/src/lib.rs:2876
- **Where to find it:** no screen of its own. The CLI has no notebook sync: the 'Sync' command (apps/cli/src/lib.rs, 'Sync dotfiles and settings across devices.') covers only dotfiles and settings. Account projects are refreshed from the account on each list. Cross-app sync to other apps (web, desktop, mobile) is outside apps/cli and was not checked.
- **Needs:** a second device or terminal signed in to the same AGI account
