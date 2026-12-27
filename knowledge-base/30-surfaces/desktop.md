---
id: "SURF-desktop"
type: "surface"
title: "desktop app"
basis: "code inspection, project documents and the 2026-12-04 local runs"
second_reader: "not challenged"
last_reviewed: "2026-12-05"
revision: "main after PR 742, 2026-12-26"
corrected_on: "2026-12-26"
---
# desktop app

AGI Desktop is a Mac Electron shell. Its window shows the hosted web app (Managed Cloud chat only) and the shell adds device features: approved folders, Code sessions through a bundled CLI, terminal, browser pane, simulator pane, computer use and dictation. Two other codebases share `apps/desktop`: retained internal Tauri code (a Vite renderer on a Rust host) and an opt-in GPUI native migration host. The public site labels Desktop "Coming soon". It has never been released: no `v-cloud-desktop-*` release exists, and the Free journey was seen working only in an unpackaged local build (release steps: `audit/blockers/38-desktop-public-release.md`).

Evidence words on this page follow `knowledge-base/00-start/evidence-and-status.md`: `[executed]` seen in a run, `[code]` read in the code, `[requirement]` stated in a project document, `[inferred]`, `[unknown]`. Nothing here was run when this page was refreshed (2026-12-05). On 2026-12-26 the plan rule, the AGI Code window, permissions, packaging and the update path were read again in the code; the rest dates from 2026-12-05. Each `[executed]` claim comes from a record in `audit/ledger/verification-records.jsonl` or, where the line says so, from `audit/flows/desktop-code-tab-parity-2026-11-13.md`; claims with neither are marked `[code]`.

## Not done or not verified

- **No released or production build, and no build under the new name, has been seen working.** A locally signed and notarized candidate (0.0.8-e10, installed on 2026-11-30) passed signature, Gatekeeper, notarization and the bundled CLI handshake, and reached the production login screen; its renderer acceptance timed out (`packaged-acceptance.mjs` record, partial). Not exercised in any installed build: authenticated handoff, update installation, renderer acceptance, the renamed `AGI Desktop` package, packaged fuses and asar integrity, OS routing of `agiworkforce-cloud://` links, single instance, crash recovery. [executed] (packaged-acceptance 2026-11-30; S70.01, S70.30, records of 2026-12-05; blocker 38)
- **Links and notification clicks opening the right screen (S70.30) are blocked**, not partial: the run only injected the sign-in callback. It needs an installed build that macOS registers for the scheme. [executed]
- **The `/login/verify` browser handoff is unproven** in a built app (DESKTOP-VERIFY-DEEP-LINK-RECEIVER-01, High; source fixed, unit and main-level tested). [code]
- **No Free-bundle check beyond the picker and limit notice on Desktop**: no locked model or paid tool was tried (S81.02 is partial). [executed]
- **The release path has not run**: `scripts/release/build-desktop-mac-local.sh` and `.github/workflows/release-desktop-cloud.yml` have produced no published release, and no signed build of the renamed app has gone through `verify-desktop-mac-release.sh` (blocker 38, step 1 note). The 2026-11-30 signed candidate predates the rename. [code]
- **No run has shown the plan rule on Desktop Code.** The rule itself is settled: AGI plan use needs Premium or higher, and Local models and a person's own key need no AGI plan (D-2026-12-24-04; see Free versus subscribed). [requirement] [code]
- **Tauri as a second public app is decided and not built.** D-2026-09-15-04 (2026-10-24 note) and `docs/decisions/wire-or-cut.md` ("Recorded, planned") plan it after the Electron batch, loading the hosted web app; today the Tauri window still shows its own Vite renderer. [requirement] [code]
- **Production `GITHUB_TOKEN` validity is unchecked**: an invalid one makes every download and update lookup answer 503 (WEB-DESKTOP-RELEASE-TOKEN-401-01). [unknown]
- **Open High row that reaches the public shell**: DESKTOP-VERIFY-DEEP-LINK-RECEIVER-01. Other Critical and High `DESKTOP-*` rows cite the retained Tauri renderer, which the Electron window never shows; blocker 38 step 2 classifies them in `audit/registers/release-classification.csv`. [code]

## What it is and who uses it

**Users.** People who want the AGI chat app as a Mac app, and developers who want AGI Code on local folders (Code sessions, terminal, git, browser pane, iOS simulator pane, computer use, dictation). [code] (`apps/desktop/electron/runtime/developerSessionService.ts`, `computerUseService.ts`, `apps/desktop/electron/voiceDictation.ts`)

**Product name.** `PRODUCT_NAMES.desktop` is "AGI Desktop" (D-2026-12-02-15; `packages/contracts/types/src/product-names.ts`). The sign-in screen reads "Sign in to AGI" (`PRODUCT_COPYRIGHT_NAME` in `signInScreen.ts`). [code]

**Product definition.** Account-synced Cloud shell plus Desktop Code on the shared host-owned developer runtime. [requirement] (`docs/product/suite.md`, Desktop row)

**Three codebases live in `apps/desktop`:**

