---
id: "SURF-chrome"
type: "surface"
title: "chrome app"
basis: "code inspection, project documents and recorded runs"
second_reader: "not challenged"
last_reviewed: "2026-12-05"
revision: "a331aff2e6"
---
# chrome app

The Chrome extension (surface:chrome, "AGI Extension") is a Manifest V3 side panel that chats, reads the page the user is on and, on sites the user approves, clicks and types. It signs in through Clerk, needs an AGI account (Free or paid) and talks to Managed Cloud only. There is no own-key or Local chat. Free accounts keep cloud chat in the extension (decision E35, docs/decisions/2026-12-04-engineering-decisions.md); on Free the panel chats with page context and sends no browser tools, because the server refuses tools on Free (decision E40, same file) [code], not driven. Source is at version 0.0.6. The Chrome Web Store item is public at 0.0.5, which was uploaded by hand, so no live version has passed the release gates.

Evidence tags used below, from weakest to strongest: [code] read in source, [tested] an automated test or guard passed, [seen working] driven in a running extension, [deployed] live in production, [observed] read on a live public page by a recorded check, [requirement] stated by a decision or document, [unknown] not verified. Nothing on this page is [deployed] except the store listing's existence, and no run used the production Clerk instance or the Store identity.

## Status at a glance

| Question | Answer | Level |
|---|---|---|
| Is it built? | Yes. Version 0.0.6, about 310 Vitest files, a Chromium smoke test, a release workflow. | [code] [tested] |
| Is it public? | The Store item is public and offers Add to Chrome at 0.0.5 (read 2026-12-04, updated 2026-11-25). The web source marks Chrome "Available now". | [observed] (audit/blockers/35-chrome-web-store-release-blockers.md, State on 2026-12-04); [code] (apps/web/lib/surface-status.ts) |
| Does the Free journey work? | Yes on a local build against the Clerk development instance (run 2026-12-04, records dated 2026-12-04 and 2026-12-05, Playwright Chromium 156, seeded Free account). Not on production. A Free plain chat on a web page failed on the baseline build of 2026-12-05 (`fb4d364d8a`) because the panel attached browser tools that the server refuses on Free; the current tree sends none on Free (decision E40) and has not been driven, so the Free journey on a web page needs a re-run. | [seen working] before 2026-12-05; fix [code] only |
| Can the next version be released? | No. Two blockers stand in front of the tagged pipeline (see Release state). | [requirement] |
| Is production sign-in with the Store identity proven? | No (EXT-CRX-KEY-MISSING-BLOCKS-CLERK-SYNC-01). | [unknown] |

## What it is and who uses it

**Users.** Anyone with an AGI account, Free or paid. The listing says "Needs a free or paid AGI account. Not available in incognito windows." [code] (apps/extension/docs/chrome-web-store-listing.md, Requirements; apps/extension/manifest.json `incognito: not_allowed`). The product suite page calls it a "Cloud-only browser assistant, page context, extension/native-host bridge". [requirement] (docs/product/suite.md, surface table)

**Names.** Manifest name is "AGI Extension", which equals `PRODUCT_NAMES.extension` in the product-names registry. [code] (apps/extension/manifest.json; packages/contracts/types/src/product-names.ts). The package is `@agiworkforce/extension`; the release archive is named `agi-browser-companion-<version>.zip`. [code] (apps/extension/package.json; .github/workflows/release-chrome-extension.yml)

| Feature | Where | Level |
|---|---|---|
| Side-panel chat with history, projects, memory, artifacts, voice, read aloud, share link | features/side-panel, features/cloud-bridge (projectsClient, memoryClient, shareClient, artifactsClient) | [code]; one streamed turn, Recents and web continuity [seen working] |
| Page context: current page, selection, several tabs | features/browser-tools, features/side-panel/tabContext.ts | [code] |
| Browser control through a Chrome DevTools Protocol driver, four permission modes: ask, auto (default), full, yolo | features/computer-use (cdpDriver.ts, approvalPolicy.ts, askBeforeActing.ts, crucialActions.ts) | [code] [tested]; not driven on a real site in this review |
| Unattended tasks with `-yolo` or `--always-approve`, recorded shortcuts, scheduled tasks, job-application autofill | apps/extension/README.md; features/background; features/content/autofill | [code] |
| Video generation, skills list, connector input form, account chat share | cloud-bridge (videoGenerationClient, skillsClient, shareClient), side-panel (connectorInputForm) | [code] only; see Differences |
| Close finished tabs without reading them | features/browser-tools/tabCleanup.ts | [code] |
| Bridge to AGI Desktop over native messaging | features/native-bridge | [code] |

