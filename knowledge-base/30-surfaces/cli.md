---
id: "SURF-cli"
type: "surface"
title: "cli app"
basis: "code inspection, project documents, verification records and a read-only GitHub release listing"
second_reader: "not challenged; refreshed against the tree on 2026-12-05"
last_reviewed: "2026-12-05"
revision: "main after PR 746, 2026-12-26"
corrected_on: "2026-12-26"
---
# cli app

Status: Current
Owner: CLI lead (lane `cli-app` in docs/agent-context/lanes.json); documentation manager (this page)
Last updated: 2026-12-26 (plan rules, release state, sessions, reports, editors and folder facts; the rest was last read on 2026-12-05)

The cli app is `agi`, a Rust terminal coding agent (crate `agiworkforce-cli`, proprietary). It runs Local (Ollama, LM Studio), own-key and Managed Cloud modes, and it hosts the app-server that VS Code and Desktop use, and `agi acp` for Zed, JetBrains and the AGI Code window. It is one of four programs behind the AGI Code name; `docs/architecture/agi-code.md` says which is which. Cloud in the CLI needs Premium or higher: a Free account can use the CLI only on a Local model or its own provider key, and the server and the CLI both refuse Free for Cloud. Release 0.0.1 is published; the source version, 0.0.11, has no tag yet. Evidence levels follow AGENTS.md section 13 (implemented, tested, seen working, deployed). This page was written by reading code, records and one read-only release listing; no build or test was run for it.

## Not done or not verified (read first)

| Item | State | Where it is tracked |
|---|---|---|
| Release 0.0.11 | In `apps/cli/Cargo.toml`; no `v-cli-0.0.11` tag. Tagging is a founder action. | [code] (apps/cli/Cargo.toml); [observed] (release listing, 2026-12-05) |
| Installer end to end against the published release | Not run for this page. `apps/web/public/install.sh` pins a release key and the release carries `SHA256SUMS.sig`; whether the installer verifies and installs 0.0.1 on each platform is unknown here. | [unknown]; WEB-CLI-ARCHIVE-SMOKE-COVERAGE-01 (release smoke starts three of six archives) |
| Anything against production | No CLI run against production is recorded. All runs are local. | verification records (surface cli), 2026-12-04 and 2026-12-05 |
| A completed Local turn on a real Ollama or LM Studio | Done on LM Studio on 2026-12-26 with `agi --print`: a one-step turn, and a seven-file turn that outgrew an 8,192-token window and finished in 12 of 19 runs; the others reread files until the window was full (4) or were stopped by the tester (3). Never done on Ollama, which is covered by fixture-server tests only. | S78.24 (partial) |
| A paid-plan Managed turn | Run on 2026-12-26 in the terminal on a local stack with a test account; those records do not name its plan. An earlier one names Premium, but records only the approval prompt (S72.27). None ran against production. For Free, the server's 403 was seen once, from a local 0.0.2 debug build; on 0.0.11 the CLI refuses before any request, so the server gate was not reached on 0.0.11. | `test:apps/cli/src/cloud/sync_tests.rs` (cli, 2026-12-26); S72.27 (cli, 2026-12-06); S78.19 (cli, 2026-12-04 and 2026-12-05); apps/web/app/api/llm/v1/chat/completions/__tests__/auth-gate-free-surfaces.test.ts |
| Approval modes | Only default exec and bypass were driven. Auto-approve-safe and the TUI mode picker were not. | S59.08 (partial) |
| Free usage screen | `agi usage` and `/usage` show a Free account its plan and an Upgrade link to the pricing page only, with no meter, credit figure, history or session credit estimate. Seen on a release build in the visual QA re-shoot of 2026-12-06 (plain and full-screen, 120x36 and 80x24; no Free frame shows a credit figure); a Free sign-in is labelled Managed with the plan notice, not Your key. Not seen: an aged tier cache, a real light terminal. | S72.18, S72.10 (pass) |
| Cloud in the CLI for Free | Open founder question 18; option A (Premium and up) is what runs today. | audit/decisions/open-questions.md |
| Local-model memory limit | The CLI keeps a Local chat within what Ollama or LM Studio loaded the model with, and cannot ask Ollama for more. The first request to a model that is not loaded yet goes out before that figure is known. | CLI-OLLAMA-CONTEXT-WINDOW-01 |
| Command-safety classifier | The quoted find, ripgrep, sed and base64 bypasses and the later find `-exec` are fixed on main (unit-tested, not yet released). Still open: file names that exist only at run time. | CLI-SAFE-RUNTIME-PROC-ENVIRON-01, known-flaws.md |
| No Windows sandbox, no platform code signing | Documented limits, not defects of this page. | CLI-WINDOWS-COMMAND-APPROVAL-UNAVAILABLE-01; docs/runbooks/cli-release.md |

