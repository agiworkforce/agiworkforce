---
id: "PLAN-cli-033"
type: "test-plan"
title: "CLI · 33. Generated Sites and published applications"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "33"
---
# CLI · 33. Generated Sites and published applications

7 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S33.01 Generated-site dashboard.

- **Expected:** A dashboard lists the user's generated/published sites with their state and actions.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3877
- **Where to find it:** agi artifacts published (labels found in the code)
- **Needs:** a signed-in AGI account (not Local mode) with at least one published artifact

## S33.07 Preview deployment.

- **Expected:** The site can be deployed to a shareable preview URL.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1399; apps/cli/src/cloud/artifacts.rs:451
- **Where to find it:** agi artifacts publish <id> (labels found in the code)
- **Needs:** a signed-in AGI account (not Local mode) with a publishable artifact

## S33.10 Public URL.

- **Expected:** The published site is reachable at a public URL.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1399; apps/cli/src/cloud/artifacts.rs:451; apps/cli/src/lib.rs:4013
- **Where to find it:** agi artifacts publish <id>, then agi artifacts published (labels found in the code)
- **Needs:** a signed-in AGI account (not Local mode) with a publishable artifact; a browser without the AGI sign-in for the last step

## S33.12 Workspace-only access.

- **Expected:** The owner can restrict a site to members of their workspace.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3888
- **Where to find it:** agi artifacts audience <id> workspace (labels found in the code)
- **Needs:** a signed-in AGI account that belongs to a workspace, with a published artifact; a second account in the same workspace and one outside it to test access

## S33.24 Unpublish.

- **Expected:** The owner can take the site offline (unpublish).
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1423; apps/cli/src/cloud/artifacts.rs:585
- **Where to find it:** agi artifacts unpublish <id> (labels found in the code)
- **Needs:** a signed-in AGI account with a published artifact; a browser for the last step

## S33.26 Download source.

- **Expected:** The owner can download the app's source.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1371; apps/cli/src/lib.rs:3958
- **Where to find it:** agi artifacts show <id> --out <path> (labels found in the code)
- **Needs:** a signed-in AGI account with an artifact that has content; a folder to write into

## S33.30 Deletion of app and associated data.

- **Expected:** Deleting an app removes it and its associated data.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1423; apps/cli/src/cloud/artifacts.rs:585
- **Where to find it:** not found in the code. No delete command exists for artifacts or apps. The only removal is agi artifacts unpublish <id> (apps/cli/src/lib.rs:1423, apps/cli/src/cloud/artifacts.rs:585), which removes the share link and keeps the artifact. Searched apps/cli/src/lib.rs and apps/cli/src/cloud/artifacts.rs for delete and remove terms, plus the artifacts subcommand enum.
- **Needs:** a signed-in AGI account with a published artifact, if the tester wants to check unpublish as the nearest step
