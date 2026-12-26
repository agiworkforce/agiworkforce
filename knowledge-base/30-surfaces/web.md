---
id: "SURF-web"
type: "surface"
title: "web app"
basis: "code inspection, project documents, the verification records and one read-only look at production on 2026-12-05"
second_reader: "not challenged"
last_reviewed: "2026-12-05"
revision: "a331aff2e6"
corrected_on: "2026-12-26"
---
# web app

The web app (apps/web) is a Next.js 16 App Router site plus the server API (apps/web/app/api) that every other app and third parties call. It hosts Cloud chat, accounts, billing, admin and marketing pages, and it is the UI the public Electron desktop loads. Sign-in is Clerk behind an identity port. Web is Cloud-only: Local and own-key (BYOK) are not available in a browser, and the public Electron Desktop, which shows this web app, answers every turn in the cloud (only the retained internal Tauri build has Local).

Evidence levels used below follow AGENTS.md section 13: implemented, statically checked, tested, seen working (on a local build), deployed, seen in production. Tags in brackets name the kind of source.

## What changed since the last review (2026-11-24)

- Free is open to every signed-in account with no end date and no invitation (D-2026-12-01-01, migration 0462). [requirement] (docs/decisions/2026-12-01-free-and-plan-limits.md)
- Production serves commit `62483efb1b` with migrations applied through 0463 (`0463_free_usage_hold_cap_and_account_share`). Level: seen in production (GET /api/version, read 2026-12-05, which reported that commit, environment `production` and migration sequence 463).
- Surface labels: production (`62483efb1b`) shows Web, VS Code and Chrome as 'Available now' and the CLI, Desktop and Mobile as 'Coming soon'. The launch branch moves the CLI to 'Available now' (D-2026-12-01-11 released the CLI); that change is implemented, not deployed. [code] (apps/web/lib/surface-status.ts:6-13 on the launch branch; `cli: COMING_SOON_LABEL` at production commit `62483efb1b`)
- Plan usage is shown as a share used and a reset time, never in credits (D-2026-12-01-09). A limit notice names when usage resets, so Upgrade is never the only way on (D-2026-12-01-06), and the Free usage screen offers Upgrade only, with no meter (D-2026-12-02-06). [requirement] (docs/decisions/2026-12-01-free-and-plan-limits.md:43-44; docs/decisions/2026-12-02-founder-decisions.md:37-38)
- The Free catalog keeps five projects (E34) and Chrome keeps cloud chat on Free (E35). [requirement] (docs/decisions/2026-12-04-engineering-decisions.md)
- The deploy workflow is disabled in GitHub (see Release state).
- Council: several models plan, answer without seeing each other, criticise and decide, chosen from the + menu on every paid plan ([F062-12](../20-features/062-multi-agent-and-multi-model-interfaces/F062-12-council.md)). Level: seen working on 2026-12-26 on a local build with stand-in model providers, in English and Spanish, also with lost replies, a stop during the start, going on over an answer, a queued message and a branch; report sentences about what is missing are in English in every language; no real model provider was called. Not in production: migration 0491 is not applied there, and without its tables Council stays closed. [code] (apps/web/features/council; apps/web/lib/council)

## What it is and who uses it

**What it is.** `apps/web` is two things in one deployable: (1) the Next.js web application (marketing pages, sign-in, chat, projects, artifacts, settings, billing, admin) and (2) the server API under `apps/web/app/api` (89 top-level route folders on 2026-12-05) that Desktop, Mobile, CLI, VS Code, Chrome and third parties call. [code] (apps/web/app/api; docs/product/surface-feature-matrix.md describes the API as 'the HTTP surface under apps/web/app/api that the other six and third parties call')

**Users.**
- Visitors: public marketing, legal, help, pricing and download pages. [code] (apps/web/app)
- Signed-in Free users: managed Cloud chat on the Free plan, open to every account. [code] (packages/contracts/types/src/billing-catalog.ts:314-338, `free` is in `CLOUD_CHAT_TIERS`); [requirement] (D-2026-12-01-01)
- Subscribed users: the same chat plus paid capabilities (deep research, image and video generation, developer surfaces, team admin). [code] (billing-catalog.ts:346-363)
- Admins and workspace owners: `apps/web/app/admin`, `apps/web/features/admin`, `apps/web/features/workspace-console`.
- Guests: an anonymous chat route exists and is off unless the flag `guest.chat` is on and bot protection is ready. [code] (apps/web/app/api/llm/v1/chat/completions/guest/route.ts; apps/web/lib/guest-chat/guest-chat-access.ts:15-33)
- Public Electron Desktop users: the Electron window shows the hosted web app, so they use web UI. [requirement] (ARCHITECTURE.md, 'The desktop is two shells'; AGENTS.md section 5)

**Role in the product.** docs/product/suite.md names Web as: account, projects, synced app chats, artifacts, admin, Free managed access, and the owner of waitlist or access-code gated paid acquisition. [requirement] (docs/product/suite.md, Surfaces table)