| Name | Host process | What the window shows | Public? |
|---|---|---|---|
| Electron | `apps/desktop/electron` (Node) | The hosted web app | Yes, the only public Desktop [requirement] (D-2026-09-15-04; `apps/desktop/README.md`; `ARCHITECTURE.md`; `docs/decisions/README.md` item on platform order) |
| Tauri | `apps/desktop/src-tauri` (Rust) + `apps/desktop/src` (Vite/React) | The Vite renderer in `src` [code] (`hostHasLocalMode` is true only for the `tauri` shell) | Not public today. Planned as a second public app after the Electron batch, loading the hosted web app through the same host contract, with its own React interface then retired; its public name is the owner's to choose [requirement] (D-2026-09-15-04, 2026-10-24 note; `docs/decisions/wire-or-cut.md`, "Tauri as a second public desktop app", Recorded, planned). Not built: the window still shows the Vite renderer [code] |
| GPUI | `apps/desktop/gpui` (Rust, native, no webview) | Native UI over the shared CLI app-server protocol | Opt-in migration host begun 2026-11-08; replaces neither shell; never shipped [requirement] (`apps/desktop/README.md`; `audit/plan/desktop-gpui-migration.md`; `docs/architecture/desktop.md`) |

## How it is built

- **Electron main process** in TypeScript, built by `electron/build-main.mjs` into `electron/dist/bootstrap.cjs` (package.json `main`). [code] (`apps/desktop/package.json`, scripts `build:electron`, `dev:electron`)
- **Window.** `BrowserWindow` with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, and the persistent partition `persist:agi-cloud` so the site login survives restarts. [code] (`apps/desktop/electron/main.ts`, `webPreferences` in the window factory; `config.ts` `REMOTE_SESSION_PARTITION`)
- **Where it loads.** `CLOUD_APP_ORIGIN` defaults to the production web origin. A packaged build ignores the `AGI_CLOUD_APP_ORIGIN` environment variable; only an allowlisted `--agi-cloud-app-origin=` argument (localhost or first-party hosts) changes it. [code] (`config.ts`, `cloudAppOriginFrom`)
- **One bridge.** `preload.ts` exposes one object, `agiHost`, to the page. Privileged work goes through `electron/runtime/dispatcher.ts`, which checks a capability grant (`permissionManager.ts`) and contains paths (`pathGuard.ts`); the page is not trusted (`isTrustedSender`). The bridge contract is `apps/desktop/src/lib/tauri-electron/bridgeContract.ts`. [code] (`preload.ts` `contextBridge.exposeInMainWorld('agiHost', ...)`; `ARCHITECTURE.md` section "The desktop is two shells")
- **Code sessions** run in the bundled `agi` CLI app-server started per approved folder; the dispatcher talks to it over JSON lines. [code] (`developerSessionService.ts` `readyServer`; `electron-builder.yml` `extraResources` `agi-cli/agi`)
- **Git panel.** Host git runs with `--submodule=short` on diffs and `safe.bareRepository=explicit`, so a repository's config cannot make a diff run an external program or take a folder that only looks like a repository. A folder counts as a repository only when its own `.git` names the git directory git found; a planted bare layout shows git as off. [code] (`electron/runtime/gitService.ts` `SHORT_SUBMODULES`, `hostGitInvocation`, `findRepositoryRoot`)
- **Open app by bundle id.** Computer use finds an app only by scanning the application folders, with no Spotlight lookup, and the bundle's real path must sit directly in one of them (or in the system cryptex `/Applications/Safari.app` links into). Apps in subfolders, and bundles linked in from elsewhere, count as not installed. [code] (`electron/runtime/applicationLaunch.ts` `isInstalledBundle`)
- **AGI Code in the Code tab.** Our own app, built from the T3 Code source, opens in a view of its own once the person turns `agiCode` on in Settings > General and confirms a native dialog. It is off by default, and an app without the program does not show the setting; no installed app carries it yet. `docs/architecture/desktop.md` (AGI Code view) owns its trust boundary, and `docs/architecture/agi-code.md` says how it differs from the CLI, VS Code and the cloud sessions. In short: the view reaches only its own server on this computer, has no camera, microphone or downloads, and steps aside for the page's dialogs; the page never holds its address, a token, a thread title or a path; folders allowed in Desktop do not count there; its running turns count in the menu bar list, the wake lock and the quit question. Work that starts without a person, such as a scheduled task, asks first unless a person confirmed more for that task. [code] (`electron/agiCode/`, `electron/agiCodeWork.ts`; `apps/web/features/code/CodeTab.tsx`) [requirement] (D-2026-12-24-02)
- **Side chat, tabs, panes.** The side chat is a chat of its own beside the open one. Tabs carry the chat's name. View > Show Changes and Show Files open the panes of a coding session. [code] (`apps/web/features/desktop-host/components/SideChatPane.tsx`, `DesktopChatTabs.tsx`; `apps/web/features/code/use-show-pane.ts`)
- **Refused settings.** The bridge answers with what is in force and the reason in words, so Settings can say why a change was not taken. [code] (`electron/settingRefused.ts`; `HostPreferencesState.refusal` in the host bridge contract)
- **Feedback.** A report goes out through the web form in the window and is marked `desktop`, so it can be told apart from one written in a browser. It carries the app version, the operating system and the processor type from the shell, and the version of the web page beside them. On main, not deployed, not seen in a run. [code] (`apps/web/lib/feedback/reporting-client.ts` `describeReportingClient`; `apps/web/lib/feedback/desktop-client.ts` `describeDesktopClient`)
- **Clipboard during computer use.** Without the clipboard grant, the clipboard is set aside in the input helper's memory for as long as a run is active and put back on pause, end, a granted copy or paste key, or the helper's stop; with the grant it stays in place. Anything copied during the run is replaced when the set-aside content comes back. The Swift helper is checked for types only and was not run against a real pasteboard. [code] (`electron/runtime/computerUseSession.ts` `matchClipboardToGrant`; `computerUseSteps.ts` `gateClipboardKeys`; `computerUseService.ts`; `electron/native/macos/agi-input.swift` `clipboardAside`)
- **Shell sandbox.** Seatbelt on macOS is the only sandbox. The window's shell denies writes to `.git` and `.gitmodules` at each writable root in any letter case, and `.git` in each nested checkout. It reads a git directory outside the writable roots only for a linked worktree or submodule whose own back-pointer vouches for it (a checkout made with `--separate-git-dir` gets none). On Linux `detectShellSandbox` reports no sandbox, so commands ask to run unsandboxed, until the sandbox is built on the shared `agiworkforce-sandbox-policy` crate. [code] (`electron/runtime/shellSandbox.ts` `detectShellSandbox`, `externalGitDirectories`, `seatbeltGitCaseDenials`; `shellService.ts`)
- **Packaging.** electron-builder, app id `com.agiworkforce.desktop.cloud`, `productName: AGI Desktop`, mac targets dmg and zip for arm64 and x64, artifact names `AGI-Cloud-<version>-<arch>.<ext>`, security fuses (no run-as-node, cookie encryption, embedded asar integrity, asar-only loading). [code] (`electron-builder.yml`)
- **Chrome native-messaging host** is the same binary started with `AGI_NATIVE_MESSAGING_HOST=1`. [code] (`electron-builder.yml`, fuse comment)
- **Device registry heartbeat.** The hosted page mounts `DesktopHostMount`, which reads the shell's device profile (`DEVICE_REGISTRY_PROFILE_COMMAND`, answered by `describeDeviceForRegistry` in `dispatcher.ts`) and posts it to `/api/devices/heartbeat`, which writes `device_registrations`. Implemented, never seen in a run. [code] (`apps/web/features/desktop-host/lib/device-heartbeat.ts`, `hooks/use-device-heartbeat.ts`; `apps/web/app/api/devices/heartbeat/route.ts`)
- **Tauri** is Rust (`src-tauri`) with a React/Vite renderer; `check-wiring.sh` fails drift between the renderer and registered Tauri commands in both directions (`pnpm check:tauri-wiring`). [code]

