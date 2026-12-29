---
id: "SURF-web"
type: "surface"
title: "web app"
basis: "code inspection, project documents, the verification records and one read-only look at production on 2026-12-05"
second_reader: "not challenged"
last_reviewed: "2026-12-05"
revision: "main after PR 742, 2026-12-26"
corrected_on: "2026-12-26"
---
# web app

The web app (apps/web) is a Next.js 16 App Router site plus the server API (apps/web/app/api) that every other app and third parties call. It hosts Cloud chat, accounts, billing, admin and marketing pages, and it is the UI the public Electron desktop loads. Sign-in is Clerk behind an identity port. Web is Cloud-only: Local and Your key (BYOK in code) are not available in a browser, and the public Electron Desktop, which shows this web app, answers every turn in the cloud (only the retained internal Tauri build has Local).

Evidence levels used below follow AGENTS.md section 13: implemented, statically checked, tested, seen working (on a local build), deployed, seen in production. Tags in brackets name the kind of source.

On 2026-12-26 the release state, plan rules, free pools, sign-in screens, support launcher, analytics and folder facts on this page were read again against main. The other sections were last read on 2026-12-05.

Every page, the navigation, the look, the components and the frontend code of the web app are documented in docs/architecture/web-frontend/README.md (written 2026-12-27). This page owns what the app does and where it stands.

## Where it stands

- **Production** serves the merge of PR 732 (2026-12-21), with migrations applied through 0486. PR 735 and every later one are on main and not deployed; migrations 0487 and later are not applied. The production database is recorded as paused until about 2027-01-01, so signed-in use is probably down until then (docs/work/mac-studio-first-run.md).
- **Not yet deployed, on main:** the rebuilt public pages (`features/site`; rules in docs/standards/public-site-design.md), the plans without Basic (D-2026-12-24-05), one chat with no choice of a task (D-2026-12-24-01), the rebuilt AGI Code session page, credits without a plan (below) and a new first step of sign-in.
- **Free** is open to every signed-in account with no end date and no invitation (D-2026-12-01-01, migration 0462). Plan usage is shown as a share used and a reset time, never in credits (D-2026-12-01-09). [requirement] (docs/decisions/2026-12-01-free-and-plan-limits.md)
- **Credits without a plan** (pay per use, D-2026-12-24-06): implemented on main, switched off and awaiting migration 0488. The switch is `platform.pay_per_use` (`PAY_PER_USE_ENABLED`) in apps/web/lib/feature-flags/platform-levers.ts; what bought credits open is `CREDIT_OPEN_CAPABILITIES` in the billing catalog. Owner: docs/architecture/credits.md.
- **Hosting** moves from Vercel and Neon to our own Mac Studio. That is decided and prepared, not done (D-2026-12-25-02, docs/MAC_STUDIO_SETUP.md).

## What it is and who uses it

**What it is.** `apps/web` is two things in one deployable: (1) the Next.js web application (marketing pages, sign-in, chat, projects, artifacts, settings, billing, admin) and (2) the server API under `apps/web/app/api` that Desktop, Mobile, CLI, VS Code, Chrome and third parties call. [code] (apps/web/app/api; docs/product/surface-feature-matrix.md describes the API as 'the HTTP surface under apps/web/app/api that the other six and third parties call')

**Users.**
- Visitors: public marketing, legal, help, pricing and download pages. [code] (apps/web/app)
- Signed-in Free users: managed Cloud chat on the Free plan, open to every account. [code] (packages/contracts/types/src/billing-catalog.ts, `free` is in `CLOUD_CHAT_TIERS`); [requirement] (D-2026-12-01-01)
- Subscribed users: the same chat plus paid capabilities (deep research, image and video generation, developer surfaces, team admin). [code] (billing-catalog.ts)
- Admins and workspace owners: `apps/web/app/admin`, `apps/web/features/admin`, `apps/web/features/workspace-console`.
- Guests: an anonymous chat route exists and is off unless the flag `guest.chat` is on and bot protection is ready. [code] (apps/web/app/api/llm/v1/chat/completions/guest/route.ts; apps/web/lib/guest-chat/guest-chat-access.ts)
- Public Electron Desktop users: the Electron window shows the hosted web app, so they use web UI. [requirement] (ARCHITECTURE.md, 'The desktop is two shells'; AGENTS.md section 5)