## How it is built

| Layer | Choice | Evidence |
| --- | --- | --- |
| Framework | Next.js 16, App Router, React 19 | [code] (apps/web/package.json: next ^16.5.1, react 19.3.0) |
| Routing middleware | `apps/web/proxy.ts` exporting `proxy` (not `middleware.ts`) | [requirement] (AGENTS.md section 5); [code] (apps/web/proxy.ts:362) |
| Identity | Clerk (`@clerk/nextjs` ^7) behind an `IdentityProvider` port, chosen by env `AGI_IDENTITY_PROVIDER` | [code] (packages/platform/identity/src/factory.ts; apps/web/lib/server/identity.ts) |
| Database | Neon Postgres via `@agiworkforce/data-layer`; append-only checksummed migrations in `apps/web/db/neon` (463 `.sql` files, `0001` to `0463`) | [code] (apps/web/db/neon) |
| Payments | Stripe checkout route; store purchase libraries for mobile in-app purchase | [code] (apps/web/app/api/checkout/route.ts; apps/web/app/api/mobile) |
| Storage | S3-compatible object storage through `@agiworkforce/object-storage` | [code] (apps/web/package.json) |
| Code sandbox | `@e2b/code-interpreter` | [code] (apps/web/package.json) |
| Providers | One adapter per provider under `packages/ai/providers/*` (anthropic, deepseek, google, groq, lmstudio, minimax, moonshot, nvidia, ollama, openai, openrouter, perplexity, qwen, vercel-gateway, workers-ai, xai, zhipu, plus `factory`); web reaches them through `provider-runtime`, `providers-factory`, `providers-vercel-gateway` and `routing` | [code] (ls packages/ai/providers; apps/web/package.json) |
| Models | Not written in web code; the generated catalog and family slots own them | [requirement] (AGENTS.md section 4) |
| Observability | OpenTelemetry packages, `@sentry/nextjs`, a structured logger | [code] (apps/web/package.json; apps/web/lib/logger.ts) |
| Hosting | Vercel (`vercel.json`: build through `apps/web/scripts/build-with-chat.sh`, cron list, git auto-deploy disabled); also a container build, `apps/web/Dockerfile`. Moves to the Mac Studio by 2027-01-01 (D-2026-12-25-02, docs/MAC_STUDIO_SETUP.md) | [code] (vercel.json; apps/web/Dockerfile) |
| Tests | Vitest 5 (jsdom) plus Playwright e2e | [code] (apps/web/package.json: vitest ^5.1.0; apps/web/vitest.config.ts) |

**Chat turn path (managed Cloud).** The client calls `POST /api/llm/v1/chat/completions`. The route runs an auth gate, the managed-compute kill switch, workspace policy gates and spend limits, then dispatches through the shared provider adapters; usage is accounted in `managed-usage-accounting-service`. [code] (apps/web/app/api/llm/v1/chat/completions/route.ts; apps/web/lib/managed-compute-gate.ts; apps/web/lib/services/managed-usage-accounting-service.ts). See SYS-chat-turn-pipeline for the full pipeline.

**Public API.** The same adapters back a public OpenAI-compatible v1 route. [requirement] (ARCHITECTURE.md 'Provider strategy'). Whether `apps/web/public/openapi.json` matches the routes is unknown (docs/README.md row 12).

## Folder map and entry points

| Path (under apps/web) | What it holds |
| --- | --- |
| `app/` | App Router pages (109 top-level folders, `api` and `__tests__` included: chat, agi-work, agi-code, code, settings, billing, pricing, admin, connectors, skills, plugins, download, help, legal pages, login, signup, device-auth, share, shared-artifact, waitlist, upgrade...) and `app/api/*` handlers |
| `app/chat/[sessionId]/page.tsx` | Chat route; renders `features/chat/components/WebChatRoot.tsx`, which mounts `features/chat/pages/WebChatPage.tsx` |
| `proxy.ts` | Request middleware: identity session, CSP nonce, region gate, API-host rewrite, CORS and security headers; rewrites the home, `agi-work` and `agi-code` paths onto the chat and Code roots for a signed-in browser |
| `features/` | Product features by area (chat, projects, settings, billing, admin, agents, connectors, code, media, memory, study, workspaces, marketing, desktop-host, remote-dispatch, schedules, sites, ...) |
| `features/council/`, `lib/council/`, `app/api/council/` | Council: the setup and panel, the engine, and the routes every app calls |
| `shared/` | Web-wide components, stores, hooks, services, config |
| `lib/` | Server and client helpers: auth, billing, guest-chat, managed-compute-gate, free-chat-surface-policy, surface-status, connectors, moderation, rate-limit, `lib/server/*`, `lib/services/*` |
| `db/neon/` | Append-only, checksummed SQL migration chain (never edit an applied file) |
| `config/` | `free-pools.json`, `free-model-promotion.json` |
| `content/` | `api-docs`, `docs`, `legal`, `support` content |
| `e2e/` | Playwright specs (163 `.spec.ts` files) |
| `__tests__/`, `*.test.ts` beside code | Vitest tests |
| `scripts/` | Build helpers (`build-with-chat.sh`, `verify-built-css.mjs`, notices, support corpus, `dev-accounts`) |
| `instrumentation.ts`, `instrumentation-client.ts` | Telemetry bootstrap |
| `Dockerfile` | Container build; context is the repo root |