## Folder map and entry points

| Path | What it holds |
|---|---|
| `apps/desktop/electron/main.ts` | Electron main entry: windows, menus, deep links, IPC handlers, sign-in screens, updates |
| `apps/desktop/electron/config.ts` | Cloud origin, allowlists (API base, relay host, Clerk development host), partition, deep-link scheme |
| `apps/desktop/electron/preload.ts` | Exposes the `agiHost` bridge |
| `apps/desktop/electron/runtime/dispatcher.ts` | Command router: refuses local inference, gates capabilities, calls services |
| `apps/desktop/electron/runtime/` | Services: developerSessionService, developerAccountSync, filesystemService, gitService, shellService and shellSandbox, computerUse*, applicationControl, sshSessionService, localRoutine*, simulatorService, permissionManager, pathGuard, deviceIdentity, workspacePicker |
| `apps/desktop/electron/agiCode/` | AGI Code: its server process, the exchange that signs the view in, the view and the port nothing else may reach |
| `apps/desktop/electron/remote/` | Remote control (phone pairing) |
| `apps/desktop/electron/browserSignIn.ts`, `signInScreen.ts`, `deepLinkQueue.ts`, `windowPolicy.ts` | Browser sign-in, the signed-out screen, deep-link delivery, navigation policy |
| `apps/desktop/electron/desktopAutoUpdate.ts`, `desktopCloudUpdate.ts` | In-place updates and download URLs |
| `apps/desktop/electron/browserPane.ts`, `previewWindow.ts`, `quickAsk.ts`, `quickWrite/`, `voiceDictation.ts`, `tray.ts` | Panes, Quick Ask, Quick Write, dictation, tray |
| `apps/desktop/electron/__tests__` | Electron tests; `electron/agiCode/__tests__` holds those of the AGI Code window |
| `apps/desktop/electron-builder.yml`, `electron/bundleBinaries.mjs`, `electron/verifyReleaseArtifact.mjs`, `electron/notarizeInstallers.mjs` | Packaging, binary bundling, release check, notarization |
| `apps/desktop/src/` | Retained Tauri renderer (`App.tsx`, `features/*`, `api/`, `stores/`) |
| `apps/desktop/src-tauri/` | Retained Tauri Rust host and `tauri.conf.json` (productName "AGI", identifier `com.agiworkforce.desktop`, version 0.0.1) |
| `apps/desktop/gpui/` | GPUI native migration host (`src/main.rs`, `src/*.rs`, `scripts`, `tests`) |
| `apps/desktop/e2e`, `playwright`, `wdio` | End-to-end specs (Playwright DOM; WebdriverIO for Tauri) |
| `apps/desktop/docs/qa/screenshots/` | Gap-ledger screenshots from QA sessions |
| `apps/desktop/check-wiring.sh`, `wiring-allowlist.json` | Tauri wiring guard |

All [code] from directory listings on 2026-12-05. apps/desktop has no AGENTS.md of its own, although a comment in `apps/desktop/electron-builder.yml` cites it; the owners are `apps/desktop/README.md` and `ARCHITECTURE.md`.