## How it is built

| Claim | Basis | Level |
|---|---|---|
| TypeScript with Vite in two passes: the main pass builds the service worker, side panel, options page and welcome page as ES modules; `BUILD_TARGET=content` builds the content script as one classic script. | apps/extension/vite.config.ts; package.json scripts `build`, `dev` | [code] |
| Manifest V3, `minimum_chrome_version` 132, service worker `src/background.js`, side panel `src/side_panel.html`, options page `src/options.html`, content script on every `http://*/*` and `https://*/*` top frame at `document_idle`. | apps/extension/manifest.json | [code] |
| Plain DOM UI, not React. Markdown uses markdown-it, KaTeX and DOMPurify (3.5 or newer). | package.json dependencies; features/side-panel/dom.ts | [code] |
| Size on 2026-12-05: `background.ts` 9,326 lines, `side_panel.ts` 16,964, `content.ts` 1,775. | wc -l | [code] |
| Permissions: activeTab, tabs, storage, nativeMessaging, alarms, contextMenus, sidePanel, scripting, cookies, notifications, tabGroups, debugger, downloads. Optional: history, and any http or https host. Fixed hosts: localhost, 127.0.0.1, agiworkforce.com, api.agiworkforce.com. | manifest.json | [code]; frozen by __tests__/manifest-contract.test.ts [tested] 2026-11-30 (verification-records.jsonl) |
| Extension-page CSP allows frames only from itself and the sandbox origin. The source `connect-src` allows itself, `http://localhost:*`, `http://127.0.0.1:*`, the AGI origins, R2 storage and Sentry ingest; at build time the Clerk frontend API and sync host are appended to both `connect-src` and the host permissions. | manifest.json `content_security_policy`; scripts/manifest-config.mjs:153-158 | [code] |
| Enterprise policy can pre-set storage through a managed schema. | managed-schema.json; manifest `storage.managed_schema` | [code] |
| Node 24 or newer, pnpm workspace member. | package.json engines | [code] |

**Security design.** The content script is treated as possibly compromised: storage areas are limited to trusted contexts, so a page cannot read the session token or the approved-sites list, and the agent refuses to operate the user's own AGI account origins. [code] [tested] (apps/extension/docs/threat-model.md; features/background/storageAccess.ts; features/computer-use/accountOrigins.ts; __tests__/content-storage-boundary.test.ts). The threat model was last reviewed 2026-11-11; it has not been re-read against the code for this page. [unknown]

## Folder map and entry points

All paths are under `apps/extension`.

| Path | What it holds |
|---|---|
| `manifest.json`, `managed-schema.json` | Source manifest and the enterprise managed-storage schema |
| `src/background.ts` | Service worker: message routing, tabs, alarms, scheduled tasks, native bridge, managed chat dispatch |
| `src/side_panel.ts`, `side_panel.html/.css` | The main UI |
| `src/content.ts` | Content script: page reader, in-page launcher, run overlay |
| `src/options.ts`, `options.html` | Settings: approved sites, browser control grant, data handling, shortcuts, desktop pairing |
| `src/welcome.ts`, `welcome.html` | First-run page |
| `src/webmcp.ts` | Exposes the open page to a model as tools (partial MCP) |
| `src/background/` | `policy.ts` (sender and origin gates), `memory-bridge.ts`, `site-policy-publication.ts`, `task-notifications.ts` |
| `src/features/cloud-bridge/` | Everything that talks to AGI Cloud: `clerkAuth.ts`, `freeTrialClient.ts` (chat transport), `managedChatHandler.ts`, `conversationSync*.ts`, memory, projects, schedules, skills, share, device heartbeat, video clients |
| `src/features/computer-use/` | Browser agent: `agentLoop.ts`, `cdpDriver.ts`, `approvalPolicy.ts`, `askBeforeActing.ts`, `browserControlConsent.ts`, `cloudAgentClient.ts` |
| `src/features/browser-tools/`, `native-bridge/`, `side-panel/`, `content/`, `site-policy/`, `options/`, `observability/` | Page tools, desktop pairing and commands, panel parts, form fill and autofill, site rules, settings rows, opt-in crash reports |
| `native-host/`, `scripts/` | Native messaging host template and installers; manifest config, packaging, verification, store publish scripts, guards |
| `e2e/` | `smoke.mjs`, `extension-harness.mjs` (Chromium smoke) |
| `__tests__/` | 313 test files |
| `docs/` | `threat-model.md`, `chrome-web-store-listing.md` |
| `store-assets/`, `icons/`, `_locales/` | Store images, icons, translations (English only) |

