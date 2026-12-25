---
id: "PLAN-cli-024"
type: "test-plan"
title: "CLI · 24. Library and file-management experience"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "24"
---
# CLI · 24. Library and file-management experience

1 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S24.04 Artifact view.

- **Expected:** A view lists the user's artifacts and opens each one.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:3866; apps/cli/src/cloud/artifacts.rs:330
- **Where to find it:** Type agi artifacts list in the terminal (the list), then agi artifacts open <id> for each artifact; in the chat REPL, type /artifacts to list and /artifacts open <id> to open (labels found in the code)
- **Needs:** A signed-in AGI account (not Local mode) that has at least one artifact, and a Mac with a default web browser