## Sign-in

**Electron.** Sign-in happens in the user's browser, not in the window. A signed-out window shows a local `data:` screen with Continue in browser; while waiting it offers Open browser again and Cancel (`signInScreenView` in `signInScreen.ts`). Continue in browser opens the system browser at the web sign-in path with a PKCE-style challenge (random verifier, SHA-256 challenge); a pending sign-in lasts 10 minutes (`PENDING_SIGN_IN_TTL_MS`); the shell completes it from a deep link on scheme `agiworkforce-cloud`. [code] (`signInScreen.ts`, `browserSignIn.ts`, `electron-builder.yml` `protocols`)

The web app's identity provider is Clerk. The main process allows navigation only through first-party hosts and, for development builds, the one Clerk host named by this build's `VITE_CLERK_PUBLISHABLE_KEY`. [code] (`config.ts` `clerkDevelopmentHost`)

**Bundled CLI account.** After the shell is signed in, `developerAccountSync.ts` reconciles the bundled CLI's account (`account/*` calls, device-code approval) with the shell identity before a Code thread starts. Sign-out without a running app-server runs `agi logout --account-only`, which forgets only the account grant and keeps provider keys saved in the terminal. [code] (`developerAccountSync.ts`; `developerSessionService.ts` account-only logout; `cliAccountStore.ts`)

**Seen working (runs of 2026-12-04, records dated 2026-12-05, unpackaged build).** The signed-out screen offered Continue in browser; a separate browser signed in the seeded Free account and produced the `agiworkforce-cloud://` sign-in link; delivered through the shell's `open-url` handler it landed the window on `/chat` as that account. Log out returned the window to the shell's own sign-in screen, which a relaunch kept. The OS never routed the link (the scheme was deliberately not registered for the dev binary), and the bundled CLI was never signed in. The run predates the rename, so it showed the old app name. [executed] (S70.01 partial, S86.09 pass, surface desktop)

**Account-security check.** While `/login/verify` is open, the main process hands it the `agiworkforce-cloud://account-security/verified` link and keeps other links for the product page (`deepLinkReceiverFor` in `windowPolicy.ts`, `deliverableDeepLinks` in `deepLinkQueue.ts`, called from `main.ts`). Unit and main-level tested, not driven in a built app. [code] (DESKTOP-VERIFY-DEEP-LINK-RECEIVER-01)

**Required?** The signed-out screen replaces the site's sign-in pages, so chat needs an account [inferred]. Whether Code on a local folder works fully signed-out is [unknown]; a thread started before the CLI is signed in is pinned to the user's own provider keys (comment in `developerSessionService.ts`, `startDeveloperSession`).

**Tauri** has its own account module (`src-tauri/src/sys/account`); DESKTOP-REFRESH-LOST-REPLY-01 (Low) says a lost refresh reply revokes the sign-in family. [requirement]

## Modes: Local, own key, Cloud

| Mode | Electron chat | Electron Code (bundled CLI) | Retained Tauri |
|---|---|---|---|
| mode:cloud | Yes. Every chat request is Managed Cloud by construction [code] (`config.ts` header comment) | Yes, when the CLI is signed in to the account; the thread takes its model route at start [code] (`developerSessionService.ts`) | Yes (`AppMode = 'local' \| 'cloud'`) [code] (`src/stores/appModeStore.ts`) |
| mode:own-key | No in chat; the dispatcher refuses on-device inference and own-key chat is not described for Electron [inferred] | Yes via provider keys saved in the CLI terminal, which survive account sign-out [code] | Retained BYOK code in `src/features/byok`, `src/api/byok.ts` [code] |
| mode:local | **No.** Commands in `LOCAL_INFERENCE_COMMANDS` return an `unsupported-platform` failure; the device profile reports `localModels: false` [code] (`dispatcher.ts` `LOCAL_INFERENCE_UNSUPPORTED`; `packages/contracts/local-runtime/src/inference.ts`) | Local models reachable through the bundled CLI, not through shell commands [code] (`dispatcher.ts` comment) | Yes, only when `supportsLocalAppMode` (Tauri or desktop UI dev) [code] (`src/lib/runtimeEnvironment.ts`) |

The web app's Local mode row appears only when the host shell is `tauri`: `hostHasLocalMode` returns `bridge?.shell === 'tauri'`. [code] (`packages/contracts/local-runtime/src/host-bridge.ts`)

**Free versus subscribed.** The shell holds no plan check of its own. Chat follows the hosted web app and its server. A coding session on a Local model or the person's own key needs no AGI plan. A coding session on AGI Cloud needs `developer_surfaces`, which starts at Premium: the model gateway refuses it below that, and the hosted Code screens lock those models beforehand. Cloud sessions in the same tab need a plan that includes AGI Code, also Premium and up. [code] (`packages/contracts/types/src/billing-catalog.ts` `developer_surfaces`, `planIncludesAgiCode`; `apps/web/features/code/local-code.ts` `managedLocalModelsIncluded`) [requirement] (D-2026-12-24-04; `docs/product/commercial.md`, Free On Each Surface). In the 2026-12-04 run the window recognised the Free account (`/api/me` tier free, "Free plan" with Upgrade in the sidebar), the Free picker offered the Claude economy model, and the server's Free-window refusal appeared in plain words. [executed] (S81.02 partial)

