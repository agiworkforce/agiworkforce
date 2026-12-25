---
id: "PLAN-cli-002"
type: "test-plan"
title: "CLI · 2. Public website and acquisition screens"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "2"
---
# CLI · 2. Public website and acquisition screens

2 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S2.28 Changelog and release notes.

- **Expected:** A public changelog lists dated releases.
- **Code:** done. Evidence present: apps/cli/src/update_check.rs:73; apps/cli/src/update_check.rs:197; apps/cli/src/claude_parity.rs:1905
- **Where to find it:** In the chat prompt, type /changelog (or /release-notes) and press Enter (labels found in the code)

## S2.35 Contact and support page.

- **Expected:** A contact / support page lets a visitor reach the company.
- **Code:** unverified. Evidence moved: apps/cli/src/tui/tui_app.rs:3531 (quoted code not found in the file now)
- **Needs:** external-service
- **Where to find it:** In the chat prompt, type /feedback followed by a short message (or /bug) and press Enter (labels found in the code)
- **Needs:** a signed-in Managed Cloud account; a Local or BYOK session does not send feedback
