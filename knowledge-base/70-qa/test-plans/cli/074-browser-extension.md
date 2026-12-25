---
id: "PLAN-cli-074"
type: "test-plan"
title: "CLI · 74. Browser extension"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "74"
---
# CLI · 74. Browser extension

1 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S74.19 Native-host connection status.

- **Expected:** The extension shows whether its desktop native host is connected and lets the user reconnect.
- **Code:** done. Evidence present: apps/cli/src/agent/mod.rs:1107
- **Where to find it:** Type "/chrome" in the AGI CLI (TUI or REPL). The bottom bar also shows "browser paired · /chrome", "browser not answering · /chrome" or "browser not paired · /chrome". (labels found in the code)
- **Needs:** none for the status; a Mac with AGI Desktop and the AGI Chrome extension to see a paired state