## Sign-in

| Claim | Basis | Level |
|---|---|---|
| Clerk through `@clerk/chrome-extension`, with a sync host, so the extension acts as the account already signed in on the web. | features/cloud-bridge/clerkAuth.ts | [code] |
| The panel's Sign in opens a tab at the web app `/sign-in` with `redirectTo=/auth/chrome-extension`; the `cookies` permission exists for the sync-host handshake. | clerkAuth.ts `openClerkSignIn` (line 251); threat-model capability table | [code] |
| Configuration names (no values): CLERK_PUBLISHABLE_KEY, CLERK_FRONTEND_API, CLERK_SYNC_HOST, VITE_AGI_WEB_API_BASE_URL, VITE_ARTIFACT_SANDBOX_ORIGIN, VITE_SENTRY_DSN, CHROME_EXTENSION_PUBLIC_KEY. | apps/extension/.env.example | [code] |
| Fails closed: a missing or malformed key or sync host makes sign-in throw. | clerkAuth.ts | [code] |
| Production builds need `CHROME_EXTENSION_PUBLIC_KEY` so the extension ID matches the Store item; Clerk sync depends on that ID. | scripts/manifest-config.mjs; docs/runbooks/chrome-web-store-publish.md | [code] [requirement] |
| A development bearer token in local storage is honoured only in a Vite dev build. | freeTrialClient.ts (DEV_TOKEN_KEY) | [code] |
| Overlapping session reads: a forced read replaced by a newer one follows the newer client; an unforced read still fails closed. Fixed 2026-12-04 so Log out with a second extension page open ends on Sign in. | clerkAuth.ts `getFreshClerkAuthContext`; __tests__/clerk-auth.test.ts | [code] [tested] [seen working] |
| Signed-out Sign in gate, sign-in through the web tab and the bridge page, Log out to the Sign in gate, sign-in again: all worked on a local build with the Clerk development instance (records S3.01, S86.09, 2026-12-05 in the ledger; the Clerk sign-in ticket stood in for the password step). | audit/ledger/verification-records.jsonl | [seen working], local only |
| Sign-in with the Store identity and the production Clerk instance has never been seen. | EXT-CRX-KEY-MISSING-BLOCKS-CLERK-SYNC-01 | [unknown] |
| Managed-cloud owner is tracked so an account switch does not mix data. | features/cloud-bridge/managedCloudAuthority.ts | [code] |

## Modes: Local, own key, Cloud

| Mode | Chat in this app | Basis | Level |
|---|---|---|---|
| Managed Cloud | Yes, the only chat route. Chat posts to `/api/llm/v1/chat/completions` on the AGI web origin; models from `/api/llm/v1/models`; usage from `/api/usage`. | freeTrialClient.ts:112-117 | [code]; streamed turn [seen working] locally |
| Own key (BYOK) | No. A leftover stored provider key is purged from local, session and sync storage. A failed cloud turn must not fall back to Desktop, Local or BYOK. | features/security/legacyProviderCredentials.ts; threat-model Security objectives | [code] [requirement] |
| Local | No local inference in the extension. The Desktop bridge runs page actions a paired desktop requests; it is not a chat route. | features/native-bridge/desktopCommands.ts | [code] |

