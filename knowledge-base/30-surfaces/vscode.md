---
id: "SURF-vscode"
type: "surface"
title: "vscode app"
basis: "code inspection, project documents and the evidence records"
second_reader: "not challenged; corrected after the consistency check across pages"
last_reviewed: "2026-12-05"
revision: "a331aff2e6"
---
# vscode app

AGI Code is a chat and agent panel inside VS Code. It starts the AGI CLI's local app-server per workspace. It supports Local, own-key and Cloud, with Cloud models available on Premium (`pro`) or higher plans; Free and Basic get Local and own-key only (open question 18 asks whether that stays). Preview 0.0.1 was published to the Visual Studio Marketplace by hand and its listing and VSIX download answered on 2026-11-30; which version the Marketplace serves today is unknown. The source manifest is 0.0.2 and unpublished. A 0.0.2 VSIX was packaged and driven locally on 2026-12-05, but from an earlier commit plus uncommitted fixes; the current tree, renamed since, has not been packaged or driven.

## Status at a glance

Evidence levels follow AGENTS.md section 13: implemented, statically checked, tested, seen working, deployed. "Seen working" means driven in a running VS Code. Dates are the day the evidence was produced or read.

| Claim | Level | Basis |
| --- | --- | --- |
| Preview 0.0.1 is on the Visual Studio Marketplace | deployed (2026-11-30) | Record `test:apps/web/e2e/download-page.spec.ts` (web, 2026-11-30): the public listing and the 0.0.1 VSIX download returned HTTP 200. |
| Preview 0.0.1 answers a Local chat | reported, unrecorded | A clean-profile run with the signed AGI CLI and a local model on 2026-11-30 was reported in an earlier revision of this page, but no evidence record holds it (`audit/decisions/founder-actions.md` Checked 2026-12-04; `docs/product/demo-journeys.md` known gaps). Re-run and record it with `pnpm evidence:record`. |
| The Marketplace still serves 0.0.1 today | unknown | The listing page was fetched on 2026-12-05; its text names no extension version, and only an asset path shows 0.0.1. Check the Marketplace Version History. |
| A 0.0.2 VSIX built before the AGI rename | seen working locally, not deployed | Final VSIX built from commit `2a321c7b5f` plus two uncommitted changes (the own-key gate fix and the sidebar route revert, both now in commit `5ed6d27537`), driven in an isolated VS Code 1.131.0 profile against a local compiled web app and a seeded Free account (records S3.01, S86.09, S78.19, S78.07, S15.28, S109.22, surface vscode, 2026-12-05). The VSIX hash is in the records. |
| The current 0.0.2 tree | implemented, not packaged or driven | Commit `0de8f0bc47` (2026-12-05) later changed the manifest (command titles from "Code:" to "AGI Code:"), the README, `dictationCapturePage.ts` and webview snapshots. The candidate needs a re-package and re-run before release. |
| Free refusals, Free own-key send, sign-in and sign-out work | seen working locally, pre-rename build | The journey table below; S3.01 and S86.09 pass, S78.19, S78.07, S15.28 and S109.22 are partial in the records. |
| Local mode on 0.0.2 | not run | No Ollama or LM Studio runtime on the test machine (S15.28 and S109.22 limits). Local on 0.0.1 is reported only, without a record. |
| Cloud turns on a paid plan | never verified | No record drives Premium or higher in the editor. |
| Unit tests | tested in part | 190 Vitest files in `src/__tests__` plus 5 native Extension Host suites in `src/test/suite`. The only recorded run this review relied on is `chatStateManager.test.ts` (automated, pass, 2026-12-05). The full suite was not re-run for this page. |
| Release pipeline publishes through Microsoft Entra OIDC | implemented, never completed | The workflow exists; the only run, for `v-vscode-0.0.1` on 2026-11-21, packaged and then had both publish jobs cancelled (run 44930622914; package job success, both publish jobs cancelled, read with `gh run view` on 2026-12-05). |
| Windows and Linux hosts | unknown | The manifest allows any desktop host; no recorded run names a host other than macOS-class developer machines. The release workflow installs the VSIX under Linux xvfb. |
| Editor helpers (inline completions, hover, CodeLens, code review, terminal help), tree views, cloud tasks, schedules | implemented, not driven | Code and unit tests exist; no runtime record. Code Review was not reachable in the Free run (its palette entry needs editor text focus). |
| Remote Control | implemented, listed as coming soon | The plan comparison and surface menu label it coming soon (`REMOTE_CONTROL_RELEASE_STATE`, `planComparison.ts`, `surfaceMenu.ts`). |

## What it is and who uses it

**What it is.** AGI Code is the VS Code surface (surface:vscode) of AGI Workforce. It gives developers a sidebar chat, an editor-tab chat and an `@agi` participant in VS Code's own Chat view. It also adds editor helpers: explain, fix, refactor, tests, docs, code review, terminal help, hover, CodeLens and inline completions. [code] (`apps/extension-vscode/package.json`; `apps/extension-vscode/README.md`)