The register holds the open rows whose ID starts with `CLI-` (`grep -c '^| *CLI' audit/registers/known-flaws.md` counts them); search it by ID, do not read it whole.

## Release state (updated 2026-12-26)

| Claim | Level | Evidence |
|---|---|---|
| The site offers the CLI as "Available now", and 0.0.1 is the only release. Fixes to the never-run check and the command sandbox are on main and in no release, so blocker 14 stays open. | implemented (label); deployed (0.0.1) | apps/web/lib/surface-status.ts; founder decision D-2026-12-01-11; audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md |
| Release `v-cli-0.0.1` ("AGI Workforce CLI v0.0.1") is public, not a draft, published 2026-11-21T19:12:10Z. | deployed | `gh release view v-cli-0.0.1`, read 2026-12-05 |
| That release carries six archives (macOS arm64 and x64, Linux arm64 and x64, Windows arm64 and x64), `SHA256SUMS`, `SHA256SUMS.sig` and `SHA256SUMS.sigstore.json`. | deployed | same listing |
| The pipeline signs and publishes on a `v-cli-<version>` tag equal to the Cargo version, in the protected `cli-release` environment; a manual run builds and stops. | implemented | .github/workflows/release-cli.yml; docs/runbooks/cli-release.md |
| The source version is 0.0.11, newer than the published 0.0.1. | implemented | apps/cli/Cargo.toml |
| Binaries have no Apple notarization or Windows Authenticode signature; the signed checksum manifest is the integrity check. | implemented | docs/runbooks/cli-release.md |
| The installer pins a public release key and stops with "No signed AGI CLI release is published yet" when the agiworkforce.com release feed (`/api/releases/cli/latest`) answers 404 or the key is empty. | implemented | apps/web/public/install.sh |
| Only the curl installer is advertised; `agi update --install` self-updates; no Homebrew, npm, WinGet or apt. | implemented | docs/runbooks/cli-release.md, Install channels |

The download page link is `/download#cli-downloads` (apps/web/lib/surface-status.ts). The source of the served build (PR 732) has the same label; the served page itself was not read on 2026-12-26 (WEB-CLI-DISTRIBUTION-STATUS-COPY-01). The release feed and `agi update` read GitHub Releases until our own download store takes over (`releasesComeFromIndex` in apps/web/lib/releases/release-index.ts).

## Free plan paths and the Cloud paywall

A Free account never reaches a Managed model from the CLI. Three paths exist:

| Path | What happens for Free | Level | Evidence |
|---|---|---|---|
| Local model (Ollama, LM Studio, or a custom local endpoint) | Allowed; no plan check. The chat stays on the device. | implemented, tested (fixtures) | apps/cli/src/model_catalog.rs `can_access_model_for_tier` gates only managed models; apps/cli/src/local_models.rs; S78.24 (signed-out and signed-in `--provider ollama` with no server stops with "ollama at http://localhost:11434 is not available", no request sent: seen working, local) |
| Own provider key (`agi login <provider>`) | Allowed; never gated by plan. One Anthropic turn on a Free account ran on the key and no chat request reached the web app. | seen working, local | S15.28 (2026-12-05) |
| Managed Cloud (default route or `--provider managed_cloud`) | Refused by the CLI before any request: exit 78 and "Your Free plan does not include Cloud in the CLI and VS Code; Premium and higher plans do." with the own-key and Local alternatives, `agi plans` and the pricing link. | seen working, local | S78.19 (2026-12-05: four attempts, zero chat requests at a counting proxy and in the server log); sentence built by `plan_refusal` (apps/cli/src/plans.rs), asserted at apps/cli/src/models/provider_dispatch.rs |