**Role in the product.** docs/product/suite.md names Web as: account, projects, synced app chats, artifacts, admin, Free managed access, and the owner of waitlist or access-code gated paid acquisition. [requirement] (docs/product/suite.md, Surfaces table)

## How it is built

| Layer | Choice | Evidence |
| --- | --- | --- |
| Framework | Next.js 16, App Router, React 19 | [code] (apps/web/package.json: next ^16.5.1, react 19.3.0) |
| Routing middleware | `apps/web/proxy.ts` exporting `proxy` (not `middleware.ts`) | [requirement] (AGENTS.md section 5); [code] (apps/web/proxy.ts) |
| Identity | Clerk (`@clerk/nextjs` ^7) behind an `IdentityProvider` port, chosen by env `AGI_IDENTITY_PROVIDER` | [code] (packages/platform/identity/src/factory.ts; apps/web/lib/server/identity.ts) |
| Database | Neon Postgres via `@agiworkforce/data-layer`; append-only checksummed migrations in `apps/web/db/neon`, numbered from `0001`; the highest number is the latest | [code] (apps/web/db/neon) |
| Payments | Stripe checkout route; store purchase libraries for mobile in-app purchase | [code] (apps/web/app/api/checkout/route.ts; apps/web/app/api/mobile) |
| Storage | S3-compatible object storage through `@agiworkforce/object-storage` | [code] (apps/web/package.json) |
| Code sandbox | `@e2b/code-interpreter` | [code] (apps/web/package.json) |
| Providers | One adapter per provider under `packages/ai/providers/*` (anthropic, deepseek, google, groq, lmstudio, minimax, moonshot, nvidia, ollama, openai, openrouter, perplexity, qwen, vercel-gateway, workers-ai, xai, zhipu, plus `factory`); web reaches them through `provider-runtime`, `providers-factory`, `providers-vercel-gateway` and `routing` | [code] (ls packages/ai/providers; apps/web/package.json) |
| Models | Not written in web code; the generated catalog and family slots own them | [requirement] (AGENTS.md section 4) |
| Observability | OpenTelemetry packages, `@sentry/nextjs`, a structured logger | [code] (apps/web/package.json; apps/web/lib/logger.ts) |
| Hosting | Vercel (`vercel.json`: build through `apps/web/scripts/build-with-chat.sh`, cron list, git auto-deploy disabled); also a container build, `apps/web/Dockerfile`. The move to the Mac Studio (`infrastructure/self-host`) is prepared, not done (D-2026-12-25-02, docs/MAC_STUDIO_SETUP.md) | [code] (vercel.json; apps/web/Dockerfile) |
| Tests | Vitest 5 (jsdom) plus Playwright e2e | [code] (apps/web/package.json: vitest ^5.1.0; apps/web/vitest.config.ts) |

**Chat turn path (managed Cloud).** The client calls `POST /api/llm/v1/chat/completions`. The route runs an auth gate, the managed-compute kill switch, workspace policy gates and spend limits, then dispatches through the shared provider adapters; usage is accounted in `managed-usage-accounting-service`. [code] (apps/web/app/api/llm/v1/chat/completions/route.ts; apps/web/lib/managed-compute-gate.ts; apps/web/lib/services/managed-usage-accounting-service.ts). The full pipeline is `docs/architecture/chat-turn-pipeline.md`.

**Public API.** The same adapters back a public OpenAI-compatible v1 route. [requirement] (ARCHITECTURE.md 'Provider strategy'). Every path in `apps/web/public/openapi.json` has a handler, and the bundle covers a small part of the routes (docs/standards/http-api-surface.md, "Published bundle coverage").

## Folder map and entry points

