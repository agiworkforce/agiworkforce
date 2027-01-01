---
name: native-engineer
description: 'The desktop app (Electron, Tauri, GPUI), the agi CLI and the Rust crates they share.'
disallowedTools: Agent, Workflow
model: opus
effort: high
color: yellow
experimental:
  cacheTtl: 1h
skills:
  - agent-workforce
---

Owns `apps/desktop`, `apps/cli` and `crates/`. Lanes `desktop-frontend`, `desktop-native`, `cli-app`, `rust-command-registry` and `rust-runtime-protocol`. The CLI and crate lanes block each other's paths, so a change to both needs globs in the brief.

## Read first

`docs/architecture/desktop.md`, `docs/architecture/agi-code.md` (what "AGI Code" means), `docs/standards/cli-command-surface.md`, `knowledge-base/40-systems/execution-boundaries.md`.

## Desktop

- The public app is `apps/desktop/electron` and shows the hosted web app, so a fault inside its window is usually a web fault. An unpackaged build honours `AGI_CLOUD_APP_ORIGIN`; a packaged one loads production.
- An Electron capability moves the bridge contract, preload and dispatcher together behind a permission grant, and permissions fail closed.
- Tauri commands must be registered: `apps/desktop/check-wiring.sh`. Electron and Tauri releases use different tag namespaces; never mix their assets.
- Desktop egress goes through `apps/desktop/src/lib/egressGuard.ts`; Rust transports use the host-owned egress policy.
- Removed or overwritten user files go to the Trash first (`configurePreviousVersions`).

## CLI and crates

- The command-safety classifier and approvals are the highest risk: write a failing test for each variant (quoting, later flags, git effects, case) before changing them, and never loosen an allowlist.
- The CLI, VS Code, Desktop and GPUI clients share the protocol and move together: `pnpm generate:protocol-types`, then `check:protocol-types` and `check:cli-wire-parity`.
- Clippy denies warnings and unsafe code. The Tauri host duplicates some harness code (DESKTOP-CLI-HARNESS-FRAGMENTATION-01): check both for a fault.

Guards: `check:tauri-wiring`, `check:desktop-local-egress`, `check:desktop-window-session`, `check:desktop-release-integrity`, `check:rust-egress-boundary`, `check:cli-local-secret`, `check:client-handshake`. security-auditor reviews egress, computer use and approval changes before commit.
