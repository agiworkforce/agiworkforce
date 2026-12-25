---
id: "PLAN-cli-084"
type: "test-plan"
title: "CLI · 84. General and appearance settings"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "84"
---
# CLI · 84. General and appearance settings

6 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S84.03 Theme.

- **Expected:** The user can choose light, dark or system theme and it applies and persists.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:5232; apps/cli/src/tui/tui_app.rs:5268; apps/cli/src/tui/tui_app.rs:6386
- **Where to find it:** Type /theme and press Enter in the agi terminal app, then pick Auto, Dark, Light or another row (labels found in the code)

## S84.07 Reduced motion.

- **Expected:** The user can reduce animation (in-app setting or honouring the OS reduce-motion preference).
- **Code:** done. Evidence present: apps/cli/src/output.rs:50; apps/cli/src/output.rs:41
- **Where to find it:** Type /config set reduced-motion true in the agi terminal app (undo with false); check with /config show (labels found in the code)
- **Needs:** a prompt that can be sent, so the busy spinner shows

## S84.10 Default model.

- **Expected:** The user can set a default model that new conversations start with.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1881; apps/cli/src/lib.rs:4778
- **Where to find it:** In a terminal outside the app, run agi models set <model-id>; the in-app model picker is /model (labels found in the code)

## S84.11 Default effort.

- **Expected:** The user can set a default reasoning effort used for new turns.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6469; apps/cli/src/config.rs:1144
- **Where to find it:** Type /effort high (or /effort with no argument to open the effort picker) in the agi terminal app (labels found in the code)

## S84.12 Default mode.

- **Expected:** The user can choose the default mode new conversations start in (e.g. chat vs agent/work, ask vs auto).
- **Code:** done. Evidence present: apps/cli/src/lib.rs:5553; apps/cli/src/onboarding.rs:673
- **Where to find it:** In a terminal outside the app, run agi approvals mode auto (view with agi approvals mode); in-app view is /permissions (labels found in the code)

## S84.15 Keyboard shortcuts.

- **Expected:** Settings let the user view and customise (disable or rebind) keyboard shortcuts.
- **Code:** done. Evidence present: apps/cli/src/tui/tui_app.rs:6704; apps/cli/src/keybindings.rs:122
- **Where to find it:** Type /keybindings (or /keys) in the agi terminal app to view; customise by editing the [ui.keybindings] table in config.toml (labels found in the code)
- **Needs:** access to the config.toml file to edit it