| Path (under apps/web) | What it holds |
| --- | --- |
| `app/` | App Router pages (chat, agi-work, agi-code, code, settings, billing, pricing, admin, connectors, skills, plugins, download, help, legal pages, login, signup, device-auth, share, shared-artifact, waitlist, upgrade...) and `app/api/*` handlers |
| `app/chat/[sessionId]/page.tsx` | Chat route; renders `features/chat/components/WebChatRoot.tsx`, which mounts `features/chat/pages/WebChatPage.tsx` |
| `proxy.ts` | Request middleware: identity session, CSP nonce, region gate, API-host rewrite, CORS and security headers; rewrites the home, `agi-work` and `agi-code` paths onto the chat and Code roots for a signed-in browser |
| `features/` | Product features by area (chat, projects, settings, billing, admin, agents, connectors, code, media, memory, study, workspaces, marketing, desktop-host, remote-dispatch, schedules, sites, support, ...). `features/site` is the public website |
| `features/council/`, `lib/council/`, `app/api/council/` | Council: the setup and panel, the engine, and the routes every app calls |
| `shared/` | Web-wide components, stores, hooks, services, config |
| `lib/` | Server and client helpers: auth, billing, guest-chat, managed-compute-gate, free-chat-surface-policy, surface-status, connectors, moderation, rate-limit, `lib/server/*`, `lib/services/*` |
| `db/neon/` | Append-only, checksummed SQL migration chain (never edit an applied file) |
| `config/` | `free-pools.json`, `free-model-promotion.json` |
| `content/` | `api-docs`, `docs`, `legal`, `support` content |
| `e2e/` | Playwright specs |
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

**Web sign-in screens.** `app/login` (combined log-in or sign-up entry), `app/signup` (with terms gate), `app/auth/*` (callback, sso-callback, reset-password, update-password, desktop, device, chrome-extension). On main, not deployed, the first screen offers the providers, a passkey and the two choices Log In and Sign Up, and the address is asked on the second (`features/auth/AuthEntryStep.tsx`, `AuthEmailStep.tsx`). [code] (apps/web/app/login, app/signup, app/auth)

**Middleware.** `proxy.ts` takes the identity middleware from the port. Public API routes served without identity are `/api/health`, `/api/download`, `/api/models`, `/api/waitlist/public` and the OG image. Product routes come from `PRODUCT_ROUTE_PREFIXES` in `packages/contracts/types/src/product-routes.ts`, which the desktop shell reads too; `/api/(.*)` runs through the identity session. [code] (apps/web/proxy.ts; product-routes.ts)

**How other apps sign in.**
- Browser-origin tokens: the token's authorized party (`azp`) decides the bound surface; `chrome-extension://` origins bind to `chrome`, other origins to `web`. Mobile mints tokens from a Clerk JWT template that carries a surface claim. A token with neither binds to nothing and the plan gate fails closed. [code] (apps/web/lib/free-chat-surface-policy.ts)
- Desktop (Electron) and Chrome carry a web-minted token and may refine the surface by header `x-agi-surface`. [code] (free-chat-surface-policy.ts)
- CLI and VS Code: device code flow (`/api/auth/device/*`, page `app/device-auth`) and API keys. [code] (apps/web/app/api/auth/device)
- Desktop sign-in handoff: `/api/auth/desktop/grant` and `/redeem`. [code] (apps/web/app/api/auth/desktop)

**Account rules on the chat route.** Terms standing, adult (18+) eligibility, MFA and passkey policy, IP allow list, CSRF and rate limits are checked in the auth gate. [code] (apps/web/app/api/llm/v1/chat/completions/lib/auth-gate.ts)

**Anonymous use.** The guest route has a bot challenge, per-device and per-IP daily message caps and spend caps (`GuestChatConfigSchema` in `apps/web/lib/guest-chat/config.ts` holds the defaults). It works only when bot protection is ready and `guest.chat` is on. [code] (config.ts; guest-chat-access.ts). Whether `guest.chat` is on in production is unknown.

## Modes: Local, own key, Cloud