**Free and paid.** Both use Managed Cloud after sign-in; E35 keeps cloud chat on Free, and E40 keeps browser tools off Free turns (the panel sends none when the plan is Free or not yet read, `planAllowsChatBrowserTools` in features/computer-use/chatBrowserTools.ts) [code]. The server decides admission, plan, usage and model routing; the client shows plan notices and quota recovery. [requirement] (threat-model trust table; decision E35) [code] (freeTrialClient.ts quota types; features/side-panel/usageWindows.ts `usageLimitNotice` and `planQuotaRecovery`, which take the plan tier). The default model comes from `getDefaultModelFor` for the Free tier, not a literal. [code] (freeTrialClient.ts:95) At the Free limit the panel's gate card is one line with the reset time and Upgrade only, with no meter or balance. [seen working] locally (S10.28 re-graded partial, see Gaps).

**Execution boundaries.** On the device: page reading, DOM actions, the DevTools-protocol driver, the approved-site list, the authoritative conversation store and recordings. On AGI servers: all model inference, usage and quota, memory, projects, schedules, skills, share and video generation. [code] (cloud-bridge clients; threat-model)

**Sync rule.** A conversation is mirrored into the account store only when every turn has Managed Cloud provenance; unknown, Local or BYOK turns stay browser-local. [requirement] (docs/architecture/overview.md; docs/product/suite.md) [code] (conversationSync.ts). Same-account propagation across Chrome, Web, Mobile, Tauri and Electron with a live account is a release row not yet run. [unknown]

The guard `check:no-cloud-ipc` stops cloud IPC calls outside the cloud-bridge folder. [code] (scripts/check-no-cloud-ipc-v1.mjs)

## Shared code

Count of source files under `src` that import each workspace package, 2026-12-05. [code]

| Package | Files | Used for |
|---|---|---|
| @agiworkforce/types | 52 | Contract types, plan tier helpers, browser command protocol, model catalog access |
| @agiworkforce/cloud-contracts | 45 | Cloud API request and response schemas |
| @agiworkforce/utils, client-runtime | 12 each | Helpers, client runtime pieces |
| @agiworkforce/unified-chat | 11 | Shared chat logic (also used by desktop, web, mobile, VS Code) |
| @agiworkforce/design-tokens | 5 | Design tokens |
| @agiworkforce/routing | 4 | Routing metadata |
| @agiworkforce/provider-protocol | 3 | Stream parsing |
| @agiworkforce/agent-core | 2 | Agent core |

`@agiworkforce/sync`, `@agiworkforce/observability` and `@agiworkforce/artifacts` have one importer each. `@agiworkforce/compliance`, `@agiworkforce/browser-tool` and `@agiworkforce/provider-runtime` are declared in package.json but nothing in `src` imports them; whether tests or tooling use them is [unknown].

The extension calls these web API routes: `/api/csrf`, `/api/me`, `/api/llm/v1/*`, `/api/usage`, `/api/memory`, `/api/skills`, `/api/share`, `/api/media/video/*`, `/api/settings/sessions/`. [code] (features/cloud-bridge) It appears in the web devices panel through a heartbeat (features/cloud-bridge/deviceHeartbeat.ts). [code]

## Build, run and test

Commands come from docs/agent-context/commands.json (`chromeExtension` block). Heavy jobs go through `scripts/dev/heavy-job.sh` (AGENTS.md section 12). [requirement]

| Task | Command |
|---|---|
| Build | `pnpm --filter @agiworkforce/extension build` |
| Watch dev | `pnpm --filter @agiworkforce/extension dev` |
| Typecheck | `pnpm --filter @agiworkforce/extension typecheck` |
| Unit tests | `pnpm --filter @agiworkforce/extension test` (Vitest, jsdom; `pretest` checks for conflict markers) |
| Lint | `pnpm lint:extension` |
| Guards | `check:no-hex`, `check:no-cloud-ipc` |
| Chromium smoke | `test:e2e` (build, then `e2e/smoke.mjs`); `test:e2e:package` against `extension.zip` |
| Package | `pnpm --filter @agiworkforce/extension package` (build, prepare, zip, verify) |
| Permission baseline | `scripts/release/check-chrome-permissions.mjs` against `chrome-permissions-baseline.json` |

