---
id: "SURF-vscode"
type: "surface"
title: "vscode app"
basis: "code inspection of the 2026-12-13 working tree, project documents, the VS Code readiness runs of 2026-12-13 and the evidence records"
second_reader: "not challenged; corrected after the consistency check across pages"
last_reviewed: "2026-12-26"
revision: "main after PR 758, 2026-12-27"
corrected_on: "2026-12-26"
---
# vscode app

AGI Code for VS Code is a chat and agent panel inside the editor. (Four programs carry the AGI Code name; `docs/architecture/agi-code.md` says which is which.) It starts the AGI CLI's local app-server per workspace. It supports Local, own-key and Cloud, with Cloud models available on Premium (`premium`) or higher plans; Free gets Local and own-key only (open question 18 asks whether that stays). Preview 0.0.1 was published to the Visual Studio Marketplace by hand and its listing and VSIX download answered on 2026-11-30; which version the Marketplace serves today is unknown. The source manifest is 0.0.2 and unpublished. On 2026-12-13 the VS Code readiness effort drove the extension through the real VS Code 1.150 UI on a local stack (Clerk and Stripe test instances) and packaged three local VSIX builds (b1, b2, b3); b2 and b3 passed the acceptance stages listed below. That work is on main (PR 706, with fixes in PR 740), and no release carries it.

## Status at a glance

Evidence levels follow AGENTS.md section 13: implemented, statically checked, tested, seen working, deployed. "Seen working" means driven in a running VS Code. Dates are the day the evidence was produced or read. Builds of 2026-12-13: the dev bundle (`node esbuild.js` from the tree of that day, loaded as an extension under development), VSIX b1, b2 and b3 (`pnpm run package`, 19 files each; b3 also `verify:package` OK), paired with the tree CLI 0.0.11 debug build (b3: 09:52:39 local) unless a row says otherwise. Run evidence (screenshots, logs, videos) is in the private archive, in the folder of the 2026-12-13 effort (`evidence/<profile>/`, `logs/`, `builds/` with the exact source diff of each VSIX). Records: `audit/ledger/verification-records.jsonl`, `recorded_by` `vscode-readiness-2026-12-13`.