**Main API entry points** (under `app/api`): `llm/v1/chat/completions` (chat turns; children `guest`, `runs`, `approve`, `resume-caller`, `resume-device`, `resume-input`), `llm/v1/models`, `llm/v1/credits`, `me`, `models`, `checkout`, `upgrade`, `billing`, `usage`, `projects`, `artifacts`, `memory`, `connectors`, `skills`, `plugins`, `code`, `media`, `voice`, `search`, `web-search`, `uploads`, `files`, `schedules`, `auth`, `mobile`, `waitlist`, `cron/*` (registry in `cron/deployable-components.json`), `stripe-webhook`, `health`, `version`. [code] (ls apps/web/app/api)

No `README` exists in apps/web. `apps/web/AGENTS.md` and `CLAUDE.md` are written by `next dev` and are committed. [requirement] (AGENTS.md section 5)

## Settings: where skills and connectors live

Web Settings has one Plugins entry, not a Customize group. It lists connectors, skills and plugins that bundle them in one list (Needs attention, Active, Not active) with an All, Connectors, Skills filter, an Add menu and a Browse plugins directory. The old Skills and Connectors addresses (`/settings/skills`, `/settings/connectors`, `#settings/customize-*`, `/skills`, `/connectors`) open it on their kind. The modal is up to 1024 px wide. [code] (apps/web/features/settings/components/web-settings-navigation.ts, apps/web/features/directory/components/PluginsPane.tsx; decision `docs/decisions/2026-12-09-one-plugins-entry-and-wider-settings.md`) The rail itself is twelve entries in three groups (Account, Billing, Usage; General, Personalization, Capabilities, Notifications, Privacy, Wellbeing; Workspace, Plugins, Slack app), each named for assistive technology and not printed, with Help as a link under it. Merged entries stack their former sections under headings in one pane (Account holds Security, Billing holds Referrals, General holds Appearance and Keyboard, Capabilities holds Voice, Privacy holds Safety, Wellbeing holds Time and focus and Reflect), and every old address opens the entry at that section. [code] (apps/web/features/settings/components/web-settings-navigation.ts, StackedSettingsPane.tsx; decision D-2026-12-09-14) The desktop renderer's cloud settings modal, mobile's Customize hub and the VS Code settings tabs keep their own arrangements.

## Sign-in

**Provider.** Clerk, accessed only through the identity port so the provider can be swapped by environment plus one adapter. [code] (apps/web/lib/server/identity.ts; packages/platform/identity/src/factory.ts)

**Web sign-in screens.** `app/login` (combined log-in or sign-up entry), `app/signup` (with terms gate), `app/auth/*` (callback, sso-callback, reset-password, update-password, desktop, device, chrome-extension). [code] (apps/web/app/login, app/signup, app/auth)

**Middleware.** `proxy.ts` takes the identity middleware from the port. Public API routes served without identity are `/api/health`, `/api/download`, `/api/models`, `/api/waitlist/public` and the OG image. Product routes come from `PRODUCT_ROUTE_PREFIXES` in `packages/contracts/types/src/product-routes.ts`, which the desktop shell reads too; `/api/(.*)` runs through the identity session. [code] (apps/web/proxy.ts:196-207; product-routes.ts)

**How other apps sign in.**
- Browser-origin tokens: the token's authorized party (`azp`) decides the bound surface; `chrome-extension://` origins bind to `chrome`, other origins to `web`. Mobile mints tokens from a Clerk JWT template that carries a surface claim. A token with neither binds to nothing and the plan gate fails closed. [code] (apps/web/lib/free-chat-surface-policy.ts:53-67)
- Desktop (Electron) and Chrome carry a web-minted token and may refine the surface by header `x-agi-surface`. [code] (free-chat-surface-policy.ts)
- CLI and VS Code: device code flow (`/api/auth/device/*`, page `app/device-auth`) and API keys. [code] (apps/web/app/api/auth/device)
- Desktop sign-in handoff: `/api/auth/desktop/grant` and `/redeem`. [code] (apps/web/app/api/auth/desktop)

**Account rules on the chat route.** Terms standing, adult (18+) eligibility, MFA and passkey policy, IP allow list, CSRF and rate limits are checked in the auth gate. [code] (apps/web/app/api/llm/v1/chat/completions/lib/auth-gate.ts)

**Anonymous use.** The guest route has a bot challenge, per-device and per-IP daily message caps and spend caps (defaults in `apps/web/lib/guest-chat/config.ts`: 20 messages per device and 100 per IP a day). It works only when bot protection is ready and `guest.chat` is on. [code] (config.ts; guest-chat-access.ts:15-33). Whether `guest.chat` is on in production is unknown.