**Load unpacked.** Build, then load the build output folder as an unpacked extension in Chrome 132 or newer. [code] (vite.config.ts output; manifest `minimum_chrome_version`). **Local artifact previews** and the native host installers are described in apps/extension/README.md and `native-host/install.sh`. [code]

Test status: recorded passes are manifest-contract and the Chromium smoke (2026-11-30) and the wave-8 local rehearsal below. This review ran no tests. [unknown] for the current tree.

## Release state

| Item | State | Basis | Level |
|---|---|---|---|
| Version | 0.0.6 in package.json and manifest.json; tag, package and manifest must agree. | release workflow metadata step | [code] |
| Store item | Public at 0.0.5, uploaded by hand (item ID cmjndabmlffdjbjpkhdkofcaigjcegaa). A 0.0.6 draft in the dashboard is unknown. | blocker 35, State on 2026-12-04 | [observed] |
| Pipeline | `release-chrome-extension.yml` runs on tags `v-ext-*` or manual dispatch, verifies one ZIP, and reaches the publish job on every tag push or on a manual run with `publish` true (`if: github.event_name == 'push' || inputs.publish == true`, line 233); only the `chrome-web-store` environment approval stands between a tag and a store submission. It submits through Chrome Web Store API v2 with workload identity and no stored keys. | workflow; runbook | [code] |
| Last tagged runs | `v-ext-0.0.2` failed source validation. `v-ext-0.0.3` (2026-11-21) signed in to Google and failed at the store's publish call with BROAD_HOST_USAGE. No tag above 0.0.3 exists. | blocker 35 | [observed] |
| Blocker 1: Google sign-in | The workload-identity provider admits only the old repository owner (read 2026-12-03, not re-read), so the next tagged run fails at sign-in. A founder action. | audit/decisions/founder-actions.md | [requirement] |
| Blocker 2: store warning | The publish script sends `blockOnWarnings: true`, and the all-sites content script and optional hosts raise the broad-host warning (EXT-STORE-PUBLISH-BLOCKS-ON-WARNINGS-01, EXT-CONTENT-SCRIPT-ALL-SITES-01). Narrowing them is a permission change that also updates the threat model, the listing and the baseline and needs security-privacy review. | blocker 35 | [requirement] |
| Package job rehearsal (local, 2026-12-04, no tag, no upload) | Every step of the workflow's package job passed on the same tree with the repository's public production values, except the smoke's Sync Host probe, blocked on purpose (needs the production Clerk host); the ZIP carries 0.0.6 and its key derives `CWS_EXTENSION_ID`. The unit test count was not recorded. | blocker 35, Local rehearsal | [tested], not release evidence |
| Release evidence rows | Stable identity, production auth and subscription, conversation persistence, browser-control boundary, responsive and accessible UI, permissions and privacy: none has a record for a live ZIP. | blocker 35 | [unknown] |

Release steps left are in audit/blockers/35-chrome-web-store-release-blockers.md and docs/runbooks/chrome-web-store-publish.md. Publication is a founder action (AGENTS.md section 6).

**Wave-8 Free journey (local, run 2026-12-04 with records dated 2026-12-04 and 2026-12-05, built from commit 2a321c7b5f plus uncommitted wave fixes).** Sign in from the panel, one streamed turn on the Claude model Free can pick, the chat in Recents and on the web, a web follow-up shown when the panel reopened, Log out, sign in again: records S3.01, S19.10, S18.28 and S86.09 pass. S74.03 is partial: the docked panel loaded after `chrome.sidePanel.open`, but the journey was driven as the same page in a tab and the toolbar button was not pressed. S10.28 is partial after a re-grade: the gate card met the criterion, the failed turn's notice did not. [seen working] Runs and screenshots are in the private archive; the records are in audit/ledger/verification-records.jsonl. The ledger holds both an earlier pass and the later partial for S10.28; the later record states that it supersedes the pass.

## Differences from the unified experience

