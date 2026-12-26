# Vendor register

Status: Current
Owner: Business operations; Legal/compliance for the data, terms and disclosure columns
Last updated: 2026-12-26

Every outside company that the code or configuration of this repository can reach: what it does for us,
what data it gets, and what happens if it has to go. Read this page when you add a vendor, answer a
customer's question about who receives data, or prepare the yearly review.

It is an internal inventory. It is not legal advice, and it is not the list customers rely on. Other
documents own the neighbouring facts:

| Question                                                      | Owner                                                                                              |
| ------------------------------------------------------------- | -------------------------------------------------------------------------------------------------- |
| Who do we tell customers receives their data?                 | `apps/web/app/subprocessors/page.tsx`                                                              |
| What breaks when a dependency is down, and its time limits?   | `PRODUCTION_DEPENDENCIES` in `apps/web/lib/config/dependency-readiness.ts`                         |
| How do we replace one?                                        | [`docs/runbooks/vendor-migration.md`](../runbooks/vendor-migration.md)                             |
| Which model providers keep, train on or move data, and where? | `packages/ai/model-registry/catalog/provider-governance.json`                                      |
| Why do we process each kind of personal data?                 | [`records-of-processing.md`](records-of-processing.md)                                             |
| How is a vendor's bill recorded and spread over accounts?     | [`docs/runbooks/infrastructure-cost-allocation.md`](../runbooks/infrastructure-cost-allocation.md) |
| Which account do we hold, who signed, and what does it cost?  | The private archive, never this public repository (D-2026-12-02-18)                                |

## How to read the tables

- **Mode** says when the vendor can be reached. **Cloud** is our hosted service. **Your key** is a
  request that goes from the person's device to their own provider account. **Local** stays on the
  device. The rule for all three is in
  [`docs/architecture/trust-boundaries.md`](../architecture/trust-boundaries.md).
- **Region** is what our code sets or our own page states. "Not set" means the code chooses no region.
- **Page** says whether `/subprocessors` on `main` has a row.
- **Today** is 2026-12-26, with production on Vercel and Neon. **After the move** means after
  D-2026-12-25-02, when the product runs on our own machine. That move is decided and prepared, not done.
- "Setting unknown" means the code can reach the vendor and this repository does not show whether
  production holds the key.

**Two versions of the public page exist.** The live site printed the version of 2026-12-21 when it was
last read, on 2026-12-25. `main` holds the version of 2026-12-25, which describes the state after the
move and is recorded as not to be published before it (`docs/compliance/policy-versions.json`,
`documents.subprocessors`). The Page column follows `main`.

## How they bill us

No amounts: those are in the private archive. Read from the code on 2026-12-26 (`INFRASTRUCTURE_VENDORS` and
`FEATURE_RATE_CARD` in `packages/contracts/types/src/rate-card.ts`). No account was opened, so the founder
completes the last row.

| How it bills                           | Vendors                                                                                                  |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| A monthly fee, some with use on top    | Vercel, Clerk, Sentry, Resend                                                                            |
| Per use, no fixed monthly fee recorded | Neon, Cloudflare R2, Upstash; model providers and gateways; web search, sandboxes and other priced tools |
| Unknown                                | Every other company on this page, and whether a provider account runs on a prepaid balance               |

## Hosting and data

Owner role: Infrastructure.

