---
id: "ENG-release-procedures"
type: "engineering"
title: "Release procedures per app"
basis: "code inspection and project documents"
second_reader: "not challenged"
last_reviewed: "2026-12-05"
revision: "a331aff2e6"
corrected_on: "2026-12-26"
---
# Release procedures per app

Each surface ships by its own tag or path and none rolls back with the web. This page says which workflow and runbook owns each release, and what state each was in on 2026-12-26. Web is in [Deployment](deployment.md); the shape of the whole system, and what is on `main` but not on for people, is `docs/architecture/release-architecture.md`. Dates and the go or no-go for a launch are `docs/runbooks/public-launch.md`.

## Procedure

| Surface | Trigger and workflow | Runbook | State on 2026-12-26 |
|---|---|---|---|
| Web | Manual Vercel deploy from a clean worktree; `deploy-production.yml` is disabled | `docs/architecture/release-architecture.md` section 12; `docs/runbooks/release-rollback.md` | Deployed: the merge of pull request 732, migrations through 0486. Later pull requests and 0487 and later are on `main` only [code] |
| CLI | Tag `v-cli-<semver>` equal to `apps/cli/Cargo.toml`; `release-cli.yml` builds; `scripts/release/publish-cli-local.sh` on the owner's Mac signs and publishes; one approval in `cli-release` | `docs/runbooks/cli-release.md` | `v-cli-0.0.1` published 2026-11-21; Cargo at 0.0.11 untagged, so 0.0.11 is next [code] |
| Public Desktop (Electron) | Tag `v-cloud-desktop-*`; `scripts/release/publish-desktop-mac-local.sh` on the owner's Mac builds, signs, verifies and publishes | `docs/runbooks/desktop-electron-macos-release.md` | Never released; `audit/blockers/38-desktop-public-release.md` [requirement] |
| Retained Tauri | Tag `v-desktop-*`; `release-desktop.yml` (disabled) | `docs/runbooks/desktop-macos-release.md` | Internal scope only [requirement] |
| Mobile | Tag `v-mobile-*`; `release-mobile.yml` | `docs/runbooks/mobile-store-first-release.md`, `mobile-eas-signing.md` | Coming soon; no store release recorded [code] (`apps/web/lib/surface-status.ts`) |
| VS Code | Tag `v-vscode-*`; `release-vscode-extension.yml` | `docs/runbooks/vscode-marketplace-publish.md` | Recorded public as a 0.0.1 Preview; clean-profile check has no record [requirement] (`audit/decisions/founder-actions.md`) |
| Chrome | Tag `v-ext-*`; `release-chrome-extension.yml` | `docs/runbooks/chrome-web-store-publish.md` | Surface label says available; blocker 35 still open; store state [unknown] |
| Signaling | `deploy-signaling-server.yml`: Railway job after green CI when `RAILWAY_PUBLIC_URL` is set; Fly by dispatch only | `docs/development/ci-and-deploys.md` | Workflow disabled by hand; Remote Control is coming soon, and no relay change happens until the founder says so (R-02) [requirement] |
| Web, relay and scanner, after the move | `live.sh migrate <commit>`, then `live.sh update <commit>` on our own machine; signing on the Mac when the repository is private | `docs/runbooks/self-host.md`, `docs/runbooks/private-repository.md` | Decided for 2027-01-01, prepared, not done [requirement] |

Tags, workflow dispatch, deploys and pushes are founder actions (AGENTS.md section 6). Release environments and tag rules are probed by `node scripts/release/check-release-environments.mjs`, which exited 1 on 2026-12-04 (`audit/decisions/founder-actions.md`).

## Key facts

| Fact | Basis | Source |
|---|---|---|
| The CLI's published 0.0.1 predates the never-run-floor fix and should not be announced. | stated requirement | `audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md` |
| Desktop and CLI releases are signed on the owner's Mac and delivered from Cloudflare; GitHub holds no release key. | stated requirement | `docs/decisions/2026-12-30-releases-through-cloudflare.md` |
| Client releases cannot be rolled back; the remedy is a new version, a kill switch or a version disable. | stated requirement | `docs/runbooks/release-rollback.md` |

## Open questions

- Is the Chrome extension live in the store? The repository labels it available while blocker 35 is open.
- Does the VS Code clean-profile install check pass on the published 0.0.1?