- **Cloud only.** No Local or BYOK chat. [code] [requirement] (docs/product/suite.md)
- **Local store is authoritative.** Chat history stays in the browser; only all-Managed-Cloud conversations are mirrored to the account. [requirement] (docs/architecture/overview.md)
- **Not the shared chat shell.** The panel is vanilla DOM in a 16,964-line `side_panel.ts` using part of `unified-chat`. [code]
- **Absent per the generated feature matrix** (docs/product/surface-feature-matrix.md): artifact library, research reports, study mode, image generation, camera, connectors, plugins, apps, code sessions, Fast mode, show-model-name preference. [code]
- **Matrix rows that disagree with the code.** The matrix marks Skills and Video generation absent, yet `shareClient.ts`, `skillsClient.ts` and `videoGenerationClient.ts` exist and are imported by `side_panel.ts` (`startVideoTurn`, `fetchOwnSkills`, `createChromeShareLink`). The matrix has no share-links row; its Sharing restrictions row (Chrome Absent) is a different feature and is not disputed here. The matrix also marks Settings and Plan status "Unverified"; `options.ts` is a build entry and the manifest's options page, and `usageWindows.ts` takes the plan tier for usage notices and quota recovery. Neither was driven in a running panel, so the honest level is [code] only. The matrix is generated and not edited here (proposed in the report).
- **Partial:** MCP is page tools only (`webmcp.ts`), with no MCP server connection. [code]
- **Unique to Chrome:** page reading, DOM and DevTools actions on approved sites, tab management, job autofill, the Desktop native bridge. [code]
- **Design.** Uses `@agiworkforce/design-tokens`; `check:no-hex` blocks raw colours. [code]
- **Platforms** on the web: macOS, Windows, Linux (apps/web/lib/surface-status.ts). [code]

## Gaps

IDs are rows in audit/registers/known-flaws.md; the register is the owner of status, so line numbers are not repeated here. The table covers every `EXT-` row in the register on 2026-12-05, plus two shared rows that name Chrome.

| Gap | Severity | Level |
|---|---|---|
| EXT-CRX-KEY-MISSING-BLOCKS-CLERK-SYNC-01: production sign-in with the Store identity unverified | High | [unknown] |
| EXT-UNATTENDED-FAILED-RUN-SUCCESS-01: a failed, timed-out, partial or cancelled unattended run is reported as success, so schedules finish instead of retrying (managedChatHandler.ts) | High | [code], second check confirmed |
| EXT-PURCHASE-SUBMISSION-COVERAGE-01: the checkout guard tests English button labels and misses other submit paths (approvalPolicy.ts) | High | [code] |
| EXT-SIGNOUT-DELETES-RECORDINGS-01: source fixed; live two-account run pending | High | [tested] |
| EXT-TYPED-SECRET-IN-ACTIVITY-01: fixed locally; release validation pending | High | [seen working] in a Chromium smoke |
| EXT-FIELD-VALUE-LEAKS-SECRET-01: fixed locally; released, signed-in validation pending | High | [tested] |
| EXT-VIDEO-START-DROPPED-01: source fixed; live managed-provider acceptance pending | High | [tested] |
| EXT-ARTIFACT-SANDBOX-PARENT-01: production artifact preview awaits exact release identity and sandbox deployment | High | [seen working] locally |
| CLOUD-UPLOAD-RELAY-AUTH-01: Chrome fixed; Mobile and CLI equivalents await native-client validation | High | [tested] |
| EXT-STORE-PUBLISH-BLOCKS-ON-WARNINGS-01, EXT-CONTENT-SCRIPT-ALL-SITES-01: store warning and all-sites reach | Medium | [requirement] |
| EXT-DOWNLOAD-CLICK-APPROVAL-01, EXT-FULL-ACCESS-NAVIGATION-PROMPTS-01, EXT-ACTIVE-TASK-APPROVAL-STALE-01, EXT-SESSION-READ-ERROR-CANCELS-TASK-01, EXT-RECORDING-START-SITE-POLICY-01: approval and recording behaviors that differ from what the modes promise | Medium | [code] |
| EXT-PAGE-READ-WORKSPACE-BLOCKLIST-01, EXT-ORG-SITE-RULES-DISTRIBUTION-01: organization site rules block action but not reads, and arrive only through Chrome enterprise policy | Medium | [code] |
| EXT-APPLICATION-TARGET-RETRY-01, EXT-AUTOFILL-PHANTOM-FILE-ESCALATION-01, EXT-SCHEDULE-TERMINAL-ACTIONS-01, EXT-MIXED-HOSTED-TOOL-HANDOFF-01 | Medium | [code] |
| EXT-HISTORY-FORK-MESSAGE-IDENTITY-01, EXT-HISTORY-BROWSER-SETTLEMENT-01, EXT-MEMORY-OWNER-RESULT-01: history branch identity, task-state settlement and memory lifetime fixes verified in Chrome per the register; other hosts' runtime checks pending | Medium | [seen working] in Chrome, per register |
| CLIENT-MODEL-NOT-AVAILABLE-RECOVERY-01: Chrome drops the required plan on `model_not_available`; the owner wants a plan gate everywhere | Medium | [code] |
| EXT-FREE-LIMIT-NOTICE-COPY-01: at the Free limit the failed turn shows the server's four-sentence copy (it offers an own key Chrome does not have, and the waitlist) with Retry beside Upgrade, and the gate card covers its last lines at 420 px | Low | [seen working] 2026-12-04 |
| EXT-STREAM-TABLE-RETENTION-01, EXT-SHORTCUT-SCHEDULING-ENTRY-01, EXT-CHAT-DELETE-RECOVERY-COPY-01, EXT-WEBMCP-DISCOVERY-WIRING-01, EXT-APPROVAL-HISTORY-SOURCE-01, EXT-SENSITIVE-SITE-READ-APPROVAL-01, EXT-HISTORY-OMITS-CARDS-01, EXT-ACCOUNT-GATE-REFUSAL-OFFERS-PLANS-01, EXT-UNINSTALL-LEAVES-DESKTOP-PAIRED-01 | Low | [code] |
| EXT-UI-HARDCODED-ENGLISH-01: about 160 visible strings skip the locale catalog; only `en` ships | Low | [code] |