| Mode | Web in a plain browser | Web inside the Electron desktop host | Evidence |
| --- | --- | --- | --- |
| Cloud (managed) | Supported and the only inference path. Free and every paid plan can use managed chat. | Same hosted UI | [code] (billing-catalog.ts `managed_chat: CLOUD_CHAT_TIERS`; free-chat-surface-policy.ts maps `web` to `managed_chat`) |
| Local | Not supported. Local calls need the desktop host bridge; with no bridge `startLocalChat` throws `DesktopHostUnavailable`. | Not supported in the public Electron Desktop, which answers in the cloud; `hostHasLocalMode` is true only when the shell is `tauri` (the retained internal build). | [code] (apps/web/features/desktop-host/lib/runtime-client.ts; packages/contracts/local-runtime/src/host-bridge.ts) |
| Own key (BYOK) | Not supported. Web never stores a provider key; BYOK belongs to the CLI and VS Code. | Same | [code] (apps/web/features/settings/sections/CapabilitiesSection.tsx); [requirement] (docs/product/suite.md, Suite Requirements, Web 'Must not') |

**Local to own-key crossing.** Web contains the consent dialog and routing logic for moving a Local conversation to a BYOK model as an explicit fork (`routeLocalToByokSend`). This is code for the consent step; web holds no keys. [code] (apps/web/features/chat/lib/localByokHandoff.ts) Whether a BYOK target is reachable from web at all is unknown.

**Free and paid on web.** Capability tiers are owned by `packages/contracts/types/src/billing-catalog.ts`; limits and counts by that file and `managed-usage-limits.ts` (D-2026-12-01 record). Prices are in the catalog and `docs/decisions/2026-11-28-global-usd-catalog.md` and are not repeated here.
- Free: managed chat, chat tools, projects (a fixed number, E34), memory, skills (making Word, Excel, PowerPoint and PDF files included), connectors (released ones, with a small number of custom connectors and connector tools a turn) and cloud sync (D-2026-12-07-04). Not included: remote control, multi-step tasks, deep research, image and video generation, managed API, developer surfaces (CLI and VS Code Cloud), scheduled tasks and large chat files. [code] (`BILLING_PLAN_CAPABILITY_TIERS` and `BILLING_PLAN_PRODUCT_LIMITS` in billing-catalog.ts) Whether Free keeps Cloud in the CLI and VS Code is undecided: today's code refuses it, and the conflict with E35 is open question 18 (audit/decisions/open-questions.md).
- Paid plan ids: `premium`, `max`, `ultra`, `team`, `team_premium`, `enterprise`. Remote control, deep research and image generation, `agi_work`, `managed_api`, `developer_surfaces`, `slack_app` and `artifact_connectors` from `premium` up; video generation only `ultra` and `enterprise`; connectors on every cloud plan, Free included. [code] (`BILLING_PLAN_CAPABILITY_TIERS`, billing-catalog.ts)
- Plan ids `local-only` and `byok` exist as free-of-charge tiers with no managed Cloud capability. [code] (billing-catalog.ts)
- Remote Control is labelled Coming soon and refused by the server (D-2026-12-01-12). [code] (packages/contracts/types/src/remote-control-release.ts) Enterprise single sign-on has the same state: `ENTERPRISE_SSO_RELEASE_STATE` (packages/contracts/types/src/sso-release.ts) is Coming soon, `/enterprise` says so, and the server refuses to switch a connection on (`apps/web/lib/server/sso/sso-route-guard.ts`), while an owner may verify a domain so that the directory can add people on it. It needs a paid identity tier. [code]
- Free usage windows, model families per plan and counts (for example no images and no deep research on Free) are set by D-2026-12-01-02 to -05; the code owns the numbers. [requirement] (docs/decisions/2026-12-01-free-and-plan-limits.md)
- A Free user at a limit sees a one-line notice with the reset time and an Upgrade action, no meter (D-2026-12-01-06, -09; D-2026-12-02-06). Level: seen working on a local build with a seeded Free account (record S10.28, 2026-12-05). Not seen in production.
- The Upgrade dialog shows the paid plans in words. Level: seen working on a local build (record S10.30, 2026-12-05), with a residual P2 (small fine print under the cards, WEB-UPGRADE-PREMIUM-CARD-COPY-01). Not seen in production. The `/upgrade` page still lists counts (WEB-UPGRADE-PAGE-COUNTS-01).