| Vendor     | What it does, and where                                                                                                                                                                                                  | Data it receives                                                                             | Mode  | Region                                              | Page                         | Today, then after the move                                                                                        | Runbook and replacement                                                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------- | ----- | --------------------------------------------------- | ---------------------------- | ----------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Vercel     | Runs the web app, its schedule and durable work (`vercel.json`). BotID signals about automated visitors, on by default there; refusing one needs `AGI_BOT_CHALLENGE_ENFORCED` (`apps/web/lib/security/bot-challenge.ts`) | Every request to the app, its logs, browser signals for BotID                                | Cloud | Global edge (page)                                  | Yes, for the AI gateway only | Hosts production. Then: no longer the host, BotID off (`infrastructure/self-host/compose.yaml`), gateway may stay | [`release-rollback.md`](../runbooks/release-rollback.md), [`self-host.md`](../runbooks/self-host.md). The container in `apps/web/Dockerfile`                                           |
| Neon       | Postgres database (`packages/platform/data-layer`)                                                                                                                                                                       | All account, chat, usage and billing records                                                 | Cloud | United States (page)                                | Yes                          | Production database, recorded as paused until about 2027-01-01. Then: an old copy until it is deleted             | [`database-backup-restore.md`](../runbooks/database-backup-restore.md). `DatabaseAdapter`, by configuration                                                                            |
| Upstash    | Key-value store for request limits and caches (`packages/platform/key-value`)                                                                                                                                            | Counters and cached values keyed by account or address                                       | Cloud | Not set                                             | Removed on `main`            | In use. Then: gone                                                                                                | [`vendor-migration.md`](../runbooks/vendor-migration.md). `KeyValueStore`, by configuration                                                                                            |
| Cloudflare | File storage in R2 (`packages/platform/object-storage`), downloads (`.github/workflows/publish-downloads.yml`), one inference route (Workers AI, see below)                                                              | Uploaded and generated files. After the move also all traffic and encrypted database backups | Cloud | Global edge (page)                                  | Yes                          | Stores files. Then: also carries all traffic, backups and the artifact address                                    | [`self-host.md`](../runbooks/self-host.md), [`artifact-sandbox-cloudflare.md`](../runbooks/artifact-sandbox-cloudflare.md). `ObjectStore` for files; the tunnel has no second provider |
| Fly.io     | Host for the pairing relay (`services/signaling-server`) and the malware scanner (`services/upload-scanner/fly.toml`)                                                                                                    | Pairing records and relayed messages; file bytes for a scan                                  | Cloud | United States (`primary_region` in each `fly.toml`) | Removed on `main`            | Remote Control is not offered, no scanner is deployed; whether an instance still runs was not checked. Then: gone | [`docs/security/upload-scanning.md`](../security/upload-scanning.md). Our own services, so any container host                                                                          |
| Railway    | The other relay host named in `.github/workflows/deploy-signaling-server.yml`                                                                                                                                            | The same as the Fly.io relay                                                                 | Cloud | Not set                                             | No                           | The workflow is switched off on GitHub; whether an instance exists is unknown. Then: not used                     | [`docs/architecture/remote-control.md`](../architecture/remote-control.md)                                                                                                             |

## Identity

Owner role: Identity and access security.

| Vendor | What it does, and where                                                                                                        | Data it receives                                                       | Mode                  | Region               | Page | Today, then after the move | Runbook and replacement                                                                                          |
| ------ | ------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------- | --------------------- | -------------------- | ---- | -------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| Clerk  | Accounts, sessions and second factors (`packages/platform/identity/src/adapters/clerk.ts`), in the web, mobile and Chrome apps | Email address, name if given, sign-in methods, sessions, profile photo | Any signed-in account | United States (page) | Yes  | In use; unchanged          | [`vendor-migration.md`](../runbooks/vendor-migration.md). `IdentityProvider`; a second provider needs an adapter |

A customer who brings a directory or single sign-on uses their own identity provider. That is the
customer's vendor, not ours ([`directory-sync.md`](directory-sync.md)). The same holds for the key
service a workspace may name for its own encryption key (`apps/web/lib/crypto/kms-providers.ts`).

## Models and gateways

Owner role: AI platform. No model is named here: the registry decides which model runs where.

A Cloud request sends the prompt, the conversation it belongs to and attached content to the provider or
gateway of the chosen route. Under **Your key** the request goes from the CLI to the person's own provider
account and never through us, so that provider is not our vendor for it. The same holds for Brave Search
and Tavily, which the CLI calls for web search with the person's own key
(`apps/cli/src/features/exec/tools/web/mod.rs`). Under **Local** no prompt is sent.

The retained Tauri code in `apps/desktop/src-tauri` can reach more services, such as
DuckDuckGo and ElevenLabs; it is not the public Desktop, and this register does not list them.