**Who uses it.** Developers who want an agent scoped to the repository they have open. Chat, agent runs and history are scoped to the workspace folder and run through the AGI CLI on the user's machine. [code] (`apps/extension-vscode/README.md`; `apps/extension-vscode/docs/CONTRIBUTING-NOTES.md` Purpose)

**Where it sits in the product.** The suite doc calls it the IDE-native developer assistant, workspace scoped. It belongs to the "Host Developer" domain with Desktop Code and the CLI, not to the consumer "Account Cloud" domain. [requirement] (`docs/product/suite.md`; `docs/product/surface-feature-matrix.md`)

**Platforms.** The web status helper lists the desktop operating systems. The manifest needs VS Code `^1.100.0`, runs in the workspace extension host (`extensionKind: ["workspace"]`) and does not support virtual workspaces. [code] (`apps/web/lib/surface-status.ts` `DESKTOP_OPERATING_SYSTEMS`; `package.json` `engines`, `extensionKind`, `capabilities.virtualWorkspaces`)

**Names.** Display name "AGI Code", package `agi-workforce`, Marketplace id `agiworkforce.agi-workforce`, publisher `agiworkforce`, pricing field "Free", `preview: true`. All 149 contributed commands are titled "AGI Code: ...". [code] (`package.json` `name`, `displayName`, `publisher`, `pricing`, `preview`, `contributes.commands`; `packages/contracts/types/src/product-names.ts`)

## How it is built

**Language and host.** TypeScript, bundled by esbuild into one Node CommonJS file (`out/extension.js`, `vscode` external). Two browser bundles are built for the webviews: `out/webview/render.js` and `out/webview/dictation.js`. [code] (`apps/extension-vscode/esbuild.js`)

**The agent lives in the CLI, not the extension.** The extension spawns `agi app-server` once per workspace root through `LocalRuntimePool` and `LocalRuntimeClient`. That process owns threads, turns, streamed output, approvals, cancellation and session history. Multi-root windows keep one runtime per root. Changing `agiWorkforce.cliPath` disposes the processes. [code] (`src/integrations/localRuntimeClient.ts` spawn of `app-server`; `src/extension.ts` `new LocalRuntimePool`; `apps/extension-vscode/docs/CONTRIBUTING-NOTES.md` Developer-session architecture)

**Three UI paths share one pool.** The `@agi` chat participant, the sidebar webview (`agi-workforce.sidebar`) and the editor chat panel use the same `LocalRuntimePool`. [code] (`apps/extension-vscode/docs/CONTRIBUTING-NOTES.md`; `src/extension.ts`)

**Cloud-backed editor utilities.** Inline completions, code review, suggest-terminal-command, feedback, memory, usage and dictation call AGI web APIs with the account token. Completions stream from `<apiEndpoint>/chat/completions` (default endpoint `https://agiworkforce.com/api/llm/v1`). [code] (`src/utils/api.ts`; `package.json` `agiWorkforce.apiEndpoint`)

**Activation is fault tolerant.** `activate()` guards `setupProviders` and `setupChat` separately, records failures in subsystem health and falls back to a degraded provider state so the sidebar view always registers. `src/__tests__/activationResilience.test.ts` locks this in. [code] (`src/extension.ts`; `apps/extension-vscode/docs/CONTRIBUTING-NOTES.md` Activation contract)

**Size.** 149 commands, one Activity Bar container `agi-workforce-sidebar` and one chat participant `agiworkforce.agi`. `src/extension.ts` is 526 lines and `src/utils/api.ts` 1,574. [code] (`package.json` `contributes`, counted 2026-12-05)

**Workspace trust.** In an untrusted workspace the local runtime is not started, inline completions are off, and settings such as API endpoint, CLI path, model and inline completion cannot be set by the workspace (`capabilities.untrustedWorkspaces.restrictedConfigurations`). The runtime pool reads `vscode.workspace.isTrusted`. [code] (`package.json` `capabilities`; `src/extension.ts`)

## Folder map and entry points

All paths are under `apps/extension-vscode/`.