**Server side.** The capability is `developer_surfaces` ("Cloud in the CLI and VS Code"), granted to `premium`, `max`, `ultra`, `team`, `team_premium` and `enterprise` (`BILLING_PLAN_CAPABILITY_TIERS` in packages/contracts/types/src/billing-catalog.ts; apps/cli/src/plans.rs). `managedCloudSurfaceRefusal` answers a request from a CLI or VS Code credential on a plan without it with HTTP 403 and `{"error":{"code":"developer_surface_plan_required","requiredTier":"premium",...}}` (apps/web/app/api/llm/v1/chat/completions/lib/request-surface.ts). The test file auth-gate-free-surfaces.test.ts asserts the 403 and the code for `cli` and `vscode` on Free [tested, not run for this page]. The CLI's shared LLM crate maps that code to a paywall notice carrying the capability and the required tier (`MANAGED_PLAN_REFUSAL_CODES` and `parse_plan_refusal_body`, crates/agiworkforce-llm/src/error.rs), and `errors.rs` renders it as a plan notice with `--provider ollama` and own-key hints, not as a spent quota (apps/cli/src/errors.rs) [tested, not run]. The server gate was seen once: on 2026-12-04 a local 0.0.2 debug build given `--provider managed_cloud` on a Free account reached the server and got the 403 before any model call, then printed it as a generic API error (S78.19, cli, 2026-12-04). The paywall mapping above is newer and was not seen live. On 0.0.11 the CLI refuses first, so the server gate was not reached (S78.19, cli, 2026-12-05). The 150 percent quota paywall for paid users is a separate server body (apps/cli/src/models/streaming.rs).

**Open question 18** (audit/decisions/open-questions.md) asks whether Free should get Cloud in the CLI and VS Code: (A) keep Premium and up, as today; (B) open it to Free under Free's usage windows; (C) a narrow Free allowance. E35 (Chrome stays on Free, docs/decisions/2026-12-04-engineering-decisions.md) does not settle it. Until it is answered, docs/product/commercial.md (Free On Each Surface) states what the server enforces, and this page follows that. Option B or C needs the catalog and the CLI paywall to change together (apps/cli/src/plans.rs mirrors the catalog and is checked against it).

**Plan table, one place**

| Plan | Local | Own key | Managed Cloud in the CLI |
|---|---|---|---|
| Free (`free`) | yes | yes | no (refused) |
| Premium (`premium`), Team (`team`), Max (`max`), Ultra (`ultra`), Team Premium (`team_premium`), Enterprise (`enterprise`) | yes | yes | yes, with the roster each slot allows |

[implemented] (apps/cli/src/model_catalog.rs `can_access_model_for_tier`; apps/cli/src/plans.rs; billing-catalog.ts). Plan names are the display names; the keys are plan identifiers, not model IDs.

## Local models through Ollama

| Claim | Level | Evidence |
|---|---|---|
| Ollama is probed at `http://localhost:11434` and LM Studio at `http://localhost:1234/v1`; either base can be overridden in config. | implemented | apps/cli/src/local_models.rs |
| `agi exec --provider ollama` with no server stops with "ollama at http://localhost:11434 is not available" and sends nothing to the account service. | seen working, local | S78.24 |
| An app-server `thread/start` naming a local provider keeps the thread local: it keeps the configured model when the provider can run it, else takes the first installed chat model (skipping embedding models, Ollama cloud models and models whose details cannot be read), and fails when the server is down or no model qualifies. Auto with a local provider is refused. A local thread never falls back to Managed Cloud or a provider key. | tested (fixture servers on loopback; no real Ollama) | apps/cli/src/app_server/developer_host.rs `thread_start_model`; test records for local_models.rs and developer_host.rs, 2026-12-05 |
| The header snapshot test renders a fixed fixture version, so a version bump no longer breaks it. | tested | apps/cli/src/tui/tui_app.rs |
| A Local turn budgets against the context its server loaded the model with, read from LM Studio (`/api/v1/models`, or `/api/v0/models` before 0.4.0) and Ollama (`/api/ps`) when a turn starts and again after the first request loaded it; 128,000 tokens are assumed until then. The last figure is kept when the server unloads an idle model. Under 16,384 tokens the person is told once how to raise it, or to choose another model when this one already has its maximum. | tested (fixture servers); LM Studio seen working, local, 2026-12-26; real Ollama never run | apps/cli/src/local_models.rs `loaded_context`; apps/cli/src/agent/room/mod.rs |
| The picker leaves out the draft models LM Studio's v1 list does not name, and its decision and embedding models. | tested; LM Studio seen working, local, 2026-12-26 | apps/cli/src/local_models.rs `LmStudioListing` |
| On every provider, earlier steps are summarized between the requests of one turn when the budget asks for it, and once more when the provider refuses a request for its length. | tested; LM Studio seen working, local, 2026-12-26 | apps/cli/src/agent/room/; crates/agiworkforce-agent-core/src/context.rs `compact_running_turn` |
| A full Local turn on a real runtime. | LM Studio seen working, local, 2026-12-26; Ollama never verified | S78.24 |