**Paid acquisition.** Nobody can buy a plan on web before 2027-01-01 (D-2026-12-01-06). In code, checkout for an account without a live paid subscription requires waitlist or access-code access unless the run-time switch opens upgrades or `AGI_BILLING_WAITLIST_OPEN=1` forces it open; this is a deployed-configuration question and is unknown from the tree. [code] (apps/web/lib/server/billing-waitlist-access.ts; apps/web/app/api/checkout/route.ts) Mobile v1 sells nothing in the app. [requirement] (docs/product/suite.md)

**Kill switch.** `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is an incident switch only: unless set to 0, false or off, managed compute is allowed; when off, chat returns 403 `public_launch_blocked`. [code] (apps/web/lib/managed-compute-gate.ts); [requirement] (docs/product/suite.md, Trust Modes)

**Subscription system.** Entitlements are resolved on the server (`lib/services/entitlement-resolution.ts`, `effective-subscription-service.ts`) and returned by `GET /api/me`; clients do not compute quotas. [code] (apps/web/app/api/me/route.ts; apps/web/lib/services); [requirement] (ARCHITECTURE.md 'Data ownership across surfaces')

**Free inference pools.** `apps/web/config/free-pools.json` lists a few promotional pool entries. None has `reviewedBy` or `verifiedAtMs`, and the loader treats such an entry as ineligible (`not_verified_free`), so none can be used as free capacity today; every `expiresAtMs` in the file has also passed (read 2026-12-26). [code] (apps/web/config/free-pools.json; apps/web/lib/server/free-pools.ts)

## Shared code

Web depends on workspace packages including `@agiworkforce/types` (contracts, billing catalog, product names), `cloud-contracts`, `local-runtime-contract`, `unified-chat`, `ui`, `design-tokens`, `i18n`, `icons`, `identity`, `data-layer`, `key-value`, `object-storage`, `observability`, `provider-protocol`, `provider-runtime`, `providers-factory`, `providers-vercel-gateway`, `routing`, `search`, `skills`, `mcp`, `apply-patch`, `artifacts`, `agent-core`, `client-runtime`, `sync`, `context`, `context-engine`, `compliance` and `utils`. [code] (apps/web/package.json)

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
| Served build | The merge of PR 732 (2026-12-21), environment `production` | Seen in production: GET /api/version, 2026-12-26 |
| Applied migrations | Through 0486. 0487 and later are on main and not applied | The committed record, `appliedThrough` in scripts/config/production-migrations-applied.json (2026-12-21) |
| Database | Recorded as paused until about 2027-01-01; `/api/version` answered no migration number on 2026-12-26, which fits | docs/work/mac-studio-first-run.md |
| Code basis | `[code]` facts on this page describe main, which is ahead of production; where production differs, the row says so | git log, 2026-12-26 |
| Published label | On main, and in the source of the served build (PR 732): 'Available now' for Web, the CLI, VS Code and Chrome; 'Coming soon' for Desktop and Mobile. The served page itself was not read again on 2026-12-26 | [code] (`SURFACE_STATUS`, apps/web/lib/surface-status.ts) |
| Deploy path | Vercel with git deployments disabled. `.github/workflows/deploy-production.yml` (after CI, daily drift alarm, rollback input) is disabled by hand on GitHub, so production is deployed by hand. Deploys are founder-only. | [code] (vercel.json; the workflow file); docs/architecture/release-architecture.md |
| Free journey in production | Not recorded for any surface: no verification record names a production run, and no surface is production-verified for a Free user | [requirement] (docs/work/engineering-org/README.md, Launch status) |
| Free journey locally | Recorded on local compiled builds with a seeded Free account and a database clone, 2026-11-28 to 2026-12-05: most checks pass, a few are partial | audit/ledger/verification-records.jsonl, surface `web` |
| Large chat files | Built; offered only when `CHAT_LARGE_FILES_ENABLED` is `on` (apps/web/lib/server/chat-file-intake/readiness.ts), and the Free catalog allows none. The production value is unknown. | [code]; production unknown |
| Upload scanning | Production ships with basic checks only and no malware scan (D-2026-12-01-10); no page may claim malware scanning while that holds. The scanner service (services/upload-scanner) is not deployed. | [requirement] (docs/decisions/2026-12-01-free-and-plan-limits.md) |
| Product analytics | PostHog is built, consent-first (E36), and off: it loads only after analytics consent, and only once a cookie notice names it (`FIRST_COOKIE_NOTICE_WITH_POSTHOG` is null) | [code] (apps/web/shared/lib/posthog-analytics.ts; apps/web/lib/legal-constants.ts) |

## Backend services, sync and permissions

| Question | Answer | Owner |
| --- | --- | --- |
| What it depends on | Postgres, the key-value store, object storage, Clerk, Stripe, the model providers, the sandbox provider, mail and push | docs/architecture/services-and-dependencies.md |
| Scheduled work | Routes under `app/api/cron`, registered in `app/api/cron/deployable-components.json`. Vercel calls them today; a scheduler in `infrastructure/self-host` replaces it after the move | docs/architecture/release-architecture.md |
| Sync | The account is the record. The browser holds unsent work only, and keeps it `UNSENT_WORK_KEPT_DAYS` (packages/contracts/cloud-contracts/src/account-security.ts) after a session ends by itself | knowledge-base/40-systems/sync-and-continuity.md |
| Local or cloud | Every turn runs in the cloud. AGI Code on the web runs in a cloud sandbox, never on the person's computer | docs/architecture/agi-code.md |
| Permissions | The server decides plan, workspace role and policy on each request. A tool call that acts asks first, by the approval policy the person chose | docs/architecture/auth-and-authorization.md; knowledge-base/40-systems/agents-tools-and-automation.md |
| Platform limits | A browser cannot read a folder, run a command on the computer or capture the screen; the Desktop window adds those through its bridge | knowledge-base/30-surfaces/desktop.md |

## Differences from the unified experience

The intended unified product is one experience across six apps over one contract layer, with Local, own-key and Cloud as separate trust boundaries. [requirement] (docs/product/suite.md; ARCHITECTURE.md)

| Area | Unified intent | What web does |
| --- | --- | --- |
| Chat UI | Shared `unified-chat` package | Uses `unified-chat` pieces but keeps a very large web-only screen, `features/chat/pages/WebChatPage.tsx`, and its own store `shared/stores/web-chat-store.ts` [code] |
| Modes | Local, own key, Cloud everywhere it fits | Cloud only in a browser; no Local, no own-key [code] (see Modes) |
| Plan names | One AGI Subscription | Server plan ids match their labels: `premium` is Premium, `ultra` is Ultra [code] (billing-catalog.ts) |
| Developer work | Host-owned runtime for Desktop Code, CLI and VS Code | Web has its own cloud code sessions (`api/code`, `lib/services/cloud-code-session-service.ts`); per the matrix a terminal is absent on web and git is partial [code]; [requirement] (docs/product/surface-feature-matrix.md) |
| Screen and device tools | Present on desktop | Web cannot capture the screen [requirement] (surface-feature-matrix.md) |
| Copy about other apps | One truth | Web marketing and settings copy states availability of other apps from `surface-status.ts`; edit labels there [code] |

Web is also the policy owner for entitlements, usage and moderation for all apps. [code] (apps/web/app/api/me/route.ts; apps/web/lib/services)

## Gaps

The Web section of `audit/registers/known-flaws.md` is the owner (`grep -c '^| *WEB' audit/registers/known-flaws.md` counts it). This page lists the rows that touch the Free launch or a trust promise.

1. **Account and workspace erasure, export and session revocation** (High, runtime acceptance open): WEB-WORKSPACE-DELETION-LIFECYCLE-01, WEB-WORKSPACE-ERASURE-LOCKDOWN-01, WEB-ACCOUNT-EXPORT-ERASURE-CUSTODY-01, WEB-SESSION-REVOCATION-CLASSIFICATION-01, WEB-ACCOUNT-DELETION-INTENT-01, WEB-EXPORT-SNAPSHOT-REVOCATION-01, WEB-STORE-BILLING-ERASURE-CUSTODY-01, WEB-RECENTLY-DELETED-PURGE-DISABLED-01 (the soft-delete purge needs an opt-in production switch; the deployed setting is unverified).
2. **Public website audit.** WEB-PUBLIC-SITE-AUDIT-2026-10-03 (High, 57 open findings).
3. **Chat correctness.** WEB-CITATION-CHIP-SOURCE-01 (a citation can open a different source), WEB-CHAT-DENIED-TOOL-PROVIDER-400-01, WEB-CHAT-PROMPT-V14-REFUSAL-REGRESSION-01, WEB-STREAM-RESUME-WAIT-WINDOW-01, WEB-SCHEDULE-RUN-DEADLINE-01.
4. **Security and policy.** WEB-ADULT-ELIGIBILITY-API-KEY-01 (Critical: the 18 and over check for API-key callers is source-fixed but not yet seen with a real key, and key creation does not read the decision), WEB-ARTIFACT-NAVIGATION-EXFIL-01, WEB-SURFACE-ALLOWLIST-UNKNOWN-01, WEB-CODE-WILDCARD-EGRESS-APEX-ONLY-01, WEB-KEY-ROTATION-UNSWEPT-COLUMNS-01, WEB-BROWSER-ONLY-IDLE-TIMEOUT-01, WEB-ISOLATED-SANDBOX-HOST-ACCESS-01, WEB-BOT-CHALLENGE-FAIL-OPEN-01 (guest and support endpoints admit callers during a bot-check outage).
5. **Free capacity.** NEON-FREE-TRANSFER-BUDGET-01 (measured production run rate exceeds the intended Free allowances) and WEB-IMAGE-POLL-CONSUMES-GENERATION-LIMIT-01.
6. **Label and copy drift.** WEB-CLI-DISTRIBUTION-STATUS-COPY-01 (CLI labels against the published installer), WEB-STALE-PRICING-LOCALE-COPY-01, WEB-UPGRADE-PAGE-COUNTS-01 (the `/upgrade` page still lists counts and repeats Free, against D-2026-12-03-01).
7. **No production proof for Free.** See Release state.
8. **No browser Local, no own-key.** By design in a browser; Local and BYOK belong to the CLI, VS Code and the retained internal Tauri build. [code] (CapabilitiesSection.tsx)
9. **Free pools unreviewed.** All entries in `free-pools.json` lack a terms review (inert today, see above).
10. **Size.** The whole server API, every public page and one very large chat screen live in one app. [inferred]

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
| apps/web is both the Next.js web app and the server API all other apps call. | implemented | `apps/web/app/api`; `docs/product/surface-feature-matrix.md` |
| Stack is Next.js 16 App Router, React 19; middleware is `proxy.ts` exporting `proxy`. | implemented | `apps/web/package.json`; `AGENTS.md` section 5; `apps/web/proxy.ts` |
| Sign-in is Clerk behind an identity port selected by `AGI_IDENTITY_PROVIDER`. | implemented | `packages/platform/identity/src/factory.ts`; `apps/web/lib/server/identity.ts` |
| A verified token binds to a surface from signed claims; no claim means unbound and the plan gate fails closed. | implemented | `apps/web/lib/free-chat-surface-policy.ts` |
| Web chat is managed Cloud only for every signed-in tier including Free. | implemented | `packages/contracts/types/src/billing-catalog.ts`; `apps/web/lib/free-chat-surface-policy.ts` |
| Free is open to every signed-in account with no end date. | deployed (migration 0462 applied in production) | `docs/decisions/2026-12-01-free-and-plan-limits.md`; `scripts/config/production-migrations-applied.json` |
| Free has a fixed number of projects, custom connectors and connector tools a turn, no scheduled tasks and no large chat files. | implemented | `BILLING_PLAN_PRODUCT_LIMITS.free` in `billing-catalog.ts`; `docs/decisions/2026-12-04-engineering-decisions.md` E34; `docs/decisions/2026-12-07-skills-and-connectors-on-every-plan.md` D-2026-12-07-04 |
| Web never stores a provider key; BYOK belongs to the CLI and VS Code. | implemented | `apps/web/features/settings/sections/CapabilitiesSection.tsx` |
| Local chat is unavailable on web and in the public Electron Desktop; only the retained Tauri build has it. | implemented | `packages/contracts/local-runtime/src/host-bridge.ts`; `apps/web/features/desktop-host/lib/runtime-client.ts` |
| Paid checkout needs waitlist or access-code access unless the run-time switch or `AGI_BILLING_WAITLIST_OPEN=1` opens it; nobody can buy before 2027-01-01. | implemented; production switch unknown | `apps/web/lib/server/billing-waitlist-access.ts`; D-2026-12-01-06 |
| `AGI_MANAGED_COMPUTE_PRIVATE_BETA` is a kill switch only (0, false or off blocks with 403 `public_launch_blocked`). | implemented | `apps/web/lib/managed-compute-gate.ts` |
| Guest chat exists behind `guest.chat` and bot protection. | implemented; production state unknown | `apps/web/lib/guest-chat/guest-chat-access.ts` |
| Only `/api/health`, `/api/download`, `/api/models`, `/api/waitlist/public` and the OG image are served without identity. | implemented | `apps/web/proxy.ts` |
| The site's source shows Web, the CLI, VS Code and Chrome as 'Available now', Desktop and Mobile as 'Coming soon'. | implemented | `apps/web/lib/surface-status.ts` |
| Production serves the merge of PR 732 with migrations through 0486. | seen in production; migrations from the committed record | GET `/api/version`, 2026-12-26; `scripts/config/production-migrations-applied.json` |
| The deploy workflow is disabled in GitHub; production is deployed by hand. | seen (GitHub, 2026-12-26) | `.github/workflows/deploy-production.yml`; `docs/architecture/release-architecture.md` |
| Free limit notice and Upgrade dialog behave as decided, with one residual P2 in the dialog; the `/upgrade` page does not yet (WEB-UPGRADE-PAGE-COUNTS-01). | seen working on a local build | `audit/ledger/verification-records.jsonl` records S10.28 and S10.30, 2026-12-05 |
| No verification record names a production run of the Free journey. | not verified in production | `audit/ledger/verification-records.jsonl`; `docs/work/engineering-org/README.md` |
| Uploads ship with basic checks only, no malware scan. | decided; deployed setting unverified | D-2026-12-01-10 |
| Every `free-pools.json` entry is unreviewed and ineligible. | implemented | `apps/web/config/free-pools.json`; `apps/web/lib/server/free-pools.ts` |
| Open Web defects are tracked in the Web section of the register. | recorded | `audit/registers/known-flaws.md` |

## Open questions

- Is `guest.chat` on in production? Only the flag store can say.
- Is the paid-upgrade switch (`readBillingUpgradesOpen`) open in production, and is `AGI_BILLING_WAITLIST_OPEN` set?
- Is `CHAT_LARGE_FILES_ENABLED` set in production?
- Can a BYOK target ever be reached from web? The handoff dialog exists in web but no web key storage was found.

## Support

One persisted support conversation per customer request (`/api/support/conversations`; decision D-2026-12-13-01). The floating launcher shows on /help, /support and /contact only (`SUPPORT_WIDGET_ROUTE_PREFIXES` in apps/web/features/support/lib/route-visibility.ts); selling and policy pages link to /support instead, documentation pages have none, because it covered article text, and /status has none, so it cannot cover a failing check. In the app shell, the account menu's Get help opens the same messenger in place. The phone app's embedded help has no messenger. The help, support and contact pages do not load the sign-in client; an open messenger loads it for a browser that holds a session, so the conversation outlives the one-minute session token (`apps/web/features/support/components/MessengerSession.tsx`). The assistant answers from the help articles and the customer's own account through typed tools; a person answers from the internal desk at /admin/support, and the reply appears in the same conversation. Text only, no attachments. The messenger polls at the server's interval while a reply is pending or the conversation is active, then every 15 s and 30 s when idle, and not at all while closed or hidden. Design: `docs/specs/support-ecosystem/README.md`.

## Project documents found out of date

- `docs/product/requirements.md` section 25 records that a CLI, VS Code or Desktop coding session on Cloud appears in the web chat history, against CLI-SYNC-001 and VS-SYNC-001. Open product question.