| Claim | Level | Basis |
| --- | --- | --- |
| Preview 0.0.1 is on the Visual Studio Marketplace | deployed (2026-11-30) | Record `test:apps/web/e2e/download-page.spec.ts` (web, 2026-11-30): the public listing and the 0.0.1 VSIX download returned HTTP 200. |
| Preview 0.0.1 answers a Local chat | reported, unrecorded | A clean-profile run with the signed AGI CLI and a local model on 2026-11-30 was reported in an earlier revision of this page, but no evidence record holds it (`audit/decisions/founder-actions.md` Checked 2026-12-04; `docs/product/demo-journeys.md` known gaps). Re-run and record it with `pnpm evidence:record`. |
| The Marketplace still serves 0.0.1 today | unknown | The listing page was fetched on 2026-12-05; its text names no extension version. Check the Marketplace Version History. |
| First run on a packaged VSIX: install, intro, trust, sign-in, a managed Cloud turn | seen working locally (2026-12-13, b2 and b3), not deployed | Acceptance stage A on b2 (record S3.01, `evidence/acceptance/stage-A.json`); acct-billing's b3 pass (`logs/acct-billing-b3-first.log`). VSIX b1 with the published CLI 0.0.1 also signed in and answered a managed turn (`logs/acct-billing-vsix-pub.log`), so the core journey does not need a new CLI; the CLI-side fixes below do. |
| Coding journey: understand a repository, fix, accept and reject edits (a rejected edit stays rejected), a config-caused failure, a second chat isolated | seen working locally (2026-12-13, b2) | Acceptance stages B, C, D and E2 (records S4.20 and S10.38). |
| Council: "AGI Code: Ask a Council" and "AGI Code: Follow the Last Council" start the default, a ready-made or a saved council, show the estimate first, answer what it waits for and open its report ([F062-12](../20-features/062-multi-agent-and-multi-model-interfaces/F062-12-council.md)) | tested (2026-12-26), not run in an editor | `src/features/council`; `src/__tests__/council.test.ts`. The selection can go beside the question. No pause and no going on from a council that ended early; roles, models and limits are changed on the web. |
| Stop with a queued follow-up returns it to the composer and runs nothing | seen working locally (2026-12-13, b3) | Acceptance stage E on b3 (record S13.38). On b2 Stop sent the queued follow-up; fixed for b3. |
| An approved project MCP server's tool is called; repository instructions are followed; Review Changes offers three scopes | seen working locally (2026-12-13, b3) | Acceptance stage F on b3 (record S58.14). |
| Sidebar close and reopen, window reload, history, sign-out (chats kept) and sign-in, VS Code restart with history and account kept | seen working locally (2026-12-13, b2) | Acceptance stages G and H (record S19.28). |
| Cloud turns on a paid plan, the picked model and effort are the ones served | seen working locally (2026-12-13, dev bundle) | Record S9.02 (served model and effort read from the local server's records). |
| Upgrade from VS Code through Stripe test checkout; the editor follows the new plan without a reload; cancel and resume | partly seen (2026-12-13, dev bundle) | Record S5.31 (partial): decline, abandon, duplicate, cancel and resume in Stripe test mode. The focus re-read path is tested, not proven at runtime. |
| New registration from the VS Code sign-in | blocked (2026-12-13) | Record S3.02: local `/signup` shows a Turnstile check and the Clerk development instance is at its 100-user cap. |
| The whole coding journey again on current main, packaged VSIX with the CLI built from the same tree, on a managed Claude model | seen working locally (2026-12-25) | Stages A to H: first run, understanding, accept and reject, config failure, Stop with a queued follow-up, second chat, project MCP, reload, sign out and in, restart (records of 2026-12-25). |
| Reload during a running turn, two edits of one file answered one by one, every effort level before the first message, a limit at 97% | seen working locally (2026-12-25) | A reload ended the turn as "Response stopped" with Retry (since then it can go on by itself, see Continue after a reload), kept the chat in history and the next message worked; Review change opens each proposal in the editor; the usage line names the limit, its percentage and its reset time at 240 px. |
| Images, more than eight files at once, the Git Commit question, the model table, sign-in when no browser opens | seen working locally (2026-12-25) | The image is drawn and read by the model; files past the eighth are named as left out; the commit question lists the files; the table draws with no refused style; the code can be approved by hand while the editor waits. |
| A chat apart from its account or project: two accounts, a chat moved or deleted on the website, a copy, a project archived and restored | seen working locally (2026-12-26) | The project's instructions were followed in the saved answer of every step, also in the same chat a minute after a restore. Package and CLI from one tree, one window; not run with the published CLI 0.0.1 (record on `accountMismatchTurnContext.test.ts`). |
| Free plan behaviour in the current tree | seen working locally (2026-12-25, packaged) | Signed in as the seeded `free` account: the panel says "Cloud coding needs Premium" with Upgrade before anything is sent, a send on Auto is refused by plan name and the prompt stays in the box, each locked row carries one reason, the status bar shows no credit or token estimate, and Account & Usage shows the upgrade path and no meters. |
| Local mode (Ollama or LM Studio) | not run | No local runtime was serving on the test machine. |
| Accessibility | seen (2026-12-13, dev bundle) | axe WCAG 2.2 A and AA clean on the panel, Getting started card, transcript, model sheet and Settings in dark, light, high contrast and at 125% zoom (record S11.01). Screen-reader announcements not tested. |
| Large repository (26.5k-file clone of this repository) | seen, indicative timings | Record S4.20 (partial, release CLI): activation to ready about 6 s, `@` results 9 to 124 ms, locate 9 s, trace 50 s, a focused rename 20 s, on a shared machine under heavy load. |
| Unit and webview suites | tested (2026-12-13, b3) | Typecheck, lint, unit 2357/2357 and webview 423/423 before packaging b3 (`logs/b3-*.log` in the archive). CLI library suite 5061 with one known timing flake (CLI-LIB-TIMING-FLAKES-01). |
| Release pipeline publishes through Microsoft Entra OIDC | implemented, never completed | The only run, for `v-vscode-0.0.1` on 2026-11-21, packaged and then had both publish jobs cancelled. |
| Windows, Linux, remote, WSL and Dev Containers | statically checked only | No run on those hosts. The Linux sandbox changes for agent commands are statically checked only. |
| Remote Control | implemented, listed as coming soon | `REMOTE_CONTROL_RELEASE_STATE`, `planComparison.ts`, `surfaceMenu.ts`. |

## What it is and who uses it

**What it is.** AGI Code is the VS Code surface (surface:vscode) of AGI Workforce. It gives developers a sidebar chat, an editor-tab chat and an `@agi` participant in VS Code's own Chat view. It also adds editor helpers: explain, fix, refactor, tests, docs, code review, terminal help, hover, CodeLens and inline completions. [code] (`apps/extension-vscode/package.json`; `apps/extension-vscode/README.md`)

**Who uses it.** Developers who want an agent scoped to the repository they have open. Chat, agent runs and history are scoped to the workspace folder and run through the AGI CLI on the user's machine. [code] (`apps/extension-vscode/README.md`; `apps/extension-vscode/docs/CONTRIBUTING-NOTES.md` Purpose)

**Where it sits in the product.** The suite doc calls it the IDE-native developer assistant, workspace scoped. It belongs to the "Host Developer" domain with Desktop Code and the CLI, not to the consumer "Account Cloud" domain. [requirement] (`docs/product/suite.md`; `docs/product/surface-feature-matrix.md`)

**Platforms.** The manifest needs VS Code `^1.100.0`, runs in the workspace extension host (`extensionKind: ["workspace"]`) and does not support virtual workspaces. The resolved `@types/vscode` is newer than that floor (VSCODE-TYPES-NEWER-THAN-ENGINES-01). [code] (`package.json` `engines`, `extensionKind`, `capabilities.virtualWorkspaces`)

**Names.** Display name "AGI Code", package `agi-workforce`, Marketplace id `agiworkforce.agi-workforce`, publisher `agiworkforce`, pricing field "Free", `preview: true`. Every contributed command is titled "AGI Code: ..."; some are hidden from the palette (`when: false`). The editor chat tab and the Settings tab read "AGI Code" and "AGI Code Settings" (`PRODUCT_NAMES.code`). [code] (`package.json`; `packages/contracts/types/src/product-names.ts`)

## How it is built

**Language and host.** TypeScript, bundled by esbuild into one Node CommonJS file (`out/extension.js`, `vscode` external). Two browser bundles are built for the webviews: `out/webview/render.js` and `out/webview/dictation.js`. [code] (`apps/extension-vscode/esbuild.js`)

**The agent lives in the CLI, not the extension.** The extension spawns `agi app-server` once per workspace root through `LocalRuntimePool` and `LocalRuntimeClient`. That process owns threads, turns, streamed output, approvals, cancellation, checkpoints, MCP and session history. Multi-root windows keep one runtime per root; background callers never prompt for a folder (`getDefaultWorkspaceFolder()`). [code] (`src/integrations/localRuntimeClient.ts`; `src/extension.ts`; `src/platform/workspaceFolders.ts`)

**Restarts of the CLI.** Some settings reach the CLI only through a restart. Turning memory on or off waits until the running replies have ended, with a note. A new CLI path, a new API endpoint and Restart Local Runtime ask first when a reply would stop, with Restart now and When replies end, and say that commands running in the background stop too. When only such commands run, the question has Restart now and Not now, for memory as well. New messages wait for a waiting restart. The count of running replies follows the CLI: it is checked with `thread/reconnect` every ten seconds while a restart waits and when the CLI reports lost notifications, so a lost end message does not hold a restart. [code] (`src/core/runtimeRestart.ts`; `src/integrations/localRuntimePool.ts`; `src/__tests__/runtimeRestartKeepsWork.test.ts`); tested, not yet seen in a running VS Code.

**Three UI paths share one pool.** The `@agi` chat participant, the sidebar webview (`agi-workforce.sidebar`) and the editor chat panel use the same `LocalRuntimePool`. [code] (`src/extension.ts`)

**Cloud-backed editor utilities.** Inline completions, code review, suggest-terminal-command, feedback, memory, usage and dictation call AGI web APIs with the account token. Short account requests carry a 20 s deadline (`ACCOUNT_REQUEST_TIMEOUT_MS` in `src/platform/platformHeaders.ts`) in the connectors, project knowledge, artifacts, analytics and feedback clients and in the read of the applied project; the others do not yet (VSC-ACCOUNT-FETCH-NO-TIMEOUT-01). [code] (`src/utils/api.ts`)

**Feedback.** Send feedback asks for the kind (bug, feature request or general), then the words, then whether to add diagnostics. Every report carries the extension version, the editor, the processor type and the operating system. A report that cannot be sent, also one written signed out, stays in the editor's storage for up to 14 days. It goes out by itself only under the sign-in that wrote it; after another sign-in the editor asks first. Signing out asks first when a report written signed in is waiting, and then deletes it. A rating of an answer from a Local or own-key chat never leaves the editor. On main, in no release, and tested, not driven. [code] (`src/features/feedback/feedbackDesk.ts`; `feedbackQueue.ts`; `answerRating.ts` `mayRateInCloud`; `src/__tests__/feedbackDesk.test.ts`)

**Activation is fault tolerant.** `activate()` guards `setupProviders` and `setupChat` separately, records failures in subsystem health and falls back to a degraded provider state so the sidebar view always registers. [code] (`src/extension.ts`; `src/__tests__/activationResilience.test.ts`)

**Surface label.** VS Code turns reach the server labelled surface `cli`. A per-connection `vscode` label was tried on 2026-12-13 and reverted, because the server then offered VS Code turns no coding tools; a test pins `cli` until the server offers `vscode` the same tools (CLI-SURFACE-LABEL-VSCODE-01, recorded in `audit/ledger/feature-surface-map.json`). [code] (`apps/cli/src/cloud/handshake.rs`; `apps/cli/tests/app_server_websocket.rs`)

**Contributions.** One Activity Bar container `agi-workforce-sidebar`, one chat participant `agiworkforce.agi`, and the commands and settings under `contributes` in `package.json`. VS Code's documentation now calls chat participants deprecated and keeps them for compatibility ([chat participant guide](https://code.visualstudio.com/api/extension-guides/ai/chat), read 2026-12-26); no plan to move `@agi` is recorded. [code]

**Workspace trust.** In an untrusted workspace the local runtime is not started, inline completions are off, and settings such as API endpoint, CLI path, model and inline completion cannot be set by the workspace. Restricted mode was driven on 2026-12-13: only Sign in shows, the Getting started card offers Manage trust, and after trusting the folder the three ways appear. [code] (`package.json` `capabilities`); [executed] (`evidence/ui-shell-restricted/restricted-dark-300.json`)

## Folder map and entry points

All paths are under `apps/extension-vscode/`.

| Path | What it holds |
| --- | --- |
| `package.json` | Manifest: activation events, commands, settings, chat participant, keybindings, scripts. |
| `esbuild.js` | Build script for the extension and webview bundles and the test build. |
| `src/extension.ts` | `activate()` entry point (`main` is `./out/extension.js`). |
| `src/core/` | Setup and wiring: `commandSetup.ts`, `chatSetup.ts`, `providerSetup.ts`, `subsystemHealth.ts`, `cloudModelBoundary.ts`, `statusBar.ts`, `outboundContentGuard.ts`. |
| `src/integrations/` | `localRuntimeClient.ts`, `localRuntimePool.ts`, `tierResolver.ts`, `tierRevalidation.ts`, `providerSwitchGuard.ts`, `cliInstaller.ts`, `developerSessionHandoff.ts`. |
| `src/features/` | Feature folders: `sidebar-webview/` (chat UI), `account-auth/`, `surfaces/` (account access, MCP and skills management), `model-picker/`, `permissions/`, `cloud-tasks/`, `connectors/`, `projects/`, `onboarding/`, `settings/`, `trees/` and others. |
| `src/providers/` | Editor panel, diff decorations, diagnostics, terminal, code actions. |
| `src/memory/` | Account memory client, store and the turn memory command. |
| `src/utils/api.ts` | Account token custody, `/api/me`, usage, completion streaming. |
| `src/webview/` | Browser-side `render.ts` and `dictationPage.ts`. |
| `src/l10n/` | Twelve catalogues; the 2026-12-13 additions are unreviewed drafts outside English (VSCODE-L10N-UNREVIEWED-DRAFTS-01). |
| `src/__tests__/` | Vitest unit and webview tests. |
| `src/test/suite/` | Native Extension Host suites: smoke, cloud tasks, inline edit, path links, sidebar surfaces. |
| `scripts/` | `vsce-package.js`, `verify-vsix.mjs`, `check-vscode-theme-tokens.mjs`, `a11y-audit.mjs`. |
| `README.md` | Marketplace listing copy (ships inside the VSIX). |

**Activation events.** Chat participant, sidebar view, chat panel, URI, a workspace file `.agiworkforce/instructions.md`, and `onStartupFinished`. [code] (`package.json` `activationEvents`)

## First run: the three ways and the Getting started card (E43)

The four modal intro screens are gone. Signed out, with no active own-key or Local session, the empty state offers three ways: **Sign in to AGI** (primary), **Use your own key** (opens Provider API Keys) and **Use a local model** (opens the model sheet at On this device). While the runtime is blocked those two secondary ways hide, so Install AGI CLI or Manage trust comes first. Below them is one non-modal, dismissible **Getting started** card: workspace (ticked when the runtime is ready, with Open folder, Manage trust, Install AGI CLI or Open runtime setup as its action), account, approval mode (opens the mode menu) and diff review, plus Permission docs, Privacy & data controls and Get help. Escape or the close button dismisses and saves it; **AGI Code: Show Getting Started** opens a new chat with the card focused. The composer is never disabled by it. [code] (`src/features/sidebar-webview/webviewContent.ts`; `src/features/onboarding/`); seen working 2026-12-13 on the dev bundle at 300 and 500 px (`evidence/ui-shell-e43-300/`, `evidence/ui-shell-e43-500/`) and in acceptance stage A on b2.

**Limit.** The three ways and the unticked account item hide only once the CLI reports a Local or own-key session; a saved key or a running local model before any chat still shows them.

## Sign-in

**Sign-in is optional for Local and own-key use.** An AGI Cloud account is needed only for Managed Cloud and cloud-backed extras (inline completions, memory, feedback). [code] (`README.md` Requirements)

**Command.** `agi-workforce.signIn` calls `signIn` in `src/features/surfaces/accountAccess.ts`. When the CLI can start the login (`account/login` over the app-server) the extension opens the verification URL and waits on `account/login/wait`; otherwise it runs its own device flow (`src/features/account-auth/deviceAuth.ts`, shared `@agiworkforce/client-runtime`). A stale session borrowed from a CLI that no longer holds it is dropped first, so sign-in goes through the CLI. [code]

**The code lives in the progress notification.** The "Signing in…" progress carries the code, a **Copy code** link and an **Open the sign-in page** link, and closes when sign-in ends; afterwards only "Signed in." remains, and nothing about the code is left in the notification centre. When the page did not open, the same progress names the link, offers Copy link and keeps polling. In a remote window it says the approval page opens on the user's own computer and waits 8 s for the browser. One server error while polling is retried (up to three in a row); an unreadable answer ends with a clear message. [code] (`src/features/account-auth/deviceCodeActions.ts` `presentDeviceCode`; `deviceAuth.ts` `MAX_CONSECUTIVE_POLL_FAULTS`); seen working 2026-12-13 on the dev bundle for both paths (`evidence/acct-billing-a7b/`, `evidence/acct-billing-nocli-b/`); the refused-open, poll-fault and remote paths are tested only.

**Pending sign-in panel.** While a device sign-in waits, the sidebar shows "Waiting for approval · code ABCD-1234" with Copy code, Open sign-in page and Cancel in place of the three ways; Cancel ends the CLI login or stops the editor-only loop. Seen working for the pending state (`evidence/acct-billing-reg-1/a3-00-pending-sidebar.png`); Cancel from the sidebar is tested only. [code] (`onDidChangePendingSignIn`, `cancelPendingSignIn`; `ChatStateManager.ts` `signInPending`)

**No CLI installed.** Signing in without the CLI says "Signed in to AGI Cloud. Install the AGI CLI so the agent can read files and run commands in this workspace." with **Install AGI CLI**; a CLI that is installed but did not answer keeps the unreachable wording. Seen working 2026-12-13 (dev bundle). The installer host is still fixed to production (VSCODE-INSTALLER-IGNORES-SERVICE-ORIGIN-01). [code] (`accountAccess.ts` `signInEditorOnly`)

**Issuer binding (CLI).** A CLI grant records the origin of the server that issued it (`issuer`), every renewal stamps the server it renewed against, and one gate (`jwt_from_auth_store_for`) refuses to attach a grant to any other origin before a request is built. The message names both servers ("Signed in to X; this run uses Y. Sign in here with `agi login`, or set AGIWORKFORCE_API_BASE to X."). A grant saved before the binding is classified by the token's own `iss`; because device tokens carry a constant `iss` (WEB-DEVICE-TOKEN-ISSUER-CONSTANT-01), such grants go to production only and need one fresh sign-in on a local server. A legacy key adopted as a managed key is treated the same way. Seen working 2026-12-13 on the tree CLI for stamped grants (record on `test:apps/cli/src/tier_cache.rs`); the legacy rule is tested. It ships only with a new CLI release; the published CLI 0.0.1 has no binding. [code] (`apps/cli/src/auth.rs`, `tier_cache.rs`, `app_server/account.rs`, `cloud/client.rs`, `errors.rs`)

**Borrowed sessions and account mismatch.** The editor may borrow the CLI's account session (`account/token`) when it holds none, after checking the owner through `GET /api/me?surface=vscode`. A borrowed session is dropped when the CLI reports itself signed out, with one notice to sign in again. It is kept with its account's email, and once the CLI is signed in as another account it is exchanged for that account's session, when the panel reads the account and before each turn; the turn that finds the change takes nothing of the earlier account. A failed editor renewal keeps its own grant unless the server revoked it, and a revoked editor session never adopts the CLI's account (seen working 2026-12-13). When the editor's own session and the CLI's differ by account, the panel and Account & Usage show the account that runs and bills the turn (the CLI's) and show one notice per window with **Use B everywhere** and **Sign chats in as A**; turns are not blocked. Until the person chooses, the project applied in the workspace, its instructions and the editor account's memory stay out of every turn (Cloud, Local and own-key), the composer shows the project as paused with the reason, the project's detail reads "Applied here, paused" with that reason (read while the detail is still opening), applying a project gives that reason with the same two choices, and a typed "remember" or "forget" does not run. The same is held back until the first comparison for an editor session has been made, with the strip reading that the project waits for the account to be confirmed. A turn waits at most three seconds for the comparison (`TURN_COMPARISON_BUDGET_MS`); a comparison that fails or is late keeps the last settled one, which is stored with its session in global state (`agiWorkforce.accountComparison`, the two emails only while they differ) so it survives a window reload. The last settled one can be out of date: after the agent's account is changed outside the editor, turns still carry the project until a comparison succeeds again, so a late comparison costs the turn that waited for it and a failing one every turn until one succeeds (a request to the agent fails after 30 seconds at most, `DEFAULT_REQUEST_TIMEOUT_MS`). A CLI that cannot say who it is (no `account/status`, or signed in and reporting no email because its cloud is off) is not waited for: with no mismatch seen in that session, turns carry the project (VSCODE-MISMATCH-AGENT-NAMES-NO-ACCOUNT-01). The chat participant prints the same reason above its reply. The mismatch notice and the withholding are tested, and were seen with two accounts in a running editor on 2026-12-25 and 2026-12-26 (`audit/ledger/verification-records.jsonl`). [code] (`src/utils/api.ts`; `accountAccess.ts` `resolveAccountPresence`, `accountStandingForTurns`, `useCliAccountEverywhere`, `signChatsInAsEditorAccount`; `turnAccountContext.ts` `resolveTurnAccountContext`)

**Where the credential lives.** The editor's session is in VS Code `SecretStorage` (OS-keychain-backed ciphertext in the profile's `state.vscdb`; seen 2026-12-13). The CLI's tokens live in the CLI's own store (the keychain on a normal install). [executed]

**Refresh and sign-out.** `agi-workforce.signOut` calls `POST /api/auth/logout`, clears the tier and memory caches and signs the CLI out, removing its grant (seen 2026-12-13); when the CLI could not be reached or its sign-out failed it says so. Session Status names the editor's own account when the CLI is missing. [code] (`src/core/commandSetup.ts`; `ChatStateManager.ts`)

**Plan changes.** The tier cache (300 s, `TIER_CACHE_TTL_MS`) fires `onDidChangeAccountTier` only on a real change and re-reads the plan on window focus when the last read is over 30 s old (`FOCUS_REVALIDATION_AFTER_MS`). The header and usage meter redraw on that event, and the CLI's plan and per-connection model verdicts are refreshed (`account/status` with `refresh: true`), so a model unlocked by an upgrade is usable at once. Seen working 2026-12-13 on the dev bundle through Account & Usage and for the unlocked model (upgrade at 15:47 UTC, a turn served by the newly unlocked model); the b3 run saw the model usable but started already on the higher plan; the focus path is tested only. Account & Usage names "Organization-managed" only for a plan an organization owns. [code] (`src/integrations/tierResolver.ts`, `tierRevalidation.ts`; `accountPresentation.ts`)

**Own-key sign-in.** `agi-workforce.signInProvider <id>` runs `agi login <id>` in a terminal after checking the id against a strict pattern. [code] (`src/providers/terminalProvider.ts`)

**Other credential.** `agi-workforce.setApiKey` stores an AGI API key in SecretStorage. [code] (`src/core/commandSetup.ts`)

**Identity provider.** Account identity is the AGI web account; the identity vendor behind the approval page is [unknown] from this folder.

## Modes: Local, own key, Cloud

The code names the three trust modes `local`, `byok` and `managed` (Managed Cloud). The chat header names the boundary before a request is sent. [code] (`src/features/model-picker/reachability.ts`; `README.md` Privacy)

| Mode | Supported | Who | How and evidence |
| --- | --- | --- | --- |
| Local | Yes, through the CLI app-server (Ollama, LM Studio). | Anyone, no AGI account needed. | Implemented; not run on 0.0.2 (no local runtime on the test machine). |
| Own key (BYOK) | Yes | Anyone with a provider key. | Keys are held and used by the CLI. Seen on a pre-rename 0.0.2 build with a Free account (S15.28, partial). Not re-run on 2026-12-13. |
| Cloud (Managed Cloud) | Yes, on plans with `developer_surfaces`. | Premium (`premium`) and above; Free are blocked from managed models. | Seen working 2026-12-13 on Premium, Max, Ultra and Team accounts (dev bundle, b2, b3). [code] (`packages/contracts/types/src/billing-catalog.ts`; `src/features/model-picker/modelConstants.ts`) |

The harness catalog marks `vscode/local-chat` and `vscode/byok-chat` as `unwired` and `vscode/managed-chat` as `implemented`; the unwired flags lag the implementation (known flaw `VSCODE-LOCAL-CHAT-PROFILE-UNREQUESTED-01`). [code] (`packages/ai/model-registry/catalog/harnesses.json`)

**Own key after signing in to Free.** A plan gate alone would refuse every non-local model on a plan without `developer_surfaces`, which took the own key away on sign-in to Free. The sidebar and **AGI Code: Select Model** now also read the CLI's per-model verdict (`hostModels` from the local model listing): on a plan without managed editor models, a model the CLI reports reachable on the user's key or a local runtime is offered under "Your providers" and sent. Auto stays off Free. A model the CLI could only send to managed cloud is still refused with the upgrade path, and the picker names Premium or above as the unlock. Paid plans keep the plan gate, because the CLI sends an in-plan model to managed cloud before the user's key. The sidebar picker lists models without the active thread's route, because a sidebar turn on another provider starts a new session; **AGI Code: Select Model** still applies the route (known flaw `VSCODE-SELECT-MODEL-ROUTE-LOCK-01`). [code] (`modelConstants.ts` `hostRunnableOffPlan`, `managedModelUnlockText`; `ChatStateManager.ts`; `src/__tests__/chatStateManager.test.ts`)

**Unresolved tier.** With no known tier the extension treats the account as `byok`. [code] (`src/integrations/tierResolver.ts`)

**Boundary rules.** A Local default model is never swapped for a Cloud model; Cloud-only utilities refuse and send nothing when the default is Local; switching provider mid-thread across a boundary starts a new thread. [code] (`src/core/cloudModelBoundary.ts`; `src/integrations/providerSwitchGuard.ts`)

**Execution boundary.** Local runtime and tools run on the user's machine. Managed Cloud chat, inline completions, memory, usage, feedback, dictation and cloud tasks need AGI servers. Cloud dictation opens a browser page, since a webview has no microphone. [code] (`README.md`; `docs/product/surface-feature-matrix.md`)

Whether free Local use needs the CLI's own sign-in is decided inside the CLI: [unknown] from this folder (see `knowledge-base/30-surfaces/cli.md`).

## Approval modes (decision E44 follow-through)

The shared developer approval modes read **Plan**, **Ask first**, **Edit and run** and **Bypass permissions** (`DEVELOPER_AGENT_MODE_LABELS` in `packages/contracts/local-runtime/src/developer-session.ts`); VS Code adds the edit-only **Edit automatically**, which edits on its own and asks before every command (`src/features/permissions/editAutomatically.ts`). No mode reads "Auto"; the model picker keeps Auto. The mode menu has one-line hints, a check on the chosen row, and the `agiWorkforce.agent.mode` setting shows the same labels. The palette's Choose Agent Mode offers all five through the chat's own mode change, so Bypass consent still fires. Seen working 2026-12-13 (dev bundle; `composerControls.webview.test.ts`). The web hosted tool approval short label is still "Auto" (WEB-COMPOSER-AUTO-COLLISION-01). [code]

**What each mode asks.** In Ask first each edit is its own question, with two answers, **Allow** and **Deny**; the arrow beside Allow holds the wider ones (Allow all edits in this chat, Always allow). Commands the CLI's default rules allow (`npm test`, `cat`, `ls` and others) run without a question (CLI-EDIT-RISK-IGNORES-CHECKPOINTS-01). Plan reads files and changes nothing. Which mode asks was seen working on 2026-12-13, with the earlier card. Bypass asks for consent with its risks, then a second time to restart the local runtime (VSCODE-BYPASS-SECOND-RESTART-QUESTION-01), shows "bypass" in the status bar, and then runs commands without a question, a read outside the workspace included (seen 2026-12-25).

**Each chat has its own mode.** The mode under the message box is what the next message runs in, wherever it comes from: this window, another window, the phone, Resend, Branch, a queued message or a follow-up. `chatMode` in `src/features/permissions/chatModes.ts` is the one place every sender asks: what an open view of the chat shows, else the mode the chat was left in (kept for all windows of the machine), else the `agiWorkforce.agent.mode` setting. A chat without a message follows the setting. Edit automatically stays in its chat. Bypass is never kept; when it ends, every chat in it shows Edit and run. A chat open twice shows one mode. When the mode is changed while a reply runs, one line says that it counts from the next message, or at once for everything that comes next when it is stricter; the running reply keeps its mode, because the CLI takes a mode only at the start of a turn. A follow-up joins the running reply only when that reply has the mode the chat shows, else it waits for the next turn. [code] (`src/__tests__/chatModePerChat.test.ts`); tested, not yet seen in a running VS Code.

**The Chat view of VS Code.** `@agi` shows no mode and uses the setting, or the stricter mode of the same session when the AGI Code view knows it. In Plan mode only a short list of whole answers ("proceed", "go ahead", "run the plan" and a few more, English only; a bare "yes" is not one) right after a finished plan starts the work; anything else stays a plan. [code] (`src/features/chat-participant/chatParticipant.ts`)

**The question.** It stands above the message box and shows the change itself, with old lines in red and new lines in green, or the command. A line under it says why AGI asks when there is a special reason, and "This cannot be undone." only for a serious request that cannot be taken back; there is no rating of the danger. While it waits, the message box says "Or tell AGI what to do instead", and what is typed there goes to AGI with the refusal. A button opens the proposed file in the editor, where it can be changed first and answered with Allow Change or Deny Change in the title bar. A line in the chat keeps the outcome. A question AGI asks the person stands in the same place, with its choices and Skip. [code] (`src/features/sidebar-webview/webviewContent.ts` `renderApprovalCard`, `renderQuestionCard`; `src/features/permissions/proposedChangeReview.ts`)

## The message box and the header

One row of tools stands under the text: the plus menu, the mode, the model and Send. The plus menu holds files, Picture, Selection, Open editors, Problems, Git changes, Terminal output and Web page, then Commands and Browse the web. Commands opens the same list as typing `/`; there is no separate list of actions. Plan is one of the modes, not a line in the plus menu. The mode button is named "Mode:" and the mode, and its menu holds only modes. Reasoning effort is at the bottom of the model menu, and the model button is named "Model:" with the model and its effort. Under the box stands where the chat runs and, once a reply measured it, a ring with the share of the context used; pressing it shortens the chat. [code] (`src/features/sidebar-webview/webviewContent.ts`)

The header has Chats (the list of chats, with the field Search chats), New chat and More. More holds Projects, Artifacts and Tasks, then Customize with Output style, Next message effort, Connectors, Memory, Personalization, Skills, Plugins, MCP servers, Hooks and Instructions, then Settings, Help and the account. [code] (`src/features/surfaces/surfaceMenu.ts`)

## Changes in the editor

**Proposed.** Apply on a code block, and Fix Issue, Refactor Code and Generate Docs on a Cloud model or the user's own key, show the change in the file with Accept, Reject and the counts above it; a notice says that it is ready. With a Local model these three run in the chat. Fix writes at once only with `agiWorkforce.autoApplyFixes` on. [code] (`src/platform/applyEdit.ts`; `src/core/runInlineCommand.ts`; `src/providers/diffDecorationProvider.ts`)

**Written.** Lines a reply wrote in an open file are marked green with Keep, Undo and compare above each change; `agiWorkforce.markAgentEdits` turns the marks off. Every reply lists the files it changed with Review and, on the newest one, Undo, which names every file before it puts anything back. [code] (`src/providers/agentEditMarks.ts`; `src/features/sidebar-webview/turnFiles.ts`)

**Bring the branch in.** On an AGI Code cloud session this fetches exactly that branch and only moves it forward. The note says how many commits came in, or that the newest one is already here. A branch with commits of its own is left as it is, and a branch the cloud no longer has is named as not found; in both cases nothing changes. [code] (`src/features/context-handoff/cloudBranch.ts`; `src/__tests__/contextHandoff.test.ts`)

**Right-click menu.** The commands for code are in one submenu, AGI Code. [code] (`package.json` `agi-workforce.editorMenu`)

## The agent's terminal

Agent commands run under the CLI's command sandbox: they read the whole machine except the credential locations (a shared deny list, `crates/agiworkforce-sandbox-policy/src/full_read.rs`, mirrored in `packages/contracts/local-runtime/src/filesystem.ts`) and the shared temporary folders, and write only the workspace roots and the command's own scratch, so a toolchain under the home folder (nvm, cargo, pyenv) starts. In every mode but Bypass, a command that names a path outside the workspace or a credential file asks first, as a one-time decision with no Always allow and no session approval, and a secret read is rated Medium. A sandbox refusal tells the model it came from AGI's sandbox and not to suggest changing OS privacy settings. Each command gets an owner-only scratch folder under the user cache folder, swept after 24 h when a killed CLI left it. Release gate G1 passed in the real UI on 2026-12-13 (debug CLI 06:22:58 and the 09:52:39 re-canary). Linux is statically checked only. [code] (`apps/cli/src/sandbox.rs`; `apps/cli/src/features/exec/tools/bash/mod.rs`); limits: CLI-COMMAND-SCRATCH-PER-COMMAND-01, CLI-COMMAND-CACHE-WRITES-01.

**Stop.** Stop ends the turn. The files the reply had written are listed under it with Undo and Review, as after a finished one, and a reply that failed lists them too: the CLI saves the after-snapshot of a stopped turn once its processes have ended. When the reply started a background command that is still running, a notice names it with Stop it and Keep running. Queued follow-ups are returned to the composer, not sent ("N queued message(s) were not sent"). Seen working 2026-12-13. A message steered into a reply that stopped or failed before the agent read it comes back to the composer too, with its attachments, and the chat says so. The files of a command, subagent or MCP tool count as the reply's own from the moment it starts, so a Stop in the middle of one lists them; one that was never allowed to run claims nothing. A message stopped before its reply starts, for example while it waits for a restart, comes back the same way with its files and mentions. These three are tested, not driven. [code] (`ChatStateManager.ts` `_offerToStopBackgroundCommands`, `_holdQueuedSendsAfterStop`, `_returnUnsentSteers`; `apps/cli/src/features/exec/tools/mod.rs` `UntracedWriter`)

**Run in background.** A row for a command the agent waits on has "Run in background" when the CLI offers `backgroundCommandDetach`. The command stays in its sandbox, loses its time limit, outlives the turn and joins the chat's background commands; the agent is told that it moved and is told once when a background command ends (with its next tool results, or at the start of the next turn), as long as that CLI process runs. Stop ends it even when a process that left its group still holds its output; the list and the output then say that it may still run. Tested, not driven. [code] (`apps/cli/src/terminals.rs`, `apps/cli/src/process_tree.rs`; `ChatStateManager.ts` `_moveToBackground`)

**Subagents stay in the foreground.** A running subagent has no such action, and the CLI cannot offer one without a rewrite: the turn starts its subagents together and waits for all of them inside one tool step, so no result can come back for one of them while the others run; and the turn owns them, so when it is interrupted every subagent is shut down and its commands are stopped. It would need a wait for each subagent, a manager that outlives the turn and results that a later turn can read. [code] (`apps/cli/src/agent/chat.rs` `run_task_batch`; `apps/cli/src/subagent.rs` `wait_all`, `shutdown_all`)

**Continue after a reload.** While a turn runs, the chat surface keeps a record in workspace state: chat id, time, the approval mode as last chosen (Edit automatically included), whether the turn ran in Bypass mode, whether an approval is open, the tools turned off and, for a managed chat, a digest that tells whether the same account is signed in, never what was written. A change of the mode or the tools during the turn is recorded at once, so the turn never goes on with looser limits than the last ones chosen; when another window gave the chat a stricter mode in the meantime, that one counts. After a reload the chat view opens if it was hidden, the chat reopens and goes on once, with Stop, like any reply that runs; that message carries no open file or selection, and it tells the runtime that nobody sent it (`unattended`), so in Edit and run every step of the chat asks from then on. Up to an hour later the chat is still shown again, but it waits with Retry when the window comes back more than two minutes after the last record (the record is renewed every minute, so a closed window is not taken for a reload), when another account or none is signed in, when the account does not show the chat, when an approval was open, when the turn ran in Bypass mode or Bypass is chosen now, when the reply had finished, when another window holds the chat, or when the cut-off turn was itself such a continuation. A turn that still runs in the CLI is picked up instead, and a turn that ended at its step limit keeps its notice; a chat never does both. After Stop, or with `agiWorkforce.continueAfterReload` off, nothing goes on and a hidden chat view stays hidden; the chat is there with Retry when it is opened. Tested, not driven. [code] (`src/features/sidebar-webview/interruptedTurn.ts`; `src/extension.ts`)

**What a chat shows of a sent message.** The stored message joins the typed text with the editor's context. The panel keeps the typed text and where the context stands in it in workspace state, from the moment the turn starts, and copies both when a chat is branched or forked from the editor. Another client shows the stored text as it is. [code] (`src/features/sidebar-webview/typedMessages.ts`)

**A new chat while a reply runs.** New chat, `/clear` and the command ask first: stop the reply, or keep it and open the new chat in an editor tab. [code] (`ChatStateManager.ts` `_agreesToEndReply`)

**Commands with words.** `/compact` passes the words on as what the summary should keep, when the CLI offers `threadCompactInstructions`. Any other panel command typed with words is not sent to the model; the message box says that it takes none. `/btw` is answered while a reply runs, from the steps it has finished. [code] (`webviewContent.ts` `asideCommand`; `apps/cli/src/agent/chat.rs` `SideView`)

## What the agent reads from the editor

**Tools.** When the CLI and the extension both offer it (`editorContext`), the agent has three tools that only read: `editor_problems` (errors and warnings of the folder or of one file), `editor_tabs` (open tabs, the active file and the selection) and `editor_terminal` (the newest terminal commands with their exit code and the end of their output). They are not offered in the terminal UI, in a one-shot run or to another client, and they work in Plan mode. The Editor row of **Tools for this session** turns them off for a chat and shows only for a CLI that has them. An editor that does not answer in 10 seconds is reported to the agent in words. Tested, not driven. [code] (`apps/cli/src/editor_context.rs`; `src/data/editorAnswers.ts`)

**Limits.** Terminal text asks first in every mode but Bypass and can be allowed for the session. Files outside the folder and commands run elsewhere are left out. Recognized keys and passwords are removed, named ones such as `DB_PASSWORD=` and a private key that was cut on one side included, and the text is marked as untrusted. One answer stays under the 50 KB of any other tool result and says what was left out. The terminal needs VS Code's shell integration. Terminal output a person attaches or asks to explain, and the git diff they attach, lose the same secrets; both sides are tested with one list of samples (`packages/platform/utils/src/__fixtures__/secret-samples.json`). [code] (`apps/cli/src/secret_redaction.rs`; `packages/platform/utils/src/secretRedaction.ts`; `src/providers/terminalProvider.ts`)

## Custom agents

More, `/agents` and **AGI Code: Show Agents** open a list of the agents the CLI loads from the project and the home folder (`agents/list`, capability `agents`), with where each comes from and why one is not used. From it a person opens the file, creates an agent (Personal or This project) or removes one; Remove asks with the agent's name and moves the file to the Trash. Tested, not driven. [code] (`apps/cli/src/agents.rs`; `src/features/surfaces/capabilityManagement.ts` `manageAgents`; `src/features/surfaces/agentAuthoring.ts`)

## Model sheet and effort

The model sheet (the owner's design, ported into the tree on 2026-12-13) opens at its top with focus in search, lists one line per model (name, one capability, speed), names a plan only on a row locked behind an upgrade, and opens within 1.5 s with catalog rows, adding local models when discovery settles. A collapsed provider row says how many models it holds back. Reasoning effort, at the bottom of the sheet, offers the levels the chosen model takes, and the chosen effort is the one requested (seen in the server records). When the server runs a turn at a lower effort than picked, the editor does not say so (VSCODE-APPLIED-EFFORT-NOT-SHOWN-01). Signed out, the locked rows of every provider share one heading that asks to sign in or add your own provider key, and each row names its provider (seen 2026-12-25). [code] (`src/features/sidebar-webview/webviewContent.ts`; `src/features/model-picker/modelConstants.ts`; `src/protocol/webviewMessages.ts`)

## Context, instructions and memory

**What a turn carries.** Only what the composer strip shows: the active file chip (with a one-line cursor location), a selection chip with the right line range, `@` mentions and files added with Add File to Context. Open tabs are never context on their own. A file outside the session folder travels as text; a file changed since it was attached is attached again marked updated. Credential and git-ignored files are withheld with a notice. In a multi-root window mentions resolve by folder name. Seen working 2026-12-13 (dev bundle, Managed Cloud). [code] (`src/data/composerContext.ts`; `src/features/chat-participant/promptReferences.ts`; `src/data/mentionSearch.ts`; `apps/cli/src/agent/mod.rs`)

**Instructions.** The CLI loads the global file, ancestor `AGENTS.md` and `CLAUDE.md`, and, when a file below the root is worked on, the instruction files between the root and that folder, once each, but only files git tracks unchanged from HEAD and never under dependency, build or ignored folders. The Context surface lists exactly what the CLI loads, in order. Seen working 2026-12-13. [code] (`apps/cli/src/compaction.rs`; `src/data/projectInstructions.ts`)

**Account project.** The project applied in the workspace is stored with its name and instructions. They are read again from the account before a turn, at most every 30 s and with a wait of at most 3 s (`PROJECT_READ_FRESH_MS`, `PROJECT_READ_BUDGET_MS`); when the account does not answer, the stored copy stands. On a Cloud turn the server adds the instructions and files while the account keeps the chat in that project. Otherwise the CLI adds the instructions, the files are not used, and the strip reads "Instructions only" with one of four reasons: the account does not show the chat, keeps it outside the project, could not save it, or has no such project to work with (archived, deleted or not its own). The CLI learns of a move or a deletion only when it next saves the chat, so the first answer after one can come without the project. One notice after the answer says it, and offers **Continue in a copy** for the first two; `@agi` prints it under the reply. A chat goes on in the account it was begun in, so after **Sign chats in as A** a chat begun as B is not saved to A without a copy. A restored project is used again when the chat is opened, or with a message a minute or more later. On Local and own-key turns the instructions go in the message text, without the files. The "Instructions only" part needs the first CLI release after 0.0.1 (capability `cloudProjectInstructions`); with 0.0.1 the instructions go in the message text and nothing says that files were left out (VSCODE-OLDER-CLI-PROJECT-FILES-UNSAID-01), and a Cloud turn in an archived project fails. Seen working locally 2026-12-26, except the reason "could not save it", which is tested only; not released. [code] (`src/features/surfaces/turnAccountContext.ts`; `src/features/projects/activeProject.ts`; `ChatStateManager.ts` `_tellChatStanding`, `_continueInCopy`; `apps/cli/src/platform/runtime/account_copy.rs`)

**Memory commands.** "Remember that ..." and "Forget ..." run as account memory commands before the turn; a forget the server marks for confirmation opens a modal that names the memories. Seen working 2026-12-13 (refused, stored, recalled, forgotten). The passive-learning half waits on the surface label (MEMORY-COMMANDS-VSCODE-01). [code] (`src/memory/memoryCommands.ts`)

## Checkpoints and restore

A turn's checkpoint records which files its own tools wrote. Review and the reply's "N files changed" cover only those files; files changed by another chat or a person are named apart. **Restore code** previews the revert and lists (i) files this chat wrote, restored; (ii) files changed while a command turn ran, ticked by default and untickable; (iii) files changed after the turn or by another chat, unticked and restored only when ticked; the modal names what will change. Two chats in one folder each report and restore only their own files; a later user edit is kept. In a Cloud chat, restoring the conversation also removes the messages from the account, once the CLI that does it is released. **Review** opens VS Code's own diff (one file) or multi-file diff (several), the before side read-only from the checkpoint. Seen working 2026-12-13 (dev bundle, debug CLI 08:52); a command turn's restore is crate-tested only, and the strings are not localized. Desktop's Restore code skips the same files without naming them (DESKTOP-REVERT-SKIPPED-FILES-UNNAMED-01). Two checkpoint systems remain in the CLI (per-file rewind and worktree turn checkpoints). [code] (`crates/agiworkforce-worktree/src/checkpoint.rs`; `apps/cli/src/app_server/review.rs`; `ChatStateManager.ts` `_restoreFromTurnCheckpoint`; `src/features/sidebar-webview/turnChanges.ts`)

## MCP

User-scope servers added through Show MCP Servers persist across relaunches. Servers start side by side, a turn waits (bounded, with "Connecting MCP servers…") for its thread's MCP load, a tools-only server is never asked for prompts, and a server that failed slowly is skipped for 5 minutes across processes. **Project servers** (`.mcp.json` in the repository) never start before the user approves that exact launch, on every entry point (Test connection, Show tools, Server details, sign-in, session load) and every transport; a Needs-approval row offers only **Review and approve**, a modal naming the program, arguments, folder, environment names, sandbox and reach. After approval the server loads into chats already open. Claude Code style `"type": "http"` entries load. Release gate G4 passed 2026-12-13 (UI on the dev bundle, headless on debug CLI 08:36 for every transport; acceptance F on b3). Approval starts the server once per reloaded session (CLI-MCP-APPROVAL-STARTS-SERVER-TWICE-01). Remote MCP with OAuth was not exercised. [code] (`apps/cli/src/mcp/mod.rs`, `mcp/consent.rs`; `apps/cli/src/app_server/surfaces.rs`, `developer_host.rs`; `src/features/surfaces/capabilityManagement.ts`)

## Skills budget

Coding sessions sync the account's catalog skills into the CLI and list them in the system prompt as one short line each within 8,000 characters (own and project skills first, then plugins, then the account catalog); a skill left out of the index still loads by name. The sync skips unchanged skills, keeps what arrived when the catalog rate limit answers 429, and continues next session. Measured 2026-12-13 on a one-word turn: 29,570 prompt tokens before the budget, 17,805 with all 63 skills after it, 14,921 with none. Which skills a coding surface gets by default is not declared anywhere, so marketing skills are synced too (SKILLS-CODING-SURFACE-DEFAULTS-01); the sync ignores the server's retry-after (VSCODE-ACCOUNT-SKILLS-RETRY-AFTER-01). The empty state suggests only skills the repository supplies. [code] (`apps/cli/src/skills.rs`; `apps/cli/src/cloud/skills.rs`; `src/features/sidebar-webview/startSuggestions.ts`)

## Free behaviour and open question 18

**What Free gets in the editor (option A, what the server enforces).** Local models and the person's own provider key through the CLI-hosted session; sign-in, plan display and an upgrade path. Cloud turns, Auto, Cloud inline completions, code review and suggest-terminal-command are refused. [code] (`docs/product/commercial.md`; `billing-catalog.ts`; `modelConstants.ts`)

**Open question 18** (`audit/decisions/open-questions.md`): the founder's 2026-12-03 instruction that no surface is held back for paid users (decision E35) conflicts with the catalog holding Cloud in the CLI and VS Code at Premium and up. This page documents option A as shipped behaviour, not a decision. The places to change together if it changes are the `developer_surfaces` tiers in `billing-catalog.ts`, `isManagedModelAccessBlocked` and `isAutoReachableForTier` in `modelConstants.ts`, the server's 403 for Free, the CLI paywall, `docs/product/commercial.md`, this page and the extension README.

**Free usage and Account & Usage.** On Free, Account & Usage shows only the upgrade path and no meters; on other plans it shows plan windows as "N% used" with their reset time and a usage history whose rows never print "null". The sidebar usage line shows only near a limit or when exhausted. At a full limit it says "Plan limit reached" and when it resets. Seen on Free and at 95% on 2026-12-25; a Free account known only from the CLI was not driven (VSCODE-CLI-ONLY-ACCOUNT-USAGE-01). [code] (`src/core/commandSetup.ts`; `src/data/usagePresentation.ts`)

## Free journey on a local build (2026-12-05 records)

A 0.0.2 VSIX packaged from the tree of 2026-12-05, an isolated VS Code 1.131.0 profile, a local compiled web app and the seeded `free` account. Records S3.01, S86.09, S78.19, S78.07, S15.28 and S109.22 (surface vscode). This build predates the AGI rename and the 2026-12-13 changes. [executed]

| Step | Result |
| --- | --- |
| Signed out, model left on Auto, first send | Not in the 2026-12-05 records. Seen once on 2026-12-04 without a record (known flaw `VSCODE-BYOK-PILL-WITHOUT-KEY-01`); the refusal headline "Sign in to AGI to run this model on your plan." is pinned by `src/__tests__/errorPresentation.webview.test.ts`, a unit test of the text, not a signed-out run. |
| Sign in (device approval through the CLI) | Works: the approval page names the Free account and the editor says "Signed in to AGI Cloud". Needs a local database migrated to the branch head; on a database 71 migrations behind, `/api/me` returned 503 and the editor said it could not confirm the session (fixed and tested 2026-12-13: it now says AGI Cloud did not answer and offers Try again). |
| Free, Auto send (no key, and again with a provider key present) | Refused in the editor with "This model is not available for your current plan or provider setup" and **Upgrade your plan**, which opens `/pricing`. No request reached the server. |
| Free, managed cloud utility (Suggest Terminal Command) | The server refuses with 403; the notification says the plan does not include Cloud in the CLI and VS Code, names the plans and offers Compare plans, Upgrade and Manage billing. |
| Free with a provider key in the CLI, a Sonnet model picked under "Your providers" and in **Code: Select Model** (the title before the rename) | Answered; the CLI connected to the provider directly and the local server saw no completion request. |
| Picker with the own-key thread live | Same editor list as before the thread: provider rows usable under "Your providers", managed rows under "Upgrade to Premium or above", Auto locked with its own line, Ollama and LM Studio shown as not running. |
| Code Review | Not run: the palette entry appears only with editor text focus. |
| Local mode | Not run: no Ollama or LM Studio runtime on the test machine. |
| Sign out | Works: server logout 200, and the CLI reports no authentication afterwards. |

**Refused send, current tree.** The rows above are dated runs and keep their wording. In the current tree a refused Cloud send no longer leaves a red "Not sent" bubble: the webview removes the bubble, puts the prompt back in the composer when it is empty, shows the empty state again if no message remains, and shows the error as one line (`refusedSend` in the error message from `ChatStateManager.ts`, handled in `webviewContent.ts`). The refusal copy and whether Auto is still preselected on Free were not checked. [code] (`src/__tests__/chatStateManager.test.ts`), not driven; the baseline pass of 2026-12-05 saw the old red bubble and card.

## Shared code

**Workspace packages the extension declares** (all `workspace:*`): agent-core, artifacts, client-runtime, cloud-contracts, design-tokens, i18n, ide-runtime, local-runtime-contract, observability, routing, sync, types, unified-chat, utils. [code] (`package.json`)

**Notable reuse.** Device sign-in in `client-runtime` is shared with CLI, Desktop and Chrome. The approval mode labels and the credential deny list mirror live in `local-runtime-contract`. The managed chat client comes from `cloud-contracts`. [code]

**The biggest shared piece is the CLI.** The Rust `apps/cli` app-server is the same engine behind Desktop local sessions; the extension is a client of it, so the sandbox, checkpoint, MCP and issuer changes of 2026-12-13 reach Desktop's local sessions too. [requirement] (`docs/product/suite.md`)

**Model catalog.** Model IDs come from `@agiworkforce/types` (`packages/contracts/types/src/model-catalog.ts`). [code]

**Not shared.** The sidebar UI is its own webview (`ChatStateManager.ts`, `webviewContent.ts`), not the shared unified-chat React UI. [code]

## Build, run and test

Commands come from `docs/agent-context/commands.json` (key `vscodeExtension`) and `package.json` scripts. The filter name is `agi-workforce`.

| Goal | Command |
| --- | --- |
| Typecheck | `pnpm --filter agi-workforce typecheck` |
| Unit tests | `pnpm --filter agi-workforce test` (Vitest, `vscode` aliased to a mock) |
| Webview tests | `pnpm --filter agi-workforce test:webview` |
| Lint | `pnpm --filter agi-workforce lint` |
| Build | `pnpm --filter agi-workforce build` |
| Package VSIX | `pnpm run package`, then `pnpm run verify:package` |
| Native tests | `pnpm --filter agi-workforce test:integration` |

**Heavy jobs** go through `scripts/dev/heavy-job.sh` and scoped tests through `scripts/dev/light-job.sh` (AGENTS.md section 12).

**Driving the real UI.** The 2026-12-13 runs used a Playwright Electron driver over VS Code 1.150 with isolated profiles, a GUI lock so one test window runs at a time, `window.dialogStyle: custom` so modal dialogs are in the DOM, and captured `shell.openExternal` URLs opened in an isolated headless browser. The harness lives outside the repository with the archive.

## Release state

**Implementation.** The 2026-12-13 work is on main and passed release gates G1 (command sandbox), G2 (every High finding fixed and replayed), G3 (suites) and G4 (MCP project approval) on b3. Level: seen working locally; not released. [executed]

**Version.** `package.json` is `0.0.2`, flagged preview. The only release tag is `v-vscode-0.0.1`. [code]

**Release pipeline.** On a tag push or manual dispatch the workflow runs the checks, packages, scans and installs the exact VSIX in a clean profile under xvfb, then a protected job publishes by Microsoft Entra OIDC. [code] (`.github/workflows/release-vscode-extension.yml`; `docs/runbooks/vscode-marketplace-publish.md`)

**Marketplace.** Preview 0.0.1 was uploaded by hand and was publicly available on 2026-11-30 (record `test:apps/web/e2e/download-page.spec.ts`; [listing](https://marketplace.visualstudio.com/items?itemName=agiworkforce.agi-workforce), page fetched 2026-12-05). The website release registry marks VS Code "Available now" with that listing as the install action. [code] (`apps/web/lib/surface-status.ts`)

### From hand upload to pipeline release

The canonical procedure is `docs/runbooks/vscode-marketplace-publish.md`. The environment check state below was read on 2026-12-04.

Engineering steps:

1. Make `node scripts/release/check-release-environments.mjs` print `OK`. On 2026-12-04 it failed on other surfaces' settings, and the runbook sets publish variables only after it passes.
2. Set the two Azure variables on the `vscode-marketplace` environment once the founder has the identity.
3. Keep `apps/extension-vscode/package.json` above 0.0.1 (0.0.2 today) and keep the README, `CHANGELOG.md` and listing claims in step with it.
4. Package main, run the surface checks and the native host test on that VSIX (`test:integration:package`), drive the Free, Local and own-key journeys and record the runs.
5. Open VSX needs no new dependency: `ovsx` is already pinned in `package.json` `devDependencies` (since 2026-11-12).

Founder steps: create the Microsoft Entra publish identity with a federated credential for the `vscode-marketplace` environment and add it to the `agiworkforce` publisher; choose the version and channel and push the tag; approve the publish job after comparing the artifact's VSIX name and SHA-256 with the tag; optionally claim the Open VSX namespace and set `OPEN_VSX_PUBLISH`. Details are in the runbook.

**CLI requirement.** Extension chat needs the AGI CLI, version `MINIMUM_SUPPORTED_RUNTIME_VERSION` (0.0.1) or newer. The core journey works on the published CLI 0.0.1, but the 2026-12-13 CLI fixes (command sandbox and its approval rules, MCP project approval, checkpoint attribution, issuer binding, skills budget) and what a chat does apart from its account or project (Account project, above) ship only with a new CLI release. The CLI source is at 0.0.11 and unpublished; blocker 14 still governs (`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`). [code]

## Differences from the unified experience

**By design (Host Developer domain).** Sessions are workspace scoped and kept by the CLI on the machine. Local and own-key sessions never leave it. A session on AGI Cloud is also copied by the CLI after each turn to the chat history of the account it was begun in, against VS-SYNC-001 (open question, `docs/product/requirements.md` section 25; details in `knowledge-base/30-surfaces/cli.md`, Sessions and the account). Chat, history and tools depend on the local CLI process. Cloud tasks, projects, schedules, connectors, artifacts and memory show as account surfaces, not the shared web UI. [code]

**Absent here (per the matrix).** Library, research reports, study mode, image and video generation, camera, screen capture, desktop driving, provider Fast mode, event triggers and administration. The Marketplace updates the extension, not the extension itself. [requirement] (`docs/product/surface-feature-matrix.md`)

**UI.** The editor has its own webview and theme tokens (checked by `check-vscode-theme-tokens.mjs`), using `unified-chat` only for markdown, math and fence helpers. [code] (`src/webview/render.ts`; `package.json` lint script)

**Recorded differences** (`audit/ledger/feature-surface-map.json`): VS Code turns are labelled `cli` (code-sessions, vscode cell); a chat cannot be renamed here, while Desktop and the CLI can (VSCODE-CHAT-RENAME-MISSING-01); coding surfaces have no skill defaults (skills, cli cell); desktop Restore code does not name skipped files (code-sessions, desktop cell).

**Plan gate difference.** Managed models in the editor need Premium or higher (`developer_surfaces`), while Free includes managed chat on web. [code]

## Gaps

Defects live in `audit/registers/known-flaws.md`; this table points to them and does not copy their status.

| Gap | Basis |
| --- | --- |
| Free cannot use Cloud models in the editor (open question 18). | [code] `billing-catalog.ts` |
| New registration from the VS Code sign-in could not complete locally (Turnstile, Clerk user cap). | Record S3.02 (blocked) |
| VS Code turns are labelled `cli` at the server (CLI-SURFACE-LABEL-VSCODE-01). | [executed] 2026-12-13 |
| Coding surfaces sync every catalog skill (SKILLS-CODING-SURFACE-DEFAULTS-01). | [executed] 2026-12-13 |
| The applied effort is not shown when the server lowers it (VSCODE-APPLIED-EFFORT-NOT-SHOWN-01). | [executed] 2026-12-13 |
| With the published CLI 0.0.1 the panel does not say when a chat is answered without its project's files (VSCODE-OLDER-CLI-PROJECT-FILES-UNSAID-01). | [code] `turnAccountContext.ts` |
| The cloud Code screens do not say that work not pushed is deleted 24 hours after the last use, as the website does (MOBILE-CODE-SESSION-KEEP-LIMIT-NOT-SHOWN-01). | [code] `src/features/trees/cloudSessions.ts` |
| When the answer to Run now on a schedule is lost and the Retry prompt is dismissed, the next Run now can start a second run once the first has ended (VSCODE-SCHEDULE-RUN-KEY-01). | [code] `src/features/schedules/scheduleActions.ts` |
| Right-to-left locales render left to right (VSCODE-WEBVIEW-RTL-DIR-01); new translations are unreviewed drafts (VSCODE-L10N-UNREVIEWED-DRAFTS-01); on-screen ja and ar were not captured (language packs not installed). | [code] |
| Local mode, Windows, Linux, remote, WSL and Dev Containers were not run. | no run |
| Not driven: accepting or rejecting single hunks inside the diff editor, expiry or account switch mid-turn, a real cloud handoff, remote MCP with OAuth, `@agi` in VS Code's Chat view (needs a GitHub Copilot sign-in), screen-reader announcements. | [executed] limits of the 2026-12-13 and 2026-12-25 runs |
| Other open VS Code rows, such as VSCODE-WINDOWS-CLI-INSTALL-INSTRUCTIONS-01, VSCODE-SELECT-MODEL-ROUTE-LOCK-01, and VSCODE-BYOK-PILL-WITHOUT-KEY-01. | Register section "VS Code extension" |
| On a paid plan, a model above the plan that the user's own key could run stays locked behind the upgrade; the picker has no per-row trust label to offer it truthfully. | [code] `isModelReachableForTier` |
| Web search in the CLI and VS Code needs the user's own search key. | [requirement] `audit/overview.md` (2026-09-27) |
| The 2026-09 audit defects (the `/` menu runs only six built-ins, unsaved edits dropped, attachment removal for odd filenames, memory off switch not stopping the runtime, ordered lists as bullets) were not re-checked. Enter during IME composition is now guarded in the webview (`webviewContent.ts` `isComposing`), and an answer can be copied and rated (`appendMessageActions`). | [unknown] for the rest; `audit/overview.md` |
| The live verification queue still holds unverified cells for vscode (accessibility, undo and redo, background work, task lists, session picker). | [requirement] `audit/live-check/codex-live-verification-queue.md` |
| Inline completions send code to AGI Cloud, so no fully local completion path exists. | [code] `cloudModelBoundary.ts`; `README.md` Privacy |

## How to verify

1. **Manifest facts.** Read `apps/extension-vscode/package.json` (version, engines, activation, commands, settings, `capabilities`).
2. **Sign-in.** Read `src/features/surfaces/accountAccess.ts`, `src/features/account-auth/deviceCodeActions.ts` and `deviceAuth.ts`; for the CLI side `apps/cli/src/tier_cache.rs` (`jwt_from_auth_store_for`).
3. **Modes and approvals.** Read `packages/contracts/local-runtime/src/developer-session.ts` and `src/features/permissions/editAutomatically.ts`.
4. **Checkpoints, MCP, skills.** Read the files named in those sections and their tests.
5. **Evidence.** Search `audit/ledger/verification-records.jsonl` for `vscode-readiness-2026-12-13`; each record names its archive path and the build in `environment.app`.
6. **Whole-app check.** Package the tree, install the VSIX in a clean profile with an `agi` binary on PATH, and drive the acceptance stages A to H; a Free, Local and own-key run of the current tree is still to do.

## Key facts

| Fact | Basis | Source |
| --- | --- | --- |
| Named AGI Code, package `agi-workforce`, manifest 0.0.2, publisher `agiworkforce`, preview. | read in the code | `apps/extension-vscode/package.json` |
| Chat and agent runs happen in a local `agi app-server` process, one per workspace root. | read in the code | `src/integrations/localRuntimeClient.ts` |
| Approval modes: Plan, Ask first, Edit and run, Bypass permissions, plus VS Code's Edit automatically. | read in the code | `developer-session.ts`; `editAutomatically.ts` |
| Managed models in the editor need `developer_surfaces` (Premium and higher). | read in the code | `billing-catalog.ts`; `modelConstants.ts` |
| VSIX b3 passed acceptance stages E and F, and b2 passed A, B, C, D, E2, G and H, on a local stack. | executed 2026-12-13 | records by `vscode-readiness-2026-12-13` |
| Marketplace 0.0.1 listing and VSIX download answered HTTP 200. | executed 2026-11-30 | Record `test:apps/web/e2e/download-page.spec.ts` |
| Free's Cloud access in the editor is open question 18. | stated decision gap | `audit/decisions/open-questions.md` |

## Open questions

- Should Free get any Cloud model access in the editor, or only Local and own key (open question 18)?
- Should Ask first ignore the CLI's default allow rules for commands such as `npm test` (CLI-EDIT-RISK-IGNORES-CHECKPOINTS-01)?
- Should the mic show when signed out (VSCODE-MIC-ON-ONE-PLAN-ONLY-01)?
- Which version the first pipeline release uses is the owner's call: 0.0.1 is taken on the Marketplace.
- Is the AGI CLI sign-in or account required for Local mode inside the CLI itself? Only the extension side was read.
- Which of the 2026-09 audit defects remain in current code (all but the IME Enter guard and the copy and rating of an answer are unchecked)?
- Is `@agiworkforce/observability` used at all in the extension? No direct import was found.
- The identity provider behind the device-approval page is not visible from this folder.
- Should `@agi` in VS Code's own Chat view be kept, now that chat participants are deprecated there?

## Project documents found out of date

- `apps/extension-vscode/README.md` ships as the Marketplace page: its settings table was checked against `package.json` and its sync statement corrected on 2026-12-26. Re-read it against the packaged build before any release, including the CLI requirement.
- `docs/work/vscode-readiness/README.md`: the board of the 2026-12-13 effort. Its decisions are recorded as E55 to E63 in `docs/decisions/2026-12-13-vscode-readiness-decisions.md`, so the board can go once its open items have an owner.
- `audit/overview.md` (2026-09-27): a point-in-time audit; its VS Code defect list predates the current code.