## What it is and who uses it

`agi` is the terminal coding agent of AGI Workforce: a full-screen terminal UI (TUI), a plain line mode (REPL), and a non-interactive `agi exec` / `--print` mode for scripts and CI. [code] (apps/cli/Cargo.toml; apps/cli/README.md). The primary command is `agi`; `agiworkforce` is a backward-compatible alias binary. [code] (apps/cli/Cargo.toml).

Its users are developers who work in a repository, including teams that run it in CI. Account features (usage, library, projects, invites) are for signed-in Managed Cloud users only. [code-doc] (apps/cli/README.md)

The suite document calls it the "Developer agent surface and the engine of every local coding session". [requirement] (docs/product/suite.md). The CLI, Desktop Code and VS Code share one host-owned developer-session runtime; CLI, VS Code and Desktop local sessions share `~/.agiworkforce/managed_sessions/`. The requirement is that no such session reaches Web, Mobile or Desktop Cloud chat without an explicit handoff. The code does otherwise for sessions on AGI Cloud: see Sessions and the account. [requirement] (docs/architecture/overview.md; docs/product/requirements.md, DT-CODE-003 and CLI-SYNC-001; apps/cli/README.md, Architecture)

## How it is built

| Item | Value | Basis |
|---|---|---|
| Language, crate | Rust edition 2021; `agiworkforce-cli`, `publish = false`, license Proprietary | [code] (apps/cli/Cargo.toml) |
| Binaries | `agi` (src/main.rs, 3 lines), `agiworkforce` (src/bin/agiworkforce.rs); default-run `agi` | [code] (Cargo.toml) |
| Library | `agiworkforce_cli` at src/lib.rs, a very large file that declares the modules and holds command dispatch | [code] |
| Runtime | tokio multi-thread runtime built in `run_to_exit_code` (lib.rs); maps errors to exit codes, 130 on Ctrl-C, 78 for configuration and paywall errors (errors.rs) | [code] |
| Parsing, UI | clap 4 derive; ratatui and crossterm; rustyline in line mode | [code] (Cargo.toml dependencies) |
| Credentials | OS keyring, one entry per provider under service `com.agiworkforce.cli.auth` (auth.rs); owner-only file when `AGIWORKFORCE_NO_KEYRING=1` | [code] |
| Optional features | `voice` (push-to-talk, off by default), `linux-seccomp` | [code] (Cargo.toml features) |
| Lint policy | `warnings`, `unsafe_code`, `dead_code` and unused set to deny | [code] (Cargo.toml `[lints.rust]`) |
| Sandbox | macOS Seatbelt, Linux bubblewrap, none on Windows; no in-process fallback; `--no-sandbox` is the only way past a missing backend | [code-doc] (README, Runtime requirement) |
| MCP | stdio, SSE and Streamable HTTP, optional OAuth | [code-doc] (README, Architecture) |
| Hooks | 35 events: `ALL_EVENTS` is `[HookEvent; 35]` | [code] (apps/cli/src/features/hooks/hooks.rs) |
| Tests | Unit tests beside the code, integration tests in apps/cli/tests | [code] |

The model list is not in the CLI. `apps/cli/src/model_catalog.rs` compiles the generated catalog `packages/contracts/types/src/models.json` into the binary; edit `packages/ai/model-registry/catalog/models.curation.json` and run `pnpm sync:models` to change models. This page names no model IDs for that reason. Plan credit windows are read at compile time from `packages/contracts/types/src/managed-usage-limits.ts` (apps/cli/src/plans.rs).

**Folders under apps/cli.** `src/agent` (loop, tools, prompt, history, checkpoints); `src/tui` (ratatui app, approvals, markdown); `src/repl` (line mode, slash commands); `src/models` (provider dispatch, managed gateway transport); `src/routing` (classify, fallback, profile); `src/cloud` (account features gated on Managed); `src/app_server` (local developer-session server); `src/mcp`, `src/features/hooks`, `src/features/plugins`, `src/skills.rs`, `src/subagent.rs`; `src/safety`, `src/path_security`, `src/sandbox.rs`, `src/permissions.rs`, `src/trust`; `src/auth.rs`, `src/oauth.rs`, `src/tier_cache.rs`, `src/plans.rs`; `src/remote_control`; `tests/` (app-server stdio and websocket, developer session host, JSON events, plugins, hooks); `scripts/` (smoke, notices, hook fire-site check). [code] (directory listings). No apps/cli/docs folder exists; the README is the in-app doc.