**Permissions.** Every privileged command names a capability from `DESKTOP_CAPABILITIES`, denied until the person allows it, and scoped to a folder, a site, an app or the whole computer. The high-risk ones (`HIGH_RISK_CAPABILITIES`: running commands, destructive git, computer use, controlling another app, driving a browser, remote control) are never kept past quit.

| Group | What it opens | Asked how |
|---|---|---|
| `filesystem.read`, `filesystem.write`, `git.read`, `git.write`, `git.destructive` | An approved folder only; credential files and git metadata stay refused | Native folder picker, then per folder |
| `shell.execute` | Commands in that folder, in the macOS sandbox. Where the computer has no sandbox they run without one | A native dialog for every command, unless its program is on the allowed list and the sandbox runs it. Without a sandbox every command is asked |
| `computer.use` | Screen steps in other apps | Off until turned on in Settings; then a yes for the session, for each run and for each app |
| `application.control` | Each app a screen step controls; opening a file or folder in another app; showing it in Finder | When first needed, for each app or folder; lasts until quit |
| `clipboard.read` | Copying what the clipboard holds into the conversation | When first needed; can be always allowed |
| `browser.site`, `browser.cdp` | The paired Chrome. The browser pane keeps its own list of allowed sites | When first needed |
| `simulator.control` | The iOS simulator | When first needed |
| `host.remote` | A paired phone | Remote Control is Coming soon and refused by the server |
| `screen.capture`, `microphone`, `local.inference` | Named in the contract; no command of the public shell is gated on them on 2026-12-26 | Not asked. Dictation asks macOS for the microphone |

macOS asks separately for Accessibility, Screen Recording and the microphone (`electron/runtime/systemPermissions.ts`). The rules behind the table are in `docs/architecture/desktop-local-runtime.md`. [code] (`packages/contracts/local-runtime/src/capabilities.ts`; `electron/runtime/permissionManager.ts`)

**Requirement mismatch.** The established requirement says local inference on desktop needs no paid subscription. Electron chat refuses local inference by D-2026-09-15-04 ("Inference stays Managed Cloud"), so the requirement is met on Electron only through local coding sessions in the CLI, and in retained Tauri. [requirement]

MCP: the shell reports `localMcp` from whether the bundled CLI serves MCP; connectors for chat use the hosted account connector service. [code] (`dispatcher.ts` `describeDeviceForRegistry`; `docs/product/suite.md`)

## Shared code

The Electron shell shows `apps/web`, so the chat UI is shared with surface:web, and with mobile through shared contracts. [requirement] (`ARCHITECTURE.md`)

`apps/desktop/package.json` workspace dependencies [code]: `@agiworkforce/local-runtime-contract` (commands, deep-link and sign-in paths, `LOCAL_INFERENCE_COMMANDS`; used by Electron and GPUI), `@agiworkforce/types` (product names, model catalog), `@agiworkforce/model-registry`, `@agiworkforce/ui` and `@agiworkforce/unified-chat` (shared chat UI, also used by web, Chrome and VS Code per AGENTS.md section 5), `client-runtime`, `ide-runtime`, `cloud-contracts`, `design-tokens`, `desktop-command-client`, `i18n`, `mcp`, `providers-ollama`, `providers-lmstudio`, `routing`, `skills`, `sync`, `trust-boundaries`, `artifacts`, `apply-patch`, `utils`, `observability`.

Rust: the bundled CLI (`apps/cli`, surface:cli) is the Code engine; GPUI and Tauri path-depend on shared `crates/*`. Release feeds come from `apps/web` routes `/api/download` and `/api/releases/desktop-cloud/{latest,update}`. [code]

## Build, run and test

Commands from `apps/desktop/README.md`, `apps/desktop/package.json` and `docs/agent-context/commands.json`. Heavy jobs run through `scripts/dev/heavy-job.sh`, scoped tests through `scripts/dev/light-job.sh`. None was run for this refresh.

| Task | Command |
|---|---|
| Electron dev | `pnpm --filter @agiworkforce/desktop dev:electron` |
| Electron installer | `pnpm --filter @agiworkforce/desktop dist:electron` |
| Typecheck (renderer, then Electron main) | `pnpm typecheck` (desktop only); Electron only: `typecheck:electron` |
| Unit tests (Vitest) | `pnpm --filter @agiworkforce/desktop test` |
| Tauri dev / build | `dev`, `build`, `build:local` (unsigned) |
| GPUI | `dev:gpui`, `build:gpui`, `check:gpui`, `test:gpui`, `test:gpui:render` (macOS with the Metal toolchain) |
| Rust tests | `cargo test -p agiworkforce-desktop --lib` |
| End to end | `test:e2e` (WebdriverIO, Tauri), `test:e2e:dom` and `test:smoke` (Playwright) |
| Release checks | `check:release-binary`, `check:no-devtools`, `verify:updater-key` (desktop package); root guards `check:desktop-local-egress`, `check:desktop-window-session`, `check:desktop-release-integrity`, `check:tauri-wiring` |

DESKTOP-ELECTRON-TESTS-UNTYPECHECKED-01 (Medium): Electron test files are never typechecked. DESKTOP-RELEASE-ARTIFACT-CHECK-UNRUN-01 (Low): `releaseArtifact.node-check.mjs` is run by no script or workflow. A change to `apps/desktop/src` is invisible in the Electron window. [code]

## Release state