| Group on `/subprocessors`                | Registry provider ids                                                   | Receives Cloud requests today, per the page                                                      |
| ---------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Model providers (Cloud)                  | `anthropic`, `openai`, `google`, `xai`, `deepseek`, `moonshot`          | Yes, except the services run by DeepSeek and Moonshot themselves                                 |
| OpenAI (dictation and Voice Mode)        | same provider, second role                                              | Audio, only after a person starts dictation, Quick Write or Voice Mode                           |
| OpenRouter                               | `open_router`                                                           | Yes, on routes that name the hosts. The page names each host, and one video route without a host |
| Qwen (Alibaba) and Zhipu                 | `qwen`, `zhipu`, `zhipu_anthropic`                                      | Yes on `main`. The live page of 2026-12-21 still says their own services receive nothing         |
| Vercel (AI Gateway)                      | `vercel_gateway`                                                        | Only with a gateway key and as the cheapest admitted route. Setting unknown                      |
| Cloudflare (Workers AI)                  | `workers_ai`                                                            | On the same kind of condition. Setting unknown                                                   |
| Cheaper Inference, and Experiential Labs | `cheaperinference`, `experientiallabs` and their `_anthropic` spellings | No. Their routes are not qualified (`qualification` in `provider-governance.json`)               |
| Runway                                   | none                                                                    | No. Held back by `apps/web/lib/server/video-provider-release-policy.ts`                          |

- **Which routes exist and may serve:** `packages/ai/model-registry/catalog/model-routes.json` and
  `packages/ai/model-registry/catalog/gateways.json`; the catalogue also describes gateways that have
  no row of their own. `pnpm check:subprocessor-coverage` fails when a provider with an admitted Cloud route is
  missing from the page.
- **Terms, retention, training and region:** one record per provider in `provider-governance.json`, with
  the page read and the date. Several say `unknown` because the provider's page could not be read.
- **Embeddings** for search in files and past chats are model calls too: they go to a provider or through
  the Vercel gateway (`apps/web/lib/services/retrieval-search-service.ts`).
- **Feedback** is a new use of a listed recipient, on `main` and switched off. When the product
  improvement engine is on, an Anthropic model may read the text of feedback, or of a support case about a
  fault, and what it says about the app, to find out which problem it is about. Secrets we recognize are
  taken out first and the screenshot is not sent (`prepareReport` in
  `apps/web/lib/improvement/intake/report-text.ts`). `/subprocessors` on `main` names this use, and no
  recipient is added.
- **Quick Write** in AGI Desktop is a new use of listed recipients and is not released. Clean-up and
  writing requests go to the provider of the model the person chose or, with none chosen, of the
  `voice_rewrite` slot (a Google model on 2026-12-26), with the utility route behind it. Audio goes to
  OpenAI when the Mac does not recognize the speech itself, and the person's saved words can go with it.
  `/subprocessors` names both uses, and no recipient is added.
- **Runbooks:** [`docs/runbooks/free-quota-models.md`](../runbooks/free-quota-models.md) for the free
  allowance terms, `docs/runbooks/provider-outage.md` for a provider that fails. **Replacement:** another
  route in the registry.
- The move to our own machine changes none of these rows.

## Tools and sandboxes

Owner role: AI platform; Integrations for the connectors.

These receive data only when the assistant uses the tool, or when a person connects the app. All are
**Cloud**. None has its own runbook except where named, and the move changes none of them.