## How to verify

1. Read `apps/extension/manifest.json` and `package.json` for version, permissions and scripts.
2. Confirm Cloud-only: `freeTrialClient.ts:112-117` and `features/security/legacyProviderCredentials.ts`; search `src` for any provider key use.
3. Confirm sign-in: `clerkAuth.ts` (`openClerkSignIn`).
4. Run unit tests, typecheck, lint and both guards through `scripts/dev/heavy-job.sh`; run `test:e2e` for the Chromium smoke.
5. Key tests: `__tests__/manifest-contract.test.ts` (permissions frozen), `content-storage-boundary.test.ts`, `auth-interop.test.ts`, `clerk-auth.test.ts`.
6. For release: the runbook, the workflow, blocker 35, and `SURFACE_STATUS.chrome` in apps/web/lib/surface-status.ts.
7. For gaps, search the cited IDs in audit/registers/known-flaws.md.

## Open questions

- Does the Store raise the broad-host warning again for a version after the hand-uploaded 0.0.5, and is a 0.0.6 draft in the dashboard? Unknown (blocker 35).
- Is the Dashboard homepage URL still the site root, now that `/chrome-extension` offers Add to Chrome? The listing source says to switch it after approval; whether it was switched is unknown.
- Are the production Clerk allowed origins and `CLERK_AUTHORIZED_PARTIES` set for the Store extension ID? Neither was read (blocker 35, founder step 2).
- Product choice, narrow the content script to approved origins (EXT-CONTENT-SCRIPT-ALL-SITES-01) or accept the store warning: decided jointly with security-privacy review; not yet decided.
- Product choice: should Chrome ever offer own-key or Desktop-routed Local chat? Code and threat model say no; the requirement set does not decide it.
- Which tests cover Free versus paid behavior in the extension? Not enumerated.
- Whether `@agiworkforce/browser-tool` and `@agiworkforce/provider-runtime` are leftovers.

## Project documents found out of date

- `docs/product/surface-feature-matrix.md` (generated): the Chrome cells of Skills and Video generation (Absent) and Settings and Plan status (Unverified) disagree with the code (see Differences). Regenerate or correct at the generator.
- `apps/extension/README.md`: the title is the bare string "agiworkforce", not the product name. Outside this page's write scope; proposed to the owner.
- `apps/extension/docs/threat-model.md`: "Last reviewed 2026-11-11". Its `clerkAuth.ts` link resolves correctly (`../src/...`); an earlier note on this page calling it broken was wrong and is removed.
