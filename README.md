# AGI Workforce

> One AI ecosystem across chat, work, code, browser, and device surfaces, with
> model choice routed by task, trust, cost, and cache warmth.

[![License](https://img.shields.io/badge/license-Proprietary-red)](LICENSE)

AGI Workforce unifies 23 catalog providers (including local runtimes) into one
product spanning **Mobile**, **Web**, **Desktop**, **CLI**, **Chrome
Extension**, and **VS Code Extension**. One account and one effective
entitlement span the suite. Managed Free is available after sign-in; new paid
subscriptions and upgrades remain waitlist/access-code gated.

The ecosystem has two connected continuity domains. Web, Mobile Cloud, Desktop
Cloud, and eligible Chrome Managed Cloud share account-owned chats, projects,
memory, cloud files and artifacts, connected tools/apps, OAuth connection
metadata, settings, and personalization. Desktop Code, CLI, and VS Code share
host-owned developer sessions, local tools, permissions, repositories, files,
and credential references. Desktop connects the two domains, but moving data
between them is an explicit, provenance-preserving handoff; local secrets and
Local/BYOK content never become cloud state merely to make the clients look
synchronized.

Local mode keeps data on device, BYOK (Bring Your Own Key) routes to a user's
own provider account, and Managed Cloud adds hosted inference. A request to a
given model can be dispatched over more than one route, direct to the provider,
through OpenRouter or Vercel AI Gateway, or through a compatible mirror, each
with its own price and cache behavior; the router picks the cheapest healthy
route to the exact model asked for and never substitutes a different model.

Users chat, generate code, run agentic workflows, automate browsers and
desktops, manage files, search the web, and orchestrate multi-step tasks through
native interfaces backed by shared contracts and canonical state owners. The
repository is a polyglot monorepo (TypeScript and Rust) with six client surfaces
sharing common packages for types, providers, routing, runtime, artifacts, and
a unified chat protocol.

## Key features

- **Multi-provider model routing**: Catalog of 106 models across 23 providers:
  AGI managed cloud, OpenAI, Anthropic, Google, xAI, DeepSeek, Qwen, Moonshot,
  MiniMax, Perplexity, ZhipuAI, Runway, OpenRouter, Experiential Labs,
  NVIDIA NIM, Groq, Cloudflare Workers AI, Vercel AI Gateway, AWS Bedrock, and
  the local runtimes Ollama, LM Studio, llama.cpp, and vLLM. Counts and
  provider names come from `packages/contracts/types/src/models.json`;
  `pnpm check:readme-facts` fails when this section drifts from it.
- **Local-first privacy and BYOK**: the released CLI runs local models through
  Ollama or LM Studio and sends BYOK requests straight to a user's own provider
  account. Public Electron Desktop chat is Cloud only, and its local coding
  sessions run the CLI; Mobile and VS Code are not yet published.
- **Agentic execution and tools**: MCP support in the released CLI and managed remote
  connectors on hosted surfaces, and a tool engine covering file operations,
  code execution, PTY terminal, git, web search, document extraction,
  calendar, email, and clipboard. The CLI adds an interactive TUI and a
  one-shot mode. Public Electron Desktop reports no local-MCP capability.
- **Computer use and browser automation**: Electron Desktop provides approved,
  step-at-a-time screen and input actions. The Chrome Extension adds page
  capture, content extraction, and an optional native messaging bridge for
  selections, captures, and queued messages; panel inference remains Managed
  Cloud.
- **Voice, skills, and sync**: the CLI supports audio capture and optional
  local transcription; a loadable skill and plugin system has a marketplace;
  account-owned cloud objects converge across eligible consumer clients; the
  Desktop host projects developer sessions to authorized clients without
  surrendering local authority; and a WebRTC signaling server supports
  cross-device coordination. Retained Tauri Whisper.cpp code is internal and
  is not a public Desktop capability.

## Surfaces

Every surface below is under active development. Status is a plain
description of what runs today, not a shipped-feature claim.

| Surface           | Version | Status                                                                                                                                                                                                  |
| ----------------- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Mobile            | 0.0.1   | On-device Local chat exists in the codebase, but no build has reached TestFlight, Play Internal Testing, or a store listing. In-app purchase is fail-closed.                                            |
| Web               | 0.0.1   | The deepest surface: product site, chat, and billing run in production.                                                                                                                                 |
| Desktop           | 0.0.1   | Electron is the only public Desktop product: a managed-cloud shell with approved folders and computer use. No current public installer has been published; retained Tauri code is not a public product. |
| CLI               | 0.0.11  | Interactive TUI and one-shot mode. `release-cli.yml` publishes a signed release from a `v-cli-<semver>` tag equal to the `Cargo.toml` version; it published 0.0.1 on 2026-11-21, and 0.0.11 is next.    |
| Chrome Extension  | 0.0.6   | Manifest V3 with browser automation and a side panel. The Chrome Web Store serves 0.0.5; 0.0.6 is the next release.                                                                                     |
| VS Code Extension | 0.0.2   | Local release candidate. The Marketplace currently serves 0.0.1. The extension uses the AGI CLI.                                                                                                        |

`services/signaling-server` (WebRTC/WebSocket relay for cross-device sync,
deployed continuously to Fly.io and Railway) and `infrastructure/sandbox`
(static file for Vercel Sandbox origin checks) are live services outside this
table because they are not versioned client surfaces. `services/upload-scanner`,
the self-hosted ClamAV scanner behind the web's upload scan webhook, sits outside
it for the same reason; an owner deploys it to Fly.io by hand
(`docs/security/upload-scanning.md`).

## Architecture

Six client surfaces call into shared TypeScript packages (types, routing,
providers, MCP, runtime, sync, unified-chat, design-tokens, skills, utils).
Web and the signaling server are the two server-side entry points: the
Next.js web app hosts the LLM proxy, auth, and rate limiting; the Express
signaling server relays WebRTC/WebSocket sync. Both sit in front of Neon
PostgreSQL (the ledgered database). The CLI and retained internal Tauri host
also consume Rust crates for protocol, sandbox policy, command registry, the
app server, LLM access, and MCP; public Electron Desktop is TypeScript and uses
the hosted web runtime for conversation inference.

| Directory                   | Contents                                                                                                                                                                                                     |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `apps/mobile`               | Expo 58 / React Native iOS + Android app with on-device LLM support                                                                                                                                          |
| `apps/web`                  | Next.js 16 web application: product site, chat, billing, docs, admin                                                                                                                                         |
| `apps/desktop`              | Public Electron managed-cloud shell plus retained, non-public Tauri/Rust implementation                                                                                                                      |
| `apps/cli`                  | Rust CLI binary (`agi`): interactive TUI, one-shot exec, daemon mode                                                                                                                                         |
| `apps/extension`            | Chrome Extension (Manifest V3): browser automation, side panel, native messaging                                                                                                                             |
| `apps/extension-vscode`     | VS Code extension: IDE-native AI surface                                                                                                                                                                     |
| `packages/`                 | 38 shared TypeScript packages outside the provider adapters (types, routing, model-registry, runtime, MCP, artifacts, UI, etc.)                                                                              |
| `packages/ai/providers/`    | 18 per-provider adapter packages (Anthropic, DeepSeek, Factory, Google, Groq, LM Studio, MiniMax, Moonshot, NVIDIA, Ollama, OpenAI, OpenRouter, Perplexity, Qwen, Vercel AI Gateway, Workers AI, xAI, Zhipu) |
| `crates/`                   | 13 Rust crates (protocol, llm, agent-core, mcp, sandbox-policy, execpolicy, etc.)                                                                                                                            |
| `services/signaling-server` | Express 5 WebRTC/WebSocket signaling server for cross-device sync                                                                                                                                            |
| `services/upload-scanner`   | ClamAV malware scanner behind the web's upload scan webhook; user files never reach a third party                                                                                                            |
| `tools/skill-vetting`       | Skill vetting scanner (NVIDIA SkillSpector fork): developer/CI supply-chain vetting                                                                                                                          |

## Model routing and caching

`packages/ai/model-registry` compiles a curated catalog into a generated
registry (`generated/registry.json`) that declares every canonical model, its
provider routes, and the protocol harnesses they speak. A canonical model is not tied to
one provider: a single flagship model can have a route through its own
provider directly, through OpenRouter, through Vercel AI Gateway, and
through an Anthropic-Messages-compatible mirror, each with its own pricing
(input, output, cache read, cache write per million tokens), cache class
(`provider_explicit_prompt_cache`, `provider_implicit_prompt_cache`,
`gateway_prompt_cache`, or `no_provider_cache`), and commercial status
(`agi_direct`, `authorized_marketplace`, `experimental_only`, or
`customer_byok`). Harnesses describe the wire protocol each route speaks;
most route through allowlisted per-provider adapter packages, and a smaller
set declares its own base URL and API key environment variable directly in
the registry, which is how the Anthropic-Messages mirrors for DeepSeek,
Moonshot, and Zhipu are wired without a bespoke adapter.

Selection (`packages/ai/routing/src/auto.ts`) ranks every admissible route of
one canonical model by live health first (a per-route health snapshot with
cooldowns), then by expected cost, then by the model's declared default
route, then by route id, so equally priced routes never reorder between runs.
A caller already warm on one route keeps it as long as it stays healthy and
is not too much pricier than the cheapest option, which keeps a cache-warmed
session on the same provider. This never substitutes a model: it only orders
the routes serving the exact model requested, and pinning an exact model
confines failover to that model's own routes.

Caching keeps the cacheable part of a request stable: each provider's system
prompt is split at a stable prefix boundary so that prefix stays
byte-identical across turns. Anthropic requests attach `cache_control`
ephemeral breakpoints to it; OpenAI requests pin a derived `prompt_cache_key`
to the same prefix. Cache usage (tokens read from versus written to cache) is
parsed from each provider's response for OpenAI, Anthropic, Google, DeepSeek,
Moonshot, Qwen, xAI, Perplexity, Groq, OpenRouter, and Vercel AI Gateway, and
normalized into one shape the billing ledger prices against. A live probe
against the production chat route, not a mock, has confirmed an actual cache
read and write round trip on OpenAI and DeepSeek.

`apps/web/lib/services/cogs-ledger-service.ts` records, per settled request,
the actual cost billed against the company's provider account, a
retail-equivalent cost from the registry's own price sheet, and prefers the
provider's own reported cost when the route supplies it. Every row is tagged
with the route id that actually served it, not the one requested, so a
fallback is visible instead of hidden. An admin-only observability API
(`apps/web/app/api/admin/observability`) aggregates these rows by route,
model, user, or tenant: request counts, cache hit rate, cache token totals,
actual versus retail cost, and a value multiplier (retail divided by actual),
plus a per-request explain view.

## Tech stack

- **Frontend**: React 19 + TypeScript 7 (desktop, web; 5.9 in the other
  packages), React Native 0.88 / Expo 58 (mobile), Tailwind CSS 4 (web,
  desktop; 3 in mobile), Radix UI, Framer Motion, Zustand 5,
  Expo Router (mobile), Next.js App Router (web),
  Monaco Editor, xterm.js, Mermaid/KaTeX/react-markdown, i18next.
- **Desktop**: the public macOS application is an Electron 44 shell over the
  shared React client. The repository also retains the Rust/Tauri 2 shell
  for internal value; it is not a second public Desktop product.
- **Native and local runtime**: Rust (editions 2021 and 2024, toolchain 1.100.1),
  enigo/rdev/xcap, portable-pty, git2, cpal, keyring (OS credential store),
  reqwest, and tokio support the retained native shell and released CLI.
- **Services**: Express 5 (signaling server), Clerk (web auth), Stripe
  (billing), Neon PostgreSQL with ordered, checksummed SQL migrations
  (`apps/web/db/neon`), Upstash Redis (rate limiting/cache), Vercel (web
  deployment), Pino (logging).
- **CLI**: Rust with clap 4, ratatui, rustyline, syntect, crossterm.
- **Build and CI**: pnpm 10, Vite 8, GitHub Actions, Playwright, Vitest,
  ESLint 9 and 10 + Prettier, Husky + lint-staged + commitlint.

`apps/web/db/neon` is an immutable, contiguous migration chain checked
against `public.schema_migrations` by exact SHA-256. The runner reads
`AGI_DATABASE_URL`, `DATABASE_URL`, or `NEON_DATABASE_URL` and never prints a
credential. `pnpm db:migrate -- status|apply|verify`; production apply
requires `--confirm-production`; baselining requires `--confirm-baseline`
plus a sequence, reason, and evidence, and runs only after branch
verification (`pnpm db:rls-probe -- --target local|ci|branch`).

## Setup

| Tool                              | Version |
| --------------------------------- | ------- |
| Node.js                           | 24      |
| pnpm                              | 10.34.7 |
| Rust                              | 1.100.1 |
| Xcode (macOS, for mobile/desktop) | Latest  |
| Android SDK (for mobile)          | Latest  |

```bash
git clone https://github.com/agiworkforce/agiworkforce.git
cd agiworkforce
nvm use
corepack enable && corepack prepare pnpm@10.34.7 --activate
pnpm install
```

```bash
# Public Desktop (Electron; start the web app separately)
pnpm --filter @agiworkforce/desktop dev:electron

# Retained internal Tauri host
rustup install 1.100.1 && rustup default 1.100.1
brew install llvm tesseract   # macOS, only if working on retained OCR code
pnpm dev:desktop

# Web (Next.js)
cp apps/web/.env.example apps/web/.env.local   # fill in required values
pnpm --filter @agiworkforce/web dev

# Mobile (Expo)
cp apps/mobile/.env.local.example apps/mobile/.env.local
pnpm --filter @agiworkforce/mobile dev   # then press 'i' or 'a'

# CLI
cargo run -p agiworkforce-cli --bin agi -- exec "hello"
cargo run -p agiworkforce-cli --bin agi   # interactive TUI

# Local infrastructure
docker compose up -d   # PostgreSQL 16 + pgAdmin at http://localhost:5050
```

## Environment variables

Each surface owns its environment contract in a tracked `.env.example`; never
commit `.env`, `.env.local`, signing credentials, or provider secrets.

| Surface          | Contract                                 | Local loading                                   |
| ---------------- | ---------------------------------------- | ----------------------------------------------- |
| Desktop          | `apps/desktop/.env.example`              | Vite loads `VITE_` keys from `.env.local`       |
| Web              | `apps/web/.env.example`                  | Next.js loads `apps/web/.env.local`             |
| Mobile           | `apps/mobile/.env.example`               | Expo loads `.env.local`; EAS uses EAS envs      |
| Chrome extension | `apps/extension/.env.example`            | Vite loads `apps/extension/.env.local`          |
| CLI              | `apps/cli/.env.example`                  | Reads process environment; does not load `.env` |
| Signaling        | `services/signaling-server/.env.example` | Loads `.env.local`, then `.env`, locally        |
| Upload scanner   | `services/upload-scanner/.env.example`   | `pnpm start` loads `.env.local`; Fly secrets    |

```bash
# Reads process.env only and prints key names, never values.
pnpm env:doctor -- --scope web --mode production
pnpm env:doctor -- --scope signaling --mode production
pnpm env:doctor -- --scope scanner --mode production

pnpm check:env-contract   # verifies templates, git tracking, no-tmp-credentials
```

## Testing and linting

```bash
pnpm lint                     # ESLint across all surfaces
pnpm lint:extension           # Chrome extension lint
pnpm format:check             # Prettier format check
pnpm typecheck:all            # TypeScript type check all packages

pnpm test                                    # all package tests (Vitest + Jest)
pnpm --filter @agiworkforce/desktop test     # desktop unit tests
pnpm --filter @agiworkforce/web test         # web unit tests
pnpm --filter @agiworkforce/desktop test:e2e # Playwright/WebdriverIO E2E
pnpm --filter @agiworkforce/web test:e2e     # web E2E (Playwright)

cargo check --workspace
cargo test -p agiworkforce-desktop -p agiworkforce-cli --lib
cargo clippy -p agiworkforce-desktop -p agiworkforce-cli --lib -- -D warnings

pnpm check:llm-operability        # full repo organization and convention checks
pnpm check:agent-context-indexes  # agent context file validation
pnpm check:boundaries             # package boundary enforcement
pnpm check:model-catalog          # model catalog integrity
pnpm check:readme-facts           # this file's counts, versions, and provider names
```

## Deployment

CI runs on GitHub Actions for every push and pull request. Production is
gated on that same run: `.github/workflows/deploy-production.yml` only
accepts a successful, push-triggered CI run for the exact `main` commit,
checks out that SHA, builds with a pinned Vercel CLI, and deploys the
prebuilt artifact; `vercel.json` disables Vercel's own automatic Git
deployment for `main` so it cannot race the CI-gated path. A daily scheduled
run checks that production is serving the current `main` commit.

- **Signaling server**: `deploy-signaling-server.yml` deploys to Railway and
  Fly.io behind the same successful-CI, exact-SHA gate.
- **Upload scanner**: no workflow; an owner runs `fly deploy` from
  `services/upload-scanner`, and `docs/security/upload-scanning.md` covers the
  secrets, the EICAR check and token rotation.
- **Desktop**: `scripts/release/publish-desktop-mac-local.sh` builds, signs,
  notarizes and staples the public Electron macOS application on the owner's Mac
  from a `v-cloud-desktop-*` tag and publishes it to the downloads address. No
  public Electron installer has been published yet. The Tauri
  `release-desktop.yml` and `build-windows-release.yml` paths are retained
  internal workflows and do not define the public Desktop product.
- **CLI**: `release-cli.yml` builds the archives from a `v-cli-<semver>` tag equal
  to the `apps/cli/Cargo.toml` version; `scripts/release/publish-cli-local.sh`
  signs them on the owner's Mac and publishes them to the downloads address.
  `curl -fsSL https://agiworkforce.com/install.sh | bash` installs it once the
  first signed release is published, and refuses anything it cannot verify.
- **Mobile**: built with EAS. Release scripts for App Store and Play
  submission live in `apps/mobile/scripts/release/`, but no EAS build has
  been submitted to either store yet.

Full policy, protected variables, path filters, and runner budget are in
[`docs/development/ci-and-deploys.md`](docs/development/ci-and-deploys.md).

## Security and privacy

Trust boundaries: [`docs/architecture/trust-boundaries.md`](docs/architecture/trust-boundaries.md).
Key custody and rotation: [`docs/security/`](docs/security/). Report a
vulnerability privately through GitHub's advisory flow: [`SECURITY.md`](SECURITY.md).

- **Trust boundary enforcement**: Local, BYOK, and Managed Cloud are separate;
  local chats never silently route to cloud providers, and BYOK transitions
  require explicit consent with payload preview and secret scanning.
- **Credential storage**: Electron Desktop refuses to persist account
  credentials when operating-system encryption is unavailable; the CLI saves
  provider credentials in the OS keyring and keeps only provider names in its
  on-disk index.
- **Sandbox policies**: `crates/agiworkforce-sandbox-policy` enforces
  execution policy; the CLI runs agent commands under Seatbelt on macOS and
  bubblewrap on Linux.
- **Input validation**: Zod schemas on API boundaries; rate limiting
  (`express-rate-limit`) on the signaling server.
- **Secure automation**: the computer-use loop enforces a
  `ComputerUseSafetyLayer` with shared dangerous-pattern guards and an
  allowlist for destructive operations.
- **Chrome Extension CSP**: strict policy with no `unsafe-inline`,
  localhost-only bridge connections, and native messaging validation.
- **CI security gates**: npm and cargo-audit, Semgrep OWASP/security scans,
  CodeQL analysis, and hardcoded-secret detection.

## Current status

**Active development, pre-v1.0 MVP.** The long-form surface order lives in
[`docs/product/requirements.md`](docs/product/requirements.md); day-to-day
sequencing follows the ordered work list in
[`audit/plan/waves.md`](audit/plan/waves.md); the capability-by-capability record
is [`audit/prior-audits/parity-implementation-matrix.md`](audit/prior-audits/parity-implementation-matrix.md). Managed Cloud is in public alpha and open
by default (founder decision, 2026-06-27); metering and abuse controls must
keep pace with public usage, but no longer gate access.

## Contributing

- System overview: [`docs/architecture/overview.md`](docs/architecture/overview.md)
- Product intent: [`docs/product/definition.md`](docs/product/definition.md), then [`docs/product/requirements.md`](docs/product/requirements.md)
- For coding agents: [`docs/agent-context/`](docs/agent-context/)
- Builds and deployment: [`docs/development/ci-and-deploys.md`](docs/development/ci-and-deploys.md)

## License

Proprietary and confidential. © 2026 AGI Workforce. All rights reserved. See
[LICENSE](LICENSE) for details.