| Vendor                                   | What it does, and where                                                                                                         | Data it receives                                                         | Region                | Page                 | Status today                                                                                                                                        | Replacement                                                      |
| ---------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| E2B                                      | Runs code and cloud Code sessions (`apps/web/lib/e2b/gate.ts`)                                                                  | Code, files, and what a script read from connected apps                  | United States (page)  | Yes                  | Off without an operator switch; setting unknown                                                                                                     | One runner boundary; a second provider needs code                |
| Perplexity                               | Web search (`apps/web/lib/web-search/web-search-providers.json`)                                                                | The search query                                                         | United States (page)  | Yes                  | Implemented; setting unknown                                                                                                                        | An entry in that file                                            |
| Google Places                            | Place search and photos (`apps/web/lib/places/google-places-provider.ts`)                                                       | Search text and any place named                                          | United States (page)  | Yes                  | Offered only with a key; setting unknown                                                                                                            | `apps/web/lib/places/places-provider.ts`                         |
| OpenStreetMap Foundation                 | Finds coordinates (`apps/web/lib/services/map-geocoding-service.ts`) and draws tiles (`apps/web/lib/maps/map-tile-provider.ts`) | Place names, map squares                                                 | European Union (page) | Yes, for place names | The code refuses these public servers in production and uses `AGI_MAP_GEOCODER_URL` and `AGI_MAP_TILE_URL_TEMPLATE`. Which hosts are set is unknown | Those two settings                                               |
| MET Norway                               | Weather forecast (`apps/web/lib/services/met-norway-forecast.ts`)                                                               | Coordinates cut to four decimals; our name as the caller                 | Not set               | No                   | On when a geocoder is configured; `AGI_WEATHER_TOOL=0` turns it off                                                                                 | The chain in `apps/web/lib/services/weather-providers.ts`        |
| Open-Meteo                               | Weather forecast and place lookup (`apps/web/lib/services/weather-providers.ts`)                                                | Coordinates, place names                                                 | Not set               | No                   | Off without a commercial key or an address of our own                                                                                               | The same chain                                                   |
| Frankfurter                              | Exchange rates (`apps/web/lib/services/currency-tool-service.ts`)                                                               | Currency codes                                                           | Not set               | No                   | On unless `AGI_CURRENCY_TOOL=0`                                                                                                                     | Code change                                                      |
| Financial Modeling Prep                  | Stock quotes (`apps/web/lib/services/stock-quote/fmp-stock-provider.ts`)                                                        | Ticker symbols                                                           | Not set               | No                   | Off without a key and `AGI_FMP_DISPLAY_LICENSE=1`, which records a display licence                                                                  | `apps/web/lib/services/stock-quote/stock-quote-provider.ts`      |
| TypeSafe                                 | Classifies a message for routing (`apps/web/lib/services/semantic-decisions/host.ts`)                                           | Text of the message                                                      | Not published         | No                   | Off without four settings and a feature flag                                                                                                        | A decision provider in `packages/ai/provider-runtime`            |
| Plaid                                    | Bank accounts connector, United States only (`apps/web/lib/connectors/bank-accounts.ts`)                                        | The bank link, balances, transactions                                    | Not set               | No                   | Off without its three settings (`apps/web/lib/connectors/plaid-config.ts`)                                                                          | The connector module                                             |
| GitHub, as a connector                   | Reads repositories a person grants, opens pull requests, posts reviews and comments (`apps/web/lib/github-app.ts`)              | Requests for that repository content, and the text of what we post there | United States (page)  | Yes                  | Setting unknown                                                                                                                                     | [`connector-oauth-apps.md`](../runbooks/connector-oauth-apps.md) |
| Slack, as a workspace assistant          | Answers in Slack (`apps/web/lib/slack/slack-api.ts`)                                                                            | The answers we post, with the user and channel ids                       | Not set               | No                   | Off without its three settings                                                                                                                      | Code change                                                      |
| Google, Microsoft, Notion and other apps | Connectors a person links (`apps/web/lib/connectors/directory/sources/first-party.json`)                                        | What the person asks the assistant to read or write there                | Set by that company   | GitHub only          | Offered per connector: `packages/contracts/types/src/connector-release.ts`                                                                          | [`connector-oauth-apps.md`](../runbooks/connector-oauth-apps.md) |
| MCP registry                             | Fills the connector directory (`apps/web/lib/connectors/directory/registry-client.ts`)                                          | A request for the public list; no account data seen in that file         | Not set               | No                   | Implemented                                                                                                                                         | The directory's own source files                                 |
| unpkg, jsDelivr, cdnjs, esm.sh           | Script libraries that an artifact may load (`ARTIFACT_SCRIPT_CDN_HOSTS` in `packages/contracts/types/src/artifact-csp.ts`)      | The viewer's network address and browser, from the browser itself        | Not set               | No                   | Used when an artifact asks for a library                                                                                                            | That constant; hosting copies ourselves would need code          |
| Google, Wikimedia, Slack image hosts     | Logos of some connectors, loaded by the browser (`apps/web/features/connectors/config/connector-logos.ts`)                      | The viewer's network address and browser, from the browser itself        | Not set               | No                   | Used where no built-in icon exists                                                                                                                  | Keep the pictures in the repository                              |

## Payments and stores

Owner role: Billing; Release management for the stores.

