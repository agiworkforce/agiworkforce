# The Tauri app as a second public desktop app

Status: Proposed
Owner: Desktop engineer role
Last updated: 2026-12-30

Decision: D-2026-12-30-03 in `docs/decisions/2026-12-30-desktop-frameworks.md`. Measurements and sources:
`docs/research/desktop-frameworks-2026-12-30.md`. The source is `apps/desktop/src-tauri` (Rust) and
`apps/desktop/src` (screens).

## Who it is for

A person who wants a small app that also works without our cloud: chats with a model on their own computer or
with their own provider key, kept encrypted on the device, without an account. Whoever signs in gets the same
Cloud app as in AGI Desktop.

## What the audit of 2026-12-30 found

It builds and opens. It is not ready for customers.

**Worth keeping.** Chat with local models and with a person's own key; encrypted offline history; installing
local models; triggers on files, webhooks and times; a master password; 437 native commands whose wiring is
checked; about 4,500 Rust tests.

**Out of date.**

- **Look.** Its own palette with the old orange, a grey ground where the product is black, themes that do not
  reach the chat, a private sidebar, and four areas without the shared design tokens.
- **Settings.** In Cloud, Security, Personalization, Capabilities, Voice, Plugins, Connectors, Skills, Keyboard
  and Deleted chats are missing or old. In Local, Archived and Shared links, Help and others are missing.
- **Features.** No Council, notebooks, Study, Sites, live artifacts, account agents, cloud Code sessions, side
  chats or support conversation; no rating or branching in Cloud chats.
- **Structure.** None of its commands answers the host contract of the hosted web app. Two chat engines sit
  beside the shared ones: about 111,000 lines in `core/llm`, `core/agent`, `core/agi`, `core/mcp` and
  `sys/security` cover the ground of `crates/`.
- **Libraries.** Most are current. Far behind: `windows`, `cpal`, `sysinfo`, `tokio-tungstenite`, `keyring`
  (CLI-KEYRING-OLD-ZBUS-01) and `oauth2`.
- **Release.** Its update key counts as exposed, both release workflows are off, no signed build was ever
  checked, and the last recorded native run is from 2026-10-17.

## Stages

Each stage ends in something that works and is checked before the next one starts.

### 0. Safe repairs

Done on 2026-12-30: the libraries behind RUSTSEC-2026-0724, 0740 and 0741; a `%` or `_` in a memory search is
only a character, and the unused functions that deleted settings by prefix are gone; the app loads the
language in use and not all twelve.

Open, in this order: DESKTOP-WINDOW-SCRIPT-USES-VIEWER-COMMANDS-01, DESKTOP-SCHEMA-OUTSIDE-MIGRATION-CHAIN-01,
NATIVE-EXCEL-EDIT-UNATTACHED-SHEETS-01, BYOK-RUST-EGRESS-01, DESKTOP-TAURI-SENTRY-UNSCRUBBED-01, the unused
JavaScript dependencies, and the model registry that is still loaded whole at the start.

**Proven when** each row is closed by a test that failed before.

### 1. One Cloud, the hosted one

- The Cloud window opens the hosted web app. Tauri gives that address, and no other, the few commands that the
  contract in `packages/contracts/local-runtime` needs.
- Those commands go to the bundled `agi` app-server, which AGI Desktop and the VS Code extension already use.
  No host function is written a second time in Rust when the app-server has it.
- In the web app, a panel asks whether the host offers a function, not whether the shell is Electron.
- The app's own Cloud screens and their settings are deleted.

**Proven when** the host contract tests that Electron passes also pass here, a page from another address gets
no native command, and sign-in, a chat with a file, a Code session with an approval, and a reload work in the
real app.

### 2. Local and own key on the shared parts

- Their chat, sidebar and settings use `packages/ui/unified-chat`, `packages/ui/ui` and the shared tokens.
- One chat engine: the shared crates. The two others go, with everything that only they use.
- Nothing moves a Local chat to a provider or to our cloud without the person's yes.

**Proven when** a Local and an own-key chat with a tool, a file and an approval work offline after a restart,
old history still opens, and no screen of the app keeps a private copy of a shared part.

### 3. Release

- The founder chooses the name and makes a new update key. The app then gets its own identifier and its own
  helper for the Chrome extension, so both apps can be installed together.
- Signed and checked by Apple on the owner's Mac, delivered from the same Cloudflare store as AGI Desktop and
  the CLI (`docs/decisions/2026-12-30-releases-through-cloudflare.md`).

**Proven when** a clean Mac installs it, updates it, refuses a changed file, returns to the older version, and
no open High row of `audit/registers/known-flaws.md` names it. Windows follows with its own certificate.

## Not planned

New features in the Tauri app's own Cloud screens, and a third way to do something the app-server does.
