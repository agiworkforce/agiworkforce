---
id: "PLAN-cli-105"
type: "test-plan"
title: "CLI · 105. Developer platform and console"
last_reviewed: "2026-11-24"
revision: "f51d16e747"
app: "cli"
area: "105"
---
# CLI · 105. Developer platform and console

6 items. Expected behaviour and where to find it; the test steps are in [docs/qa](../../../../docs/qa/INDEX.md). Compare what you see with **Expected**, then record the result in `results/cli/results.csv` under the same ID.

The line **Code** says what the code audit found and whether the code it pointed to is still there today. It is not proof that the feature works.

## S105.04 Model catalog.

- **Expected:** Developers can browse the models their key can call, with capabilities and context size.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:1862; apps/cli/src/lib.rs:4751
- **Where to find it:** Terminal > agi models list (add --json for the JSON form) (labels found in the code)
- **Needs:** an account or API key that can call models

## S105.12 Prompt templates.

- **Expected:** Developers can save reusable prompt templates (with arguments) and invoke them.
- **Code:** done. Evidence moved: apps/cli/src/command_registry.rs:27; apps/cli/src/tui/tui_app.rs:4082 (quoted code not found in the file now)
- **Where to find it:** not found in the code. No in-app command to save a prompt template was found; saved prompts are markdown files under ~/.agiworkforce/prompts/claude (apps/cli/src/custom_commands.rs:6) offered as /prompts:<name> (apps/cli/src/command_registry.rs:33), and the loader that feeds them to the registry and any argument substitution for them were not found, so searched apps/cli for save, prompt template, and prompts.

## S105.18 Usage and cost dashboards.

- **Expected:** Developers can see usage and cost over time, broken down by model.
- **Code:** done. Evidence present: apps/cli/src/usage_summary.rs:776; apps/cli/src/usage_summary.rs:785
- **Where to find it:** Terminal > agi usage (in the chat, /cost shows session credit usage by model) (labels found in the code)
- **Needs:** a managed account, signed in

## S105.20 Budget controls.

- **Expected:** An owner can set a spend cap that the API enforces.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:491; apps/cli/src/lib.rs:9283
- **Where to find it:** Chat > type /budget <credits> (for example /budget 500), or agi --max-budget-usd <USD> on the top-level command (labels found in the code)

## S105.28 Developer support.

- **Expected:** Developers have a support channel (tickets or contact) reachable from the product.
- **Code:** unverified. Evidence none: the ledger gives no code location
- **Needs:** external-service
- **Where to find it:** not found in the code. No support ticket or contact channel found; searched apps/cli for support, contact, help and feedback. The closest is agi doctor --export, whose help text says 'Write a redacted diagnostics file to review and attach to a support request.' (apps/cli/src/lib.rs:1044), which is a file, not a channel.

## S105.29 Custom app/Plugin testing.

- **Expected:** A developer can load an unpublished custom plugin into their own account to try it.
- **Code:** done. Evidence present: apps/cli/src/lib.rs:2020; apps/cli/src/lib.rs:6766
- **Where to find it:** Terminal > agi plugin install <folder> --integrity sha256:<hex> (get the hash from agi plugin digest <folder>) (labels found in the code)
- **Needs:** a plugin folder on disk