| Vendor          | What it does, and where                                                                                                                 | Data it receives                                                                             | Mode  | Region               | Page                          | Today, then after the move                                                       | Runbook and replacement                                                                                                                                                      |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- | ----- | -------------------- | ----------------------------- | -------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Stripe          | Card payments, tax, invoices, customer portal (`apps/web/lib/server/payments/stripe-provider.ts`, `apps/web/app/api/stripe-webhook`)    | Payer name, address and card details, typed into Stripe's own form; plan and payment records | Cloud | United States (page) | Yes                           | Implemented, checkout switched off; no plan is sold before 2027-01-01. Unchanged | [`billing-catalog-migration.md`](../runbooks/billing-catalog-migration.md), [`enterprise-billing.md`](../runbooks/enterprise-billing.md). No seam: a parallel implementation |
| Apple App Store | iPhone distribution and purchases; purchase messages are checked on our server (`apps/web/lib/server/mobile-iap-store-verification.ts`) | Nothing sent back for a purchase check. Apple holds its own purchase records                 | Cloud | Not set              | No row, and the page says why | The app is in no store yet. Unchanged                                            | [`mobile-store-first-release.md`](../runbooks/mobile-store-first-release.md), [`mobile-store-products.md`](../runbooks/mobile-store-products.md). Cannot be replaced         |
| Google Play     | Android distribution and purchases; purchase check (same file)                                                                          | The purchase token                                                                           | Cloud | United States (page) | Yes                           | The app is in no store yet. Unchanged                                            | The same two. Cannot be replaced                                                                                                                                             |

## Mail and notifications

Owner role: Site reliability; Mobile for push.

| Vendor                        | What it does, and where                                                                                                  | Data it receives                                                                                                      | Mode                                | Region               | Page | Today, then after the move                                                                                   | Runbook and replacement                                                                         |
| ----------------------------- | ------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------- | -------------------- | ---- | ------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------- |
| Resend                        | All mail (`apps/web/lib/support/handoff/resend-client.ts`)                                                               | Addresses and the text of each message. The page lists every kind                                                     | Cloud                               | United States (page) | Yes  | Not configured in production on 2026-10-18 (`OP-01` in `docs/compliance/soc2-controls.json`); not read since | [`incident-communication.md`](../runbooks/incident-communication.md). One function, code change |
| Expo                          | Push relay (`apps/web/lib/services/push-notification-service.ts`), app updates (`apps/mobile/app.config.js`), app builds | Notification titles and texts, device address; at each app start a random install id and the text of a start-up error | Cloud for push; updates in any mode | United States (page) | Yes  | The app is in no store yet. Unchanged                                                                        | [`mobile-eas-signing.md`](../runbooks/mobile-eas-signing.md). One service per channel           |
| Push services of the browsers | Web push (`apps/web/lib/services/web-push-service.ts`)                                                                   | A payload we encrypt first, and the browser's own subscription address                                                | Cloud                               | Not set              | No   | Off without its key pair; setting unknown                                                                    | The browser chooses it                                                                          |

## Monitoring and analytics

Owner role: Site reliability; Product analytics for the last three.

| Vendor           | What it does, and where                                                                                                                                                                              | Data it receives                                                                                           | Mode                                 | Region                                                   | Page                                                      | Today, then after the move                                                                                            | Runbook and replacement                                                                                |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- | ------------------------------------ | -------------------------------------------------------- | --------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| Sentry           | Error reports (`packages/platform/observability`; also `apps/desktop/src/services/errorTracking.ts`, `apps/extension/src/features/observability/errorReporting.ts`, `apps/cli/src/crash_reports.rs`) | Errors after cleaning; a user id in browser reports with consent                                           | Cloud; the CLI only when switched on | United States (page); the address in the setting decides | Yes                                                       | No address was set in production on 2026-10-18 (`OP-01`); not read since                                              | [`incident-response.md`](../runbooks/incident-response.md). A new adapter                              |
| Better Stack     | Alarm from outside (`apps/web/lib/observability/uptime-heartbeat.ts`)                                                                                                                                | A signal without content                                                                                   | Cloud                                | Not set                                                  | No row; the text mentions an outside alarm without a name | Not set up (`INFRA-58`). Then: required                                                                               | [`incident-response.md`](../runbooks/incident-response.md), External monitoring. Any heartbeat address |
| Trace collector  | Any OTLP address (`apps/web/lib/observability/otel-config.ts`)                                                                                                                                       | Request timings and labels                                                                                 | Cloud                                | Set by the address                                       | No vendor chosen                                          | Off without `AGI_OTEL_EXPORTER_ENDPOINT`                                                                              | The address                                                                                            |
| Google Analytics | Counts visits on the public website, after consent                                                                                                                                                   | Page views, device and browser data                                                                        | Website                              | United States (page)                                     | Yes                                                       | Setting unknown                                                                                                       | Empty `NEXT_PUBLIC_GA_TRACKING_ID`                                                                     |
| PostHog          | Product analytics (`apps/web/shared/lib/posthog-analytics.ts`)                                                                                                                                       | Nothing                                                                                                    | None                                 | United States, the only address the code admits          | No, on purpose                                            | Switched off until a cookie notice names it (`FIRST_COOKIE_NOTICE_WITH_POSTHOG` in `apps/web/lib/legal-constants.ts`) | Leave its key unset                                                                                    |
| Google ML Kit    | Reads text in pictures and translates on Android (`apps/mobile/native/android/withAGIVisionOCR.cjs`)                                                                                                 | Diagnostics and an installation id, not the picture (`apps/mobile/store-listing/android/data-safety.json`) | Any mode, Local included             | Not set                                                  | No                                                        | The app is in no store yet                                                                                            | A different on-device engine, code change                                                              |