## Sign-in

1. **AGI account (device code).** `agi login` runs `login_agiworkforce`, which calls `oauth::device_code_login` against `/api/auth/device/code`, `/token` and `/refresh` on the web origin, then sends a device heartbeat. The user approves the code at `/auth/device`. The browser target must be a trusted AGI host. [code] (apps/cli/src/auth.rs; apps/cli/src/oauth.rs). Seen working locally on a Free account: sign-in, `auth-status` ("agiworkforce AGI OAuth active"), `agi usage` ("Plan: Free"), logout (server logout 200, credential file emptied, later managed attempt reports no session with no request sent). [seen working, local] (S72.10, 2026-12-05; the TUI `/login` and `/logout` were not exercised)
2. **Own provider key.** `agi login <provider>` prompts for a key; the accepted list is `API_KEY_PROVIDERS` (auth.rs), plus Brave or Tavily for web search. GitHub Copilot sign-in is refused as unavailable. [code] NVIDIA NIM, Perplexity and Ollama Cloud have no catalog models: a model runs by the name the person types (`nvidia/<model>`), and the first and last also list theirs for the key. [code] (apps/cli/src/models/named.rs)

Plan tier comes from `GET /api/me`, cached 5 minutes in `~/.agiworkforce/cache/tier.toml` with a 3-second timeout, sent only to an `agiworkforce.com` host over HTTPS or to a loopback host (`localhost`, `127.0.0.1`, `[::1]`). [code] (apps/cli/src/tier_cache.rs). The managed token comes from `AGIWORKFORCE_JWT`, then the keyring, then a legacy auth file. `agi logout --all` also removes saved provider keys after confirmation.

## Modes: Local, own key, Cloud

The CLI names its three trust boundaries `PrivacyMode::{Local, Byok, Managed}` (apps/cli/src/platform/runtime/session.rs); people see "Local", "Your key", "Managed".

| Mode | Meaning | Who can use it |
|---|---|---|
| Local | no prompt, chat or file context leaves the device; Ollama, LM Studio or a keyless local custom endpoint | any user, no plan |
| Own key | selected context goes to the user's configured provider, or to the `base_url` set under `[providers.<name>]` (followed or refused, apps/cli/src/models/endpoint.rs) | any user with a key; never plan-gated |
| Managed | context goes through AGI managed cloud: `POST /api/llm/v1/chat/completions` with a bearer token and an `Idempotency-Key` header, to a trusted AGI HTTPS host only | Premium or higher |

[code] (session.rs; apps/cli/src/models/streaming.rs). Account commands (`usage`, `invite`, `library`, `projects`) run only in Managed and refuse in Local and own-key before any request; a Local chat is not saved to account history. [code] (apps/cli/src/cloud/mod.rs). `-m a,b,c` lists a fallback chain that moves on at 429, network, 5xx or stream disconnect. A chain cannot leave Local: before each fallback call the agent switches provider, runs `validate_privacy_boundary`, and on a Local session routed to own key or Managed restores the previous model and stops fail-closed, pointing to `/continue-with-cloud` or `/continue-with-byok`; an unrecognized fallback model is refused, not routed. [implemented, tests present, not run for this page] (apps/cli/src/agent/chat.rs; apps/cli/src/agent/mod.rs; tests in chat.rs)

## Sessions and the account

