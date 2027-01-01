# ARCHITECTURE.md

Status: Current
Owner: Repository maintainers
Last updated: 2026-12-26

A compact map of the repository. Depth lives in `docs/architecture/`; rules for
changing any of it live in `AGENTS.md`.

## Shape

Two workspaces in one repository:

- **pnpm + Turborepo** over `apps/*`, `packages/*/*`, `packages/ai/providers/*`,
  `services/*`, `infrastructure/*`.
- **Cargo** over `apps/desktop/src-tauri`, `apps/desktop/gpui`, `apps/cli`, `crates/*`.

| Root              | Holds                                                                                                                                                                     |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/`           | The six client surfaces                                                                                                                                                   |
| `packages/`       | Shared TypeScript, grouped by role                                                                                                                                        |
| `crates/`         | Shared Rust used by both the desktop and the CLI                                                                                                                          |
| `services/`       | Deployable backend services: `signaling-server`, `upload-scanner`                                                                                                         |
| `infrastructure/` | Deploy targets that are not products: `sandbox`, the page that renders artifacts on another origin, and `self-host`, the stack that runs the whole product on one machine |
| `scripts/`        | Repository guards, generators, release and database tooling                                                                                                               |
| `tools/`          | Internal tooling: evals, load tests, skill vetting                                                                                                                        |
| `docs/`           | Durable knowledge (homes: `docs/standards/documentation.md`)                                                                                                              |
| `knowledge-base/` | Product and feature reference: how each feature, surface and system works today                                                                                           |
| `audit/`          | Gaps, known flaws, release blockers, open work and evidence records                                                                                                       |

## Surfaces

Six clients on one contract layer. Each has its own build and release workflow;
none is forced into another's framework conventions.

| Surface                 | Stack                                                                              |
| ----------------------- | ---------------------------------------------------------------------------------- |
| `apps/web`              | Next.js 16, App Router                                                             |
| `apps/desktop`          | Public Electron/Node host with hosted Web; retained internal Tauri/React/Vite/Rust |
| `apps/mobile`           | Expo / React Native                                                                |
| `apps/cli`              | Rust binary `agi`                                                                  |
| `apps/extension`        | Chrome MV3                                                                         |
| `apps/extension-vscode` | VS Code                                                                            |

## Other applications and services

What else is built from this repository. The full catalogue, with who calls whom, how each internal
call proves itself and how each service is deployed, is
[`docs/architecture/services-and-dependencies.md`](docs/architecture/services-and-dependencies.md).

| What                     | Where                                                 | State                                                                                                    |
| ------------------------ | ----------------------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| HTTP API and webhooks    | `apps/web/app/api`                                    | Part of the web application (`docs/standards/http-api-surface.md`)                                       |
| Scheduled jobs and queue | `apps/web/app/api/cron`, `apps/web/lib/jobs`          | Part of the web application (`docs/architecture/background-work-and-events.md`)                          |
| Staff console and status | `apps/web/app/admin`, `apps/web/app/status`           | Part of the web application (`docs/runbooks/admin-surfaces.md`)                                          |
| Assistant in Slack       | `apps/web/lib/slack`                                  | Implemented on main; off until its Slack settings exist                                                  |
| Signaling relay          | `services/signaling-server`                           | Implemented on main, switched off: Remote Control is Coming soon (`docs/architecture/remote-control.md`) |
| Upload scanner           | `services/upload-scanner`                             | Implemented on main, not deployed (`docs/security/upload-scanning.md`)                                   |
| Artifact sandbox         | `infrastructure/sandbox`                              | A separate origin (`docs/runbooks/artifact-sandbox-cloudflare.md`)                                       |
| Self-hosted stack        | `infrastructure/self-host`                            | Implemented on main, not in use yet (`docs/runbooks/self-host.md`)                                       |
| AGI Code program         | Outside this repository                               | Opened by Desktop when a person turns it on (`docs/architecture/agi-code.md`)                            |
| Review bot, evals, load  | `packages/guardian`, `tools/evals`, `tools/load-test` | Internal tools                                                                                           |

Production runs on Vercel and Neon. Moving it to our own machine is decided and prepared, not done
(`docs/decisions/2026-12-25-zero-infrastructure-cost.md`).

## The desktop is two shells with two renderers

`apps/desktop` builds two applications, and confusing them is the single most
expensive mistake made against this tree.

| Shell    | Host                            | What it loads                           | Build                                                |
| -------- | ------------------------------- | --------------------------------------- | ---------------------------------------------------- |
| Tauri    | `apps/desktop/src-tauri` (Rust) | the Vite renderer in `apps/desktop/src` | `pnpm --filter @agiworkforce/desktop build`          |
| Electron | `apps/desktop/electron` (Node)  | the hosted web app                      | `pnpm --filter @agiworkforce/desktop build:electron` |

The Electron window always shows the deployed web app, so a change to
`apps/desktop/src` never reaches it and a Tauri command is not reachable from it.

`apps/desktop/gpui` is the opt-in native migration host begun on 2026-11-08.
It renders with GPUI and connects to the existing CLI developer runtime over
typed process stdio through `agiworkforce-app-server::DeveloperSessionClient`.
Its implemented native workflow includes folder consent, session/model discovery,
new conversations, composer submission, live output, interruption and approvals.
Account setup uses a separate account-only CLI connection and a cancellable device
flow, without workspace authority;
Consumer Cloud history has a separate paginated read path through the shared
Cloud client, and text turns use the managed gateway for streaming/persistence
and upstream Stop. Project continuity includes scoped metadata edits, knowledge-file previews,
reviewed uploads/downloads and owner reindex requests through the account host. Uploads hold one bounded
selected-file snapshot and never grant a coding folder. Preview reads and upload
publication recheck project access; upload recovery retains the original account,
workspace, source checksum and multipart session. Downloads verify source bytes
and hold only the selected destination grant, protecting changed files and
retaining an original copy on a failed replacement.
Work, rich context and broader project continuity remain in development.
Real native conversation and release acceptance are still pending.
The migration is paused (D-2026-12-30-04): the host gets security updates only.
The existing release paths remain in place; the remaining work is owned by
`audit/plan/desktop-gpui-migration.md`.

The two shells expose different bridges, and neither is a superset of the other:

- Tauri: `apps/desktop/src` reaches Rust only through registered Tauri commands.
  `apps/desktop/check-wiring.sh` fails both directions of drift, and
  `apps/desktop/wiring-allowlist.json` records the exceptions.
- Electron: `apps/desktop/electron/preload.ts` exposes one object,
  `window.agiHost`, whose contract lives in
  `apps/desktop/src/lib/tauri-electron/bridgeContract.ts`. Privileged work goes
  through `apps/desktop/electron/runtime/dispatcher.ts`, which gates every call
  on a capability grant from `apps/desktop/electron/runtime/permissionManager.ts`
  and contains paths with `apps/desktop/electron/runtime/pathGuard.ts`. Remote
  control lives beside it in `apps/desktop/electron/remote`.

A capability is present in the product only when the shell that ships it can
reach it. `apps/desktop/README.md` states which shell owns what today.

## Shared packages

| Group                | Owns                                                                                                                                                |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| `packages/contracts` | Types, cloud contracts, context, licensing, compliance, local runtime, trust boundaries. The types package also consumes the shared model registry. |
| `packages/ai`        | Model registry, routing, agent core, search, provider protocol and runtime, per-provider adapters                                                   |
| `packages/client`    | Client runtime, IDE runtime, sync, desktop command client                                                                                           |
| `packages/ui`        | `unified-chat` (surface-neutral chat), shared UI, design tokens, icons, i18n                                                                        |
| `packages/platform`  | Data layer, identity, files, object storage, key-value, context engine, observability, local LLM, artifacts, utilities                              |
| `packages/tools`     | MCP, skills, apply-patch, browser tool                                                                                                              |
| `packages/guardian`  | Findings pipeline and its GitHub surface                                                                                                            |

Contracts are the shared product boundary; exact dependency edges are owned by
the workspace manifests, including the types package's model-registry
dependency. `pnpm check:boundaries` fails an import that reaches past a
package's published entrypoints.

`crates/` mirrors this for Rust: `agiworkforce-protocol` is the contract crate,
built on `execpolicy`, `utils-absolute-path` and `utils-image`. `mcp` and
`app-server` sit on it, `agent-core` sits on `llm`, `worktree` sits on
`sandbox-policy`, and `model-registry`, `sandbox-policy`, `command-registry` and
`licensing` stand alone. The desktop and the CLI both path-depend on
`agent-core`, `execpolicy`, `llm`, `mcp`, `model-registry`, `protocol`,
`sandbox-policy` and `worktree` rather than reimplementing them; the CLI adds
`app-server`, `command-registry` and `utils-image`, and nothing depends on
`licensing` yet.

### MCP host and client boundary

The TypeScript remote MCP path uses `packages/tools/mcp` and the official
`@modelcontextprotocol/client` dependency declared in its manifest. The SDK owns
transport framing, protocol negotiation, discovery, pagination and request
execution. The host supplies bearer tokens through the SDK `AuthProvider`, so
the SDK constructs the authentication header. Web's existing `lib/connectors`
broker owns encrypted account
credentials, issuer/resource binding, PKCE, refresh and revocation. Shared catalog
aggregation forwards typed connection failures to that host. The host excludes
failed handshakes from usable capabilities; protocol fallback remains an SDK
decision.

An authorization failure permits one refresh of the existing grant for the same
account. A transport failure remains an unavailable connection rather than destroying
an OAuth grant. The existing credential lifecycle retains ownership of
revocation and user-initiated disconnect.
Forbidden requests do not expand scopes. Failed handshakes are unavailable,
rather than successful empty capability catalogs. The settings surface refreshes
its account state after failed discovery. Existing tool policy gates and
execution receipts remain separate from discovery; an admitted schema is not
permission to execute it. Private discovery/resource caches retain their
[existing account and endpoint boundaries](docs/architecture/cache-rules.md).

This boundary follows the
[dated MCP architecture](https://modelcontextprotocol.io/docs/2026-07-28/learn/architecture)
and the official SDK's
[authentication failure guidance](https://github.com/modelcontextprotocol/typescript-sdk/blob/v2.3.1/docs/troubleshooting.md).
The native Rust MCP implementation remains owned by `crates/agiworkforce-mcp`; sharing the
product contract does not merge Local and Account Cloud execution.

## Load-bearing seams

Five invariants that are enforced mechanically, not by convention. `AGENTS.md`
§4 to §6 states the rules; this is where they bind.

| Seam                                                                  | Enforced by                                            |
| --------------------------------------------------------------------- | ------------------------------------------------------ |
| Model catalog is generated from `packages/ai/model-registry/catalog/` | `sync:models:check`, `check:model-id-literals`         |
| Rust protocol types flow one way into TypeScript                      | `check:protocol-types`                                 |
| Desktop frontend reaches Rust only via registered Tauri commands      | `apps/desktop/check-wiring.sh`                         |
| Local / BYOK / Managed Cloud never silently cross                     | `check:trust-boundaries`, `check:rust-egress-boundary` |
| `apps/web/db/neon` is append-only and checksummed                     | `check:neon-migrations`                                |

## Data ownership across surfaces

No client invents a value another layer owns. Quota, credit, reset, entitlement
and plan values come from the server; surfaces render them and never compute
them. Teams, organizations and billing are Managed and enterprise concerns and
are never required for a Local or BYOK session.

The ecosystem has two continuity domains, not six private app stores and not
one undifferentiated history. Account Cloud joins Web, Mobile Cloud, Desktop
Cloud and provenance-eligible Chrome Managed Cloud around chats, projects,
Cloud memory, files, connected tools, settings and entitlement state. Host
Developer joins Desktop Code, CLI and VS Code around local session IDs,
transcripts, repositories, tools, approvals, files and credential references.
Cross-domain movement is an explicit handoff; it never copies local secrets or
silently promotes Local/BYOK content into Managed Cloud.

## Provider strategy

One TypeScript provider layer serves every surface:
`packages/ai/provider-runtime` exports a single streaming client, and
`packages/ai/providers/*` holds one adapter per provider behind
`@agiworkforce/provider-protocol`. `apps/web`'s public OpenAI-compatible v1
route dispatches through the same adapters.

Managed proxy paths are never a default for Local or strict BYOK. They are
reachable only behind explicit Managed labeling and consent. The desktop's Rust
`core/llm` engine is the one remaining engine outside this layer.

## CI and deploys

`.github/workflows/ci.yml` opens with a `scope` job that classifies changed
surfaces via `scripts/production-deploy-scope.mjs`, and later jobs gate on its
outputs. The Rust lane runs only when a native input changed, on pull requests and on `main`.

`pnpm check:llm-operability` is the guard chain and is what `.husky/pre-push`
runs. Per-surface release workflows are separate from CI.

Two behaviors to know before reading a red run: the chain runs every guard and
lists each failure at its end, while `pnpm test:affected` stops at the first
failing package and can hide later problems.