A pager address may be set too (`PAGER_WEBHOOK_URL`). Its text can carry account ids and support ticket
summaries, so `apps/web/.env.example` says the vendor must be in the subprocessor record first. No vendor
is chosen.

## Developer tooling and distribution

Owner role: Release management. None of these receives customer data in normal work.

| Vendor                              | What it does, and where                                                                                        | What it receives                                          | Runbook                                                                                                              |
| ----------------------------------- | -------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- |
| GitHub                              | Code, checks, dependency updates, releases (`.github/workflows`)                                               | The repository and the secrets of its environments        | [`private-repository.md`](../runbooks/private-repository.md). The private repository and our own runners are planned |
| Apple Developer Program             | Signs and checks the Mac and iPhone apps                                                                       | The built apps                                            | [`desktop-electron-macos-release.md`](../runbooks/desktop-electron-macos-release.md)                                 |
| Microsoft Azure Artifact Signing    | Signs the Windows app (`.github/workflows/build-windows-release.yml`)                                          | What is needed to sign the built app                      | None found                                                                                                           |
| Chrome Web Store                    | Chrome extension                                                                                               | The packed extension and its privacy answers              | [`chrome-web-store-publish.md`](../runbooks/chrome-web-store-publish.md)                                             |
| VS Code Marketplace, Open VSX       | VS Code extension (`.github/workflows/release-vscode-extension.yml`)                                           | The packed extension                                      | [`vscode-marketplace-publish.md`](../runbooks/vscode-marketplace-publish.md)                                         |
| npm, crates.io, Docker Hub          | Packages and base images for a build (`pnpm-lock.yaml`, `Cargo.lock`, `infrastructure/self-host/compose.yaml`) | Download requests                                         | [`docs/security/dependency-patches.md`](../security/dependency-patches.md)                                           |
| models.dev, LiteLLM price file      | Public model facts for the catalogue (`THIRD_PARTY_LICENSES.md`, "Runtime-fetched data sources")               | Download requests                                         | `docs/runbooks/model-lifecycle.md`                                                                                   |
| Claude Code and other coding agents | Write and check code (`AGENTS.md`, `CLAUDE.md`)                                                                | Repository content. An agent must not reach customer data | [`server-operator-checklist.md`](server-operator-checklist.md), row 4                                                |

The improvement engine's runner, on `main` and not in use, adds to two of these. GitHub gets its pull
requests, which hold the engineering agent's own account of a change and never the report
(`pullRequestBody` in `tools/improvement-runner/src/pull-request.ts`). Claude Code gets repository content
and the description of a problem that the analyst wrote and code cleared of contact details.

## Terms and data processing contracts

Links the repository already records. A link is not proof that anybody accepted the terms: whether an
account has an accepted data processing contract is **unknown** for every vendor
([`server-operator-checklist.md`](server-operator-checklist.md), row 15). Nobody reopened these pages for
this register.