| Path | What it holds |
| --- | --- |
| `package.json` | Manifest: activation events, 149 commands, settings, chat participant, scripts. |
| `esbuild.js` | Build script for the extension and webview bundles and the test build. |
| `src/extension.ts` | `activate()` entry point (`main` is `./out/extension.js`). Wires analytics, device heartbeat, providers, runtime pool, chat, URI handler, remote control. |
| `src/core/` | Setup and wiring: `commandSetup.ts` (commands including sign in and out), `chatSetup.ts`, `providerSetup.ts`, `subsystemHealth.ts`, `cloudModelBoundary.ts`, `statusBar.ts`, `outboundContentGuard.ts`. |
| `src/integrations/` | `localRuntimeClient.ts`, `localRuntimePool.ts`, `tierResolver.ts`, `providerSwitchGuard.ts`, `cliInstaller.ts`, `developerSessionHandoff.ts`. |
| `src/features/` | Feature folders: `sidebar-webview/` (chat UI), `account-auth/`, `surfaces/` (account access), `model-picker/`, `permissions/`, `cloud-tasks/`, `connectors/`, `projects/`, `artifacts/`, `schedules/`, `remote-control/`, `context-handoff/`, `inline-completions/`, `hover/`, `code-lens/`, `editor-utilities/`, `settings/`, `onboarding/`, `trees/` and others. |
| `src/providers/` | Editor panel, diff decorations, diagnostics, terminal, code actions. |
| `src/memory/` | Account memory client and store. |
| `src/utils/api.ts` | Account token custody, `/api/me`, usage, completion streaming. |
| `src/webview/` | Browser-side `render.ts` and `dictationPage.ts`. |
| `src/__tests__/` | 190 Vitest files. |
| `src/test/` | Native Extension Host test runner and 5 suites. |
| `scripts/` | `vsce-package.js`, `verify-vsix.mjs`, `check-vscode-theme-tokens.mjs`, `a11y-audit.mjs`, icon and VSIX helpers. |
| `media/` | Icons and walkthrough pages. |
| `apps/extension-vscode/docs/CONTRIBUTING-NOTES.md` | Contributor notes (excluded from the VSIX). `apps/extension-vscode/docs/preview/agi-cloud-chat-preview.html` is a Cloud chat preview page. |
| `README.md` | Marketplace listing copy (ships inside the VSIX). |

**Activation events.** Chat participant, sidebar view, chat panel, URI, a workspace file `.agiworkforce/instructions.md`, and `onStartupFinished`. [code] (`package.json` `activationEvents`)

## Sign-in

**Sign-in is optional for Local and own-key use.** An AGI Cloud account is needed only for Managed Cloud and cloud-backed extras (inline completions, memory, feedback). Local models and provider keys work through the CLI without an AGI subscription. [code] (`README.md` Requirements; `apps/extension-vscode/docs/CONTRIBUTING-NOTES.md` Quick start)

**Command.** `agi-workforce.signIn` calls `signIn` in `src/features/surfaces/accountAccess.ts`. If the CLI can start the login (`account/login` over the app-server), the extension opens the verification URL and waits via `account/login/wait`. If the CLI cannot, it falls back to its own device flow. [code] (`src/core/commandSetup.ts`; `src/features/surfaces/accountAccess.ts`; `src/integrations/localRuntimeClient.ts`)

**Device flow.** The extension requests a code with surface `vscode`, opens a browser approval page on the user's own computer (also in a remote window) and polls for the token. The paths and logic come from the shared `@agiworkforce/client-runtime` package. [code] (`src/features/account-auth/deviceAuth.ts`; `packages/client/client-runtime/src/deviceAuthorization.ts`)

**Device code actions.** On both paths (the CLI's login and the extension's own device flow) the sign-in code now also arrives as its own message, "Your sign-in code is <code>", with **Copy code** and **Open browser** buttons, because the progress notification cannot carry buttons. Copy code writes the code to the clipboard; Open browser opens the verification page. The progress notification is now titled "Signing in…" with the line "Approve the code in your browser." and success reads "Signed in." (the dated Free journey table below quotes the earlier "Signed in to AGI Cloud"). Seen in the baseline pass of 2026-12-05 before this change: a toast "Signing in to AGI Cloud…: Approve code <code> in your browser." with only Cancel, and a sidebar that showed the signed-out composer while the code was pending (whether the sidebar changed was not checked). [code] (`src/features/account-auth/deviceCodeActions.ts`, called from `deviceAuth.ts` and `src/features/surfaces/accountAccess.ts`; `src/__tests__/deviceCodeActions.test.ts`), not driven.

**Where the credential lives.** In VS Code `SecretStorage` (`agiWorkforce.apiKey`). The extension can also borrow the CLI's account token (`account/token`) when it holds none, after checking the owner through `GET /api/me?surface=vscode`. [code] (`src/utils/api.ts`)

**Refresh and sign-out.** Expired sessions renew through the shared refresh endpoint. `agi-workforce.signOut` calls `POST /api/auth/logout`, clears the tier and memory caches and also signs the CLI out; when the CLI sign-out fails it says so. [code] (`src/features/account-auth/deviceAuth.ts`; `src/core/commandSetup.ts`)

**Own-key sign-in.** `agi-workforce.signInProvider <id>` runs `agi login <id>` in a terminal. The id is checked against a strict pattern first because it reaches a shell. The app-server has no provider login call. [code] (`src/providers/terminalProvider.ts`)

**Other credential.** `agi-workforce.setApiKey` stores an AGI API key in SecretStorage. [code] (`src/core/commandSetup.ts`)

**Identity provider.** Account identity is the AGI web account; the identity vendor behind the approval page is [unknown] from this folder.

## Modes: Local, own key, Cloud

The code names the three modes as trust modes `local`, `byok` and `managed` (Managed Cloud). The chat header names the boundary before a request is sent. [code] (`src/features/model-picker/reachability.ts`; `README.md` Privacy)

