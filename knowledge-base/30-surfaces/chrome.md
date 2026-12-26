---
id: "SURF-chrome"
type: "surface"
title: "chrome app"
basis: "code inspection, project documents and recorded runs"
second_reader: "not challenged"
last_reviewed: "2026-12-05"
revision: "main after PR 742, 2026-12-26"
corrected_on: "2026-12-26"
---
# chrome app

The Chrome extension (surface:chrome, "AGI Extension") is a Manifest V3 side panel that chats, reads the page the user is on and, once the user has allowed it, clicks and types. It signs in through Clerk, needs an AGI account (Free or paid) and talks to Managed Cloud only. There is no own-key or Local chat. Free accounts keep cloud chat in the extension (decision E35, docs/decisions/2026-12-04-engineering-decisions.md); on Free the panel chats with page context and sends no browser tools, because the server refuses tools on Free (decision E40, same file) [code], not driven. Source is at version 0.0.6. The Chrome Web Store item is public at 0.0.5, which was uploaded by hand, so no live version has passed the release gates.

On 2026-12-26 the manifest, permission modes, consent rules, package imports and versions were read again against main. The rest was last read on 2026-12-05.

Evidence tags used below, from weakest to strongest: [code] read in source, [tested] an automated test or guard passed, [seen working] driven in a running extension, [deployed] live in production, [observed] read on a live public page by a recorded check, [requirement] stated by a decision or document, [unknown] not verified. Nothing on this page is [deployed] except the store listing's existence, and no run used the production Clerk instance or the Store identity.

## Status at a glance

| Question | Answer | Level |
|---|---|---|
| Is it built? | Yes. Version 0.0.6, a Vitest suite, a Chromium smoke test, a release workflow. | [code] [tested] |
| Is it public? | The Store item is public and offers Add to Chrome at 0.0.5 (read 2026-12-04, updated 2026-11-25). The web source marks Chrome "Available now". | [observed] (audit/blockers/35-chrome-web-store-release-blockers.md, State on 2026-12-04); [code] (apps/web/lib/surface-status.ts) |
| Does the Free journey work? | Yes on a local build against the Clerk development instance (run 2026-12-04, records dated 2026-12-04 and 2026-12-05, Playwright Chromium 156, seeded Free account). Not on production. A Free plain chat on a web page failed on the baseline build of 2026-12-05 because the panel attached browser tools that the server refuses on Free; the current tree sends none on Free (decision E40) and has not been driven, so the Free journey on a web page needs a re-run. | [seen working] before 2026-12-05; fix [code] only |
| Can the next version be released? | No. Two blockers stand in front of the tagged pipeline (see Release state). | [requirement] |
| Is production sign-in with the Store identity proven? | No (EXT-CRX-KEY-MISSING-BLOCKS-CLERK-SYNC-01). | [unknown] |

## What it is and who uses it

**Users.** Anyone with an AGI account, Free or paid. The listing says "Needs a free or paid AGI account. Not available in incognito windows." [code] (apps/extension/docs/chrome-web-store-listing.md, Requirements; apps/extension/manifest.json `incognito: not_allowed`). The product suite page calls it a "Cloud-only browser assistant, page context, extension/native-host bridge". [requirement] (docs/product/suite.md, surface table)

**Names.** Manifest name is "AGI Extension", which equals `PRODUCT_NAMES.extension` in the product-names registry. [code] (apps/extension/manifest.json; packages/contracts/types/src/product-names.ts). The package is `@agiworkforce/extension`; the release archive is named `agi-browser-companion-<version>.zip`. [code] (apps/extension/package.json; .github/workflows/release-chrome-extension.yml)