| Vendor                 | Recorded page                                                                                                                                                | Where it is recorded, and when it was read                                                                                 |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| OpenAI                 | [Service terms](https://openai.com/policies/service-terms/), [data processing addendum](https://openai.com/policies/data-processing-addendum/)               | `apps/web/app/terms/page.tsx`; server operator checklist, 2026-12-25                                                       |
| Anthropic              | [Commercial terms](https://www.anthropic.com/legal/commercial-terms), [data processing addendum](https://www.anthropic.com/legal/data-processing-addendum)   | The same two                                                                                                               |
| Google, model API      | [Gemini API terms](https://ai.google.dev/gemini-api/terms)                                                                                                   | `provider-governance.json`, 2026-09-05                                                                                     |
| Google, Workspace data | [AI tools addendum](https://workspace.google.com/terms/ai-tools/), [API user data policy](https://developers.google.com/terms/api-services-user-data-policy) | [`connector-oauth-verification.md`](connector-oauth-verification.md), 2026-12-07; `apps/web/app/privacy/page.tsx`, no date |
| Google, Places         | [Maps terms](https://www.google.com/help/terms_maps/)                                                                                                        | `apps/web/lib/places/google-places-provider.ts`; no date                                                                   |
| Other model providers  | Listed under `PROVIDER_TERMS`                                                                                                                                | `apps/web/app/terms/page.tsx`; dates in `provider-governance.json`                                                         |
| Vercel                 | [Terms](https://vercel.com/legal/terms), [AI product terms](https://vercel.com/legal/ai-product-terms)                                                       | `docs/research/free-inference-tos-workbook-2026-09-01.md`                                                                  |
| Cloudflare             | [Terms](https://www.cloudflare.com/terms/)                                                                                                                   | The same workbook                                                                                                          |
| Microsoft              | [APIs terms of use](https://learn.microsoft.com/en-us/legal/microsoft-apis/terms-of-use)                                                                     | `connector-oauth-verification.md`, 2026-12-07                                                                              |
| Apple                  | [Developer Program License Agreement](https://developer.apple.com/support/terms/apple-developer-program-license-agreement/)                                  | [`mobile-store-first-release.md`](../runbooks/mobile-store-first-release.md), 2026-11-15                                   |
| MET Norway             | [Terms of service](https://developer.yr.no/doc/TermsOfService/)                                                                                              | `apps/web/lib/services/met-norway-forecast.ts`, 2026-11-28                                                                 |
| TypeSafe               | [Legal index](https://docs.typesafe.ai/legal), [data processing](https://typesafe.ai/legal/data-processing)                                                  | `docs/research/jev-typesafe-public-evidence-2026-09-21.md`                                                                 |

**Not recorded:** Neon, Upstash, Fly.io, Railway, Clerk, Stripe, Resend, Sentry, Better Stack, E2B, Expo
(only its store-privacy notes), Runway (its pages could not be read), Plaid, Open-Meteo, Frankfurter,
Financial Modeling Prep, Slack and GitHub.

## Adding a vendor

1. **Ask whether we need one.** A new recurring cost is the founder's decision
   ([`docs/company/decisions-and-approvals.md`](../company/decisions-and-approvals.md)). Look for an
   existing seam first.
2. **Read its terms, privacy page and data processing contract.** Note the address and the date. For a
   model provider they go into `provider-governance.json`.
3. **Put the call behind the owning package or one server module**, with a time limit and a failure
   behaviour, and add the entry to `PRODUCTION_DEPENDENCIES`. The list of direct uses still to be moved is
   CAP-069 in `audit/registers/capability-gaps.csv`.
4. **Explain each setting** in the app's `.env.example`. Run `pnpm check:env-contract` and
   `pnpm check:service-inventory`; the second compares the code with `docs/MAC_STUDIO_SETUP.md`.
5. **Before customer data can reach it,** give the legal owner the facts: what is sent, when, where and
   for how long. A new recipient changes `/subprocessors`, and often `/privacy`, `/dpa` and the store
   privacy answers. The steps, dates and version record are in [`README.md`](README.md), rules 7 to 10.
   Run `pnpm check:subprocessor-coverage` and `pnpm check:policy-versions`.
6. **Add the row here, a row in [`records-of-processing.md`](records-of-processing.md) if the purpose is
   new, and the private account record** in the archive.

## Removing a vendor

1. Move the traffic first, following [`vendor-migration.md`](../runbooks/vendor-migration.md), and prove
   that nothing calls the old one.
2. Export or delete what it holds. Ask for its deletion terms and write the date in the private record.
3. Revoke its keys, remove the settings and close the account. This cannot be undone: check that nothing
   still needs a way back.
4. Take the row off `/subprocessors` in a dated version, only when it holds no customer data any more. The
   Neon row is the example: it stays until the copy is deleted.
5. Mark the row here as gone for one release, then delete it. Git keeps the history.

## Yearly review

Control `VM-02` in `soc2-controls.json` asks for it, and it has never been done. Once a year, and after any
security incident at a vendor, go through every row and check:

- the vendor is still used, and the data column still matches the code;
- its terms, data processing contract and own subprocessor list, with today's date;
- its current security report, if it publishes one, filed privately;
- who holds the account, and that it uses a second factor;
- the page row, the region and the replacement path.

The founder signs the result. Findings that are defects go to `audit/registers/known-flaws.md`.

## Software licences

Code we use is not a vendor, but it comes with duties.

- `THIRD_PARTY_LICENSES.md` lists copied or adapted code, fonts, pictures and data feeds, which sources may
  be used and which never. `pnpm check:licenses` enforces its allowed licences.
- `deny.toml` holds the allowed licences for Rust packages.
- The public notices are at `/legal/open-source` (`apps/web/app/legal/open-source/page.tsx`), built from the
  dependency manifests. The mobile app has its own generated list.
- The terms of each model are at `/model-licenses`.
- [`guardian-third-party-licensing.md`](guardian-third-party-licensing.md) covers the Guardian packages.

`THIRD_PARTY_LICENSES.md` records one open point: whether an attribution is owed for the time zone data
behind `@photostructure/tz-lookup`.

## Intellectual property records

What this repository holds, and what it does not.

| Record                                 | State                                                                                                                                                                                        |
| -------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Copyright notice                       | `LICENSE` is proprietary and names "AGI Workforce" as the holder. `LEGAL_ENTITY` in `apps/web/lib/legal-constants.ts` names a different, registered name. Which is right is a question below |
| Names and logos                        | `packages/contracts/types/src/product-names.ts` and [`docs/standards/naming-conventions.md`](../standards/naming-conventions.md)                                                             |
| Trademark registrations or searches    | None in the repository. Unknown whether any exists                                                                                                                                           |
| Patents                                | None in the repository. Unknown                                                                                                                                                              |
| Domain names and who holds them        | The names in use are in the code; the registrar and the holder are not recorded here                                                                                                         |
| Who wrote the code, and any assignment | Git records authors. `CONTRIBUTING.md` has no contributor agreement, and no assignment is in the repository. Whether one exists privately is unknown                                         |
| Code taken from others                 | `THIRD_PARTY_LICENSES.md`                                                                                                                                                                    |
| Reports about content on our service   | Process on `/copyright`. The registration of a designated agent is an open founder action (`audit/decisions/founder-actions.md`, DEF-0680)                                                   |

## Questions for the legal owner

These are facts and open questions. This register draws no conclusion from them.

1. **Services the code can reach that have no row on `/subprocessors`:** MET Norway, Open-Meteo,
   Frankfurter, Financial Modeling Prep, TypeSafe, Plaid, Slack and the other connected apps except GitHub,
   the browsers' push services, the four script hosts used by artifacts, Google ML Kit, the MCP registry,
   Railway, the hosts of connector logos, and Better Stack, which the page only calls "the outside alarm".
   Does any of them need a row, and from which moment?
2. **OpenStreetMap.** The page says place names go to its public service. The code refuses that service in
   production. Which geocoder does production use, and what should the row say?
3. **The support assistant.** The page's model provider row says an Anthropic model, which matches
   `SUPPORT_TURN_MODEL_FAMILY` in `apps/web/lib/support/agent/answer/model-route.ts`. Its correction of
   29 November says an OpenAI model. How should an old correction be marked when the facts change later?
4. **Vercel.** The row on `main` does not mention BotID. Production still runs on Vercel, where the
   browser part is on unless a setting turns it off; whether production also refuses on it is unknown. Does the row need it?
5. **GitHub.** The page says that repository content is read. The code can also open pull requests and post
   reviews and comments (`apps/web/lib/github-app.ts`). Should the row say so?
6. **The copyright holder.** Which name belongs in `LICENSE`?
7. **The improvement runner.** The page says that an Anthropic model may read feedback. The runner also sends
   the cleared description of a problem to a model through Claude Code, with a sign-in or key of its own.
   Does the row need to say so before the runner is used?

No check looks for new outside addresses: `check:subprocessor-coverage` reads model routes only. A new
address in the code is found by review, and by this register.