## Modes: Local, own key, Cloud

| Mode | Web in a plain browser | Web inside the Electron desktop host | Evidence |
| --- | --- | --- | --- |
| Cloud (managed) | Supported and the only inference path. Free and every paid plan can use managed chat. | Same hosted UI | [code] (billing-catalog.ts:338 `managed_chat: CLOUD_CHAT_TIERS`; free-chat-surface-policy.ts:98-106 maps `web` to `managed_chat`) |
| Local | Not supported. Local calls need the desktop host bridge; with no bridge `startLocalChat` throws `DesktopHostUnavailable`. | Not supported in the public Electron Desktop, which answers in the cloud; `hostHasLocalMode` is true only when the shell is `tauri` (the retained internal build). | [code] (apps/web/features/desktop-host/lib/runtime-client.ts:94,621; packages/contracts/local-runtime/src/host-bridge.ts:690) |
| Own key (BYOK) | Not supported. Web never stores a provider key; BYOK belongs to the CLI and VS Code. | Same | [code] (apps/web/features/settings/sections/CapabilitiesSection.tsx:224); [requirement] (docs/product/suite.md, Suite Requirements, Web 'Must not') |

**Local to own-key crossing.** Web contains the consent dialog and routing logic for moving a Local conversation to a BYOK model as an explicit fork (`routeLocalToByokSend`). This is code for the consent step; web holds no keys. [code] (apps/web/features/chat/lib/localByokHandoff.ts:81) Whether a BYOK target is reachable from web at all is unknown.

**Free and paid on web.** Capability tiers are owned by `packages/contracts/types/src/billing-catalog.ts`; limits and counts by that file and `managed-usage-limits.ts` (D-2026-12-01 record). Prices are in the catalog and `docs/decisions/2026-11-28-global-usd-catalog.md` and are not repeated here.
- Free: managed chat, chat tools, projects (five), memory, skills (making Word, Excel, PowerPoint and PDF files included), connectors (released ones, with one custom connector and up to 25 connector tools a turn) and cloud sync (D-2026-12-07-04). Not included: remote control, multi-step tasks, deep research, image and video generation, managed API, developer surfaces (CLI and VS Code Cloud), scheduled tasks and large chat files. [code] (billing-catalog.ts:346-363, free limits at :850-867) Whether Free keeps Cloud in the CLI and VS Code is undecided: today's code refuses it, and the conflict with E35 is open question 18 (audit/decisions/open-questions.md:98).
- Paid plan ids: `premium`, `max`, `ultra`, `team`, `team_premium`, `enterprise`. Remote control, deep research, `council` and image generation, `agi_work`, `managed_api`, `developer_surfaces`, `slack_app` and `artifact_connectors` from `premium` up; video generation only `ultra` and `enterprise`; connectors on every cloud plan, Free included. [code] (`BILLING_PLAN_CAPABILITY_TIERS`, billing-catalog.ts:343-364)
- Plan ids `local-only` and `byok` exist as free-of-charge tiers with no managed Cloud capability. [code] (billing-catalog.ts:164-175, 314-338)
- Remote Control is labelled Coming soon and refused by the server (D-2026-12-01-12). [code] (packages/contracts/types/src/remote-control-release.ts:18-25) Enterprise SSO on a paid identity tier is decided, not implemented (CX-012): `/enterprise` and `/business` present it as built and no release state or refusal exists. [code] (apps/web/app/enterprise/page.tsx:108-114, apps/web/app/business/page.tsx:120)
- Free usage windows, model families per plan and counts (for example no images and no deep research on Free) are set by D-2026-12-01-02 to -05; the code owns the numbers. [requirement] (docs/decisions/2026-12-01-free-and-plan-limits.md)
- A Free user at a limit sees a one-line notice with the reset time and an Upgrade action, no meter (D-2026-12-01-06, -09; D-2026-12-02-06). Level: seen working on a local build of the launch branch with a seeded Free account (record S10.28, 2026-12-05, built on `62483efb1b` plus uncommitted changes); not deployed.
- The Upgrade dialog shows the paid plans in words. Level: seen working on a local build of the launch branch (record S10.30, 2026-12-05, same build basis), with a residual P2 (small fine print under the cards, WEB-UPGRADE-PREMIUM-CARD-COPY-01); not deployed. The `/upgrade` page still lists counts (WEB-UPGRADE-PAGE-COUNTS-01).

**Paid acquisition.** Nobody can buy a plan on web before 2027-01-01 (D-2026-12-01-06). In code, checkout for an account without a live paid subscription requires waitlist or access-code access unless the run-time switch opens upgrades or `AGI_BILLING_WAITLIST_OPEN=1` forces it open; this is a deployed-configuration question and is unknown from the tree. [code] (apps/web/lib/server/billing-waitlist-access.ts:28-48; apps/web/app/api/checkout/route.ts:286-300) Mobile v1 sells nothing in the app. [requirement] (docs/product/suite.md)