| Mode | Supported | Who | How and evidence |
| --- | --- | --- | --- |
| Local | Yes, through the CLI app-server; the runtime schema names Ollama and LM Studio. | Anyone, no AGI account or subscription, Free and signed-out users included. | The CLI runs local models on the device. Implemented; a 0.0.1 run on 2026-11-30 is reported without a record; not run on 0.0.2. [code] (`README.md`; `src/integrations/localRuntimeClient.ts`) |
| Own key (BYOK) | Yes | Anyone with a provider key. | Keys are held and used by the CLI; calls go straight to the provider. Seen working on a pre-rename 0.0.2 build with a Free account (S15.28, partial: the key reached the CLI through its environment, and **Code: Sign In to a Provider**, now titled **AGI Code: Sign In to a Provider**, was not exercised). [code] (`src/providers/terminalProvider.ts`) |
| Cloud (Managed Cloud) | Yes, on plans with `developer_surfaces`. | Premium (`pro`), Max (`max`), Ultra (`max_15x`), Team (`team`), Team Premium (`team_premium`), Enterprise (`enterprise`). Free and Basic are blocked from managed models. | Models route through AGI servers. Implemented; the paid path was never driven. [code] (`packages/contracts/types/src/billing-catalog.ts` `PRO_TIERS`, `developer_surfaces`; `src/features/model-picker/modelConstants.ts` `isManagedModelAccessBlocked`, `isAutoReachableForTier`) |

The harness catalog marks `vscode/local-chat` and `vscode/byok-chat` as `unwired` and `vscode/managed-chat` as `implemented`. The unwired flags lag the implementation: the extension runs Local and own-key through the CLI (known flaw `VSCODE-LOCAL-CHAT-PROFILE-UNREQUESTED-01`). [code] (`packages/ai/model-registry/catalog/harnesses.json`)

**Own key after signing in to Free or Basic.** A plan gate alone would refuse every non-local model on a plan without `developer_surfaces`, which took the own key away on sign-in to Free. The sidebar and **AGI Code: Select Model** now also read the CLI's per-model verdict (`hostModels` from the local model listing): on a plan without managed editor models, a model the CLI reports reachable on the user's key or a local runtime is offered under "Your providers" and sent. Auto stays off Free. A model the CLI could only send to managed cloud is still refused with the upgrade path, and the picker names Premium or above as the unlock. Paid plans keep the plan gate, because the CLI sends an in-plan model to managed cloud before the user's key. The sidebar picker lists models without the active thread's route, because a sidebar turn on another provider starts a new session; **AGI Code: Select Model** still applies the route (known flaw `VSCODE-SELECT-MODEL-ROUTE-LOCK-01`). [code] (`modelConstants.ts` `hostRunnableOffPlan`, `managedModelUnlockText`; `ChatStateManager.ts`; `src/__tests__/chatStateManager.test.ts`)

**Unresolved tier.** With no known tier the extension treats the account as `byok`, which admits the whole catalog for provider admission by the app-server. [code] (`src/integrations/tierResolver.ts`; `src/__tests__/modelPickerTierGate.test.ts`)

**Tier source.** `GET /api/me?surface=vscode` returns the tier and a capability document. The tier is cached for 300 seconds (`TIER_CACHE_TTL_MS`), matching the CLI's cache. [code] (`src/utils/api.ts`; `src/integrations/tierResolver.ts`)

**Boundary rules.** A Local default model is never swapped for a Cloud model. Cloud-only utilities (code review, suggest terminal command, inline completions) refuse and send nothing when the default is Local. Switching provider mid-thread across a boundary starts a new thread, and a provider switch inside one thread needs a plan that allows it (`canSwitchProviderInThread`). The privacy mode allows local only, local plus byok, or all three. [code] (`src/core/cloudModelBoundary.ts`; `src/integrations/providerSwitchGuard.ts`; `reachability.ts`; `README.md` Privacy)

**Execution boundary.** Local runtime and tools run on the user's machine. Managed Cloud chat, inline completions, memory, usage, feedback, dictation and cloud tasks need AGI servers. Cloud dictation opens a browser page, since a webview has no microphone. [code] (`README.md`; `docs/product/surface-feature-matrix.md`)

Whether free Local use needs the CLI's own sign-in is decided inside the CLI: [unknown] from this folder (see `knowledge-base/30-surfaces/cli.md`).

## Free behaviour and open question 18

**What Free gets in the editor today (option A, what the server enforces).** Local models and the person's own provider key, through the CLI-hosted developer session; sign-in, plan display and an upgrade path. Cloud turns, Auto, Cloud inline completions, code review and suggest-terminal-command are refused. [code] (`docs/product/commercial.md` Free On Each Surface; `billing-catalog.ts`; `modelConstants.ts`)

