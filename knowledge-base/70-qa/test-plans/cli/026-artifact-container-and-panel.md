---
id: "PLAN-cli-026"
type: "test-plan"
title: "CLI · 26. Artifact container and panel"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "26"
---
# CLI · 26. Artifact container and panel

10 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S26.02 Artifact title.

- **Expected:** The artifact's title is shown on its card and in the viewer, with a fallback when the artifact has none.
- **Code:** done. Evidence present: apps/cli/src/cloud/artifacts.rs:660; apps/cli/src/lib.rs:3861
- **Where to find it:** agi artifacts list (labels found in the code)
- **Needs:** a signed-in account with artifacts (Managed mode, not Local); one artifact with no title for the fallback check

## S26.03 Artifact type.

- **Expected:** The artifact's kind (HTML, React, diagram, document, code, spreadsheet...) is shown on its card and in the viewer.
- **Code:** done. Evidence present: apps/cli/src/cloud/artifacts.rs:660; apps/cli/src/lib.rs:3861
- **Where to find it:** agi artifacts list (labels found in the code)
- **Needs:** a signed-in account with artifacts of more than one kind (Managed mode)

## S26.05 Open artifact.

- **Expected:** User can open an artifact from the chat or from an artifact list into a view that shows its content.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:1371; apps/cli/src/lib.rs:1914 (quoted code not found in the file now)
- **Where to find it:** agi artifacts show <id> (labels found in the code)
- **Needs:** a signed-in account with at least one artifact (Managed mode)

## S26.07 Reopen artifact.

- **Expected:** After closing, the user can reopen the same artifact later (from the chat, a toggle, or a list), including after a reload.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:1914 (quoted code not found in the file now); apps/cli/src/cloud/artifacts.rs:603
- **Where to find it:** agi artifacts show <id> (labels found in the code)
- **Needs:** a signed-in account with at least one artifact (Managed mode)

## S26.12 Multiple-artifact switching.

- **Expected:** When a conversation has several artifacts, the user can switch between them without leaving the viewer.
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:1914 (quoted code not found in the file now); apps/cli/src/cloud/artifacts.rs:660
- **Where to find it:** agi artifacts list, then agi artifacts show <id> (labels found in the code)
- **Needs:** a signed-in account with at least two artifacts in one conversation (Managed mode)

## S26.16 Read-only mode.

- **Expected:** An artifact can be viewed in a read-only state where its content cannot be changed (e.g. a viewer, an older version, or a shared copy).
- **Code:** done. Evidence moved: apps/cli/src/lib.rs:1914 (quoted code not found in the file now); apps/cli/src/lib.rs:1371
- **Where to find it:** no screen of its own. The code has no read-only state or label; read-only is only true because no artifact subcommand edits content.
- **Needs:** a signed-in account with at least one artifact (Managed mode)

## S26.30 Copy content.

- **Expected:** A copy control puts the artifact's own content on the clipboard and confirms it.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3928
- **Where to find it:** agi artifacts show <id> --copy (labels found in the code)
- **Needs:** a Mac terminal with clipboard access, a signed-in account with an artifact (Managed mode)

## S26.31 Share controls.

- **Expected:** The user can publish an artifact to a link, copy/share the link, choose who can open it, and take it down.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1399; apps/cli/src/lib.rs:4020; apps/cli/src/cloud/artifacts.rs:451
- **Where to find it:** agi artifacts publish <id>, then agi artifacts audience <id> workspace, then agi artifacts unpublish <id> (labels found in the code)
- **Needs:** a signed-in account with an artifact (Managed mode); a workspace that can share artifacts for the workspace step

## S26.32 Public/private state.

- **Expected:** Wherever an artifact is shown, the user can see whether it is private, published to anyone, or shared with the workspace.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3877; apps/cli/src/cloud/artifacts.rs:664
- **Where to find it:** agi artifacts list (labels found in the code)
- **Needs:** a signed-in account with one published and one unpublished artifact (Managed mode)

## S26.38 Open originating session.

- **Expected:** From an artifact seen outside its chat (gallery, list, library), the user can jump to the conversation that produced it.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3975
- **Where to find it:** agi artifacts open <id> --chat (labels found in the code)
- **Needs:** a signed-in account with an artifact, and a browser on the Mac (Managed mode)