| Feature | Where | Level |
|---|---|---|
| Side-panel chat with history, projects, memory, artifacts, voice, read aloud, share link | features/side-panel, features/cloud-bridge (projectsClient, memoryClient, shareClient, artifactsClient) | [code]; one streamed turn, Recents and web continuity [seen working] |
| Council, compact: chosen from the + menu, set up from the default, ready-made or saved councils, followed and controlled in the reply; the open page goes beside the question, a lost start keeps its Retry, and a text that outgrew the estimate opens the setup with new figures; editing seats, following each agent and going on from a council that ended early stay on the web | features/side-panel (councilSheet, councilFollower, councilBlock), features/cloud-bridge/councilClient.ts; docs/specs/council/README.md | [code] [tested] 2026-12-26; not driven against a server |
| Page context: current page, selection, other tabs the user picks. The open page goes with a message once reading is allowed, and the panel says so | features/browser-tools, features/side-panel/tabContext.ts, features/side-panel/otherTabs.ts | [code] |
| Browser control through a Chrome DevTools Protocol driver. Two modes are offered, Auto (the default) and Ask first; a third, YOLO, starts only from the `-yolo` and `--always-approve` commands. See Permissions and consent | features/computer-use (cdpDriver.ts, approvalPolicy.ts, askBeforeActing.ts, crucialActions.ts) | [code] [tested]; not driven on a real site in this review |
| Unattended tasks with `-yolo` or `--always-approve`, recorded shortcuts, scheduled tasks, job-application autofill | apps/extension/README.md; features/background; features/content/autofill | [code] |
| Video generation, skills list, connector input form, account chat share | cloud-bridge (videoGenerationClient, skillsClient, shareClient), side-panel (connectorInputForm) | [code] only |
| Close finished tabs without reading them | features/browser-tools/tabCleanup.ts | [code] |
| Bridge to AGI Desktop over native messaging | features/native-bridge | [code] |

## How it is built