**Open question 18** (`audit/decisions/open-questions.md`, unanswered on 2026-12-05): the founder's 2026-12-03 instruction that no surface is held back for paid users (decision E35, which records Chrome) conflicts with the catalog holding Cloud in the CLI and VS Code at Premium and up. The options are (A) keep it, today's behaviour; (B) open it to Free under Free's usage windows; (C) a narrow Free allowance without agent tools. This page documents option A as shipped behaviour and as a stated product question, not a decision.

**If the answer changes.** The places to change together are the `developer_surfaces` tiers in `billing-catalog.ts`, `isManagedModelAccessBlocked` and `isAutoReachableForTier` in `modelConstants.ts`, the server's 403 for Free, the CLI paywall, `docs/product/commercial.md`, and the copy in this page and the extension README.

**Free usage and Account & Usage.** When `getAccountToken` (`src/utils/api.ts`) returns a token, its own or one borrowed from the shared session, and the plan is Free, Account & Usage shows only the upgrade path and no meters (`src/core/commandSetup.ts` `agi-workforce.showAccountUsage`, the `freePlan` check). When it returns none and the account is known only from the CLI, `freePlan` is false. On other plans it shows session requests and tokens, a "Billed this session" line when the session was billed, and plan usage windows as "N% used" with their reset time (`src/data/usagePresentation.ts` `usageWindowRows`). The sidebar meter shows managed plan usage as percent remaining and adds a credit balance row whenever the server sends a balance (`src/features/sidebar-webview/ChatStateManager.ts` `buildUsageMeterBuckets`, `buildUsageMeterCredits`). Decision D-2026-12-01-09 says plan usage is a share and credits appear only for credits bought. Two open rows still ask whether the code meets it: `VSCODE-FREE-ACCOUNT-STATUS-CREDITS-01` (status bar credit estimate on every plan) and `VSCODE-CLI-ONLY-ACCOUNT-USAGE-01` (whether a CLI-only account on Free then sees usage and billing rows). Not driven. [code]

## Free journey on a local build (2026-12-05 records)

A 0.0.2 VSIX packaged from commit `2a321c7b5f` plus two uncommitted changes (the own-key gate fix and the sidebar route revert, both now in commit `5ed6d27537`), the CLI built from the same commit, an isolated VS Code 1.131.0 profile, a local compiled web app and the seeded `free` account. The records are S3.01, S86.09, S78.19, S78.07, S15.28 and S109.22 (surface vscode). This build predates the AGI rename (`0de8f0bc47`), so its command titles read "Code: ..."; the current tree needs a re-run. [executed]

| Step | Result |
| --- | --- |
| Signed out, model left on Auto, first send | Not in the 2026-12-05 records. Seen once on 2026-12-04 without a record (known flaw `VSCODE-BYOK-PILL-WITHOUT-KEY-01`); the refusal headline "Sign in to AGI to run this model on your plan." is pinned by `src/__tests__/errorPresentation.webview.test.ts`, a unit test of the text, not a signed-out run. |
| Sign in (device approval through the CLI) | Works: the approval page names the Free account and the editor says "Signed in to AGI Cloud". Needs a local database migrated to the branch head; on a database 71 migrations behind, `/api/me` returned 503 and the editor said it could not confirm the session (`VSCODE-CLI-SIGNIN-503-MESSAGE-01`). |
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

**Files importing each package** (single-quoted `from '@agiworkforce/<name>'` imports under `src/`, counted 2026-12-05): types 155, cloud-contracts 43, local-runtime-contract 23, utils 7, ide-runtime 6, agent-core 4, i18n 4, client-runtime 3, design-tokens 3, routing 2, sync 2, unified-chat 2, artifacts 1, observability 0. `observability` is declared with no such import; whether it is reached another way is [unknown]. `unified-chat` is used by `src/webview/render.ts` (markdown plugins, math, assistant fences) and one webview test. [code] (grep of imports)

**Notable reuse.** Device sign-in in `client-runtime` is shared with CLI, Desktop and Chrome (surface type `cli|desktop|vscode|chrome`). The managed chat client comes from `cloud-contracts` (`createManagedCloudChatClient`). Memory sync uses `@agiworkforce/sync`, task classification `@agiworkforce/routing`, and terminal, diagnostics and glob helpers `ide-runtime`. [code] (`src/utils/managedCloudChat.ts`; `src/memory/accountMemoryClient.ts`; `src/integrations/routingTask.ts`; `src/providers/terminalProvider.ts`)

**The biggest shared piece is the CLI.** The Rust `apps/cli` app-server is the same engine behind Desktop local sessions; the extension is a client of it. [requirement] (`docs/product/suite.md`)

**Model catalog.** Model IDs come from `@agiworkforce/types` (`packages/contracts/types/src/model-catalog.ts`). The extension holds no model literal of its own in the files read. [code] (`modelConstants.ts`; AGENTS.md section 4)

**Not shared.** The sidebar UI is its own webview (`ChatStateManager.ts`, `webviewContent.ts`), not the shared unified-chat React UI. [code] (`src/features/sidebar-webview/`)