| Question | Answer | Basis |
|---|---|---|
| Where a session is kept | `~/.agiworkforce/managed_sessions/`, or under `AGIWORKFORCE_HOME`; owner-only folder | [code] (apps/cli/src/sessions.rs; config.rs `config_dir`) |
| What stays on the computer | Every Local and own-key session | [code] (cloud/mod.rs refuses both modes) |
| What is copied | A session on AGI Cloud is pushed to the account's chat history after each turn, and a follow-up made on the web is taken in when the session is opened again | [code] (`sync_to_account` in agent/mod.rs; `adopt_account_conversation` in app_server/developer_host.rs) |
| Is that intended | Open. CLI-SYNC-001 says it must not happen without a handoff | docs/product/requirements.md, section 25 |
| What a rewind removes | The local messages and, in a Cloud session, their copies in the account. What did not get through waits in `cloud/removals.json` and goes on after a restart. The published CLI 0.0.1 removes only the local ones | [code] (apps/cli/src/cloud/removals.rs; platform/runtime/account_copy.rs) |
| Which account a Cloud chat goes on in | The one it was begun in, even if it never got there. Another account signed in to later is not given it; `/fork` makes a copy that belongs to the account that runs it. On main, not in 0.0.1 | [code] (`goes_on_in` in platform/runtime/account_copy.rs; `sync_in` in cloud/mod.rs) |
| What a change on the website does | A chat moved to another project, or taken out of one, stays there. One deleted there is not made again. One renamed there keeps that name. On main, not in 0.0.1 | [code] (`may_be_put_in` in platform/runtime/account_copy.rs; `NO_VERSION` and `file_under` in cloud/chat.rs) |
| When a linked folder's project is used | `agi projects link` links a folder to an account project. The server adds its files while the account keeps the chat in it. When it does not, or the project is archived or deleted, the terminal says why and answers without the files; the instructions stay in the prompt, but as background (CLI-PROJECT-INSTRUCTIONS-READ-AS-BACKGROUND-01), and a session started after the project was deleted has none. A restored project is used again when the chat is opened, or with a message a minute or more later. The notice, the answer without an archived project and the second try are on main; in 0.0.1 an archived project fails the turn | [code] (`turn_project` in agent/chat.rs; `tell_account_standing` in agent/mod.rs; `adopt` in cloud/projects.rs; `REFUSAL_STANDS` in platform/runtime/account_copy.rs) |
| Cloud Code sessions | `agi code start`, `handoff`, `list`, `show`, `open`, `approvals`; `agi resume --teleport` brings one down | [code] (`CodeSubcommand` in lib.rs; cloud/code_push.rs, cloud/code_teleport.rs) |

## Reports to the team

`/bug` and `/feedback` send a report from a signed-in Managed session; a Local or own-key session refuses before any request. The report says its kind (`/feedback feature` marks a feature request), the CLI version and the system. `/bug` adds the CLI's language and the `agi doctor` checks that did not pass, with file locations shortened, unless it starts with `--no-diagnostics`.

A report that cannot be sent waits in `unsent-feedback` under the config root for up to 14 days and goes out when the same account next opens a Managed session. A waiting report that the server then refuses stays there as a file for as long and is not sent again. Logging out erases both for the account that leaves. On main and unit-tested, not in the published 0.0.1. [code] (apps/cli/src/cloud/feedback.rs; apps/cli/src/feedback_queue.rs; `erase_unsent_reports` in apps/cli/src/app_server/account.rs)

## Permissions and editors

The approval modes, the sandbox per system and folder trust are in `apps/cli/README.md` (Runtime requirement, Sandbox defaults, Zed and JetBrains). In short: the CLI decides what needs an answer and every client only shows the question; commands run in Seatbelt on macOS and bubblewrap on Linux; Windows has no sandbox, so approvals are the only protection there. An untrusted folder opens restricted: no commands, and none of its instructions, hooks or MCP servers. [code] (apps/cli/src/trust; apps/cli/src/app_server/acp_trust.rs)

## Shared code

The CLI depends on 11 path crates (agent-core, app-server, llm, model-registry, mcp, protocol, sandbox-policy, execpolicy, command-registry, utils-image, worktree). [code] (apps/cli/Cargo.toml). The retained Tauri desktop host shares eight of them (agent-core, execpolicy, llm, model-registry, mcp, protocol, sandbox-policy, worktree); it does not list app-server, command-registry or utils-image. [code] (apps/desktop/src-tauri/Cargo.toml). Protocol types flow one way from `crates/agiworkforce-protocol` into `packages/contracts/types/src/generated/protocol` (`pnpm generate:protocol-types`). [requirement] (AGENTS.md section 5). VS Code starts `agi app-server` as its local runtime; the Electron desktop starts a bundled or installed `agi` as a child process from apps/desktop/electron/runtime/developerSessionService.ts; the opt-in GPUI host connects to the CLI runtime over stdio through `agiworkforce-app-server::DeveloperSessionClient` (ARCHITECTURE.md); `agi acp` serves the Agent Client Protocol. [code] for the cited paths; [code-doc] (apps/cli/README.md) for VS Code. The duplication of harness code with the Tauri host is DESKTOP-CLI-HARNESS-FRAGMENTATION-01.