| Claim | Basis | Level |
|---|---|---|
| TypeScript with Vite in two passes: the main pass builds the service worker, side panel, options page and welcome page as ES modules; `BUILD_TARGET=content` builds the content script as one classic script. | apps/extension/vite.config.ts; package.json scripts `build`, `dev` | [code] |
| Manifest V3, `minimum_chrome_version` 132, service worker `src/background.js`, side panel `src/side_panel.html`, options page `src/options.html`, content script on every `http://*/*` and `https://*/*` top frame at `document_idle`. | apps/extension/manifest.json | [code] |
| Plain DOM UI, not React. Markdown uses markdown-it, KaTeX and DOMPurify (3.5 or newer). | package.json dependencies; features/side-panel/dom.ts | [code] |
| Most of the code sits in two very large files, `background.ts` and `side_panel.ts` (`wc -l` gives today's size). | apps/extension/src | [code] |
| Permissions: activeTab, tabs, storage, nativeMessaging, alarms, contextMenus, sidePanel, scripting, cookies, notifications, tabGroups, debugger, downloads, webRequest. Optional: history. Required hosts: every http and https site (D-2026-12-09-10), with localhost, 127.0.0.1, agiworkforce.com and api.agiworkforce.com named too. There are no optional hosts. | manifest.json; scripts/release/chrome-permissions-baseline.json | [code]; frozen by __tests__/manifest-contract.test.ts |
| Extension-page CSP allows frames only from itself and the sandbox origin. The source `connect-src` allows itself, `http://localhost:*`, `http://127.0.0.1:*`, the AGI origins, R2 storage and Sentry ingest; at build time the Clerk frontend API and sync host are appended to both `connect-src` and the host permissions. | manifest.json `content_security_policy`; scripts/manifest-config.mjs | [code] |
| Enterprise policy can pre-set storage through a managed schema. | managed-schema.json; manifest `storage.managed_schema` | [code] |
| Node 24 or newer, pnpm workspace member. | package.json engines | [code] |

**Security design.** The content script is treated as possibly compromised: storage areas are limited to trusted contexts, so a page cannot read the session token or the approved-sites list, and the agent refuses to operate the user's own AGI account origins. [code] [tested] (apps/extension/docs/threat-model.md; features/background/storageAccess.ts; features/computer-use/accountOrigins.ts; __tests__/content-storage-boundary.test.ts). The threat model carries "Last reviewed: 2026-12-13" and a later section on attached tabs; it has not been re-read against the code for this page. [unknown]

## Folder map and entry points

All paths are under `apps/extension`.

| Path | What it holds |
|---|---|
| `manifest.json`, `managed-schema.json` | Source manifest and the enterprise managed-storage schema |
| `src/background.ts` | Service worker: message routing, tabs, alarms, scheduled tasks, native bridge, managed chat dispatch |
| `src/side_panel.ts`, `side_panel.html/.css` | The main UI |
| `src/content.ts` | Content script: page reader, in-page launcher, run overlay |
| `src/options.ts`, `options.html` | Settings: approved sites, browser control grant, data handling, shortcuts, desktop pairing |
| `src/first_run.ts`, `first_run.html` | One-time first-run toolbar pop-up, opened by `src/features/onboarding/installOffer.ts` |
| `src/webmcp.ts` | Exposes the open page to a model as tools (partial MCP) |
| `src/background/` | `policy.ts` (sender and origin gates), `memory-bridge.ts`, `site-policy-publication.ts`, `task-notifications.ts` |
| `src/features/cloud-bridge/` | Everything that talks to AGI Cloud: `clerkAuth.ts`, `freeTrialClient.ts` (chat transport), `managedChatHandler.ts`, `conversationSync*.ts`, memory, projects, schedules, skills, share, device heartbeat, video clients |
| `src/features/computer-use/` | Browser agent: `agentLoop.ts`, `cdpDriver.ts`, `approvalPolicy.ts`, `askBeforeActing.ts`, `browserControlConsent.ts`, `cloudAgentClient.ts` |
| `src/features/browser-tools/`, `native-bridge/`, `side-panel/`, `content/`, `site-policy/`, `options/`, `observability/` | Page tools, desktop pairing and commands, panel parts, form fill and autofill, site rules, settings rows, opt-in crash reports |
| `native-host/`, `scripts/` | Native messaging host template and installers; manifest config, packaging, verification, store publish scripts, guards |
| `e2e/` | `smoke.mjs`, `extension-harness.mjs` (Chromium smoke) |
| `__tests__/` | Vitest tests |
| `docs/` | `threat-model.md`, `chrome-web-store-listing.md` |
| `store-assets/`, `icons/`, `_locales/` | Store images, icons, translations (English only) |

## Sign-in

| Claim | Basis | Level |
|---|---|---|
| Clerk through `@clerk/chrome-extension`, with a sync host, so the extension acts as the account already signed in on the web. | features/cloud-bridge/clerkAuth.ts | [code] |
| The panel's Sign in opens a tab at the web app `/sign-in` with `redirectTo=/auth/chrome-extension`; the `cookies` permission exists for the sync-host handshake. | clerkAuth.ts `openClerkSignIn`; threat-model capability table | [code] |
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
| Managed Cloud | Yes, the only chat route. Chat posts to `/api/llm/v1/chat/completions` on the AGI web origin; models from `/api/llm/v1/models`; usage from `/api/usage`. | freeTrialClient.ts | [code]; streamed turn [seen working] locally |
| Own key (BYOK) | No. A leftover stored provider key is purged from local, session and sync storage. A failed cloud turn must not fall back to Desktop, Local or BYOK. | features/security/legacyProviderCredentials.ts; threat-model Security objectives | [code] [requirement] |
| Local | No local inference in the extension. The Desktop bridge runs page actions a paired desktop requests; it is not a chat route. | features/native-bridge/desktopCommands.ts | [code] |

**Free and paid.** Both use Managed Cloud after sign-in; E35 keeps cloud chat on Free, and E40 keeps browser tools off Free turns (the panel sends none when the plan is Free or not yet read, `planAllowsChatBrowserTools` in features/computer-use/chatBrowserTools.ts) [code]. The server decides admission, plan, usage and model routing; the client shows plan notices and quota recovery. [requirement] (threat-model trust table; decision E35) [code] (freeTrialClient.ts quota types; features/side-panel/usageWindows.ts `usageLimitNotice` and `planQuotaRecovery`, which take the plan tier). The default model comes from `getDefaultModelFor` for the Free tier, not a literal. [code] (freeTrialClient.ts) At the Free limit the panel's gate card is one line with the reset time and Upgrade only, with no meter or balance. [seen working] locally (S10.28 re-graded partial, see Gaps).

**Execution boundaries.** On the device: page reading, DOM actions, the DevTools-protocol driver, the approved-site list, the authoritative conversation store and recordings. On AGI servers: all model inference, usage and quota, memory, projects, schedules, skills, share and video generation. [code] (cloud-bridge clients; threat-model)

**Sync rule.** A conversation is mirrored into the account store only when every turn has Managed Cloud provenance; unknown, Local or BYOK turns stay browser-local. [requirement] (docs/architecture/overview.md; docs/product/suite.md) [code] (conversationSync.ts). Same-account propagation across Chrome, Web, Mobile, Tauri and Electron with a live account is a release row not yet run. [unknown]

The guard `check:no-cloud-ipc` stops cloud IPC calls outside the cloud-bridge folder. [code] (scripts/check-no-cloud-ipc-v1.mjs)

## Permissions and consent

Chrome shows its own warning at install, because the extension holds every http and https site. That is not consent to read. The product asks for itself:

| Moment | What happens | Basis |
|---|---|---|
| First run, signed in | Nothing on a page is read or sent until the user presses Continue. The approval lasts until sign-out, an account switch or Chrome's access being removed | D-2026-12-09-11 |
| Sensitive or local site (bank, health, identity provider, password manager, private network) | Asked once per site; the general approval never covers it. The question appears in the panel, also when such a tab is attached to a message | D-2026-12-09-12; `classifySensitiveSite` in features/computer-use/approvalPolicy.ts |
| A blocked site | The user's block, or the organization's rule, stops the task and names the rule. A block also takes that site's pages off a message not sent yet | features/site-policy; `EXT-BLOCK-MISSES-SOME-ATTACHMENTS-01` for what it still misses |
| Auto | Clicks, types, fills and moves without asking, and stops before a payment, deleting or cancelling something, the final send, a program download, granting access and signing in. The user's own words can answer some of these first | D-2026-12-12-02 and 04; `asksInAutoMode` in features/computer-use/crucialActions.ts |
| Ask first | Every step that acts is confirmed | `actionNeedsApproval` in features/computer-use/askBeforeActing.ts |
| YOLO | Never asks. Steps that would need an answer are left for the user | D-2026-12-12-01 |
| Every mode | Never completes a purchase and never types a password, card number, security code, one-time code or government identifier. Text on a page grants nothing | D-2026-12-09-12, D-2026-12-12-02 |

[code] [requirement]; the full rules are in apps/extension/docs/threat-model.md.

## Shared code

Workspace packages that files under `src` import, most used first (`grep -rl "@agiworkforce/<name>" apps/extension/src`). [code]

| Package | Used for |
|---|---|
| @agiworkforce/types | Contract types, plan tier helpers, browser command protocol, model catalog access |
| @agiworkforce/cloud-contracts | Cloud API request and response schemas |
| @agiworkforce/utils, client-runtime | Helpers, client runtime pieces |
| @agiworkforce/unified-chat | Shared chat logic (also used by desktop, web, mobile, VS Code) |
| @agiworkforce/design-tokens | Design tokens |
| @agiworkforce/routing | Routing metadata |
| @agiworkforce/provider-protocol | Stream parsing |
| @agiworkforce/agent-core | Agent core |

`@agiworkforce/sync`, `@agiworkforce/observability` and `@agiworkforce/artifacts` have one importer each. `@agiworkforce/compliance`, `@agiworkforce/browser-tool` and `@agiworkforce/provider-runtime` are declared in package.json but nothing in `src` imports them; whether tests or tooling use them is [unknown] (read again 2026-12-26).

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
| Pipeline | `release-chrome-extension.yml` runs on tags `v-ext-*` or manual dispatch, verifies one ZIP, and reaches the publish job on every tag push or on a manual run with `publish` true (`if: github.event_name == 'push' || inputs.publish == true`); only the `chrome-web-store` environment approval stands between a tag and a store submission. It submits through Chrome Web Store API v2 with workload identity and no stored keys. | workflow; runbook | [code] |
| Last tagged runs | `v-ext-0.0.2` failed source validation. `v-ext-0.0.3` (2026-11-21) signed in to Google and failed at the store's publish call with BROAD_HOST_USAGE. No tag above 0.0.3 exists. | blocker 35 | [observed] |
| Blocker 1: Google sign-in | The workload-identity provider admits only the old repository owner (read 2026-12-03, not re-read), so the next tagged run fails at sign-in. A founder action. | audit/decisions/founder-actions.md | [requirement] |
| Blocker 2: store warning | Decided 2026-12-12 (D-2026-12-12-03): broad access stays, and the publish script resubmits past the broad host warning alone; any other warning still stops it. Not yet exercised against the store. | blocker 35 | [statically checked] |
| Package job rehearsal (local, 2026-12-04, no tag, no upload) | Every step of the workflow's package job passed on the same tree with the repository's public production values, except the smoke's Sync Host probe, blocked on purpose (needs the production Clerk host); the ZIP carries 0.0.6 and its key derives `CWS_EXTENSION_ID`. The unit test count was not recorded. | blocker 35, Local rehearsal | [tested], not release evidence |
| Release evidence rows | Stable identity, production auth and subscription, conversation persistence, browser-control boundary, responsive and accessible UI, permissions and privacy: none has a record for a live ZIP. | blocker 35 | [unknown] |

Release steps left are in audit/blockers/35-chrome-web-store-release-blockers.md and docs/runbooks/chrome-web-store-publish.md. Publication is a founder action (AGENTS.md section 6).

**Wave-8 Free journey (local, run 2026-12-04 with records dated 2026-12-04 and 2026-12-05, built from the tree of that day).** Sign in from the panel, one streamed turn on the Claude model Free can pick, the chat in Recents and on the web, a web follow-up shown when the panel reopened, Log out, sign in again: records S3.01, S19.10, S18.28 and S86.09 pass. S74.03 is partial: the docked panel loaded after `chrome.sidePanel.open`, but the journey was driven as the same page in a tab and the toolbar button was not pressed. S10.28 is partial after a re-grade: the gate card met the criterion, the failed turn's notice did not. [seen working] Runs and screenshots are in the private archive; the records are in audit/ledger/verification-records.jsonl. The ledger holds both an earlier pass and the later partial for S10.28; the later record states that it supersedes the pass.

## Differences from the unified experience

- **Cloud only.** No Local or BYOK chat. [code] [requirement] (docs/product/suite.md)
- **Local store is authoritative.** Chat history stays in the browser; only all-Managed-Cloud conversations are mirrored to the account. [requirement] (docs/architecture/overview.md)
- **Not the shared chat shell.** The panel is vanilla DOM in one very large `side_panel.ts` using part of `unified-chat`. [code]
- **Absent or not applicable** (docs/product/surface-feature-matrix.md, 2026-12-26): library, study mode, image generation, camera, connectors, plugins, code sessions, cloud tasks, Fast mode and the show-model-name preference. Research and skills are partial there. [code]
- **Not driven.** Settings (`options.ts`, the manifest's options page) and plan status (`usageWindows.ts`) are read in code only; neither was driven in a running panel. [code]
- **Partial:** MCP is page tools only (`webmcp.ts`), with no MCP server connection. [code]
- **Unique to Chrome:** page reading, DOM and DevTools actions on approved sites, tab management, job autofill, the Desktop native bridge. [code]
- **Design.** Uses `@agiworkforce/design-tokens`; `check:no-hex` blocks raw colours. [code]
- **Platforms** on the web: macOS, Windows, Linux (apps/web/lib/surface-status.ts). [code]

## Gaps

IDs are rows in audit/registers/known-flaws.md; the register is the owner of status, so line numbers are not repeated here. The table covers the rows that matter most, plus two shared rows that name Chrome; `grep '^| *EXT-' audit/registers/known-flaws.md` lists every Chrome row.

| Gap | Severity | Level |
|---|---|---|
| EXT-FRAME-SUPPORT-REMAINDER-01: frame support leaves out nested out-of-process frames, drag in frames and frames in the first page read | Low | [code] |
| EXT-CRX-KEY-MISSING-BLOCKS-CLERK-SYNC-01: production sign-in with the Store identity unverified | High | [unknown] |
| EXT-PURCHASE-SUBMISSION-COVERAGE-01: the checkout guard tests English button labels and misses other submit paths (approvalPolicy.ts) | High | [code] |
| EXT-TYPED-SECRET-IN-ACTIVITY-01: fixed locally; release validation pending | High | [seen working] in a Chromium smoke |
| EXT-FIELD-VALUE-LEAKS-SECRET-01: fixed locally; released, signed-in validation pending | High | [tested] |
| EXT-ARTIFACT-SANDBOX-PARENT-01: production artifact preview awaits exact release identity and sandbox deployment | High | [seen working] locally |
| CLOUD-UPLOAD-RELAY-AUTH-01: Chrome fixed; Mobile and CLI equivalents await native-client validation | High | [tested] |
| EXT-UPDATE-UNTESTED-01: the update from the published 0.0.5 to a build that requires every site has not been run, and it gates the release tag | Medium | [requirement] D-2026-12-09-13 |
| EXT-DOWNLOAD-CLICK-APPROVAL-01, EXT-FULL-ACCESS-NAVIGATION-PROMPTS-01, EXT-SESSION-READ-ERROR-CANCELS-TASK-01: approval and recording behaviors that differ from what the modes promise | Medium | [code] |
| EXT-ORG-SITE-RULES-DISTRIBUTION-01: organization site rules arrive only through Chrome enterprise policy (since 2026-12-13 they block reads as well as actions) | Medium | [code] |
| EXT-APPLICATION-TARGET-RETRY-01, EXT-SCHEDULE-TERMINAL-ACTIONS-01, EXT-MIXED-HOSTED-TOOL-HANDOFF-01 | Medium | [code] |
| EXT-HISTORY-FORK-MESSAGE-IDENTITY-01, EXT-HISTORY-BROWSER-SETTLEMENT-01, EXT-MEMORY-OWNER-RESULT-01: history branch identity, task-state settlement and memory lifetime fixes verified in Chrome per the register; other hosts' runtime checks pending | Medium | [seen working] in Chrome, per register |
| CLIENT-MODEL-NOT-AVAILABLE-RECOVERY-01: Chrome drops the required plan on `model_not_available`; the owner wants a plan gate everywhere | Medium | [code] |
| EXT-STREAM-TABLE-RETENTION-01, EXT-SHORTCUT-SCHEDULING-ENTRY-01, EXT-WEBMCP-DISCOVERY-WIRING-01, EXT-APPROVAL-HISTORY-SOURCE-01, EXT-HISTORY-OMITS-CARDS-01, EXT-UNINSTALL-LEAVES-DESKTOP-PAIRED-01 | Low | [code] |
| EXT-UI-HARDCODED-ENGLISH-01: about 160 visible strings skip the locale catalog; only `en` ships | Low | [code] |

## How to verify

1. Read `apps/extension/manifest.json` and `package.json` for version, permissions and scripts.
2. Confirm Cloud-only: `freeTrialClient.ts` and `features/security/legacyProviderCredentials.ts`; search `src` for any provider key use.
3. Confirm sign-in: `clerkAuth.ts` (`openClerkSignIn`).
4. Run unit tests, typecheck, lint and both guards through `scripts/dev/heavy-job.sh`; run `test:e2e` for the Chromium smoke.
5. Key tests: `__tests__/manifest-contract.test.ts` (permissions frozen), `content-storage-boundary.test.ts`, `auth-interop.test.ts`, `clerk-auth.test.ts`.
6. For release: the runbook, the workflow, blocker 35, and `SURFACE_STATUS.chrome` in apps/web/lib/surface-status.ts.
7. For gaps, search the cited IDs in audit/registers/known-flaws.md.

## Open questions

- Does the Store raise the broad-host warning again for a version after the hand-uploaded 0.0.5, and is a 0.0.6 draft in the dashboard? Unknown (blocker 35).
- Is the Dashboard homepage URL still the site root, now that `/chrome-extension` offers Add to Chrome? The listing source says to switch it after approval; whether it was switched is unknown.
- Are the production Clerk allowed origins and `CLERK_AUTHORIZED_PARTIES` set for the Store extension ID? Neither was read (blocker 35, founder step 2).
- Product choice: should Chrome ever offer own-key or Desktop-routed Local chat? Code and threat model say no; the requirement set does not decide it.
- Which tests cover Free versus paid behavior in the extension? Not enumerated.
- Whether `@agiworkforce/browser-tool` and `@agiworkforce/provider-runtime` are leftovers.

## Project documents found out of date

- `audit/blockers/35-chrome-web-store-release-blockers.md`: its browser-control row still speaks of a default Ask-before-acting gate; the default is Auto.