**Boundary.** `README.md` ships in the VSIX and is the Marketplace page, so every claim in it must be true of the package; contributor notes do not ship (`.vscodeignore`).

## Build, run and test

Commands come from `docs/agent-context/commands.json` (key `vscodeExtension`) and `package.json` scripts. The filter name is `agi-workforce`.

| Goal | Command |
| --- | --- |
| Typecheck | `pnpm --filter agi-workforce typecheck` |
| Unit tests | `pnpm --filter agi-workforce test` (Vitest, `vscode` aliased to a mock) |
| Webview tests | `pnpm --filter agi-workforce test:webview` |
| Lint | `pnpm --filter agi-workforce lint` (theme-token check, then ESLint) |
| Build | `pnpm --filter agi-workforce build` |
| Package VSIX | `pnpm run package`, then `pnpm run verify:package` |
| Native tests | `pnpm --filter agi-workforce test:integration` (a real Extension Host); `test:integration:vsix` and `test:integration:package` run it on a VSIX |

**To run it by hand:** build, install the CLI so `agi` is on PATH (or set `agiWorkforce.cliPath`), open a trusted folder, open the AGI Code icon in the Activity Bar. [code] (`apps/extension-vscode/docs/CONTRIBUTING-NOTES.md` Quick start)

**Heavy jobs** go through `scripts/dev/heavy-job.sh` and scoped tests through `scripts/dev/light-job.sh` (AGENTS.md section 12).

## Release state

**Implementation.** Code is present and wired: manifest, activation, sign-in, runtime pool, model picker, tree views and a release workflow. Level: implemented. [code]

**Version.** `package.json` is `0.0.2`, flagged preview. The only release tag is `v-vscode-0.0.1`. Tags are `v-vscode-X.Y.Z` (stable) or `v-vscode-X.Y.Z-<beta|rc|nightly|alpha|canary>.N` (pre-release channel), and the tag version must equal the manifest version. [code] (`package.json`; `git tag -l 'v-vscode*'`; `.github/workflows/release-vscode-extension.yml`)

**Release pipeline.** On a tag push or manual dispatch the workflow runs typecheck, lint, tests, webview tests, the release-guard self test, a production package, `verify:package`, a SHA-256, a secret and dev-endpoint scan of the unpacked VSIX, and an install of the exact VSIX in a clean VS Code profile under xvfb, then uploads. The publish job (protected environment `vscode-marketplace`) signs in to Microsoft Entra by GitHub OIDC and runs `vsce publish`; it refuses to run without the `VSCODE_MARKETPLACE_AZURE_CLIENT_ID` and `VSCODE_MARKETPLACE_AZURE_TENANT_ID` variables. An optional Open VSX job stays off until `OPEN_VSX_PUBLISH` is `true`. [code] (workflow)