## Build, run and test

Commands come from `docs/agent-context/commands.json` (cli block). Heavy jobs go through `scripts/dev/heavy-job.sh`.

| Task | Command |
|---|---|
| Type-check | `cargo check -p agiworkforce-cli` |
| Unit tests | `cargo test -p agiworkforce-cli --lib` |
| Release build | `cargo build --release -p agiworkforce-cli` (binary `agi`) |
| Notices | `node apps/cli/scripts/generate-third-party-notices.mjs --check` |
| Clippy | `cargo clippy -p agiworkforce-desktop -p agiworkforce-cli --lib -- -D warnings -D unsafe-code` |

CI runs `cargo test --locked -p agiworkforce-cli` under `xvfb-run` (.github/workflows/ci.yml). The release workflow's validate job runs formatting, clippy, the CLI suite and the notices check. The full library run can fail two timing-sensitive tests under machine load (CLI-LIB-TIMING-FLAKES-01). Run `agi doctor` to check a setup; `agi --json-events exec ...`, `agi exec --json-events ...` and `agi --json-events "<prompt>"` write one JSON object per event and nothing else on stdout.

First-run setup saves each answer as it is given (`.setup_progress.json` in the config root) and resumes at the first unanswered question; a config root already signed in to an AGI account skips the connect question and names the plan. A Managed turn closes with the plan's usage in percent and no token or credit receipt (E52); a Local or own-key turn closes with its tokens, the cached tokens it priced and its cost. A one-shot turn that has produced nothing says so every 30 seconds and stops after the stream idle limit, and a prompt larger than the model's catalog context window is refused before it is sent. `--screen-reader` numbers every setup menu. [implemented, unit tests; apps/cli/src/onboarding.rs, apps/cli/src/output.rs, apps/cli/src/lib.rs, apps/cli/src/agent/chat.rs]

## Differences from the unified experience

| Topic | Unified product | CLI |
|---|---|---|
| Chat history | Account chats sync across apps | Developer sessions in `~/.agiworkforce/managed_sessions/`, shared with VS Code and Desktop; those on AGI Cloud are also copied to the account (see Sessions and the account) |
| Cloud access | Cloud chat from Free upward on Web, Desktop, Mobile, Chrome (`managed_chat`) | Premium or higher (`developer_surfaces`); Free uses Local or own key |
| UI | Shared `packages/ui/unified-chat` | Own ratatui TUI, REPL and slash commands |
| Absent or not applicable here | Research reports, study mode, Fast mode, video, camera, screen capture, computer-use driving, administration | per the matrix, 2026-12-26; connectors are partial and MCP stands in for them |
| Council ([F062-12](../20-features/062-multi-agent-and-multi-model-interfaces/F062-12-council.md)) | Set up in full on the web: roles, models, limits, saved councils | `agi council` asks the default, a ready-made (`--starter`) or a saved (`--saved`) council, shows the estimate and asks first, then follows it; `--stdin` sends standard input beside the question; `follow`, `approve`, `resume`, `finish` and `stop`; `resume` asks before a new answer may replace the one in the chat, or needs `--yes`. No pause, no `/council` in the REPL or TUI. [code] (apps/cli/src/cloud/council); automated tests only, not run in a terminal against a server |
| Billing and admin | Web control plane | none in the CLI |
| Remote control | Mobile steers a desktop or local host | `remote-control` command and module exist; the relay behind it is Coming soon per D-2026-12-01-12 |

[requirement] (docs/product/surface-feature-matrix.md; docs/product/commercial.md, Free On Each Surface; D-2026-12-01-12)

## Security changes since 0.0.1 (on main, unit-tested, not yet released)

- `agi review --post` asks before posting when run in a terminal, and a review runs with no tools, no memory and no project instructions (`apps/cli/src/review.rs`).
- A CLI A2A server now accepts the CLI's own token: headers are matched in any case, so the client's lowercase `authorization` is no longer refused (`apps/cli/src/features/a2a/server.rs`).
- A credential file (such as `.env` or a private key) is refused as a context file by the app server and by agent context attachment (`developer_host.rs`, `agent/mod.rs`).

## Known defect families (IDs, not rows)

Quote a row from `audit/registers/known-flaws.md` by ID before reporting anything new. The families that matter for launch:

- Approval and command safety: CLI-NEVER-RUN-FLOOR-SPELLINGS-01, CLI-SAFE-RUNTIME-PROC-ENVIRON-01, CLI-WINDOWS-COMMAND-APPROVAL-UNAVAILABLE-01.
- Free and plan display: CLI-MANAGED-DEFAULT-MODEL-PLAN-01, CLI-CLOSED-TOPUP-RECOVERY-COPY-01, CLI-RESUME-NAMES-WRONG-MODEL-01.
- Account copy and projects: CLI-ACCOUNT-NOTICES-TERMINAL-ONLY-01, CLI-FIRST-RELEASE-REWIND-REMAINDERS-01, CLI-PROJECT-INSTRUCTIONS-READ-AS-BACKGROUND-01, CLI-MEMORY-WORKSPACE-CURSOR-01.
- Lost answers: CLI-MCP-LOST-REPLY-OUTCOME-01, CLI-IMAGE-CUTOFF-LOSES-JOB-01. `agi schedules run` does say it: when the answer is lost it names the run history to check before another run (on main, not in 0.0.1).
- Local models: CLI-OLLAMA-CONTEXT-WINDOW-01.
- Release and install: WEB-CLI-DISTRIBUTION-STATUS-COPY-01, WEB-CLI-ARCHIVE-INTEGRITY-UX-01, WEB-CLI-ARCHIVE-SMOKE-COVERAGE-01, CLI-RELEASE-MANIFEST-VERSION-UNBOUND-01, CLI-UPDATE-INSTALL-METHOD-01, CLI-UPDATE-REQUIRED-WORDING-01.
- Data safety: CLI-FILE-WRITE-TRUNCATES-FIRST-01, CLI-MEMORY-REDACT-PASSWORD-LINE-01.
- Dependencies: RUST-DEPENDENCY-ADVISORIES-01.

## Verification record (surface cli)

Runs on 2026-12-05 used a release build of 0.0.11 from a local worktree, a local compiled web build, a seeded Free account, a throwaway config root and a counting proxy in front of the server. Records S72.10 (sign-in and logout, pass; the 2026-12-06 visual QA re-shoot added a pass for the Free plan notice), S72.27 (light-terminal overlays under `COLORFGBG`, pass; a real OSC 11 terminal is not seen), S72.14 (model picker on the Managed row, pass), S72.01 (the narrow-terminal prompt and the Ollama pull hint, pass), S78.19 (Cloud refusal, pass), S15.28 (own-key turn, pass), S72.18 (usage, partial), S59.08 (approvals, partial) and S78.24 (explicit provider choices, partial) are in `audit/ledger/verification-records.jsonl`. The never-run floor refused `rm -rf /` twice in bypass mode (S59.08); the floor is a best-effort tripwire (E33). On 2026-12-26 builds from source passed two runs in the terminal on a local stack: a Cloud chat passed back and forth with 0.0.1, and a linked folder whose project was archived and restored (records on `test:apps/cli/src/cloud/sync_tests.rs`). Level reached: seen working locally on one platform (macOS arm64). Not reached: production, Linux, Windows, a finished turn whose record names a paid plan, a real local model.

## How to verify

1. `cargo check -p agiworkforce-cli` and `cargo test -p agiworkforce-cli --lib`.
2. Release: `gh release list` for `v-cli-*`; read `SURFACE_STATUS` in apps/web/lib/surface-status.ts; run the installer only on a throwaway machine.
3. Plan gate: read `can_access_model_for_tier` and run `agi plans` signed in; read `developer_surfaces` in billing-catalog.ts.
4. Free path: sign in as a seeded Free account, run `agi exec "hi"` and expect exit 78 and the Free sentence with no chat request at the server.
5. Local: with Ollama running, `agi exec --provider ollama "hi"`; with it stopped, expect the "not available" error and no network call.
6. Tests of the hosts: `apps/cli/tests/app_server_stdio.rs`, `apps/cli/tests/developer_session_host.rs`, `apps/cli/tests/acp_folder_trust.rs`.
7. Guards: `pnpm check:protocol-types`, `pnpm check:cli-wire-parity`, `pnpm check:llm-operability`.

## Project documents found out of date

- `apps/cli/Cargo.toml` describes "10+ providers" with a fixed list that differs from the login list in `apps/cli/src/auth.rs` (minimax, nvidia, openrouter and ollama-cloud are accepted).