- **Never released.** `.github/workflows/release-desktop-cloud.yml` builds, signs, notarizes and verifies on `v-cloud-desktop-<semver>` tags; `scripts/release/build-desktop-mac-local.sh` does the same on the owner's Mac and publishes nothing, and `scripts/release/publish-desktop-mac-local.sh` does it and then puts the result in our own download store, which is prepared and not in use. The workflow builds, verifies and publishes in one run, so a pushed tag is a public release (blocker 38 step 3). No `v-cloud-desktop-*` release existed when `docs/work/engineering-org/wave-01-discovery.md` read the GitHub API; on 2026-12-26 the only published GitHub release was still `v-cli-0.0.1`. Never attach these assets to `v-desktop-*` releases (the Tauri feed, `release-desktop.yml`, which publishes Linux and macOS artifacts for the retained app). [code]
- **Bundle name.** `check:product-names` holds `productName` to `PRODUCT_NAMES.desktop`, so an unsigned arm64 `--dir` package is `AGI Desktop.app` with executable `Contents/MacOS/AGI Desktop`, the names `verify-desktop-mac-release.sh` and `verify-desktop-candidate.yml` expect. Bundle id `com.agiworkforce.desktop.cloud`, the `agiworkforce-cloud` scheme, the `AGI Cloud` data folder and the `AGI-Cloud-<version>-<arch>` file names did not change. [executed] (unsigned package, `scripts/check-product-names.test.mjs` record, 2026-12-05; the app was not launched) The app menu and About panel follow the packaged app name (`productName`) and the shell's own dialogs use `PRODUCT_NAMES.desktop` (`main.ts`), so they should read "AGI Desktop"; not seen in a launched build. [code] [inferred] The logs folder and the cookie-encryption keychain item follow Electron's app name, so a local build signed in under the old name signs in once more; read from Electron's naming, not seen in a launched build. [inferred]
- **GPUI folders follow the name.** The GPUI host takes `PRODUCT_NAMES.desktop` at build time for its preferences folder (`gpui/src/preferences.rs`), capture folder (`src/capture.rs`) and macOS dev bundle (`apps/desktop/gpui/scripts/dev.mjs`). GPUI has never shipped, so no user's folder moved; preferences saved by a local GPUI build before the rename are not carried over. [code]
- **Signing prerequisites.** Per `audit/blockers/38-desktop-public-release.md`, the Developer ID Application certificate and the notary key file (mode 600) were present on the owner's Mac on 2026-12-04; the GitHub `macos-release` environment did not exist yet (`audit/decisions/founder-actions.md`, "[Release] GitHub environments"; RELEASE-TAG-PROBE-RUNBOOK-CONFLICT-01 open). Not re-checked on 2026-12-05. [executed]
- **Packaging.** The unsigned arm64 package above (binaries skipped) had the bundle id and scheme above [executed]. `electron-builder.yml` configures the fuses: run-as-node, NODE_OPTIONS and inspect arguments off; cookie encryption, embedded asar integrity and asar-only loading on. No record reads the fuses from a built package, and blocker 38 lists them as not proven [code]. The installer compiles the `agi` CLI from the tagged commit (`bundleBinaries.mjs`, which honours the cargo target directory), so the tag must carry the CLI fixes blocker 14 waits on. [code]
- **Platform.** macOS only: `SURFACE_PLATFORMS.desktop = ['macOS']`; `electron-builder.yml` has only a `mac:` section. Auto-update runs only in packaged macOS builds. [code] (`apps/web/lib/surface-status.ts`; `desktopAutoUpdate.ts`)
- **Updates.** Daily check against `/api/releases/desktop-cloud/update/<arch>/<version>` (204 when no newer release); first install is `/api/download?platform=mac&app=cloud&arch=<arch>`. Both read GitHub Releases while `baseUrl` in `apps/web/lib/releases/downloads.json` points there, as it does today; when it names our own download store they read its index instead (`releasesComeFromIndex` in `apps/web/lib/releases/release-index.ts`; steps in `docs/runbooks/private-repository.md`). In the local run the update check got 503 at each launch because GitHub answered 401 to the token in the local env file; the lookup sends any configured token. [code] [executed] (WEB-DESKTOP-RELEASE-TOKEN-401-01)
- **Public label.** `SURFACE_STATUS.desktop` is `Coming soon`; it changes to "Available now" only after the blocker's acceptance steps. [code] (`apps/web/lib/surface-status.ts`, `SURFACE_STATUS`)
- **Verification status.** Free journey seen in the unpackaged shell against a local compiled web build of 2026-12-04 on a local database (Free picker's Claude economy model; streamed answer; chat in Recents and session intact after a quit and relaunch; Free limit notice in plain words with Upgrade only; Settings, Usage with Upgrade only; Log out): S17.02, S5.10, S10.28, S4.39 and S86.09 pass; S70.01 and S81.02 partial; S70.30 blocked. Older: native acceptance in an isolated Electron profile with fixture model responses (2026-11-30, `native-acceptance.mjs`, pass), packaged acceptance of an installed signed candidate partial (2026-11-30, `packaged-acceptance.mjs`: signature, Gatekeeper, notarization and CLI handshake passed; the installed package reached the production login screen; renderer acceptance timed out; authenticated handoff and update install not tested). [executed] Also from `audit/flows/desktop-code-tab-parity-2026-11-13.md`, not the ledger: the simulator service run in a real Electron process (2026-11-13) and the installed apps observed on 2026-11-23. [executed]
- **Visual QA re-shoot (2026-12-06).** Seen in the unpackaged shell on a local rebuild of the branch (Free and Premium, local stack): the title strip stays in line with the window buttons after a resize, Recents shows at 800x600, a missing conversation keeps the sidebar, Code mode keeps the labelled Home and Code control, Free Library shows no meter and Premium shows one percent line, and the browser hand-off page names the product (S5.10, S7.31, S5.38, S5.02, S24.33 pass). Still open: the hand-off page keeps a blue-grey dark ground, the Premium picker's top row is clipped, and the P2 rows filed as DESKTOP-* in the register. Not covered: a drag-resize, the Premium upgrade dialog. [executed]

## Differences from the unified experience

- **Chat is the web app**, so chat features match surface:web by construction. Gaps are device features the web lacks and web features the shell blocks.
- **No on-device chat models** on Electron, whereas mobile and the retained Tauri app offer local inference. [code] (`dispatcher.ts`; `docs/product/suite.md`)
- **Feature matrix cells for desktop** (`docs/product/surface-feature-matrix.md`, generated): the desktop column means the public Electron application, and a cell reached only from the retained Tauri code reads internal only. A cell says that a feature is reachable in the code, not that it was seen working. [requirement] (`audit/ledger/feature-surface-map.json`)
- **Device registry.** The shell's profile is posted by the hosted page (see How it is built). WEB-DESKTOP-DEVICES-NEVER-WRITTEN-01 records what is left: a Desktop row has never been seen in the devices panel in a run. [code] [unknown]
- **Two continuity domains.** Desktop chats join Account Cloud sync; Desktop Code sessions join the Host Developer domain with CLI and VS Code and are not to be merged implicitly. [requirement] (`docs/product/suite.md`; `ARCHITECTURE.md`) The code has one exception: a local session on AGI Cloud is copied to the account's chat history by the CLI after each turn. Whether that stays is open (`docs/architecture/agi-code.md`, Where sessions live). [code]

## Gaps

| Gap | Basis and source |
|---|---|
| Site says Desktop is Coming soon; macOS only; never released | [code] `apps/web/lib/surface-status.ts`; `audit/blockers/38-desktop-public-release.md` |
| No local or own-key chat in Electron | [code] `dispatcher.ts` |
| The AGI Code window is not packaged, and has not been run on macOS or Windows in a signed app | [requirement] `docs/architecture/desktop.md`, Not done |
| Tauri second public app decided, not built: still its own Vite renderer, not the hosted web app | [requirement] D-2026-09-15-04 (2026-10-24 note); `docs/decisions/wire-or-cut.md`; [code] `hostHasLocalMode` |
| Installed Electron builds fall back to command mode on the interactive workspace terminal protocol | [requirement] DESKTOP-ELECTRON-WORKSPACE-TERMINAL-WIRE-01 (the row records isolated acceptance of the interactive path) |
| Credential files such as `.env` in an approved folder refused only by name and only by the app's own file commands | [requirement] DESKTOP-WORKSPACE-CREDENTIAL-READS-01 |
| Remote-control messages are signed, not encrypted; the relay can read them | [requirement] DESKTOP-REMOTE-CONTROL-RELAY-READS-PAYLOADS-01 |
| Quit, restart and clear-cache prompts ignore a running computer-use run; Stop Agents omits hosted tasks | [requirement] DESKTOP-ACTIVE-TASK-QUIT-CONFIRMATION-01, DESKTOP-STOP-ALL-OMITS-HOSTED-TASKS-01 |
| Remote Control phone pairing offered in Settings while the shipped phone app hides the control | [requirement] DESKTOP-PHONE-PAIRING-SETTINGS-01 |
| Possible missing right-click menu (Copy, Paste, Look Up) | [unknown] DESKTOP-NATIVE-CONTEXT-MENU-01 (verify) |
| System dictation is unwired in the retained renderer; the public app has Quick Write on macOS (`apps/desktop/electron/quickWrite/`, [F049-10](../20-features/049-dictation-transcription-and-recording/F049-10-desktop-dictation-into-other-apps.md)) | [requirement] DESKTOP-SYSTEM-DICTATION-UNWIRED-01; [code] |
| Code tab behind Claude's desktop app: panes side by side, task panel, browser sign-in import, agent in browser pane, simulator tap and type | [requirement] `audit/flows/desktop-code-tab-parity-2026-11-13.md` |
| Browser pane sets no rule for page-started downloads; simulator pane screen not seen in a built app | [requirement] same file |
| Linux and Windows integration thin; computer use pointer steps missing on Linux | [requirement] DESKTOP-LINUX-PLATFORM-GAP-01, DESKTOP-COMPUTER-USE-POINTER-HIT-TEST-01 |
| GPUI: accessibility acceptance open (DESKTOP-GPUI-ACCESSIBILITY-01, High), Windows private storage and ConPTY, native end-to-end acceptance pending | [requirement] `apps/desktop/README.md`; `docs/architecture/desktop.md`; `audit/plan/desktop-gpui-migration.md` |
| Package id named for the trust mode (`com.agiworkforce.desktop.cloud`); name rename done, id kept | [code] `electron-builder.yml`; D-2026-09-15-04 derived note |

## How to verify

1. Read `apps/desktop/electron/config.ts` for where the window loads and what it allows.
2. Read `dispatcher.ts` near `LOCAL_INFERENCE_UNSUPPORTED` and `describeDeviceForRegistry` for the mode and device profile.
3. Read `apps/web/lib/surface-status.ts` for the public label and platforms.
4. Read `electron-builder.yml` and `.github/workflows/release-desktop-cloud.yml` for packaging and tags.
5. Run `pnpm typecheck` and `pnpm --filter @agiworkforce/desktop test` (through the job wrappers), then `pnpm check:desktop-local-egress`, `check:desktop-window-session`, `check:desktop-release-integrity`. To prove release state, check GitHub for a `v-cloud-desktop-*` tag; the repository cannot show it.
6. Search `audit/registers/known-flaws.md` for rows prefixed `DESKTOP-`.

On 2026-12-04 the Free journey ran in the unpackaged shell (Electron dev binary with a QA bootstrap that stubs the system browser, OS link registration, shortcuts, notifications and dialogs; throwaway data folder through `AGI_DESKTOP_USER_DATA_DIR`; local compiled web build). A packaged build ignores both `AGI_CLOUD_APP_ORIGIN` and `AGI_DESKTOP_USER_DATA_DIR`, so never launch one on a Mac whose owner has real data in `AGI Cloud`; use a separate macOS user. Drive the window over a direct page-target CDP connection: Playwright `connectOverCDP` pauses the hidden Quick Ask window the shell creates after sign-in and freezes the run. [executed]

## Claims and evidence levels

Levels follow AGENTS.md section 13: implemented, statically checked, tested, seen working, deployed.

| Claim | Level | Source |
|---|---|---|
| The public Desktop is the Electron shell; its window shows the hosted web app | implemented | `apps/desktop/README.md`; `ARCHITECTURE.md`; `config.ts` |
| Chat on Electron is Cloud only; local inference commands are refused | implemented, unit tested | `dispatcher.ts`; `electron/__tests__/dispatcher.test.ts` |
| Window security flags and the persistent partition | implemented | `main.ts`; `config.ts` |
| Browser sign-in with challenge, 10 minute window and deep-link completion | seen working in an unpackaged build (OS link routing not seen) | S70.01 partial; `browserSignIn.ts` |
| Free journey (stream, history, limit notice, Upgrade only, Log out) | seen working in an unpackaged build on local data | S17.02, S5.10, S10.28, S4.39, S86.09 |
| Links and notification clicks open the right screen | not verified (blocked) | S70.30 |
| Bundle names on an unsigned package | statically checked | `check:product-names` record |
| Packaged fuses | implemented (configured), not read from a built package | `electron-builder.yml`; blocker 38 |
| Signed, notarized, installed build | seen in part: 2026-11-30 candidate passed signature, Gatekeeper, notarization and CLI handshake and reached the login screen; renderer acceptance, authenticated handoff and the renamed build not seen | `packaged-acceptance.mjs` record (partial); blocker 38 |
| Auto-update installation | not verified | `packaged-acceptance.mjs` record limitations |
| Release workflow `release-desktop-cloud.yml` | implemented, never run | workflow file; wave-01 discovery |
| Public label "Coming soon", macOS only | implemented | `apps/web/lib/surface-status.ts` |
| Device heartbeat to `/api/devices/heartbeat` | implemented, not seen working | `device-heartbeat.ts`; route |
| Tauri is not public today and is planned as a second public app; GPUI is an opt-in migration host | requirement (planned, not built) | D-2026-09-15-04; `docs/decisions/wire-or-cut.md`; README |
| Desktop Code plan gating: AGI plan use from Premium, Local and own key without a plan | implemented, not seen in a Desktop run | D-2026-12-24-04; `packages/contracts/types/src/billing-catalog.ts`; `apps/web/features/code/local-code.plan.test.ts` |
| AGI Code window | implemented, switched off, not packaged; an acceptance script exists and no run of it is recorded | `apps/desktop/electron/agiCode/__tests__/agi-code-acceptance.mjs`; `docs/architecture/desktop.md` |

## Open questions

- When is the first `v-cloud-desktop-*` release cut, and when does `SURFACE_STATUS.desktop` change from Coming soon? Steps and order: `audit/blockers/38-desktop-public-release.md`.
- Can a session started in the CLI be opened in the AGI Code window, and the reverse (DT-CODE-002)? `docs/architecture/agi-code.md` says what is known.
- Is own-key chat intended for the public Electron Desktop, given D-2026-09-15-04 keeps inference Managed Cloud while the product requirement says local inference on desktop needs no subscription?
- Will Windows and Linux Electron builds ship? `electron-builder.yml` has only a mac section, and `SURFACE_PLATFORMS.desktop` lists macOS only.
- Should the package id lose "cloud" when the app is next re-identified? Changing it moves the keychain and update identity, so it needs a packaged-build plan.

## Project documents found out of date

- `apps/desktop/electron-builder.yml` cites an `AGENTS.md` inside `apps/desktop`, which does not exist; the owning documents are `apps/desktop/README.md` and `ARCHITECTURE.md`.
- `apps/desktop/README.md`, `ARCHITECTURE.md` and `docs/decisions/README.md` describe Tauri as retained internal code without the recorded plan to ship it as a second public app after the Electron batch (D-2026-09-15-04, 2026-10-24 note; `docs/decisions/wire-or-cut.md`, Recorded, planned). They are true about today and should add the plan.