**Marketplace.** Preview 0.0.1 was uploaded by hand and was publicly available on 2026-11-30 (record `test:apps/web/e2e/download-page.spec.ts`; [listing](https://marketplace.visualstudio.com/items?itemName=agiworkforce.agi-workforce), page fetched 2026-12-05). The website release registry marks VS Code "Available now" with that listing as the install action. [code] (`apps/web/lib/surface-status.ts`)

### From hand upload to pipeline release

The canonical procedure is `docs/runbooks/vscode-marketplace-publish.md`. The environment check state below was read on 2026-12-04.

Engineering steps:

1. Make `node scripts/release/check-release-environments.mjs` print `OK`. On 2026-12-04 it failed on other surfaces' settings, and the runbook sets publish variables only after it passes.
2. Set the two Azure variables on the `vscode-marketplace` environment once the founder has the identity.
3. Keep `apps/extension-vscode/package.json` above 0.0.1 (0.0.2 today) and keep the README, `CHANGELOG.md` and listing claims in step with it.
4. Package the current tree (the 2026-12-05 candidate predates the AGI rename), run the surface checks and the native host test on that VSIX (`test:integration:package`), drive the Free journey again and record the runs.
5. Open VSX needs no new dependency: `ovsx` is already pinned in `package.json` `devDependencies` (since 2026-11-12).

Founder steps: create the Microsoft Entra publish identity with a federated credential for the `vscode-marketplace` environment and add it to the `agiworkforce` publisher; choose the version and channel and push the tag; approve the publish job after comparing the artifact's VSIX name and SHA-256 with the tag; optionally claim the Open VSX namespace and set `OPEN_VSX_PUBLISH`. Details are in the runbook.

**CLI requirement.** Extension chat needs the AGI CLI, version `MINIMUM_SUPPORTED_RUNTIME_VERSION` (0.0.1) or newer (`packages/contracts/types/src/developer-session-versioning.ts`). Run **AGI Code: Install AGI CLI** in VS Code, or install the signed CLI through the [installer](https://agiworkforce.com/install.sh). The only published CLI tag is `v-cli-0.0.1`, which predates a never-run fix; blocker 14 says it should not be announced until a fixed CLI release (`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`). The website registry already marks both the CLI and VS Code "Available now" (`apps/web/lib/surface-status.ts`; D-2026-12-01-11 covers the CLI), while blocker 14 still says `/cli` reads "Coming soon"; the two disagree and the blocker's owner should reconcile them. The CLI source is at 0.0.11 (`apps/cli/Cargo.toml`) and unpublished. [code]

## Differences from the unified experience

The product goal is one consistent experience across six apps. The extension differs on purpose and by gap.

**By design (Host Developer domain).**
- Sessions are workspace scoped and local, not synced into Web, Mobile or Desktop chat history. Any move to the cloud is an explicit handoff. [code] (`README.md` Privacy; `apps/extension-vscode/docs/CONTRIBUTING-NOTES.md` Purpose)
- Chat, history and tools depend on the local CLI process; the consumer apps use Managed Cloud directly. [code] (`src/integrations/localRuntimePool.ts`)
- Cloud tasks, projects, schedules, connectors, artifacts and memory show as account tree views, not the shared web UI. [code] (`src/features/*/` tree providers)

**Absent here (per the matrix).** Image, video, research reports, study mode, voice recording, camera, screen capture, skills, plugins, published apps, browser driving, desktop driving, provider Fast mode, in-editor auto-update (the Marketplace updates it) and library artifacts. [requirement] (`docs/product/surface-feature-matrix.md`)

**UI.** The editor has its own webview and theme tokens (checked by `check-vscode-theme-tokens.mjs`), using `unified-chat` only for markdown, math and fence helpers. [code] (`src/webview/render.ts`; `package.json` lint script)

**Plan gate difference.** Managed models in the editor need Premium or higher (`developer_surfaces`), while Basic includes managed chat on web. [code] (`billing-catalog.ts`)

## Gaps

Defects live in `audit/registers/known-flaws.md`; this table points to them and does not copy their status.

| Gap | Basis |
| --- | --- |
| Free and Basic cannot use Cloud models in the editor; Free sees only the upgrade path (open question 18). | [code] `billing-catalog.ts` `developer_surfaces` |
| After a refused signed-out Auto send the header pill can read "Your key · Anthropic" with no key (`VSCODE-BYOK-PILL-WITHOUT-KEY-01`). | [executed] 2026-12-04, no evidence record |
| The sidebar's plan refusal does not name the unlocking plan (`VSCODE-PLAN-REFUSAL-NAMES-NO-PLAN-01`); a 503 after CLI sign-in offers a retry that hits the same 503 (`VSCODE-CLI-SIGNIN-503-MESSAGE-01`). | [executed] 2026-12-04 |
| **AGI Code: Select Model** lists the whole registry under Upgrade on a Free own-key thread (`VSCODE-SELECT-MODEL-ROUTE-LOCK-01`). | [code] `modelConstants.ts` |
| Other open VS Code rows, such as `VSCODE-COMPOSER-EFFORT-DROPPED-01`, `VSCODE-WINDOWS-CLI-INSTALL-INSTRUCTIONS-01`, `VSCODE-FALLBACK-LOGIN-LINK-DESTINATION-01` and `VSCODE-CLOUD-TURN-TIMEOUT-RECOVERY-01`. | Register section "VS Code extension" |
| On a paid plan, a model above the plan that the user's own key could run stays locked behind the upgrade; the picker has no per-row trust label to offer it truthfully. | [code] `isModelReachableForTier` |
| Cloud-only utilities cannot run on a Local model, and inline completions send code to AGI Cloud, so no fully local completion path exists. | [code] `cloudModelBoundary.ts`; `README.md` Privacy |
| Web search in the CLI and VS Code needs the user's own search key. | [requirement] `audit/overview.md` (2026-09-27) |
| The 2026-09 audit defects (the `/` menu runs only six built-ins, unsaved edits dropped, attachment removal for odd filenames, memory off switch not stopping the runtime, no per-answer copy or feedback, ordered lists as bullets) were not re-checked. Enter during IME composition is now guarded in the webview (`webviewContent.ts` `isComposing`). | [unknown] for the rest; `audit/overview.md` |
| The live verification queue still holds unverified cells for vscode (accessibility, undo and redo, background work, task lists, session picker). | [requirement] `audit/live-check/codex-live-verification-queue.md` |

## How to verify

1. **Manifest facts.** Read `apps/extension-vscode/package.json` (version, engines, activation, commands, settings, `capabilities`).
2. **Entry point.** Read `src/extension.ts` `activate()`; confirm sidebar and runtime pool registration.
3. **Modes.** Read `src/features/model-picker/modelConstants.ts` and `src/__tests__/modelPickerTierGate.test.ts`; run that test through `scripts/dev/light-job.sh`.
4. **Plan gate.** Read `packages/contracts/types/src/billing-catalog.ts` (`developer_surfaces`, `PRO_TIERS`).
5. **Sign-in.** Read `src/features/surfaces/accountAccess.ts`, `src/features/account-auth/deviceAuth.ts` and `packages/client/client-runtime/src/deviceAuthorization.ts`.
6. **Release.** Read the release workflow, `git tag -l 'v-vscode*'`, the Actions run list and the Marketplace Version History.
7. **Whole-app check.** Run `pnpm --filter agi-workforce test:integration`, install the packaged VSIX with an `agi` binary on PATH, then try Local, own key and Cloud with a Free and a Premium account. A Premium run, a Local run on 0.0.2 and any run of the current renamed tree are not done.
8. **Companion pages.** The CLI runtime is `knowledge-base/30-surfaces/cli.md`; plans are in the subscription pages of this knowledge base.

## Key facts

| Fact | Basis | Source |
| --- | --- | --- |
| Named AGI Code, package `agi-workforce`, manifest 0.0.2, publisher `agiworkforce`, preview, pricing Free. | read in the code | `apps/extension-vscode/package.json` |
| Requires VS Code ^1.100.0, workspace extension host, no virtual workspaces. | read in the code | `package.json` `engines`, `extensionKind`, `capabilities` |
| Chat and agent runs happen in a local `agi app-server` process, one per workspace root, managed by `LocalRuntimePool`. | read in the code | `src/integrations/localRuntimeClient.ts`; `src/extension.ts` |
| Local models and own keys work without an AGI account; an account is needed only for Managed Cloud and cloud extras. | read in the code | `README.md`; `apps/extension-vscode/docs/CONTRIBUTING-NOTES.md` |
| Managed models in the editor need `developer_surfaces` (Premium and higher); Free and Basic are blocked. | read in the code | `billing-catalog.ts`; `modelConstants.ts`; `modelPickerTierGate.test.ts` |
| Tier comes from `GET /api/me?surface=vscode`, cached 300 seconds; an unresolved tier defaults to `byok`. | read in the code | `src/utils/api.ts`; `src/integrations/tierResolver.ts` |
| Sign-in is a browser device approval with surface `vscode`, preferring the CLI's `account/login`; the credential is in SecretStorage; sign-out also signs the CLI out. | read in the code | `accountAccess.ts`; `deviceAuth.ts`; `commandSetup.ts` |
| Inline completions are off by default and send surrounding code to AGI Cloud. | read in the code | `package.json` `agiWorkforce.inlineCompletions.enabled`; `README.md` Privacy |
| 149 commands, one Activity Bar container, one chat participant; 190 Vitest files and 5 native suites. | counted 2026-12-05 | `package.json`; `src/__tests__`; `src/test/suite` |
| A release workflow exists; Open VSX publish is off until `OPEN_VSX_PUBLISH` is `true`. | read in the code | `.github/workflows/release-vscode-extension.yml` |
| Marketplace 0.0.1 listing and VSIX download answered HTTP 200. | executed 2026-11-30 | Record `test:apps/web/e2e/download-page.spec.ts` |
| A Local chat on Marketplace 0.0.1 is reported without an evidence record. | reported, unrecorded | `audit/decisions/founder-actions.md` |
| Free account on a pre-rename 0.0.2 local build: Auto refused, cloud utility 403, own-key send answered, sign-out works. | executed 2026-12-05 | Records S3.01, S86.09, S78.19, S78.07, S15.28, S109.22 |
| Free's Cloud access in the editor is open question 18. | stated decision gap | `audit/decisions/open-questions.md` |

## Open questions

- Is the AGI CLI sign-in or account required for Local mode inside the CLI itself? Only the extension side was read.
- Which of the 2026-09 audit defects remain in current code (all but the IME Enter guard are unchecked)?
- Is `@agiworkforce/observability` used at all in the extension? No direct import was found.
- Open question 18: should Free get any Cloud model access in the editor, or only Local and own key? Code gates on `developer_surfaces` (Premium and up).
- Which version the first pipeline release uses is the owner's call: 0.0.1 is taken on the Marketplace, so any release must be above it.
- The identity provider behind the device-approval page is not visible from this folder.

## Project documents found out of date

- `docs/product/surface-feature-matrix.md`: several vscode cells are marked unverified because features such as settings, onboarding, context-handoff, editor-utilities and account-auth are called "directories, not entry points". Those folders hold wired code: `src/features/account-auth/deviceAuth.ts` is used by `src/core/commandSetup.ts`, and `context-handoff` and `editor-utilities` are imported by `src/extension.ts`. Proposed fix for its owner: re-grade those cells.
- `audit/overview.md` (2026-09-27): a point-in-time audit; its VS Code defect list and the claim that sessions are shared with the CLI predate the current code.
- `apps/extension-vscode/README.md` ships as the Marketplace page: it describes AGI CLI 0.0.1 as the minimum and links the installer, while the only published CLI predates a recorded fix (`audit/blockers/14-desktop-and-vscode-need-unpublished-cli.md`). Re-read it against the packaged 0.0.2 before any release.
- `docs/product/commercial.md` and this page agree on option A; both change when open question 18 is answered.