**Kill switch.** `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is an incident switch only: unless set to 0, false or off, managed compute is allowed; when off, chat returns 403 `public_launch_blocked`. [code] (apps/web/lib/managed-compute-gate.ts:55-90); [requirement] (docs/product/suite.md, Trust Modes)

**Subscription system.** Entitlements are resolved on the server (`lib/services/entitlement-resolution.ts`, `effective-subscription-service.ts`) and returned by `GET /api/me`; clients do not compute quotas. [code] (apps/web/app/api/me/route.ts; apps/web/lib/services); [requirement] (ARCHITECTURE.md 'Data ownership across surfaces')

**Free inference pools.** `apps/web/config/free-pools.json` lists five promotional pool entries. None has `reviewedBy` or `verifiedAtMs`, and the loader treats such an entry as ineligible (`not_verified_free`), so none can be used as free capacity today; every `expiresAtMs` in the file is also before 2026-12-05. [code] (apps/web/config/free-pools.json; apps/web/lib/server/free-pools.ts:225-235)

## Shared code

Web depends on workspace packages including `@agiworkforce/types` (contracts, billing catalog, product names), `cloud-contracts`, `local-runtime-contract`, `unified-chat`, `ui`, `design-tokens`, `i18n`, `icons`, `identity`, `data-layer`, `key-value`, `object-storage`, `observability`, `provider-protocol`, `provider-runtime`, `providers-factory`, `providers-vercel-gateway`, `routing`, `search`, `skills`, `mcp`, `apply-patch`, `artifacts`, `agent-core`, `client-runtime`, `sync`, `context`, `context-engine`, `compliance` and `utils`. [code] (apps/web/package.json:30-59)

| Shared piece | Used by | Evidence |
| --- | --- | --- |
| `packages/ui/unified-chat` | Desktop, web, Chrome, VS Code, mobile (must not assume one surface's routing or billing) | [requirement] (AGENTS.md section 5) |
| `packages/contracts/types` billing catalog and model catalog | all apps | [code] (billing-catalog.ts) |
| Provider adapters `packages/ai/providers/*` | web API and other TypeScript surfaces | [requirement] (ARCHITECTURE.md 'Provider strategy') |
| Rust protocol types exported into `packages/contracts/types/src/generated/protocol` | web and others | [requirement] (AGENTS.md section 5) |
| Neon schema `apps/web/db/neon` | canonical for every surface | [requirement] (docs/architecture/overview.md 'Shared Contracts') |

**Who consumes web.** The public Electron Desktop loads the hosted web app, so a change to `apps/desktop/src` never reaches it. Mobile, CLI, VS Code and Chrome call the API. Packages must not import from apps; `pnpm check:boundaries` enforces entrypoint use. [requirement] (AGENTS.md sections 3 and 5)

## Build, run and test

Commands come from `docs/agent-context/commands.json` (surfaces.web) and `apps/web/package.json`. They were not run for this page.

| Task | Command |
| --- | --- |
| Dev server | `pnpm --filter @agiworkforce/web dev` |
| Seeded local accounts | `pnpm dev:accounts seed` |
| Build | `pnpm --filter @agiworkforce/web build` |
| Typecheck (web only) | `pnpm --filter @agiworkforce/web typecheck`; whole repo `pnpm typecheck:all` |
| Unit tests | `pnpm --filter @agiworkforce/web test` (own Vitest major) |
| One test | `pnpm --filter @agiworkforce/web test <file-or-pattern>` |
| End to end | `pnpm --filter @agiworkforce/web test:e2e` (Playwright) |
| Container | `docker build -f apps/web/Dockerfile .` from the repo root |
| Guard chain | `pnpm check:llm-operability` |

**Gotchas.** [requirement] (AGENTS.md section 12; docs/development/troubleshooting.md)
- `apps/web` uses its own Vitest major; run through the package script, never the root binary.
- `tsc --noEmit` in apps/web needs a large Node heap or it aborts.
- Heavy jobs (builds, full suites, `tsc`, dev servers, browsers) go through `scripts/dev/heavy-job.sh`; scoped tests and lint through `scripts/dev/light-job.sh`.
- Guards read the working tree, so stage first, then run.
- Migrations: `pnpm db:migrate -- status`; production apply needs `--confirm-production` and is a founder action.

**Test layout.** `apps/web/__tests__` (proxy, security headers, trust boundary, page claims), `apps/web/app/**/*.test.ts(x)`, `apps/web/lib/**/*.test.ts`, `apps/web/e2e/*.spec.ts`. [code] (ls)

## Release state

| Item | State | Level and source |
| --- | --- | --- |
| Served commit | `62483efb1b`, environment `production` | Seen in production: GET /api/version, 2026-12-05 |
| Applied migrations | Through 0463; the committed ledger agrees (`appliedThrough` 463, recorded 2026-12-05, ledger commit `62483efb1b`) | Seen in production (same call); [code] (scripts/config/production-migrations-applied.json) |
| Code basis | `[code]` facts on this page describe the launch branch at `a331aff2e6`, which is ahead of production and not deployed; where production differs, the row says so | git log, 2026-12-05 |
| Published label | Production: 'Available now' for Web, VS Code and Chrome; 'Coming soon' for the CLI, Desktop and Mobile. Launch branch: the CLI moves to 'Available now' (implemented, not deployed) | [code] (apps/web/lib/surface-status.ts:6-13; production commit `62483efb1b` has `cli: COMING_SOON_LABEL`) |
| Deploy path | Vercel with git deployments disabled. `.github/workflows/deploy-production.yml` (after CI, daily drift alarm, rollback input) is `disabled_manually` in GitHub (read through the GitHub API on 2026-12-05), so production is deployed by hand. Deploys are founder-only. | [code] (vercel.json; the workflow file); [requirement] (docs/work/engineering-org/wave-01-discovery.md, 'Lead verification'; docs/decisions/2026-11-28-recorded-founder-instructions.md) |
| Free journey in production | Not recorded for any surface: no verification record names a production run, and no surface is production-verified for a Free user | [requirement] (docs/work/engineering-org/README.md, Launch status) |
| Free journey locally | 59 distinct web verification records (latest per id: 55 pass, 4 partial); 20 are on the Free plan. By method: 50 runtime (seen working on a local build), 7 automated (tested), 1 static and 1 provider API. The newest are visual checks of the Free limit notice, Upgrade dialog, cookie banner, settings dialog and composer menu, on a compiled local build of `62483efb1b` plus uncommitted launch-branch changes, with a seeded Free account and a database clone, no model call | audit/ledger/verification-records.jsonl, surface `web`, 2026-11-28 to 2026-12-05 |
| Large chat files | Built; offered only when `CHAT_LARGE_FILES_ENABLED` is `on` (apps/web/lib/server/chat-file-intake/readiness.ts:42), and the Free catalog allows none. The production value is unknown. | [code]; production unknown |
| Upload scanning | Production ships with basic checks only and no malware scan (D-2026-12-01-10); no page may claim malware scanning while that holds | [requirement] (docs/decisions/2026-12-01-free-and-plan-limits.md) |
| Product analytics | PostHog chosen 2026-12-04, consent-first, nothing sent before consent (E36); no PostHog integration found in `apps/web/lib` or `apps/web/shared` on 2026-12-05 | [requirement] (docs/decisions/2026-12-04-engineering-decisions.md); [code] (grep) |

## Differences from the unified experience

The intended unified product is one experience across six apps over one contract layer, with Local, own-key and Cloud as separate trust boundaries. [requirement] (docs/product/suite.md; ARCHITECTURE.md)

| Area | Unified intent | What web does |
| --- | --- | --- |
| Chat UI | Shared `unified-chat` package | Uses `unified-chat` pieces but keeps a very large web-only screen, `features/chat/pages/WebChatPage.tsx`, and its own store `shared/stores/web-chat-store.ts` [code] |
| Modes | Local, own key, Cloud everywhere it fits | Cloud only in a browser; no Local, no own-key [code] (see Modes) |
| Plan names | One AGI Subscription | Server plan ids match their labels: `premium` is Premium, `ultra` is Ultra [code] (billing-catalog.ts:164-210) |
| Developer work | Host-owned runtime for Desktop Code, CLI and VS Code | Web has its own cloud code sessions (`api/code`, `lib/services/cloud-code-session-service.ts`); terminal use and git are absent on web per the matrix [code]; [requirement] (docs/product/surface-feature-matrix.md) |
| Screen and device tools | Present on desktop | Web cannot capture the screen [requirement] (surface-feature-matrix.md) |
| Copy about other apps | One truth | Web marketing and settings copy states availability of other apps from `surface-status.ts`; edit labels there [code] |

Web is also the policy owner for entitlements, usage and moderation for all apps. [code] (apps/web/app/api/me/route.ts; apps/web/lib/services)

## Gaps

Counts come from the Web section of `audit/registers/known-flaws.md` read on 2026-12-05 (about 340 rows: 46 High, 169 Medium, 121 Low, plus one Critical, WEB-ADULT-ELIGIBILITY-API-KEY-01, that is source-fixed on a QA branch). The page lists the ones that touch the Free launch or a trust promise; the register is the owner.

1. **Account and workspace erasure, export and session revocation** (High, runtime acceptance open): WEB-WORKSPACE-DELETION-LIFECYCLE-01, WEB-WORKSPACE-ERASURE-LOCKDOWN-01, WEB-ACCOUNT-EXPORT-ERASURE-CUSTODY-01, WEB-SESSION-REVOCATION-CLASSIFICATION-01, WEB-ACCOUNT-DELETION-INTENT-01, WEB-EXPORT-SNAPSHOT-REVOCATION-01, WEB-STORE-BILLING-ERASURE-CUSTODY-01, WEB-RECENTLY-DELETED-PURGE-DISABLED-01 (the soft-delete purge needs an opt-in production switch; the deployed setting is unverified).
2. **Public website audit.** WEB-PUBLIC-SITE-AUDIT-2026-10-03 (High, 57 open findings).
3. **Chat correctness.** WEB-CITATION-CHIP-SOURCE-01 (a citation can open a different source), WEB-CHAT-DENIED-TOOL-PROVIDER-400-01, WEB-CHAT-PROMPT-V14-REFUSAL-REGRESSION-01, WEB-STREAM-RESUME-WAIT-WINDOW-01, WEB-SCHEDULE-RUN-DEADLINE-01.
4. **Security and policy.** WEB-ADULT-ELIGIBILITY-API-KEY-01 (Critical: the 18 and over check for API-key callers is source-fixed but not yet seen with a real key, and key creation does not read the decision), WEB-ARTIFACT-NAVIGATION-EXFIL-01, WEB-SURFACE-ALLOWLIST-UNKNOWN-01, WEB-CODE-WILDCARD-EGRESS-APEX-ONLY-01, WEB-KEY-ROTATION-UNSWEPT-COLUMNS-01, WEB-BROWSER-ONLY-IDLE-TIMEOUT-01, WEB-ISOLATED-SANDBOX-HOST-ACCESS-01, WEB-BOT-CHALLENGE-FAIL-OPEN-01 (guest and support endpoints admit callers during a bot-check outage).
5. **Free capacity.** NEON-FREE-TRANSFER-BUDGET-01 (measured production run rate exceeds the intended Free allowances) and WEB-IMAGE-POLL-CONSUMES-GENERATION-LIMIT-01.
6. **Label and copy drift.** WEB-CLI-DISTRIBUTION-STATUS-COPY-01 (CLI labels against the published installer), WEB-STALE-PRICING-LOCALE-COPY-01, WEB-UPGRADE-PAGE-COUNTS-01 (the `/upgrade` page still lists counts and repeats Free, against D-2026-12-03-01).
7. **No production proof for Free.** See Release state. The matrix still marks web Chat 'Unverified' although the chat route mounts `WebChatRoot` and `WebChatPage` (a limit of the matrix's import search). [requirement] (docs/product/surface-feature-matrix.md:46)
8. **No browser Local, no own-key.** By design in a browser; Local and BYOK belong to the CLI, VS Code and the retained internal Tauri build. [code] (CapabilitiesSection.tsx:224)
9. **Free pools unreviewed.** All five entries in `free-pools.json` lack a terms review (inert today, see above).
10. **Size.** 89 API folders, 163 e2e specs and one very large chat screen in one app. [inferred] (folder counts)

## How to verify

1. Surface label: `apps/web/lib/surface-status.ts` (`SURFACE_STATUS`).
2. What production serves: GET `/api/version` on the production origin and compare with main; the scheduled drift alarm in `deploy-production.yml` does the same but the workflow is disabled.
3. Unit tests: `pnpm --filter @agiworkforce/web test`; trust boundary `apps/web/__tests__/trust-boundary.test.ts`; page claims `apps/web/__tests__/surface-page-claims.test.ts`; proxy rules `apps/web/__tests__/proxy-*.test.ts`.
4. E2E: `pnpm --filter @agiworkforce/web test:e2e` (specs in `apps/web/e2e`).
5. Plan gating: `packages/contracts/types/src/billing-catalog.ts` and its test `packages/contracts/types/src/__tests__/billing-catalog.test.ts`.
6. Migrations: `pnpm db:migrate -- status` and `scripts/config/production-migrations-applied.json`.
7. Human-level proof: drive the compiled build (not `next dev`) with a seeded Free account (`pnpm dev:accounts seed`) and look. [requirement] (docs/standards/working-method.md)

## Key facts

| Fact | Level | Source |
|---|---|---|
| apps/web is both the Next.js web app and the server API all other apps call (89 API route folders). | implemented | `apps/web/app/api`; `docs/product/surface-feature-matrix.md` |
| Stack is Next.js 16 App Router, React 19; middleware is `proxy.ts` exporting `proxy`. | implemented | `apps/web/package.json`; `AGENTS.md` section 5; `apps/web/proxy.ts:362` |
| Sign-in is Clerk behind an identity port selected by `AGI_IDENTITY_PROVIDER`. | implemented | `packages/platform/identity/src/factory.ts`; `apps/web/lib/server/identity.ts` |
| A verified token binds to a surface from signed claims; no claim means unbound and the plan gate fails closed. | implemented | `apps/web/lib/free-chat-surface-policy.ts:53-67` |
| Web chat is managed Cloud only for every signed-in tier including Free. | implemented | `packages/contracts/types/src/billing-catalog.ts:314-338`; `apps/web/lib/free-chat-surface-policy.ts:98-106` |
| Free is open to every signed-in account with no end date. | deployed (migration 0462 applied in production) | `docs/decisions/2026-12-01-free-and-plan-limits.md`; `/api/version` on 2026-12-05 |
| Free has five projects, connectors with one custom connector and 25 connector tools a turn, no scheduled tasks, no large chat files. | implemented | `billing-catalog.ts:850-867`; `docs/decisions/2026-12-04-engineering-decisions.md` E34; `docs/decisions/2026-12-07-skills-and-connectors-on-every-plan.md` D-2026-12-07-04 |
| Web never stores a provider key; BYOK belongs to the CLI and VS Code. | implemented | `apps/web/features/settings/sections/CapabilitiesSection.tsx:224` |
| Local chat is unavailable on web and in the public Electron Desktop; only the retained Tauri build has it. | implemented | `packages/contracts/local-runtime/src/host-bridge.ts:690`; `apps/web/features/desktop-host/lib/runtime-client.ts:621` |
| Paid checkout needs waitlist or access-code access unless the run-time switch or `AGI_BILLING_WAITLIST_OPEN=1` opens it; nobody can buy before 2027-01-01. | implemented; production switch unknown | `apps/web/lib/server/billing-waitlist-access.ts:28-48`; D-2026-12-01-06 |
| `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is a kill switch only (0, false or off blocks with 403 `public_launch_blocked`). | implemented | `apps/web/lib/managed-compute-gate.ts:55-90` |
| Guest chat exists behind `guest.chat` and bot protection. | implemented; production state unknown | `apps/web/lib/guest-chat/guest-chat-access.ts:15-33` |
| Only `/api/health`, `/api/download`, `/api/models`, `/api/waitlist/public` and the OG image are served without identity. | implemented | `apps/web/proxy.ts:196-207` |
| Production shows the CLI as 'Coming soon'; the launch branch moves it to 'Available now' beside Web, VS Code and Chrome, with Desktop and Mobile 'Coming soon'. | implemented, not deployed | `apps/web/lib/surface-status.ts:6-13`; production commit `62483efb1b` |
| Production serves `62483efb1b` with migrations through 0463. | seen in production | GET `/api/version`, 2026-12-05; `scripts/config/production-migrations-applied.json` |
| The deploy workflow is disabled in GitHub; production is deployed by hand. | seen (GitHub API, 2026-12-05) | `.github/workflows/deploy-production.yml`; `docs/work/engineering-org/wave-01-discovery.md` |
| Free limit notice and Upgrade dialog behave as decided, with one residual P2 in the dialog; the `/upgrade` page does not yet (WEB-UPGRADE-PAGE-COUNTS-01). | seen working on a local build of the launch branch; not deployed | `audit/ledger/verification-records.jsonl` records S10.28 and S10.30, 2026-12-05 |
| No verification record names a production run of the Free journey. | not verified in production | `audit/ledger/verification-records.jsonl`; `docs/work/engineering-org/README.md` |
| Uploads ship with basic checks only, no malware scan. | decided; deployed setting unverified | D-2026-12-01-10 |
| All five `free-pools.json` entries are unreviewed and ineligible. | implemented | `apps/web/config/free-pools.json`; `apps/web/lib/server/free-pools.ts:225-235` |
| Open Web defects are tracked in the Web section of the register. | recorded | `audit/registers/known-flaws.md` |

## Open questions

- Is `guest.chat` on in production? Only the flag store can say.
- Is the paid-upgrade switch (`readBillingUpgradesOpen`) open in production, and is `AGI_BILLING_WAITLIST_OPEN` set?
- Is `CHAT_LARGE_FILES_ENABLED` set in production?
- Can a BYOK target ever be reached from web? The handoff dialog exists in web but no web key storage was found.
- Which web 'Unverified' cells in the surface feature matrix (Chat, Library, Search) are truly absent and which were only missed by its import search?
- Does `apps/web/public/openapi.json` match the routes?

## Support

One persisted support conversation per customer request (`/api/support/conversations`; decision D-2026-12-13-01). The floating launcher shows on /help, /support, /pricing, /refund-policy, /contact and /sla; documentation pages have none, because it covered article text, and /status has none, so it cannot cover a failing check. In the app shell, the account menu's Get help opens the same messenger in place. The phone app's embedded help has no messenger. The assistant answers from the help articles and the customer's own account through typed tools; a person answers from the internal desk at /admin/support, and the reply appears in the same conversation. Text only, no attachments. The messenger polls at the server's interval while a reply is pending or the conversation is active, then every 15 s and 30 s when idle, and not at all while closed or hidden. Design: `docs/specs/support-ecosystem/README.md`.

## Project documents found out of date

- `docs/product/surface-feature-matrix.md` (Last updated 2026-11-28): marks web Chat 'Unverified' (line 46) although `app/chat/[sessionId]/page.tsx` mounts `WebChatRoot`, which mounts `WebChatPage`. Fix at the generator, not by hand.
- `docs/product/suite.md`: describes the Web role without the guest chat route. Whether the route is live is unknown.
- `docs/architecture/overview.md` (Chat File Uploads): the opening sentence is dated 2026-11-15 and reports the flag unset everywhere; it does not say what production holds now.
